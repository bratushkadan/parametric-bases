const { defaults } = require('./engine');

let nextControlId = 0;

function copyState(state) {
  return Object.fromEntries(
    Object.entries(state).map(([id, value]) => [id, Array.isArray(value) ? [...value] : value]),
  );
}

function mount(host, fields, state, onChange) {
  const document = host.ownerDocument;
  const panel = element('div', 'pb-panel');
  const listeners = [];
  const controls = [];
  const menus = [];
  let selection = copyState(state);
  let options = {};

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function listen(node, event, handler) {
    node.addEventListener(event, handler);
    listeners.push(() => node.removeEventListener(event, handler));
  }

  function label(control, text) {
    control.id = `pb-control-${++nextControlId}`;
    const node = element('label', 'pb-label', text);
    node.htmlFor = control.id;
    return node;
  }

  function change(field, value) {
    selection[field.id] = value;
    onChange(copyState(selection));
  }

  function addMenu(field, container) {
    const multiple = field.type === 'multi';
    const menu = element('select', multiple ? 'dropdown pb-multi' : 'dropdown');
    menu.multiple = multiple;
    container.append(label(menu, field.label), menu);
    let shownValues = [];

    function render() {
      const current = selection[field.id];
      const selected = multiple ? current : [current];
      const available = new Set(multiple ? [] : ['']);
      for (const value of options[field.id] ?? []) available.add(value);
      const values = [...new Set([...available, ...selected])];

      if (shownValues.length !== values.length || values.some((value, i) => value !== shownValues[i])) {
        const items = values.map((value) => {
          const option = element('option');
          option.value = value;
          return option;
        });
        menu.replaceChildren(...items);
        shownValues = values;
      }
      for (const option of menu.children) {
        const { value } = option;
        let text = !multiple && value === '' ? 'All' : value;
        if (!available.has(value)) text += ' (unavailable)';
        if (option.textContent !== text) option.textContent = text;
      }
      if (multiple) {
        const selectedValues = new Set(selected);
        for (const option of menu.children) option.selected = selectedValues.has(option.value);
      } else {
        menu.value = current;
      }
    }

    listen(menu, 'change', () => {
      const value = multiple ? Array.from(menu.selectedOptions, (option) => option.value) : menu.value;
      change(field, value);
      render();
    });
    controls.push(render);
    menus.push(render);
  }

  function addDates(field, container) {
    const dates = element('div', 'pb-dates');
    const from = element('input');
    const to = element('input');
    from.type = 'date';
    to.type = 'date';
    dates.append(label(from, 'From'), from, label(to, 'To'), to);
    const message = element('span', 'pb-error', '');
    message.id = from.id + '-error';
    message.setAttribute('aria-live', 'polite');
    from.setAttribute('aria-describedby', message.id);
    to.setAttribute('aria-describedby', message.id);
    container.append(element('legend', 'pb-label', field.label), dates, message);

    function validateDates() {
      from.max = to.value;
      to.min = from.value;
      const reversed = from.value !== '' && to.value !== '' && from.value > to.value;
      message.textContent = reversed ? 'The start date must be on or before the end date.' : '';
      for (const input of [from, to]) {
        if (reversed) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
      return !reversed;
    }

    function changeDates() {
      if (validateDates()) change(field, [from.value, to.value]);
    }

    listen(from, 'change', changeDates);
    listen(to, 'change', changeDates);
    controls.push(() => {
      const [start, end] = selection[field.id];
      from.value = start;
      to.value = end;
      validateDates();
    });
  }

  function addRange(field, container) {
    const range = element('div', 'pb-range');
    const input = element('input');
    input.type = 'range';
    if (field.min !== undefined) input.min = String(field.min);
    if (field.max !== undefined) input.max = String(field.max);
    if (field.step !== undefined) input.step = String(field.step);
    const inputLabel = label(input, field.label);
    const output = element('output');
    output.htmlFor.value = input.id;
    range.append(input, output);
    container.append(inputLabel, range);

    listen(input, 'input', () => {
      const value = input.valueAsNumber;
      if (!Number.isFinite(value)) return;
      output.value = String(value);
      change(field, value);
    });
    controls.push(() => {
      input.value = String(selection[field.id]);
      output.value = input.value;
    });
  }

  function addInput(field, container) {
    const toggle = field.type === 'toggle' || field.type === 'hideCompleted';
    const input = element('input', toggle ? 'pb-toggle' : '');
    input.type = toggle ? 'checkbox' : 'text';
    const property = toggle ? 'checked' : 'value';
    container.append(label(input, field.label), input);
    listen(input, toggle ? 'change' : 'input', () => change(field, input[property]));
    controls.push(() => {
      input[property] = selection[field.id];
    });
  }

  for (const field of fields) {
    const container = element(field.type === 'date' ? 'fieldset' : 'div', 'pb-field');
    switch (field.type) {
      case 'select':
      case 'multi':
        addMenu(field, container);
        break;
      case 'date':
        addDates(field, container);
        break;
      case 'min':
        addRange(field, container);
        break;
      default:
        addInput(field, container);
    }
    panel.append(container);
  }

  function renderControls() {
    for (const render of controls) render();
  }

  const reset = element('button', 'pb-reset', 'Reset');
  reset.type = 'button';
  listen(reset, 'click', () => {
    selection = copyState(defaults(fields));
    renderControls();
    onChange(copyState(selection));
  });
  panel.append(reset);
  renderControls();
  host.append(panel);

  return {
    update(nextOptions) {
      options = nextOptions;
      for (const render of menus) render();
    },
    destroy() {
      for (const remove of listeners) remove();
      listeners.length = 0;
      menus.length = 0;
      panel.remove();
    },
  };
}

module.exports = { mount };
