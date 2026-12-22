import { el, icon } from './ui.js';
import { showToast } from './toast.js';

let sequence = 0;
export function inputField(name, label, { type = 'text', value = '', required = true, options, help, leadingIcon, ...attributes } = {}) {
    const id = `hai-field-${++sequence}`;
    const error = el('p', { id: `${id}-error`, class: 'field-error', hidden: true });
    const input = options
        ? el('select', { id, name, required, ...attributes }, options.map(([key, text]) => el('option', { value: key, selected: String(key) === String(value) }, text)))
        : el(type === 'textarea' ? 'textarea' : 'input', { id, name, type: type === 'textarea' ? null : type, required, autocomplete: 'off', ...attributes });
    if (!options && type !== 'file') input.value = value ?? '';
    input.setAttribute('aria-describedby', `${id}-error${help ? ` ${id}-help` : ''}`);
    let control = input;
    if (options && leadingIcon) {
        const selected = el('span', { class: 'select-trigger-label', 'aria-hidden': 'true' });
        const update = () => { selected.textContent = input.selectedOptions[0]?.textContent ?? ''; };
        update();
        input.addEventListener('change', update);
        control = el('div', { class: 'select-trigger' }, icon(leadingIcon), selected,
            el('span', { class: 'select-trigger-chevron', 'aria-hidden': 'true' }), input);
    }
    return { name, input, error, node: el('div', { class: 'field' }, el('label', { for: id }, label), control, help ? el('p', { id: `${id}-help` }, help) : null, error) };
}

export function checkField(name, label, { required = false, checked = false } = {}) {
    const id = `hai-check-${++sequence}`;
    const error = el('p', { id: `${id}-error`, class: 'field-error', hidden: true });
    const input = el('input', { id, name, type: 'checkbox', required, checked, 'aria-describedby': `${id}-error` });
    return { name, input, error, node: el('div', { class: 'field' }, el('label', { class: 'check-field', for: id }, input, el('span', {}, label)), error) };
}

export function mutationForm({ api, path, method = 'POST', fields = [], label = 'Simpan', body, onSuccess, onError, confirm, idempotent = false, multipart = false, extra, signal, notify = showToast, errorMessages = {}, onUploadProgress, successMessage = 'Perubahan tersimpan.' }) {
    const feedback = el('div', { tabindex: '-1', 'aria-live': 'polite' });
    const submit = el('button', { type: 'submit', class: 'button button--primary' }, label);
    const form = el('form', { class: 'feature-form' }, fields.map((field) => field.node), extra, feedback, submit);
    let busy = false, lastPayload, key;
    form.addEventListener('input', () => { form.dataset.dirty = 'true'; });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (busy || !form.reportValidity()) return;
        fields.forEach(({ input, error }) => { input.removeAttribute('aria-invalid'); error.hidden = true; });
        feedback.replaceChildren();
        const values = Object.fromEntries(fields.map(({ name, input }) => [name, input.tagName === 'FIELDSET' ? input.querySelector('input:checked')?.value ?? '' : input.type === 'checkbox' ? input.checked : input.type === 'file' ? input.multiple ? [...input.files] : input.files[0] : input.value]));
        let payload;
        try { payload = body ? body(values) : values; } catch (error) { feedback.append(el('p', { class: 'form-feedback', role: 'alert' }, error.message)); notify?.(error.message, 'error'); feedback.focus(); return; }
        if (confirm && !window.confirm(typeof confirm === 'function' ? confirm(values) : confirm)) return;
        if (idempotent) {
            const signature = JSON.stringify(payload);
            if (signature !== lastPayload) { lastPayload = signature; key = crypto.randomUUID(); }
            payload.idempotency_key = key;
        }
        // PHP never populates $_FILES for a real PUT/PATCH/DELETE, so a file upload rides on a spoofed
        // POST (Laravel reads `_method` and routes it as the real verb).
        const wireMethod = multipart && method !== 'POST' ? 'POST' : method;
        if (multipart) {
            const data = new FormData();
            if (wireMethod !== method) data.append('_method', method);
            Object.entries(payload).forEach(([name, value]) => {
                if (Array.isArray(value)) value.forEach(file => data.append(`${name}[]`, file));
                // FormData stringifies a boolean to "true"/"false", which Laravel's `boolean` rule rejects.
                else if (typeof value === 'boolean') data.append(name, value ? '1' : '0');
                else if (value !== undefined && value !== null && value !== '') data.append(name, value);
            });
            payload = data;
        }
        busy = true;
        submit.textContent = 'Menyimpan…';
        form.setAttribute('aria-busy', 'true');
        fields.forEach(({ input }) => { input.disabled = true; });
        submit.disabled = true;
        try {
            const result = await api.request(path, { method: wireMethod, body: payload, signal, ...(onUploadProgress ? { onUploadProgress } : {}) });
            delete form.dataset.dirty;
            fields.filter(({ input }) => input.type === 'password').forEach(({ input }) => { input.value = ''; });
            feedback.append(el('p', { class: 'success-feedback', role: 'status' }, successMessage));
            notify?.(successMessage);
            key = undefined; lastPayload = undefined;
            await onSuccess?.(result, form);
        } catch (error) {
            if (signal?.aborted) return;
            onError?.(error);
            const messageText = errorMessages[error.status] ?? error.message;
            notify?.(messageText, 'error');
            feedback.append(el('p', { class: 'form-feedback', role: 'alert' }, `${messageText}${error.retryAfter ? ` Coba lagi setelah ${error.retryAfter} detik.` : ''}`));
            let first;
            Object.entries(error.errors ?? {}).forEach(([name, messages]) => {
                const field = fields.find((item) => item.name === name || item.input.multiple && name.startsWith(`${item.name}.`));
                const message = Array.isArray(messages) ? messages.join(' ') : String(messages);
                if (field) { field.error.textContent = message; field.error.hidden = false; field.input.setAttribute('aria-invalid', 'true'); first ??= field.input; }
                else feedback.append(el('p', { class: 'field-error' }, message));
            });
            // A committed response means the write succeeded but CSRF refresh failed; do not replay it.
            if (error.committed) { delete form.dataset.dirty; feedback.append(el('p', {}, 'Perubahan telah diproses. Muat ulang untuk memeriksa hasil sebelum mengirim kembali.')); }
            const delay = error.status === 429 ? Number(error.retryAfter) : 0;
            if (Number.isFinite(delay) && delay > 0) {
                submit.textContent = `Tunggu ${delay} detik`;
                await new Promise((resolve) => { const timer = setTimeout(resolve, Math.min(delay, 3600) * 1000); signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true }); });
            }
            fields.forEach(({ input }) => { input.disabled = false; });
            (first ?? feedback).focus();
            if (error.committed) submit.dataset.committed = 'true';
        } finally {
            busy = false;
            form.removeAttribute('aria-busy');
            fields.forEach(({ input }) => { input.disabled = false; });
            submit.disabled = submit.dataset.committed === 'true';
            submit.textContent = label;
        }
    });
    return form;
}

export function disclosure(title, ...content) {
    const body = el('div', { class: 'stack' });
    const node = el('details', { class: 'feature-disclosure' }, el('summary', {}, title), body);
    let loaded = false;
    node.addEventListener('toggle', () => {
        if (!node.open || loaded) return;
        loaded = true;
        body.append(...content.map((item) => typeof item === 'function' ? item() : item).flat(Infinity).filter(Boolean));
    });
    return node;
}
