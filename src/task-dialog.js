'use strict';

const { Modal, Setting, parseYaml, stringifyYaml, Notice } = require('obsidian');
const { applyTemplate, normalize } = require('./templates');

async function createTasksView(plugin, view, file, input) {
  const {vault, plugins} = plugin.app;
  function check() {
    if (plugin.stopped || plugin.migrating || view.file !== file || view.leaf?.view !== view ||
        vault.getFileByPath(file.path) !== file) throw Error('Reopen the base and try again.');
    if (!plugin.settings.profiles.Tasks?.length) throw Error('Create a Tasks profile in Manage profiles first.');
  }
  check();
  const helperSettings=plugins?.plugins?.['formula-forge']?.getSettings?.();
  const helpers=new Set((helperSettings?.customFunctions || []).filter(f=>f.scope==='Global').map(f=>f.name));
  const raw=await vault.read(file);
  check();
  const result=applyTemplate(raw,input,helpers,parseYaml,stringifyYaml);
  if (result.created) {
    // Refuse to race a pending native edit. The command should only append
    // the requested view, never save or overwrite another editor's changes.
    const C=view.controller.query?.constructor;
    if (typeof C?.fromString==='function') {
      const proposed=C.fromString(result.text);
      if (proposed instanceof Error) throw proposed;
      const cfg=proposed.getViewConfig(result.name);
      if (!cfg || cfg.filters?.hasError?.()) throw Error('Bases could not parse the new view.');
    }
    await vault.process(file, current=>{
      check();
      if (current !== raw || (typeof view.lastData === 'string' && view.lastData !== raw)) {
        throw Error('The base has pending edits. Wait for it to save, then try again.');
      }
      return result.text;
    });
  }
  // An external vault update is delivered asynchronously on mobile.
  for (let i=0;i<24;i++) {
    if (view.file!==file || plugin.stopped) break;
    if (view.controller.query?.views?.some(v=>v.name===result.name)) {
      view.controller.selectView(result.name);
      return result;
    }
    await new Promise(resolve=>setTimeout(resolve,70));
  }
  return {...result, needsReopen:true};
}

class TasksDialog extends Modal {
  constructor(plugin, view) {
    super(plugin.app);
    this.plugin=plugin;
    this.view=view;
    this.file=view.file;
  }
  onOpen() {
    const {contentEl:body}=this;
    this.setTitle('Create Tasks view');
    body.createEl('p',{cls:'pb-help',text:'Add a table to '+this.file.path+'. Existing base filters still apply.'});
    const ns=new Setting(body).setName('Namespace').setDesc('A tag such as health or work/team.');
    const input=ns.controlEl.createEl('input',{type:'text',placeholder:'work/team',attr:{'aria-label':'Namespace',autocapitalize:'none',spellcheck:'false'}});
    input.className='pb-namespace';
    const preview=body.createEl('p',{cls:'pb-help'});
    const error=body.createEl('p',{cls:'pb-error',attr:{role:'alert'}});
    let all=false, busy=false;
    const refresh=()=>{
      error.empty();
      input.disabled=all;
      if(all) preview.setText('All tasks in this base. Category is calculated and read-only.');
      else {
        const scope=input.value.trim().replace(/^#/,'') || 'work/team';
        preview.setText('Tags: #task, #'+scope+' · Category: '+scope+'/category');
      }
    };
    new Setting(body).setName('All namespaces').addToggle(t=>t.onChange(v=>{all=v;refresh()}));
    const create=async()=>{
      if(busy)return;
      busy=true;
      try{
        const result=await createTasksView(this.plugin,this.view,this.file,all?'*':normalize(input.value));
        this.close();
        if(result.needsReopen) new Notice('Open '+result.name+' in the view menu.');
        else if(!result.created)new Notice('Opened existing view: '+result.name);
      }catch(e){error.setText(e.message)}
      finally{busy=false}
    };
    new Setting(body)
      .addButton(b=>b.setButtonText('Cancel').onClick(()=>this.close()))
      .addButton(b=>b.setButtonText('Create').setCta().onClick(create));
    input.oninput=refresh;
    input.onkeydown=e=>{if(e.key==='Enter' && !e.isComposing){e.preventDefault();create()}};
    refresh();
    input.focus();
  }
}
module.exports={TasksDialog,createTasksView};
