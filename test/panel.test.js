const assert = require('node:assert/strict');
const test = require('node:test');
const { mount } = require('../src/panel');

class Element {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.events = new Map();
    this.attributes = new Map();
    this.value = '';
    this.checked = false;
    this.selected = false;
    if (tagName === 'output') this.htmlFor = { value: '' };
  }

  append(...children) {
    for (const child of children) {
      this.children.push(child);
      child.parent = this;
    }
  }

  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }

  remove() {
    this.parent.children = this.parent.children.filter((child) => child !== this);
  }

  addEventListener(name, callback) {
    this.events.set(name, callback);
  }

  removeEventListener(name, callback) {
    if (this.events.get(name) === callback) this.events.delete(name);
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  fire(name) {
    this.events.get(name)?.();
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }

  get selectedOptions() {
    return this.children.filter((child) => child.selected);
  }

  get valueAsNumber() {
    return this.value === '' ? NaN : Number(this.value);
  }
}

function createPanelState() {
  const fields = [
    { id: 'category', label: 'Category', type: 'select', property: 'category' },
    { id: 'tags', label: 'Tags', type: 'multi', property: 'tags' },
    { id: 'query', label: 'Query', type: 'text', property: 'title' },
    { id: 'priority', label: 'Min priority', type: 'min', property: 'priority', min: -1, max: 10, step: 1, default: 0 },
    { id: 'hide', label: 'Hide completed', type: 'hideCompleted', property: 'done' },
    { id: 'flag', label: 'Flagged', type: 'toggle', property: 'flagged', default: true },
    { id: 'due', label: 'Due', type: 'date', property: 'date' },
  ];
  const state = {
    category: 'archived',
    tags: Object.freeze(['home', 'missing']),
    query: 'hello',
    priority: 2,
    hide: true,
    flag: false,
    due: Object.freeze(['2026-03-01', '2026-03-31']),
  };
  Object.freeze(state);
  const document = { createElement: (tag) => new Element(tag, document) };
  const host = document.createElement('main');
  const changes = [];
  const mounted = mount(host, fields, state, (next) => changes.push(next));
  return { host, state, mounted, changes };
}

function find(element, predicate) {
  return element.children.flatMap((child) => [
    ...(predicate(child) ? [child] : []),
    ...find(child, predicate),
  ]);
}

test('updates option menus without losing selected values or focus', () => {
  const { host, mounted, changes } = createPanelState();
  const [category, tags] = find(host, (el) => el.tagName === 'select');
  category.focus();
  mounted.update({ category: ['work'], tags: ['home', 'work'] });

  assert.equal(host.children[0].className, 'pb-panel');
  assert.deepEqual(category.children.map((el) => el.value), ['', 'work', 'archived']);
  assert.equal(category.value, 'archived');
  assert.deepEqual(tags.selectedOptions.map((el) => el.value), ['home', 'missing']);
  assert.equal(host.ownerDocument.activeElement, category);
  assert.deepEqual(changes, []);
});

test('unavailable choices stay selected until cleared, changed or reset', () => {
  const { host, mounted, changes } = createPanelState();
  const [category, tags] = find(host, (el) => el.tagName === 'select');
  const [reset] = find(host, (el) => el.tagName === 'button');
  mounted.update({ category: ['work', 'archived'], tags: ['home', 'missing'] });
  assert.equal(category.children.at(-1).textContent, 'archived');

  mounted.update({ category: ['work'], tags: ['home'] });
  assert.equal(category.children.at(-1).textContent, 'archived (unavailable)');
  assert.equal(tags.children.at(-1).textContent, 'missing (unavailable)');
  assert.equal(category.value, 'archived');
  assert.deepEqual(tags.selectedOptions.map((option) => option.value), ['home', 'missing']);
  mounted.update({ category: ['work', 'archived'], tags: ['home', 'missing'] });
  assert.equal(category.children.at(-1).textContent, 'archived');
  assert.equal(tags.children.at(-1).textContent, 'missing');
  mounted.update({ category: ['work'], tags: ['home'] });
  assert.deepEqual(changes, []);

  category.value = '';
  category.fire('change');
  assert.deepEqual(category.children.map((option) => option.value), ['', 'work']);
  assert.equal(changes.at(-1).category, '');

  tags.children.at(-1).selected = false;
  tags.fire('change');
  assert.deepEqual(tags.children.map((option) => option.value), ['home']);
  assert.deepEqual(changes.at(-1).tags, ['home']);

  category.value = 'work';
  category.fire('change');
  mounted.update({});
  assert.equal(category.children.at(-1).textContent, 'work (unavailable)');
  assert.equal(tags.children.at(-1).textContent, 'home (unavailable)');
  reset.fire('click');
  assert.deepEqual(category.children.map((option) => option.value), ['']);
  assert.deepEqual(tags.children, []);
});

