const assert = require('node:assert/strict');
const test = require('node:test');
const { defaults, options, matches, validate } = require('../src/engine.js');

const fields = [
  { id: 'group', label: 'Group', type: 'select', property: 'note.group' },
  { id: 'tags', label: 'Tags', type: 'multi', property: 'note.tags', default: ['review'] },
  { id: 'text', label: 'Text', type: 'text', property: 'formula.Text' },
  { id: 'rank', label: 'Rank', type: 'min', property: 'formula.Rank', min: -1, max: 10, step: 1, default: 0 },
  { id: 'hide', label: 'Hide completed', type: 'hideCompleted', property: 'note.status', dateProperty: 'note.completed', doneValue: 'done' },
  { id: 'flag', label: 'Flag', type: 'toggle', property: 'note.flag' },
  { id: 'day', label: 'Day', type: 'date', property: 'note.day' },
];
const [group, tags, query, rank, hide, flag, day] = fields;
const row = (values = {}) => ({ getValue: (property) => values[property] });
const accepts = (field, selection, values) => matches(row(values), [field], { [field.id]: selection });

test('defaults are plain, independent and honor profile values', () => {
  const first = defaults(fields);
  assert.deepEqual(first, { group: '', tags: ['review'], text: '', rank: 0, hide: false, flag: false, day: ['', ''] });
  first.tags.push('other');
  first.day[0] = '2026-03-01';
  assert.deepEqual(defaults(fields).tags, ['review']);
  assert.deepEqual(defaults(fields).day, ['', '']);
  assert.deepEqual(tags.default, ['review']);
});

test('options are unique and sorted, and combine scalar, nested and Obsidian list values', () => {
  class NullValue {
    static type = 'Null';
    toString() { return 'null'; }
  }
  class LinkValue {
    static type = 'Link';
    static toString() { return this.type; }
    type = LinkValue;
    data = 'notes/Example.md';
    toString() { return '[[Example]]'; }
  }
  class ListValue {
    static type = 'List';
    data = new Array(3);
    length() { return this.data.length; }
    get(i) { return [{ data: 'alpha' }, link, new NullValue()][i]; }
  }
  const link = new LinkValue();
  assert.deepEqual(options([
    row({ 'note.group': { data: 'beta' }, 'note.tags': new ListValue() }),
    row({ 'note.group': ['beta', 'alpha', ''], 'note.tags': [link, ['review']] }),
    row(),
  ], fields), { group: ['alpha', 'beta'], tags: ['[[Example]]', 'alpha', 'review'] });
});

test('conditions use AND across fields and OR across multiselect values', () => {
  const sample = row({
    'note.group': ['alpha', 'beta'],
    'note.tags': ['one', 'review'],
    'formula.Text': { data: ['Some detail', ''] },
    'formula.Rank': { data: 2 },
  });
  const state = { group: 'beta', tags: ['review', 'later'], text: 'DETAIL', rank: 2 };
  assert.equal(matches(sample, fields, state), true);
  assert.equal(matches(sample, fields, { ...state, group: 'gamma' }), false);
  assert.equal(matches(sample, fields, { ...state, tags: ['later'] }), false);
  assert.equal(matches(sample, fields, { ...state, text: 'unknown' }), false);
  assert.equal(matches(sample, fields, { ...state, rank: 3 }), false);
  assert.equal(accepts(group, '', {}), true);
  assert.equal(accepts(tags, [], {}), true);
  assert.equal(accepts(query, ' detail ', { 'formula.Text': 'Some detail' }), true);
});

test('minimum is inclusive, uses zero for missing ranks and accepts negative and numeric values', () => {
  assert.equal(accepts(rank, 0, {}), true);
  assert.equal(accepts(rank, 1, {}), false);
  assert.equal(accepts(rank, -1, { 'formula.Rank': { data: -1 } }), true);
  assert.equal(accepts(rank, 0, { 'formula.Rank': -1 }), false);
  assert.equal(accepts(rank, 10, { 'formula.Rank': '10' }), true);
  assert.equal(accepts(rank, 1, { 'formula.Rank': 'unknown' }), false);
});

