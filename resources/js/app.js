import './bootstrap';

// Livewire replaces page content, not the document. Delegation also covers newly rendered inputs.
const passwordHandlers = Symbol.for('rakita.password-handlers');
if (!document[passwordHandlers]) {
    document[passwordHandlers] = true;

    const fieldFor = (button) => document.getElementById(button.getAttribute('aria-controls'));
    const toggleFor = (event) => event.target instanceof Element && event.target.closest('[data-password-toggle]');

    document.addEventListener('pointerdown', (event) => {
        const button = toggleFor(event);
        if (button && event.button === 0 && fieldFor(button) === document.activeElement) {
            event.preventDefault();
        }
    });

    document.addEventListener('click', (event) => {
        const button = toggleFor(event);
        if (!button) return;

        const field = fieldFor(button);
        if (!field || field.disabled) return;

        const visible = field.type === 'password';
        const selection = document.activeElement === field
            ? [field.selectionStart, field.selectionEnd, field.selectionDirection]
            : null;

        field.type = visible ? 'text' : 'password';
        button.setAttribute('aria-pressed', String(visible));

        if (selection) field.setSelectionRange(...selection);
    });
}
