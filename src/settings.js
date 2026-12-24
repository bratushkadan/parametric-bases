'use strict';

const { Modal, PluginSettingTab, Notice, Setting } = require('obsidian');
const { TasksDialog } = require('./task-dialog');
const { profileName } = require('./config');

const suggestedProperties = [
  'file.name', 'file.tags', 'note.status', 'note.task/category', 'note.task/priority', 'note.completed'
];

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

class Configure extends Modal {
  constructor(plugin, view) {
    super(plugin.app);
    this.plugin = plugin;
    this.view = view;
    this.controller = view.controller;
    this.path = view.file.path;
    this.viewName = view.controller.viewName;
  }
  isCurrentView() {
    return this.view.file?.path === this.path && this.view.controller === this.controller &&
      this.controller.viewName === this.viewName && this.controller.view?.type === 'table' &&
      (!this.view.leaf || this.view.leaf.view === this.view);
  }
  onOpen() {
    const {plugin, contentEl:body, controller, path, viewName} = this;
    this.setTitle('Table parameters');
    body.createEl('p', {text:`${path} / ${viewName}`, cls:'pb-help pb-view-label'});
    if (!this.isCurrentView()) {
      body.createEl('p', {text:'The table view changed. Reopen this dialog.', cls:'pb-error'});
      return;
    }
    const profiles = plugin.settings.profiles;
    const current = profileName(plugin.settings, path, viewName, controller.getViewConfig());
    const profileSetting = new Setting(body).setName('Profile');
    const select = profileSetting.controlEl.createEl('select', {cls:'dropdown', attr:{'aria-label':'Profile'}});
    select.createEl('option', {text:'None', value:''});
    for (const name of Object.keys(profiles)) select.createEl('option', {text:name, value:name});
    if (current && !Object.hasOwn(profiles, current)) {
      select.createEl('option', {text:`${current} (unavailable)`, value:current});
    }
    select.value = current;
    new Setting(body).setName('Tasks template')
      .addButton(button=>button.setButtonText('Create Tasks view').onClick(()=>{
        if (!this.isCurrentView()) return;
        this.close();
        new TasksDialog(plugin,this.view).open();
      }));

    const error = body.createEl('p', {cls:'pb-error', attr:{role:'alert'}});
    let applying = false;
    new Setting(body)
      .addButton(button => button.setButtonText('Manage profiles').onClick(() => {
        if (applying) return;
        const properties = this.isCurrentView() ? (controller.view.allProperties ?? []) : [];
        this.close();
        new Profiles(plugin, select.value, properties).open();
      }))
      .addButton(button => button.setButtonText('Cancel').onClick(() => {
        if (!applying) this.close();
      }))
      .addButton(button => button.setCta().setButtonText('Apply').onClick(async () => {
        if (applying) return;
        applying = true;
        try {
          if (!this.isCurrentView()) throw Error('The table view changed. Reopen this dialog.');
          if (select.value && !Object.hasOwn(plugin.settings.profiles, select.value)) {
            throw Error('Choose an available profile or None.');
          }
          await plugin.setProfile(this.view, select.value);
          this.close();
        } catch (e) {
          error.setText(e.message);
        } finally {
          applying = false;
        }
      }));
  }
}

class Profiles extends Modal {
  constructor(plugin, preferredProfile = '', properties = [], onSave = () => {}) {
    super(plugin.app);
    this.plugin = plugin;
    this.preferredProfile = preferredProfile;
    this.properties = [...new Set([...suggestedProperties, ...properties])].sort();
    this.onSave = onSave;
  }
  onOpen() {
    const {plugin, contentEl:body} = this;
    const source = plugin.settings;
    const profiles = source.profiles;
    const names = Object.keys(profiles);
    let chosen = Object.hasOwn(profiles, this.preferredProfile) ? this.preferredProfile : (names[0] ?? '');
    const draftOf = name => name ? structuredClone(profiles[name]) : [];
    let fields = draftOf(chosen);
    this.setTitle('Manage profiles');
    const head = body.createDiv('pb-edit-row');
    const profile = head.createEl('select', {cls:'dropdown',attr:{'aria-label':'Profile'}});
    profile.createEl('option',{text:'New profile',value:''});
    for (const name of names) profile.createEl('option',{text:name,value:name});
    profile.value = chosen;
    const nameInput = fieldInput(head, 'Profile name', chosen, ()=>{});
    body.createEl('p', {text:'Save updates the profile in every view that uses it. Enter a new name to save a copy.', cls:'pb-help'});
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
    const save = async () => {
      try {
        if(source!==plugin.settings) throw Error('Settings changed. Reopen this dialog.');
        const name = nameInput.value === chosen ? chosen : nameInput.value.trim();
        if (!name) throw Error('Enter a profile name.');
        if (!fields.length) throw Error('Add a parameter before saving.');
        if (name !== chosen && Object.hasOwn(profiles, name)) throw Error('Choose a different profile name.');
        await plugin.saveSettings({...source, profiles:{...profiles, [name]:fields}});
        this.close();
        this.onSave();
      } catch(e){error.setText(e.message)}
    };
    new Setting(body).addButton(b=>b.setButtonText('Cancel').onClick(()=>this.close()))
      .addButton(b=>b.setCta().setButtonText('Save').onClick(save));
  }
}

class Preferences extends PluginSettingTab {
  display() {
    const el=this.containerEl;
    el.empty();
    el.createEl('p',{text:'Open a Bases table, then run “Configure table parameters” from the command palette. Profiles can be shared across tables.'});
    const source=this.plugin.settings;
    const savedJson=JSON.stringify(source.profiles,null,2);
    new Setting(el).setName('Profiles').addButton(b=>b.setButtonText('Manage profiles').onClick(() => {
      new Profiles(this.plugin, '', [], () => {
        if (editor.value === savedJson) this.display();
      }).open();
    }));
    el.createEl('h3',{text:'Advanced profile editor'});
    el.createEl('p',{text:'Advanced JSON editor. Changes apply only after validation. Saving resets temporary selections.',cls:'pb-help'});
    const editor=el.createEl('textarea',{cls:'pb-config',attr:{'aria-label':'Profiles JSON',spellcheck:'false'}});
    editor.value=savedJson;
    const error=el.createEl('p',{cls:'pb-error',attr:{role:'alert'}});
    new Setting(el).addButton(b=>b.setButtonText('Revert').onClick(()=>this.display()))
      .addButton(b=>b.setCta().setButtonText('Save').onClick(async()=>{
        try{
          if(source!==this.plugin.settings) throw Error('Settings changed. Revert to load the latest version.');
          await this.plugin.saveSettings({...source, profiles:JSON.parse(editor.value)});
          this.display();new Notice('Saved profiles');
        }catch(e){error.setText(e.message)}
      }));
  }
  constructor(app,plugin){super(app,plugin);this.plugin=plugin}
}
module.exports={ Configure, Preferences };
