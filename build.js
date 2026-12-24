// Bundle local CommonJS modules without downloading a build toolchain.
const fs = require('node:fs');
function bundle() {
  const dir = require('node:path').join(__dirname, 'src');
  const files = fs.readdirSync(dir).filter(x => x.endsWith('.js')).sort();
  const factories = files.map(file => {
    const source = fs.readFileSync(dir + '/' + file, 'utf8');
    return JSON.stringify('./' + file.slice(0, -3)) + ': function(module, require) {\n' + source + '\n}';
  });
  return `// Generated from src/ with node build.js
'use strict';
const modules = {
${factories.join(',\n')}
};
const cache = new Map();
function load(id) {
  if (id === 'obsidian') return require('obsidian');
  if (!Object.hasOwn(modules, id)) throw Error('Unknown module ' + id);
  if (!cache.has(id)) {
    const local = {exports:{}};
    cache.set(id, local);
    modules[id](local, load);
  }
  return cache.get(id).exports;
}
module.exports = load('./main');
`;
}
module.exports = { bundle };
if (require.main === module) fs.writeFileSync(__dirname + '/main.js', bundle());