test('hide completed checks status or a populated completion date', () => {
  assert.equal(accepts(hide, false, { 'note.status': 'done' }), true);
  assert.equal(accepts(hide, true, { 'note.status': { data: ['open', 'done'] } }), false);
  assert.equal(accepts(hide, true, { 'note.completed': { data: '2026-03-01' } }), false);
  assert.equal(accepts(hide, true, { 'note.completed': [' ', { data: null }] }), true);
  assert.equal(accepts(hide, true, {}), true);
});

test('toggle respects wrapped falsy values', () => {
  assert.equal(accepts(flag, true, { 'note.flag': { data: true } }), true);
  assert.equal(accepts(flag, true, { 'note.flag': { data: false } }), false);
  assert.equal(accepts(flag, true, { 'note.flag': { data: 0 } }), false);
  assert.equal(accepts(flag, true, { 'note.flag': [] }), false);
  assert.equal(accepts(flag, false, {}), true);
});

test('date ranges support open bounds, inclusive ISO days and wrapped date objects', () => {
  class DateValue {
    static type = 'Date';
    date = new Date(2026, 2, 3, 12);
    printDate() { return '2026-03-03'; }
    toString() { return 'Today'; }
  }
  const range = ['2026-03-01', '2026-03-03'];
  assert.equal(accepts(day, range, { 'note.day': '2026-03-01T22:00:00-03:00' }), true);
  assert.equal(accepts(day, range, { 'note.day': { data: new Date(2026, 2, 3, 12) } }), true);
  assert.equal(accepts(day, range, { 'note.day': new DateValue() }), true);
  assert.equal(accepts(day, range, { 'note.day': '2026-03-04' }), false);
  assert.equal(accepts(day, range, {}), false);
  assert.equal(accepts(day, ['', '2026-03-03'], { 'note.day': '2026-03-01' }), true);
  assert.equal(accepts(day, ['2026-03-03', ''], { 'note.day': ['2026-03-01', '2026-03-07'] }), true);
  assert.equal(accepts(day, ['', '2026-03-03'], { 'note.day': '2026-02-31' }), false);
  assert.equal(accepts(day, ['', ''], {}), true);
});

test('validate returns valid settings and rejects malformed profiles, fields and bindings', () => {
  const bindings = [{ path: 'Bases/Example.base', view: 'Tasks', profile: 'Tasks' }];
  const settings = { profiles: { Tasks: fields }, bindings };
  assert.equal(validate(settings), settings);
  assert.doesNotThrow(() => validate({ profiles: {}, bindings: [] }));
  assert.doesNotThrow(() => validate({
    profiles: { Tasks: [
      { ...group, property: 'note.task/category' },
      { ...query, property: 'file.name' },
      { ...rank, min: 0, max: 1, step: 0.1, default: 0.3 },
    ] },
    bindings,
  }));
  const withFields = (items) => ({ ...settings, profiles: { Tasks: items } });

  for (const invalid of [
    null, {}, { ...settings, profiles: [] }, withFields('broken'),
    withFields([group, { ...tags, id: group.id }]),
    withFields([{ ...group, property: 'unqualified' }]),
    withFields([{ ...group, property: 'unknown.property' }]),
    withFields([{ ...group, type: 'unknown' }]),
    withFields([{ ...group, id: '__proto__' }]),
    withFields([{ ...group, label: '' }]),
    withFields([{ ...group, default: [] }]),
    withFields([{ ...rank, step: 0 }]),
    withFields([{ ...rank, default: 12 }]),
    withFields([{ ...rank, default: 0.5 }]),
    withFields([{ ...rank, min: 0, max: 0 }]),
    withFields([{ ...rank, min: 11 }]),
    withFields([{ ...hide, dateProperty: 'completed' }]),
    withFields([{ ...hide, doneValue: '' }]),
    withFields([{ ...day, default: ['2026-02-29', ''] }]),
    withFields([{ ...day, default: ['2026-03-02', '2026-03-01'] }]),
    { ...settings, bindings: [...bindings, ...bindings] },
    { ...settings, bindings: [{ ...bindings[0], path: '../Example.base' }] },
    { ...settings, bindings: [{ ...bindings[0], path: 'Example.md' }] },
    { ...settings, bindings: [{ ...bindings[0], path: 'C:/Bases/Example.base' }] },
    { ...settings, bindings: [{ ...bindings[0], profile: 'toString' }] },
  ]) assert.throws(() => validate(invalid), Error);
});
