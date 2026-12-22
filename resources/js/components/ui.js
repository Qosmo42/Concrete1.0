export function el(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
        if (name.startsWith('on')) node.addEventListener(name.slice(2).toLowerCase(), value);
        else if (value !== null && value !== false && value !== undefined) node.setAttribute(name, value === true ? '' : value);
    }
    node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
    return node;
}

export const button = (label, onClick, tone = 'primary') => el('button', { type: 'button', class: `button button--${tone}`, onClick }, label);
export const routeLink = (label, path, className = 'button button--secondary') => el('a', { href: path, class: className }, label);
export const brand = (large = false) => el('span', { class: `brand${large ? ' brand--large' : ''}`, translate: 'no' }, 'HAI', el('span', { class: 'brand-plus' }, '+'));

export function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `/images/hai-icons.svg#${name}`);
    svg.append(use);
    return svg;
}

export function passwordToggle(input) {
    const toggle = button('', () => {
        const visible = input.type === 'password';
        input.type = visible ? 'text' : 'password';
        toggle.setAttribute('aria-label', visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
        toggle.setAttribute('aria-pressed', String(visible));
        toggle.replaceChildren(icon(visible ? 'eye-off' : 'eye'));
    }, 'text');
    toggle.classList.add('password-toggle');
    toggle.setAttribute('aria-label', 'Tampilkan kata sandi');
    toggle.setAttribute('aria-controls', input.id);
    toggle.setAttribute('aria-pressed', 'false');
    toggle.append(icon('eye'));
    return toggle;
}

export function dataState({ kind = 'empty', title, message, action } = {}) {
    return el('section', { class: `data-state data-state--${kind}`, role: kind === 'error' ? 'alert' : 'status', 'aria-live': 'polite', 'aria-busy': kind === 'loading' ? 'true' : 'false' },
        icon(kind === 'error' ? 'alert' : 'info'),
        el('h2', {}, title ?? (kind === 'loading' ? 'Memuat…' : 'Belum ada data')),
        message ? el('p', {}, message) : null,
        action,
    );
}

export function field({ name, label, type, autocomplete }) {
    const error = el('p', { id: `${name}-error`, class: 'field-error', hidden: true });
    const input = el('input', { id: name, name, type, autocomplete, required: true, 'aria-describedby': `${name}-error`, ...(type === 'email' ? { spellcheck: 'false', inputmode: 'email', maxlength: '255' } : { maxlength: '255' }) });
    return { input, error, node: el('div', { class: 'field' }, el('label', { for: name }, label), input, error) };
}
