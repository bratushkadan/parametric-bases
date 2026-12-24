const defaultValues = {
  select: '',
  multi: [],
  text: '',
  min: 0,
  hideCompleted: false,
  toggle: false,
  date: ['', ''],
};

const initialValue = (field) => field.default ?? defaultValues[field.type];

function defaults(fields) {
  return Object.fromEntries(fields.map((field) => {
    const value = initialValue(field);
    return [field.id, Array.isArray(value) ? [...value] : value];
  }));
}

function unwrap(value) {
  if (Array.isArray(value)) return value.flatMap(unwrap);
  if (value === null || typeof value !== 'object') return value == null ? [] : [value];

  const type = String(value.constructor?.type ?? value.type ?? '').toLowerCase();
  if (type === 'null') return [];
  if (type === 'link') return [String(value)];
  if (type === 'date') {
    if (typeof value.printDate === 'function') return unwrap(value.printDate());
    if (value.date instanceof Date) return unwrap(value.date);
  }
  if (type === 'list' && typeof value.get === 'function') {
    const length = typeof value.length === 'function' ? value.length() : value.length ?? value.data?.length;
    if (Number.isSafeInteger(length) && length >= 0) {
      return Array.from({ length }, (_, i) => value.get(i)).flatMap(unwrap);
    }
  }
  if ('data' in value) return unwrap(value.data);
  if (value instanceof Date && Number.isFinite(value.getTime())) return [value];
  return [];
}

function textValues(values) {
  return values.map(String).filter((value) => value.trim());
}

function options(rows, fields) {
  const choices = fields.filter(({ type }) => type === 'select' || type === 'multi')
    .map(({ id, property }) => ({ id, property, values: new Set() }));
  if (choices.length === 0) return {};
  for (const row of rows) {
    for (const { property, values } of choices) {
      for (const value of textValues(unwrap(row.getValue(property)))) values.add(value);
    }
  }
  return Object.fromEntries(choices.map(({ id, values }) => [id, [...values].sort()]));
}

function isoDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
}

function calendarDay(value) {
  if (value instanceof Date) {
    const year = String(value.getFullYear()).padStart(4, '0');
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return isoDay(`${year}-${month}-${day}`);
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}($|[T ])/.test(value)) return '';
  return isoDay(value.slice(0, 10));
}

function numeric(value) {
  return typeof value === 'number' || (typeof value === 'string' && value.trim())
    ? Number(value)
    : NaN;
}

function matches(row, fields, state) {
  return fields.every((field) => {
    const selection = state[field.id] ?? initialValue(field);
    const values = () => unwrap(row.getValue(field.property));

    switch (field.type) {
      case 'select':
        return !selection || textValues(values()).includes(selection);
      case 'multi':
        return !selection.length || textValues(values()).some((value) => selection.includes(value));
      case 'text': {
        const query = selection.trim().toLowerCase();
        return !query || textValues(values()).some((value) => value.toLowerCase().includes(query));
      }
      case 'min': {
        const populated = values().filter((value) => typeof value !== 'string' || value.trim());
        return populated.length === 0
          ? 0 >= selection
          : populated.map(numeric).some((value) => Number.isFinite(value) && value >= selection);
      }
      case 'hideCompleted':
        return !selection || (
          !textValues(values()).includes(field.doneValue) &&
          !textValues(unwrap(row.getValue(field.dateProperty))).length
        );
      case 'toggle':
        return !selection || values().some(Boolean);
      case 'date': {
        const [from, to] = selection;
        return (!from && !to) || values().some((value) => {
          const day = calendarDay(value);
          return Boolean(day && (!from || day >= from) && (!to || day <= to));
        });
      }
      default:
        return true;
    }
  });
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isKey = (value) => isText(value) && value !== 'prototype' && !Object.hasOwn(Object.prototype, value);
const isProperty = (value) => isText(value) && /^(?:note|file|formula)\.\S(?:.*\S)?$/.test(value);

function validDefault(field) {
  if (field.default === null) return false;
  const value = initialValue(field);
  switch (field.type) {
    case 'select':
    case 'text':
      return typeof value === 'string';
    case 'multi':
      return Array.isArray(value) && value.every(isText);
    case 'min': {
      const { min, max, step } = field;
      if (![min, max, step, value].every(Number.isFinite) ||
          min >= max || value < min || value > max || step <= 0) return false;
      const steps = (value - min) / step;
      const tolerance = Number.EPSILON * Math.max(1, Math.abs(steps)) * 8;
      return Math.abs(steps - Math.round(steps)) <= tolerance;
    }
    case 'hideCompleted':
    case 'toggle':
      return typeof value === 'boolean';
    case 'date': {
      if (!Array.isArray(value) || value.length !== 2) return false;
      const [from, to] = value;
      return (from === '' || Boolean(isoDay(from))) && (to === '' || Boolean(isoDay(to))) &&
        (!from || !to || from <= to);
    }
    default:
      return false;
  }
}

function validate(settings) {
  if (!isObject(settings) || !isObject(settings.profiles) ||
      (settings.bindings !== undefined && !Array.isArray(settings.bindings))) {
    throw new Error('Expected profiles, with an optional legacy bindings array.');
  }

  for (const [name, fields] of Object.entries(settings.profiles)) {
    if (!isKey(name) || !Array.isArray(fields)) throw new Error(`Invalid profile: ${name}.`);
    const ids = new Set();
    for (const field of fields) {
      if (!isObject(field) || !isKey(field.id) || !isText(field.label) || !isProperty(field.property)) {
        throw new Error(`Profile ${name} contains a field without a valid id, label, or qualified property.`);
      }
      if (ids.has(field.id)) throw new Error(`Profile ${name} contains duplicate field id ${field.id}.`);
      if (!validDefault(field)) throw new Error(`Field ${name}/${field.id} has an invalid type, range, or default.`);
      if (field.type === 'hideCompleted' && (!isProperty(field.dateProperty) || !isText(field.doneValue))) {
        throw new Error(`Field ${name}/${field.id} needs a qualified date property and a completed status.`);
      }
      ids.add(field.id);
    }
  }

  const bindings = new Set();
  for (const binding of settings.bindings || []) {
    if (!isObject(binding) || !isText(binding.path) || !binding.path.endsWith('.base') ||
        /^[a-zA-Z]:|[\\\0]/.test(binding.path) ||
        binding.path.split('/').some((part) => !part || part === '.' || part === '..') ||
        !isText(binding.view) || !isKey(binding.profile) || !Object.hasOwn(settings.profiles, binding.profile)) {
      throw new Error('Each binding needs a vault-relative .base path, view name, and existing profile.');
    }
    const key = JSON.stringify([binding.path, binding.view]);
    if (bindings.has(key)) throw new Error(`Duplicate binding for ${binding.path} and view ${binding.view}.`);
    bindings.add(key);
  }

  return settings;
}

module.exports = { defaults, options, matches, validate };
