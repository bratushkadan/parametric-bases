const assert = require('node:assert/strict');
const test = require('node:test');
const { buildTasks, normalize, applyTemplate } = require('../src/templates');
const { initialSettings, resolve } = require('../src/config');
const helpers = new Set(['TaskName','TaskPriority','TaskDuration','Name']);
const config = data => ({get:key=>data[key]});
test('namespace accepts nested and Unicode tags but no query or YAML injection',()=>{
  assert.equal(normalize(' #work/team '),'work/team');
  assert.equal(normalize('дом/покупки'),'дом/покупки');
  for(const name of ['', ' ', '#task', 'two words','admin//work','1','../x','x/','x"','a\nb','*']) {
    assert.throws(()=>normalize(name),Error);
  }
});
test('one namespace builds an editable tasks table and a local category selector',()=>{
  const existing={filters:{and:['file.hasTag("work/team")']},views:[{type:'table',name:'Pages'}]};
  const prev=structuredClone(existing);
  const {doc,view}=buildTasks(existing,'work/team',helpers);
  assert.deepEqual(existing,prev);
  assert.equal(view.name,'Tasks');
  assert.deepEqual(view.order,['formula.TaskName','task/priority','status','formula.Duration','due','completed','work/team/category']);
  assert.equal(view.groupBy.property,'work/team/category');
  assert.equal(view.columnSize['note.work/team/category'],169);
  assert.equal(doc.properties['note.work/team/category'].displayName,'Category');
  assert.equal(doc.formulas.Duration,'TaskDuration()');
  assert.ok(JSON.stringify(view.filters).includes('work/team/category'));
  assert.ok(view.filters.and.includes('file.hasProperty("completed")'));
  assert.ok(view.filters.and.includes('this.hideCompleted != true || (status != "done" && completed == null)'));
  assert.deepEqual(doc.filters,prev.filters);
  assert.ok(!view.filters.and.includes('file.hasTag("work/team")'));
  const settings=initialSettings();
  assert.equal(resolve(settings,'a.base','Tasks',config(view))[0].property,'note.work/team/category');
  assert.equal(settings.profiles.Tasks[0].property,'note.task/category');
  assert.deepEqual(buildTasks(doc,'work/team',helpers).existing,'Tasks');
});
test('profile mapping also handles an inherited legacy view without namespace',()=>{
  const settings=initialSettings();
  const base={parameterProfile:'Tasks'};
  assert.equal(resolve(settings,'a.base','Tasks',config(base))[0].property,'note.task/category');
  settings.profiles.Tasks.push({id:'extra',type:'text',property:'note.{{namespace}}/extra'});
  const scoped=resolve(settings,'a.base','Other',config({...base,namespace:'finance'}));
  assert.equal(scoped.at(-1).property,'note.finance/extra');
  assert.equal(scoped[0].property,'note.finance/category');
});
test('preserves local overrides, existing Tasks and global properties on conflicts',()=>{
  const original={views:[{name:'Tasks',type:'table'}],formulas:{Name:'TaskName()',Duration:'1',Rank:'2'},properties:{'note.status':{displayName:'Workflow'}}};
  const {doc,view}=buildTasks(original,'health',helpers);
  assert.notEqual(view.name,'Tasks');assert.equal(doc.formulas.Name,'TaskName()');
  assert.equal(doc.formulas.Duration,'1');assert.equal(doc.formulas.Rank,'2');
  assert.equal(doc.properties['note.status'].displayName,'Workflow');
  assert.ok(view.filters.and.includes('file.hasTag("health")'));
  assert.ok(view.filters.and.includes('file.hasTag("task")'));
  assert.ok(doc.formulas[view.order[3].slice(8)]==='TaskDuration()');
  assert.ok(!JSON.stringify(view.filters).includes('formula.Rank >='));
});
test('overview supports arbitrary namespaces and skips category when creating notes',()=>{
  const {view,doc}=buildTasks({views:[]},'*',new Set());
  const cat=view.order.at(-1);
  assert.equal(view.name,'All Tasks');assert.ok(cat.startsWith('formula.'));
  assert.equal(resolve(initialSettings(),'b.base',view.name,config(view))[0].property,cat);
  assert.equal(view.groupBy.property,cat);
  assert.match(Object.values(doc.formulas).join(' '),/endsWith\("\/category"\)/);
  assert.doesNotMatch(JSON.stringify(doc),/TaskName\(\)|TaskPriority\(\)|TaskDuration\(\)|\*\/category/);
  assert.ok(!view.filters.and.includes('file.hasTag("*")'));
});
test('a tag in an optional branch does not replace the required namespace',()=>{
  const {view}=buildTasks({filters:{or:['file.hasTag("home")','file.hasTag("other")']}},'home');
  assert.ok(view.filters.and.includes('file.hasTag("home")'));
});
test('unknown YAML layouts and parse errors cannot replace a base',()=>{
  assert.throws(()=>applyTemplate('views: [{type: table}]','home',helpers,()=>({views:[{type:'table'}]}),x=>JSON.stringify(x)),/block YAML|indentation/);
  assert.throws(()=>applyTemplate('!','home',helpers,()=>{throw Error('syntax')},JSON.stringify),/syntax/);
});
test('a configured template is idempotent and keeps unrelated declarations untouched',()=>{
  const text='views:\n  - name: Older\n    type: table\n';
  const base={formulas:{Rank:'TaskPriority()'},views:[{type:'table',name:'Older',viewTemplate:'Tasks',namespace:'home'}]};
  const result=applyTemplate(text,'home',helpers,()=>base,()=>assert.fail('unnecessary YAML write'));
  assert.deepEqual(result,{name:'Older',created:false,text});
});
test('old and namespaced profiles do not share their target fields',()=>{
  const s=initialSettings();
  const cfg=ns=>config({parameterProfile:'Tasks',namespace:ns,viewTemplate:'Tasks'});
  const selected=ns=>resolve(s,'Example.base','Tasks',cfg(ns))[0].property;
  assert.equal(selected('work/team'),'note.work/team/category');
  assert.equal(selected('home'),'note.home/category');
  assert.equal(selected(undefined),'note.task/category');
});
