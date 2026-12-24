'use strict';

const { KEY } = require('./config');
const { defaults, options, matches } = require('./engine');

// The only module that touches private Bases methods. Never patch a prototype:
// two panes displaying the same .base may have completely different filters.
function attach(c, lookup, mount, report) {
  const menu = c?.resultsMenu;
  if (typeof c?.applySearchQuery !== 'function' ||
      typeof c.notifyView !== 'function' || typeof menu?.updateQuery !== 'function' ||
      !c.viewContainerEl?.ownerDocument) throw Error('Unsupported Bases controller');

  const states = new Map();
  const nativeSearch = c.applySearchQuery;
  const nativeCount = menu.updateQuery;
  const ownSearch = Object.hasOwn(c, 'applySearchQuery');
  const ownCount = Object.hasOwn(menu, 'updateQuery');
  let active = true;
  let panel, host, key, total;
  function clear() {
    key = undefined;
    total = undefined;
    try { panel?.destroy(); } finally {
      host?.remove();
      panel = host = undefined;
    }
  }
  function detach() {
    active = false;
    if (c.applySearchQuery === search) {
      if (ownSearch) c.applySearchQuery = nativeSearch;
      else delete c.applySearchQuery;
    }
    if (menu.updateQuery === count) {
      if (ownCount) menu.updateQuery = nativeCount;
      else delete menu.updateQuery;
    }
    states.clear();
    clear();
  }
  function filter(rows) {
    total = undefined;
    const path = c.query?.file?.path;
    const config = c.getViewConfig?.();
    const fields = path && c.view?.type === 'table' && lookup(path, c.viewName, config);
    if (!fields?.length) {
      if (host) clear();
      return rows;
    }
    if (!Array.isArray(rows)) throw Error('Unexpected Bases query result');
    const id = JSON.stringify([path, c.viewName, config?.get?.(KEY), config?.get?.('namespace'), config?.get?.('categoryFormula')]);
    if (key !== id || host?.parentNode !== c.viewContainerEl.parentNode) {
      clear();
      key = id;
      if (!states.has(id)) states.set(id, defaults(fields));
      host = c.viewContainerEl.ownerDocument.createElement('div');
      host.className = 'pb-host';
      c.viewContainerEl.before(host);
      panel = mount(host, fields, states.get(id), next => {
        if (!active || key !== id) return;
        states.set(id, next);
        c.notifyView();
      });
    }
    // Choices include the full native query, even when search is nonempty.
    panel.update(options(rows, fields));
    const visible = rows.filter(row => matches(row, fields, states.get(id)));
    total = visible.length;
    return visible;
  }
  function search(rows, ...rest) {
    if (active) {
      try { rows = filter(rows); }
      catch (error) { detach(); report(error); }
    }
    return nativeSearch.call(this, rows, ...rest);
  }
  function count(view, config, size, ...rest) {
    // Native toolbar counts the rows BEFORE free-text search. Keep this
    // distinction, while accounting for the added parameters.
    return nativeCount.call(this, view, config, active ? total ?? size : size, ...rest);
  }
  try {
    c.applySearchQuery = search;
    menu.updateQuery = count;
    if (c.query && c.view) c.notifyView();
  } catch (error) {
    detach();
    throw error;
  }
  return () => {
    if (!active) return;
    detach();
    if (c._loaded !== false && c.query && c.view) c.notifyView();
  };
}

module.exports = { attach };
