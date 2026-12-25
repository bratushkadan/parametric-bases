const test = require('node:test');
const assert = require('node:assert/strict');
const { attach } = require('../src/adapter');
const { EventEmitter } = require('node:events');

const fields = [{ id:'cat', type:'select', property:'note.topic', label:'Category' }];
function fixture() {
  const events=new EventEmitter();
  const ui={mounted:0};
  const items = ['A','B','B'].map((topic,i)=>({i,getValue:()=>topic}));
  const c={
    events, viewName:'Tasks', view:{type:'table'}, query:{file:{path:'X.base'}},
    viewContainerEl:{before() {},ownerDocument:{createElement(){return {remove(){}}}}},
    applySearchQuery(rows){return rows.filter(r=>!this.search || r.i===1)},
    resultsMenu:{updateQuery(_,__,count){ui.count=count}},
    notifyView(){
      ui.visible=this.applySearchQuery(items,[]);
      this.resultsMenu.updateQuery(null,null,items.length);
    }
  };
  const lookup=(path,name)=>path==='X.base' && name==='Tasks'?fields:null;
  const mount=(host,f,s,cb)=>{ui.mounted++;ui.change=cb;return {update(o){ui.options=o},destroy(){ui.mounted--}}};
  return {c,ui,lookup,mount,items};
}
test('search, counts, view switching, isolation and restoring native methods',()=>{
  const a=fixture(), b=fixture(), orig=a.c.applySearchQuery;
  const off=attach(a.c,a.lookup,a.mount,assert.fail);
  const close=attach(b.c,b.lookup,b.mount,assert.fail);
  a.ui.change({cat:'B'});
  assert.equal(a.ui.count,2);assert.equal(b.ui.count,3);
  assert.deepEqual(a.ui.options.cat,['A','B']);
  a.c.search=true;a.c.notifyView();assert.equal(a.ui.count,2);assert.equal(a.ui.visible.length,1);
  a.c.viewName='Pages';a.c.notifyView();assert.equal(a.ui.count,3);assert.equal(a.ui.mounted,0);
  a.c.viewName='Tasks';a.c.notifyView();assert.equal(a.ui.mounted,1);assert.equal(a.ui.count,2);
  a.c.search=false;off();close();assert.equal(a.ui.count,3);assert.equal(a.ui.mounted,0);
  assert.equal(a.c.applySearchQuery,orig);assert.equal(a.items.length,3);
});
test('incompatible controller and third-party wrappers',()=>{
  assert.throws(()=>attach({},()=>null,()=>{},assert.fail));
  const {c,ui,mount,lookup}=fixture();
  const off=attach(c,lookup,mount,assert.fail);
  const wrapped=c.applySearchQuery;
  const third=c.applySearchQuery=function(...args){return wrapped.apply(this,args)};
  off();assert.equal(c.applySearchQuery,third);assert.equal(ui.count,3);
});
test('failed panel falls back to native rows and reports once',()=>{
  const {c,ui,lookup}=fixture();let errors=0;
  const off=attach(c,lookup,()=>{throw Error('test')},()=>errors++);
  c.notifyView();assert.equal(ui.visible.length,3);assert.equal(errors,1);off();
});
test('a replaced native table host is remounted without losing state',()=>{
  const {c,ui,lookup,mount}=fixture();
  const container=c.viewContainerEl;
  container.parentNode={};
  container.before=function(el){el.parentNode=this.parentNode;this.host=el};
  const dispose=attach(c,lookup,mount,assert.fail);
  ui.change({cat:'A'});
  const first=container.host;
  first.parentNode=null;
  c.notifyView();
  assert.notEqual(container.host,first);
  assert.equal(ui.count,1);assert.equal(ui.mounted,1);
  dispose();
});
test('changing the profile in a Table view refreshes the panel without opening another tab',()=>{
  const {c,ui,items,mount}=fixture();
  const profiles={Tasks:fields,Other:[{id:'q',label:'Text',property:'note.topic',type:'text'}]};
  let choice='Tasks';
  c.getViewConfig=()=>({get:()=>choice});
  const off=attach(c,(path,name,config)=>profiles[config?.get('parameterProfile')],mount,assert.fail);
  assert.equal(ui.mounted,1);
  ui.change({cat:'A'});assert.equal(ui.count,1);
  choice='Other';c.notifyView();assert.equal(ui.count,items.length);
  ui.change({q:'B'});assert.equal(ui.count,2);
  choice='';c.notifyView();assert.equal(ui.count,items.length);assert.equal(ui.mounted,0);
  off();
});
test('a newly selected view config is watched before its profile changes',()=>{
  const {c,ui,mount,items}=fixture();
  const profiles={Tasks:fields};
  const protoSet=function(key,value){this.value=value};
  const make=value=>Object.assign(Object.create({set:protoSet,get(){return this.value}}),{value});
  let config=make('');
  c.getViewConfig=()=>config;
  const off=attach(c,(path,name,view)=>profiles[view?.get('parameterProfile')],mount,assert.fail);
  assert.equal(ui.mounted,0);
  const next=make('');
  config=next;
  c.notifyView();
  next.set('parameterProfile','Tasks');
  assert.equal(ui.mounted,1);assert.deepEqual(ui.options.cat,['A','B']);
  next.set('parameterProfile','');
  assert.equal(ui.mounted,0);assert.equal(ui.count,items.length);
  off();
  assert.equal(next.set,protoSet);
});
test('native parameter profile changes refresh the panel and restore the config setter',()=>{
  const {c,ui,mount,items}=fixture();
  const profiles={Tasks:fields};
  const protoSet=function(key,value){this.value=value};
  const config=Object.assign(Object.create({set:protoSet,get(){return this.value}}),{value:''});
  const getViewConfig=()=>config;
  c.getViewConfig=getViewConfig;
  const off=attach(c,(path,name,view)=>profiles[view?.get('parameterProfile')],mount,assert.fail);
  assert.equal(ui.mounted,0);
  config.set('parameterProfile','Tasks');
  assert.equal(ui.mounted,1);assert.deepEqual(ui.options.cat,['A','B']);
  config.set('parameterProfile','');
  assert.equal(ui.mounted,0);assert.equal(ui.count,items.length);
  off();
  assert.equal(config.set,protoSet);assert.equal(c.getViewConfig,getViewConfig);
});
test('detach restores an own config setter',()=>{
  const {c,ui,mount}=fixture();
  const profiles={Tasks:fields};
  const ownSet=function(key,value){this.value=value};
  const config={value:'',get(){return this.value},set:ownSet};
  const getViewConfig=()=>config;
  c.getViewConfig=getViewConfig;
  const off=attach(c,(path,name,view)=>profiles[view?.get('parameterProfile')],mount,assert.fail);
  config.set('parameterProfile','Tasks');
  assert.equal(ui.mounted,1);
  off();
  assert.equal(config.set,ownSet);assert.ok(Object.hasOwn(config,'set'));
  assert.equal(c.getViewConfig,getViewConfig);
});
