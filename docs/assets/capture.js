/* Listen only inside the visible test field. A keydown alone is insufficient:
   the following input event must append exactly the character it produced. */
function captureField(field, onSubmit, onChange) {
  'use strict';
  let pending = null;
  let times = [];
  let holds = [];
  const pressed = new Map();
  let source = 'typed';
  let interrupted = false;

  function clear() {
    field.value = '';
    times = [];
    holds = [];
    pressed.clear();
    pending = null;
    source = 'typed';
    interrupted = false;
  }

  function paste(text) {
    clear();
    source = 'paste';
    // Never truncate a long clipboard value into a matching phrase.
    field.value = text.length <= 128 && !/[\r\n]/.test(text) ? text : '';
    onChange(field.value ? source : 'invalid');
  }

  function read() {
    const value = field.value;
    const complete = source === 'typed' && times.length === Array.from(value).length;
    const gaps = complete ? times.slice(1).map((time, i) => time - times[i]) : [];
    return {
      value,
      gaps,
      holds: complete ? [...holds] : [],
      source: complete ? 'typed' : source === 'paste' ? 'paste' : 'missing',
    };
  }

  field.addEventListener('paste', event => {
    if (event.clipboardData) {
      event.preventDefault();
      paste(event.clipboardData.getData('text/plain'));
    }
  });

  field.addEventListener('keydown', event => {
    pending = null;
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      if (!event.repeat) onSubmit();
    } else if (['Escape', 'Backspace', 'Delete'].includes(event.key) && !event.isComposing) {
      event.preventDefault();
      clear();
      onChange('clear');
    } else if (
      event.isTrusted &&
      !event.repeat &&
      !event.isComposing &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      Array.from(event.key).length === 1 &&
      field.selectionStart === field.value.length
    ) {
      pending = { time: event.timeStamp, code: event.code, key: event.key, length: field.value.length };
    }
  });

  field.addEventListener('input', event => {
    if (!field.value) {
      clear();
      onChange('clear');
      return;
    }
    if (
      event.isTrusted &&
      !interrupted &&
      source === 'typed' &&
      pending &&
      event.inputType === 'insertText' &&
      !event.isComposing &&
      event.data === pending.key &&
      field.value.length === pending.length + event.data.length &&
      field.value.endsWith(pending.key)
    ) {
      pressed.set(pending.code, times.length);
      times.push(pending.time);
      holds.push(null);
    } else if (source !== 'paste') {
      source = 'missing';
      times = [];
    }
    pending = null;
    onChange(source);
  });

  field.addEventListener('keyup', event => {
    if (!event.isTrusted || !pressed.has(event.code)) return;
    const i = pressed.get(event.code);
    pressed.delete(event.code);
    holds[i] = event.timeStamp - times[i];
  });

  field.addEventListener('blur', () => {
    pending = null;
    // Clicking Analyze after the final key is fine. Resuming a partial trace isn't.
    interrupted = Boolean(field.value);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && field.value) {
      clear();
      onChange('clear');
    }
  });
  return { clear, paste, read, holding: () => pressed.size > 0 && source === 'typed' };
}
