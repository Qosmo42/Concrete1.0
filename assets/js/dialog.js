// Site dialogs — every popup on the site goes through here.
//
// Native <dialog>, styled by the shared stylesheet, instead of the
// browser's alert()/confirm()/prompt(). One dialog at a time: opening
// a second one closes the first. All four calls return a promise:
//
//   siteDialog.alert(message, options)    -> true when closed
//   siteDialog.confirm(message, options)  -> true (confirm) or false
//   siteDialog.prompt(message, options)   -> the typed text, or null
//   siteDialog.choice(message, options)   -> the chosen value, or null
//
// Options: eyebrow, title, message, confirmText, cancelText,
// placeholder, defaultValue, maxLength, inputLabel, danger (confirm),
// choices [{ label, value }] (choice). Escape / backdrop cancel counts
// as cancelling, never as confirming.
(function () {
  var activeDialog = null;

  // Build the shared dialog shell: eyebrow, title, message, actions.
  function buildDialog(options) {
    var dialog = document.createElement('dialog');
    dialog.className = 'site-dialog';
    var form = document.createElement('form');
    form.className = 'site-dialog-form';
    form.method = 'dialog';

    var eyebrow = document.createElement('p');
    eyebrow.className = 'site-dialog-eyebrow';
    eyebrow.textContent = options.eyebrow || 'A little note';
    var title = document.createElement('h2');
    title.className = 'site-dialog-title';
    title.textContent = options.title || 'Just checking';
    var message = document.createElement('p');
    message.className = 'site-dialog-message';
    message.textContent = options.message || '';
    form.append(eyebrow, title, message);

    var actions = document.createElement('div');
    actions.className = 'site-dialog-actions';
    return { dialog: dialog, form: form, actions: actions };
  }

  // Show a built dialog and resolve with whatever finishes it. Only
  // one dialog is ever open: showing a new one closes the last.
  function show(parts, settle, focusElement) {
    if (activeDialog) activeDialog.closeWith(null);
    var api = null;
    var settled = false;
    function finish(value) {
      if (settled) return;
      settled = true;
      if (parts.dialog.open) parts.dialog.close();
      parts.dialog.remove();
      if (activeDialog === api) activeDialog = null;
      settle(value);
    }
    api = { closeWith: finish };
    activeDialog = api;
    parts.form.appendChild(parts.actions);
    parts.dialog.appendChild(parts.form);
    document.body.appendChild(parts.dialog);
    parts.dialog.showModal();
    if (focusElement) focusElement.focus();
    return api;
  }

  // Confirm/cancel dialog, optionally with a text input.
  function openDialog(options) {
    var parts = buildDialog(options);
    var input = null;
    if (options.input) {
      input = document.createElement('input');
      input.className = 'site-dialog-input';
      input.type = 'text';
      input.placeholder = options.placeholder || '';
      input.value = options.defaultValue || '';
      input.maxLength = options.maxLength || 120;
      input.setAttribute('aria-label', options.inputLabel || 'Our answer');
      parts.form.appendChild(input);
    }

    var cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'site-dialog-button';
    cancel.textContent = options.cancelText || 'Cancel';
    var primary = document.createElement('button');
    primary.type = 'submit';
    primary.className = 'site-dialog-button ' + (options.danger ? 'is-danger' : 'is-primary');
    primary.textContent = options.confirmText || 'Okay';

    return new Promise(function (resolve) {
      cancel.addEventListener('click', function () { api.closeWith(options.input ? null : false); });
      parts.form.addEventListener('submit', function (event) {
        event.preventDefault();
        api.closeWith(options.input ? input.value : true);
      });
      parts.dialog.addEventListener('cancel', function (event) {
        event.preventDefault();
        api.closeWith(options.input ? null : false);
      });
      if (!options.alert) parts.actions.appendChild(cancel);
      parts.actions.appendChild(primary);
      var api = show(parts, resolve, input || primary);
    });
  }

  // One button per choice instead of a single confirm. Resolves with
  // the chosen value, or null when cancelled. Choices wrap instead of
  // overflowing the dialog on a phone.
  function openChoiceDialog(options) {
    var parts = buildDialog(options);
    parts.actions.style.flexWrap = 'wrap';
    var choices = Array.isArray(options.choices) ? options.choices : [];
    return new Promise(function (resolve) {
      choices.forEach(function (choice, index) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'site-dialog-button' + (index === 0 ? ' is-primary' : '');
        button.textContent = choice.label || choice.value;
        button.addEventListener('click', function () { api.closeWith(choice.value !== undefined ? choice.value : null); });
        parts.actions.appendChild(button);
      });
      var cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'site-dialog-button';
      cancel.textContent = options.cancelText || 'Cancel';
      cancel.addEventListener('click', function () { api.closeWith(null); });
      parts.actions.appendChild(cancel);
      parts.dialog.addEventListener('cancel', function (event) {
        event.preventDefault();
        api.closeWith(null);
      });
      var first = parts.actions.querySelector('.site-dialog-button');
      var api = show(parts, resolve, first);
    });
  }

  window.siteDialog = {
    alert: function (message, options) {
      return openDialog(Object.assign({}, options, {
        message: message, title: (options && options.title) || 'A little note',
        confirmText: (options && options.confirmText) || 'Got it',
        cancelText: (options && options.cancelText) || 'Close', alert: true
      }));
    },
    confirm: function (message, options) {
      return openDialog(Object.assign({}, options, {
        message: message, title: (options && options.title) || 'Just checking',
        confirmText: (options && options.confirmText) || 'Continue',
        cancelText: (options && options.cancelText) || 'Cancel', danger: true
      }));
    },
    prompt: function (message, options) {
      return openDialog(Object.assign({}, options, {
        message: message, input: true, title: (options && options.title) || 'Where should it go?',
        confirmText: (options && options.confirmText) || 'Continue',
        cancelText: (options && options.cancelText) || 'Cancel'
      }));
    },
    choice: function (message, options) {
      return openChoiceDialog(Object.assign({}, options, { message: message }));
    }
  };
})();
