import { el, brand, field, icon, passwordToggle } from '../components/ui.js';
import { authLayout } from '../layouts/shells.js';
import { showToast } from '../components/toast.js';
import { ApiError } from '../api/client.js';

export function loginPage(auth) {
    const email = field({ name: 'email', label: 'Email', type: 'email', autocomplete: 'username' });
    const password = field({ name: 'password', label: 'Kata sandi', type: 'password', autocomplete: 'current-password' });
    const feedback = el('div', { class: 'form-feedback', role: 'alert', 'aria-live': 'polite', tabindex: '-1', hidden: true });
    const submit = el('button', { type: 'submit', class: 'button button--primary' }, 'Masuk');
    const toggle = passwordToggle(password.input);
    const forgot = el('a', { class: 'forgot-password', href: '/forgot-password' }, 'Lupa kata sandi?');
    email.node.classList.add('auth-field'); password.node.classList.add('auth-field');
    email.node.append(icon('email')); password.node.append(icon('lock'), toggle);
    const form = el('form', { class: 'auth-form', novalidate: true }, email.node, password.node, forgot, feedback, submit,
        el('p', { class: 'auth-account-link' }, 'Belum punya akun? ',
            el('a', { href: '/register' }, 'Daftar sekarang')));
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (submit.disabled) return;
        feedback.hidden = true;
        for (const item of [email, password]) {
            item.error.hidden = true;
            item.input.removeAttribute('aria-invalid');
        }
        email.input.value = email.input.value.trim();
        let invalid;
        for (const item of [email, password]) {
            if (item.input.validity.valid) continue;
            item.error.textContent = item.input.validity.valueMissing
                ? item === email ? 'Masukkan email Anda.' : 'Masukkan kata sandi Anda.'
                : item === email ? 'Masukkan email yang valid.' : 'Periksa kembali kata sandi Anda.';
            item.error.hidden = false;
            item.input.setAttribute('aria-invalid', 'true');
            invalid ??= item.input;
        }
        if (invalid) { invalid.focus(); return; }
        submit.disabled = true;
        submit.textContent = 'Memproses login…';
        form.setAttribute('aria-busy', 'true');
        try {
            await auth.login(email.input.value, password.input.value);
            password.input.value = '';
            showToast('Berhasil masuk ke HAI+.');
        } catch (error) {
            const validation = error.status === 422 ? error.errors?.email?.[0] ?? error.errors?.password?.[0] : null;
            const message = typeof validation === 'string' ? validation : new ApiError(error.status).message;
            feedback.textContent = message;
            showToast(message, 'error');
            if (error.status === 429 && error.retryAfter) feedback.append(` Coba lagi setelah ${error.retryAfter} detik.`);
            feedback.hidden = false;
            let first;
            for (const item of [email, password]) {
                const messages = error.errors?.[item.input.name];
                if (Array.isArray(messages) && typeof messages[0] === 'string') {
                    item.error.textContent = messages[0];
                    item.error.hidden = false;
                    item.input.setAttribute('aria-invalid', 'true');
                    first ??= item.input;
                }
            }
            (first ?? feedback).focus();
            const delay = error.status === 429 ? Number(error.retryAfter) : 0;
            if (Number.isFinite(delay) && delay > 0) {
                submit.textContent = `Tunggu ${delay} detik`;
                await new Promise((resolve) => setTimeout(resolve, Math.min(delay, 3600) * 1000));
            }
        } finally {
            submit.disabled = false;
            submit.textContent = 'Masuk';
            form.removeAttribute('aria-busy');
        }
    });
    const query = new URLSearchParams(location.search);
    return authLayout(el('main', { id: 'main-content', tabindex: '-1', class: 'login-page' },
        el('header', { class: 'auth-banner' }, brand(true), el('p', { class: 'brand-tagline' }, 'HAIPING 90 DAYS SLIMMING PROGRAM'), el('h1', {}, 'Selamat datang', el('br'), 'kembali'), el('p', { class: 'auth-intro' }, 'Catat progres harianmu, selesaikan misi, dan kumpulkan poin selama program.')),
        el('div', { class: 'auth-content' },
            query.get('registered') === '1' ? el('p', { class: 'success-feedback', role: 'status' }, 'Pendaftaran berhasil. Masuk menggunakan email dan kata sandi yang baru Anda buat.') : null,
            query.get('activated') === '1' ? el('p', { class: 'success-feedback', role: 'status' }, 'Akun telah diaktifkan. Masuk menggunakan email dan password baru Anda.') : null,
            query.get('reset') === '1' ? el('p', { class: 'success-feedback', role: 'status' }, 'Kata sandi berhasil diperbarui. Masuk menggunakan kata sandi baru Anda.') : null,
            auth.getState().error ? el('p', { class: 'form-feedback', role: 'status' }, auth.getState().error.message) : null, form),
        el('aside', { class: 'auth-privacy' }, icon('shield'), el('p', {}, 'Foto progres dan berat badan bersifat privat. Hanya kamu yang bisa melihatnya.')),
    ));
}
