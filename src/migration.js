'use strict';

const { KEY } = require('./config');

function target(doc, binding) {
  const views = doc?.views?.filter(view => view?.name === binding.view);
  if (views?.length !== 1 || views[0].type !== 'table') throw Error('Expected a unique table view.');
  return views[0];
}

// Keep original spelling, comments and line endings. Refuse ambiguous YAML
// instead of serializing an entire user file just to add a single property.
function insertProfile(text, binding, parse) {
  const original = parse(text);
  const view = target(original, binding);
  if (Object.hasOwn(view, KEY)) return text;
  const lines = text.split('\n');
  const start = lines.findIndex(line => /^views:\s*(#.*)?$/.test(line));
  if (start < 0) throw Error('Unsupported views format.');
  const entries = [];
  let indent;
  for (let i=start+1; i<lines.length; i++) {
    const line=lines[i];
    if (/^\s*(#.*)?$/.test(line)) continue;
    if (/^[^\s-]/.test(line)) break;
    const item=/^( *)- +[\w-]+:/.exec(line);
    if (!item) continue;
    indent ??= item[1];
    if (item[1] === indent) entries.push(i);
  }
  if (entries.length !== original.views.length) throw Error('Unrecognized view list.');
  const index = entries[original.views.indexOf(view)];
  const cr = lines[index].endsWith('\r') ? '\r' : '';
  lines.splice(index+1, 0, indent+'  '+KEY+': '+JSON.stringify(binding.profile)+cr);
  const edited = lines.join('\n');
  const after = parse(edited);
  const updated = target(after,binding);
  if (updated[KEY] !== binding.profile) throw Error('Profile not written.');
  delete updated[KEY];
  if (JSON.stringify(original) !== JSON.stringify(after)) throw Error('Additional YAML changes detected.');
  return edited;
}

async function migrate(vault, settings, parse, report = () => {}, stopped = () => false) {
  const pending = [];
  for (const binding of settings.bindings || []) {
    if (stopped()) return settings;
    try {
      const file = vault.getFileByPath(binding.path);
      if (!file) throw Error('File unavailable.');
      const current = await vault.read(file);
      const next = insertProfile(current, binding, parse);
      if (next !== current) {
        if (stopped()) return settings;
        await vault.process(file, raw => {
          if (raw !== current) throw Error('Concurrent edit.');
          return next;
        });
      }
      const saved = target(parse(await vault.read(file)),binding);
      if (typeof saved[KEY] !== 'string') throw Error('Could not verify the saved profile.');
    } catch (error) {
      pending.push(binding);
      report(binding, error);
    }
  }
  const result = {...settings};
  if (pending.length) result.bindings = pending;
  else delete result.bindings;
  return result;
}

module.exports = { insertProfile, migrate };