test('rejects reversed dates while keeping the last applied range', () => {
  const { host, state, mounted, changes } = createPanelState();
  const [from, to] = find(host, (el) => el.type === 'date');
  const [query] = find(host, (el) => el.type === 'text');
  const [reset] = find(host, (el) => el.tagName === 'button');
  const [message] = find(host, (el) => el.getAttribute('aria-live') === 'polite');

  assert.equal(from.max, state.due[1]);
  assert.equal(to.min, state.due[0]);
  assert.equal(from.getAttribute('aria-describedby'), message.id);
  assert.equal(to.getAttribute('aria-describedby'), message.id);

  to.value = '2026-02-28';
  to.fire('change');
  assert.deepEqual(changes, []);
  assert.equal(from.getAttribute('aria-invalid'), 'true');
  assert.equal(to.getAttribute('aria-invalid'), 'true');
  assert.match(message.textContent, /start date.*end date/i);

  query.value = 'unrelated edit';
  query.fire('input');
  mounted.update({});
  assert.deepEqual(changes.at(-1), { ...state, query: 'unrelated edit' });
  assert.equal(to.value, '2026-02-28');
  assert.match(message.textContent, /start date.*end date/i);

  from.value = '2026-02-28';
  from.fire('change');
  assert.deepEqual(changes.at(-1).due, ['2026-02-28', '2026-02-28']);
  assert.equal(message.textContent, '');
  assert.equal(from.getAttribute('aria-invalid'), null);
  assert.equal(to.getAttribute('aria-invalid'), null);

  from.value = '2026-03-01';
  from.fire('change');
  assert.equal(changes.length, 2);
  assert.match(message.textContent, /start date.*end date/i);
  reset.fire('click');
  assert.deepEqual(changes.at(-1).due, ['', '']);
  assert.deepEqual([from.value, to.value, from.max, to.min], ['', '', '', '']);
  assert.equal(message.textContent, '');
  assert.equal(from.getAttribute('aria-invalid'), null);
  assert.equal(to.getAttribute('aria-invalid'), null);
});

test('each control sends complete fresh state and Reset restores the profile', () => {
  const { host, state, mounted, changes } = createPanelState();
  mounted.update({ category: ['work'], tags: ['home', 'work'] });
  const [category, tags] = find(host, (el) => el.tagName === 'select');
  const [query, slider, hide, flag, from, to] = find(host, (el) => el.tagName === 'input');
  const [readout] = find(host, (el) => el.tagName === 'output');
  const [reset] = find(host, (el) => el.tagName === 'button');

  assert.equal(slider.min, '-1');
  assert.equal(slider.max, '10');
  assert.equal(slider.step, '1');
  assert.equal(readout.value, '2');
  const labels = find(host, (el) => el.tagName === 'label');
  for (const control of [category, tags, query, slider, hide, flag, from, to]) {
    assert.ok(control.id && labels.some((label) => label.htmlFor === control.id));
  }

  category.value = 'work';
  category.fire('change');
  assert.deepEqual(changes[0], { ...state, category: 'work' });

  for (const option of tags.children) option.selected = option.value === 'work';
  tags.fire('change');
  query.value = 'new text';
  query.fire('input');
  slider.value = '-1';
  slider.fire('input');
  assert.equal(readout.value, '-1');
  hide.checked = false;
  hide.fire('change');
  flag.checked = true;
  flag.fire('change');
  from.value = '';
  from.fire('change');

  assert.deepEqual(changes.at(-1), {
    category: 'work',
    tags: ['work'],
    query: 'new text',
    priority: -1,
    hide: false,
    flag: true,
    due: ['', '2026-03-31'],
  });
  assert.deepEqual(changes[0].tags, state.tags);
  assert.notEqual(changes[0].tags, state.tags);
  assert.deepEqual(changes[1].due, state.due);
  assert.notEqual(changes[1].due, changes[0].due);

  reset.fire('click');
  const defaults = {
    category: '',
    tags: [],
    query: '',
    priority: 0,
    hide: false,
    flag: true,
    due: ['', ''],
  };
  assert.deepEqual(changes.at(-1), defaults);
  assert.equal(category.value, defaults.category);
  assert.deepEqual(tags.selectedOptions, defaults.tags);
  assert.equal(query.value, defaults.query);
  assert.equal(slider.value, String(defaults.priority));
  assert.equal(readout.value, String(defaults.priority));
  assert.equal(hide.checked, defaults.hide);
  assert.equal(flag.checked, defaults.flag);
  assert.deepEqual([from.value, to.value], defaults.due);
});

test('destroy removes only its panel and disconnects its controls', () => {
  const { host, mounted, changes } = createPanelState();
  const sibling = host.ownerDocument.createElement('div');
  host.append(sibling);
  const [reset] = find(host, (el) => el.tagName === 'button');
  mounted.destroy();
  mounted.destroy();
  reset.fire('click');
  mounted.update({ category: ['work'] });
  assert.deepEqual(host.children, [sibling]);
  assert.deepEqual(changes, []);
});
