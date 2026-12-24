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
