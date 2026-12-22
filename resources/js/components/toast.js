import { el, button } from './ui.js';

export function showToast(message, kind = 'success') {
    document.querySelector('.flow-toast')?.remove();
    const toast = el('aside', { class: `flow-toast flow-toast--${kind}${document.querySelector('.member-app') ? ' flow-toast--member' : ''}`, role: 'status', 'aria-live': 'polite' },
        el('p', {}, message), button('Tutup pesan', () => toast.remove(), 'text'));
    document.body.append(toast);
    setTimeout(() => toast.remove(), kind === 'error' ? 8000 : 5000);
}
