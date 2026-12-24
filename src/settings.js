'use strict';

const { Modal, PluginSettingTab, Notice, Setting } = require('obsidian');
const { validate } = require('./engine');
const { initialSettings } = require('./config');

const types = {
  select: 'Dropdown', multi: 'Multiple values', text: 'Text search',
  min: 'Minimum', toggle: 'Checkbox', hideCompleted: 'Hide completed', date: 'Date range'
};
function fieldInput(parent, label, value, onChange, kind = 'text') {
  const box = parent.createEl('label', {cls:'pb-edit-field'});
  box.createEl('span', {text:label});
  const el = box.createEl('input', {type:kind});
  el.value = String(value ?? '');
  el.oninput = () => onChange(kind === 'number' ? el.valueAsNumber : el.value);
  return el;
}
function setKind(f, type) {
  for (const k of ['default','min','max','step','doneValue','dateProperty']) delete f[k];
  f.type = type;
  if (type === 'min') Object.assign(f, {min:-1, max:10, step:1, default:0});
  if (type === 'hideCompleted') Object.assign(f, {doneValue:'done',dateProperty:'note.completed'});
}

// A draft does not affect a table until its author presses Save.
class Configure extends Modal {
  constructor(plugin, view) {
    super(plugin.app);
    this.plugin = plugin;
    this.path = view.file.path;
    this.viewName = view.controller.viewName;
    this.properties = [...new Set([...(view.controller.view?.allProperties || []),
      'file.name','file.tags','note.status','note.task/category','note.task/priority','note.completed'])].sort();
  }
  onOpen() {
    const {plugin,contentEl:body,path,viewName} = this;
    const source = plugin.settings;
    const same = b => b.path === path && b.view === viewName;
    const binding = source.bindings.find(same);
    const profiles = source.profiles;
    let chosen = binding?.profile || Object.keys(profiles)[0];
    const draftOf = name => JSON.parse(JSON.stringify(profiles[name] || initialSettings().profiles.Tasks));
    let fields = draftOf(chosen);
    this.setTitle('Table parameters');
    body.createEl('p', {text:path+'  /  '+viewName,cls:'pb-help'});
    const head = body.createDiv('pb-edit-row');
    const profile = head.createEl('select', {cls:'dropdown',attr:{'aria-label':'Profile'}});
    for (const name of Object.keys(profiles)) profile.createEl('option',{text:name,value:name});
    if (chosen) profile.value = chosen;
    const nameInput = fieldInput(head, 'Profile name', chosen || 'Tasks', ()=>{});
    const helper = body.createEl('p',{cls:'pb-help'});
    helper.setText('Save updates this profile everywhere. Enter a new name to save a separate copy.');
    const choices = body.createEl('datalist');
    choices.id = 'pb-list-' + Math.random().toString(36).slice(2);
    for (const property of this.properties) choices.createEl('option', {value:property});
    const list = body.createDiv('pb-edit-list');
    const draw = () => {
      list.empty();
      for (const [index,f] of fields.entries()) {
        const row = list.createDiv('pb-edit-row');
        fieldInput(row,'Label',f.label, value=>f.label=value);
        const kind = row.createEl('select',{cls:'dropdown',attr:{'aria-label':'Control type'}});
        for (const [id,label] of Object.entries(types)) kind.createEl('option',{value:id,text:label});
        kind.value = f.type;
        kind.onchange=()=>{setKind(f,kind.value);draw()};
        fieldInput(row,'Property',f.property,value=>f.property=value).setAttribute('list',choices.id);
        const remove = row.createEl('button',{text:'×',attr:{'aria-label':'Remove '+f.label}});
        remove.onclick=()=>{fields.splice(index,1);draw()};
        if (f.type==='min') {
          const details = row.createDiv('pb-edit-extra');
          for(const k of ['min','max','step','default']) fieldInput(details,k,f[k]??0,val=>f[k]=val,'number');
        }
        if (f.type==='hideCompleted') {
          const details = row.createDiv('pb-edit-extra');
          fieldInput(details,'Done status',f.doneValue,val=>f.doneValue=val);
          fieldInput(details,'Completion date',f.dateProperty,val=>f.dateProperty=val).setAttribute('list',choices.id);
        }
      }
    };
    profile.onchange=()=>{
      chosen=profile.value;
      fields=draftOf(chosen);
      nameInput.value=chosen;
      draw();
    };
    draw();
    const add=body.createEl('button',{text:'+ Parameter'});
    add.onclick=()=>{
      let i=1;
      while(fields.some(f=>f.id==='field'+i)) i++;
      fields.push({id:'field'+i,label:'Filter',property:'file.name',type:'text'});
      draw();
    };
    const error=body.createEl('p',{cls:'pb-error',attr:{role:'alert'}});
    const finish=async enabled=>{
      try {
        if(source!==plugin.settings) throw Error('Settings changed. Reopen this dialog.');
        const next={profiles:{...profiles},bindings:source.bindings.filter(b=>!same(b))};
        if(enabled){
          const name=nameInput.value.trim();
          if(!fields.length) throw Error('Add a parameter or disable this view.');
          if(name!==chosen && Object.hasOwn(profiles,name)) throw Error('Choose a different profile name.');
          Object.defineProperty(next.profiles,name,{value:fields,enumerable:true,configurable:true,writable:true});
          next.bindings.push({path,view:viewName,profile:name});
        }
        await plugin.saveSettings(validate(next));
        this.close();
      } catch(e){error.setText(e.message)}
    };
    const bar=new Setting(body);
    if(binding) bar.addButton(b=>b.setButtonText('Disable here').onClick(()=>finish(false)));
    bar.addButton(b=>b.setButtonText('Cancel').onClick(()=>this.close()))
      .addButton(b=>b.setCta().setButtonText('Save').onClick(()=>finish(true)));
  }
}

class Preferences extends PluginSettingTab {
  display() {
    const el=this.containerEl;
    el.empty();
    el.createEl('p',{text:'Open a Bases table, then run “Configure table parameters” from the command palette. Profiles can be shared across tables.'});
    el.createEl('h3',{text:'Profiles and bindings'});
    el.createEl('p',{text:'Advanced JSON editor. Changes apply only after validation. Saving resets temporary selections.',cls:'pb-help'});
    const source=this.plugin.settings;
    const editor=el.createEl('textarea',{cls:'pb-config',attr:{'aria-label':'Profiles and bindings',spellcheck:'false'}});
    editor.value=JSON.stringify(source,null,2);
    const error=el.createEl('p',{cls:'pb-error',attr:{role:'alert'}});
    new Setting(el).addButton(b=>b.setButtonText('Revert').onClick(()=>this.display()))
      .addButton(b=>b.setCta().setButtonText('Save').onClick(async()=>{
        try{
          if(source!==this.plugin.settings) throw Error('Settings changed. Revert to load the latest version.');
          await this.plugin.saveSettings(validate(JSON.parse(editor.value)));
          this.display();new Notice('Saved table parameters');
        }catch(e){error.setText(e.message)}
      }));
  }
  constructor(app,plugin){super(app,plugin);this.plugin=plugin}
}
module.exports={ Configure, Preferences };
