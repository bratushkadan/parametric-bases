const test = require('node:test');
const assert = require('node:assert/strict');
const { initialSettings, profileName, resolve, installOption } = require('../src/config');
const { migrate, insertProfile } = require('../src/migration');
const { validate } = require('../src/engine');
const binding = { path: 'Folder/A.base', view: 'Tasks', profile: 'Tasks' };
const settings = () => ({ ...initialSettings(), bindings: [binding] });
const config = value => ({ get: key => key === 'parameterProfile' ? value : undefined });

test('profile travels with view, unknown profile never falls through to a different one', () => {
  const s = settings();
  assert.equal(profileName(s,binding.path,'Tasks',config('Unknown')), 'Unknown');
  assert.equal(resolve(s,binding.path,'Tasks',config('Unknown')), undefined);
  assert.equal(resolve(s,'Other.base','Renamed',config('Tasks')),s.profiles.Tasks);
  assert.equal(resolve(s,binding.path,'Tasks',config('')), undefined);
  assert.equal(resolve(s,binding.path,'Tasks',config(undefined)),s.profiles.Tasks);
  assert.ok(!Object.hasOwn(validate(initialSettings()), 'bindings'));
});

test('native options keep existing controls, reflect current profiles and restore on unload', () => {
  const s = settings();
  const original = ()=>[{key:'size'}];
  const table = { options: original };
  const dispose = installOption(table,()=>s.profiles);
  const items=table.options(config('Missing'));
  assert.equal(items[0].key,'size');
  assert.equal(items[1].key,'parameterProfile');
  assert.equal(items[1].options[''],'None');
  assert.match(items[1].options.Missing,/unavailable/i);
  s.profiles.More=[];
  assert.equal(table.options(config(null))[1].options.More,'More');
  dispose();assert.equal(table.options,original);
  const off=installOption(table,()=>s.profiles);
  const next=table.options;
  const wrapper=table.options=(cfg)=>next(cfg);
  off();assert.equal(table.options,wrapper);
  assert.equal(table.options(config(null)).length,1);
});

const yaml = '# note\r\nviews:\r\n  - type: table\r\n    name: Tasks\r\n  - type: table\r\n    name: Other\r\n';
const parse = str => ({views: str.split(/^  - type: /m).slice(1).map(block=>{
  const result={type:block.split(/\r?\n/)[0],name:/name: (\w+)/.exec(block)[1]};
  const match=/parameterProfile: (.*)/.exec(block);
  if(match) result.parameterProfile=JSON.parse(match[1]);
  return result;
})});
test('migration preserves comments, line endings and unrelated views; idempotent',()=>{
  const edited=insertProfile(yaml,binding,parse);
  assert.equal(edited,yaml.replace('    name: Tasks','    parameterProfile: "Tasks"\r\n    name: Tasks'));
  assert.equal(insertProfile(edited,binding,parse),edited);
  assert.equal(insertProfile(edited.replace('"Tasks"','"Other"'),binding,parse),edited.replace('"Tasks"','"Other"'));
  assert.throws(()=>insertProfile(yaml.replace('name: Tasks','name: Gone'),binding,parse));
  assert.throws(()=>insertProfile(yaml.replace('name: Other','name: Tasks'),binding,parse));
  assert.throws(()=>insertProfile(yaml.replace('type: table','type: cards'),binding,parse));
});
test('retire only verified bindings, retry missing files without overwriting',async()=>{
  const s=settings();s.bindings.push({...binding,path:'Missing.base'});
  let raw=yaml;
  const vault={getFileByPath:p=>p===binding.path?{path:p}:null,read:async()=>raw,process:async(f,fn)=>{raw=fn(raw)}};
  const next=await migrate(vault,s,parse);
  assert.deepEqual(next.bindings,[s.bindings[1]]);assert.equal(s.bindings.length,2);
  assert.equal(next.profiles,s.profiles);assert.match(raw,/parameterProfile/);
  const retry=await migrate(vault,next,parse);assert.deepEqual(next,retry);
  vault.getFileByPath=p=>({path:p});
  assert.equal((await migrate(vault,retry,parse)).bindings,undefined);
  raw=yaml;vault.process=async()=>{};
  assert.equal((await migrate(vault,s,parse)).bindings.length,2);
});
test('a malformed or pending declaration cannot silently suppress a legacy link', () => {
  const s=settings();
  const table={options:()=>[]};
  const dispose=installOption(table,()=>s.profiles,()=>s.bindings);
  for(const value of [undefined,null,42,false]){
    const cfg={...config(value),name:binding.view,query:{file:{path:binding.path}}};
    assert.equal(profileName(s,binding.path,binding.view,cfg),'Tasks');
    assert.equal(table.options(cfg).length,0);
    assert.equal(table.options({...cfg,name:'Clean'}).length,1);
  }
  dispose();
});
test('migration refuses to change unrelated settings, and aborts concurrent edits',async()=>{
  const noisy=s=>({...parse(s),formula:s.includes('parameterProfile')?'changed':'original'});
  assert.throws(()=>insertProfile(yaml,binding,noisy),/Additional YAML/);
  const vault={getFileByPath:()=>({}),read:async()=>yaml,process:async(f,fn)=>fn(yaml+'# edited')};
  assert.deepEqual((await migrate(vault,settings(),parse)).bindings,[binding]);
});
