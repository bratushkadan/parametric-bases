'use strict';

function initialSettings() {
  return {
    profiles: {
      Tasks: [
        { id:'category', label:'Category', type:'select', property:'note.task/category' },
        { id:'status', label:'Status', type:'select', property:'note.status' },
        { id:'priority', label:'Min priority', type:'min', property:'note.task/priority',
          min:-1, max:10, step:1, default:0 },
        { id:'hide', label:'Hide completed', type:'hideCompleted', property:'note.status',
          doneValue:'done', dateProperty:'note.completed' }
      ]
    }
  };
}

const KEY = 'parameterProfile';

function profileName(settings, path, view, config) {
  const name = config?.get?.(KEY);
  if (typeof name === 'string') return name;
  return settings.bindings?.find(b => b.path === path && b.view === view)?.profile || '';
}

function resolve(settings, path, view, config) {
  const name = profileName(settings, path, view, config);
  if (!Object.hasOwn(settings.profiles, name)) return undefined;
  const fields = settings.profiles[name];
  const ns = config?.get?.('namespace');
  if (typeof ns !== 'string' || !ns) return fields;
  const category = ns === '*' ? config.get('categoryFormula') : 'note.'+ns+'/category';
  const expand = key => {
    if (key === 'note.task/category' || key === 'note.{{namespace}}/category') return category || key;
    return ns === '*' ? key : key.replaceAll('{{namespace}}',ns);
  };
  return fields.map(field => ({
    ...field, property:expand(field.property),
    ...(field.dateProperty ? {dateProperty:expand(field.dateProperty)} : {})
  }));
}

// Obsidian 1.16 uses this registration for both new and existing table views.
// Let the host build its own selector and persist it via BasesViewConfig.set.
function installOption(table, getProfiles, pending = () => []) {
  if (typeof table?.options !== 'function') throw Error('Native table options unavailable. Use Configure table parameters.');
  const original = table.options;
  let active = true;
  function options(config, ...args) {
    const existing = original.call(this, config, ...args);
    if (!active || !Array.isArray(existing) || existing.some(item => item.key === KEY)) return existing;
    // A native None removes the key, which would re-activate a pending link.
    // The command can explicitly opt out until this exceptional case is resolved.
    if (pending()?.some(b => b.path === config?.query?.file?.path && b.view === config?.name)) return existing;
    const choices = Object.create(null);
    choices[''] = 'None';
    for (const name of Object.keys(getProfiles())) choices[name] = name;
    const selected = config?.get?.(KEY);
    if (typeof selected === 'string' && selected && !Object.hasOwn(choices, selected)) {
      choices[selected] = selected + ' (unavailable)';
    }
    return [...existing, {displayName:'Parameter profile', type:'dropdown', key:KEY, options:choices, default:''}];
  }
  table.options = options;
  return () => {
    active = false;
    if (table.options === options) table.options = original;
  };
}

module.exports = { initialSettings, profileName, resolve, installOption, KEY };
