const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const { initialSettings } = require('../src/config');
const mock = {
  Plugin: class {register(fn){this.cleanup=fn}},
  PluginSettingTab:class {}, Modal:class {}, Notice:class {}, Setting:class {}
};
const load = Module._load;
let Plugin;
try {
  Module._load = function (id,...args) {
    return id==='obsidian' ? mock : load.call(this,id,...args);
  };
  Plugin = require('../src/main');
} finally { Module._load = load }
test('disable while awaiting settings prevents attaching after unload',async()=>{
  const p=new Plugin();
  let resolve;
  p.loadData=()=>new Promise(r=>resolve=r);
  const started=p.onload();
  assert.equal(typeof p.cleanup,'function');
  p.cleanup();
  resolve(null);
  await started;
  assert.equal(p.sessions.size,0);
});
test('editing the draft during save cannot change validated values',async()=>{
  const p=new Plugin();let resolve;
  p.saveData=()=>new Promise(r=>resolve=r);
  p.releaseAll=()=>{};p.reconcile=()=>{};
  const next=initialSettings();
  const writing=p.saveSettings(next);
  next.profiles.Tasks[0].id='changed';
  resolve();
  await writing;
  assert.equal(p.settings.profiles.Tasks[0].id,'category');
});
test('settings cannot be saved from launch until pending migration finishes',async()=>{
  const p=new Plugin();
  let ready;
  p.loadData=async()=>({...initialSettings(),bindings:[]});
  p.app={workspace:{onLayoutReady:cb=>ready=cb,on(){}},vault:{on(){}}};
  p.addSettingTab=p.addCommand=p.registerEvent=()=>{};
  p.saveData=async()=>{};
  await p.onload();
  try{
    await assert.rejects(p.saveSettings(initialSettings()),/finish loading/);
    await ready();
    assert.equal(p.settings.bindings,undefined);
    assert.equal(p.migrating,false);
  }finally{p.cleanup()}
});
test('apply changes only the view declaration and never writes shared settings',async()=>{
  const p=new Plugin();p.settings=initialSettings();
  const cfg={type:'table',name:'Tasks',get:()=>undefined,set:(k,v)=>{cfg.pair=[k,v]}};
  const view={file:{path:'Sample.base'},controller:{getViewConfig:()=>cfg}};
  p.setProfile(view,'Tasks');
  assert.deepEqual(cfg.pair,['parameterProfile','Tasks']);
  cfg.get=()=> 'Tasks';
  p.setProfile(view,'');assert.deepEqual(cfg.pair,['parameterProfile',null]);
  assert.throws(()=>p.setProfile(view,'Bad'),/Unknown profile/);
  assert.deepEqual(p.settings,initialSettings());
});
test('Apply waits for native persistence and skips unchanged selections',async()=>{
  const p=new Plugin();p.settings=initialSettings();
  let value, writes=0, finish;
  const config={type:'table',name:'A',get:()=>value,set:(k,v)=>{value=v}};
  const view={file:{path:'Sample.base'},controller:{getViewConfig:()=>config},save(){
    writes++;
    return new Promise(resolve=>finish=resolve);
  }};
  let applied=false;
  const action=Promise.resolve(p.setProfile(view,'Tasks')).then(()=>{applied=true});
  await Promise.resolve();
  assert.equal(writes,1);
  assert.equal(applied,false);
  finish();
  await action;
  await p.setProfile(view,'Tasks');
  assert.equal(writes,1);
});
