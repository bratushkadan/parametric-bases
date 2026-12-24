const assert = require('node:assert/strict');
const test = require('node:test');
const { bundle } = require('../build');
const vm = require('node:vm');
const manifest = require('../manifest.json');

test('manifest permits mobile and the bundled plugin loads without desktop APIs', () => {
  assert.equal(manifest.isDesktopOnly, false);
  const api = { Plugin: class {}, PluginSettingTab: class {}, Modal: class {}, Platform: { isMobile: true } };
  const host = { module: { exports: {} }, require(name) {
    assert.equal(name, 'obsidian');
    return api;
  } };
  vm.runInNewContext(bundle(), host);
  assert.equal(typeof host.module.exports.prototype.onload, 'function');
});
