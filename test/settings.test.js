const assert = require('node:assert/strict');
const test = require('node:test');
const { initialSettings, resolve } = require('../src/config');
const { validate } = require('../src/engine');
test('unbound by default, same profile can serve independent bases', () => {
  const s = validate({...initialSettings(),bindings:[]});
  assert.equal(resolve(s, 'Test.base', 'Tasks'), undefined);
  for (const path of ['Test.base','Another.base']) s.bindings.push({path, view:'Tasks', profile:'Tasks'});
  for (const {path} of s.bindings) assert.equal(resolve(validate(s),path,'Tasks'),s.profiles.Tasks);
  assert.equal(resolve(s, 'Test.base','Pages'),undefined);
  assert.equal(initialSettings().bindings,undefined);
});
test('reject invalid edits before writing',()=>{
  const { Tasks } = initialSettings().profiles;
  assert.throws(()=>validate({profiles:{ Other:[{...Tasks[2], max:-2}] },bindings:[]}));
  assert.throws(()=>validate({profiles:{},bindings:[{path:'Test.base',view:'V',profile:'missing'}]}));
});
