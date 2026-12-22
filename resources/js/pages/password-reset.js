import { el, brand } from '../components/ui.js';
import { authLayout } from '../layouts/shells.js';
import { inputField, mutationForm } from '../components/forms.js';
import { bindPasswordValidation, passwordError, passwordHint } from '../auth/password-policy.js';

export function forgotPasswordPage(api) {
    const email = inputField('email', 'Email', { type: 'email', autocomplete: 'username', maxlength: 255 });
    const form = mutationForm({ api, path: '/forgot-password', fields: [email], label: 'Kirim Tautan Reset',
        // The backend reply is already a generic "if the email is registered" message, by design (anti-enumeration).
        successMessage: 'Jika email terdaftar, tautan atur ulang kata sandi telah dikirim. Periksa kotak masuk Anda.',
        onSuccess: () => { email.input.value = ''; } });
    return authLayout(el('main', { id: 'main-content', tabindex: '-1', class: 'page-content' }, brand(true),
        el('h1', {}, 'Lupa Kata Sandi'),
        el('p', {}, 'Masukkan email akun Anda. Kami akan mengirim tautan untuk mengatur ulang kata sandi.'),
        form,
        el('p', { class: 'auth-account-link' }, el('a', { class: 'auth-text-link', href: '/login' }, 'Kembali ke halaman masuk'))));
}

export function resetPasswordPage(api) {
    const query = new URLSearchParams(location.search);
    const token = query.get('token');
    const email = query.get('email');
    if (!token || !email) {
        return authLayout(el('main', { id: 'main-content', tabindex: '-1', class: 'page-content' }, brand(true),
            el('h1', {}, 'Tautan Tidak Valid'),
            el('p', {}, 'Tautan atur ulang kata sandi tidak lengkap atau sudah tidak berlaku. Minta tautan baru.'),
            el('a', { class: 'button button--primary', href: '/forgot-password' }, 'Minta Tautan Baru')));
    }
    const fields = [
        inputField('password', 'Kata sandi baru', { type: 'password', minlength: 8, maxlength: 72, autocomplete: 'new-password', help: passwordHint }),
        inputField('password_confirmation', 'Ulangi kata sandi baru', { type: 'password', maxlength: 72, autocomplete: 'new-password' }),
    ];
    bindPasswordValidation(fields[0], fields[1]);
    const form = mutationForm({ api, path: '/reset-password', fields, label: 'Atur Ulang Kata Sandi',
        body: (values) => {
            const error = passwordError(values.password, values.password_confirmation);
            if (error) throw new Error(error);
            return { token, email, password: values.password, password_confirmation: values.password_confirmation };
        },
        onSuccess: () => location.replace('/login?reset=1') });
    return authLayout(el('main', { id: 'main-content', tabindex: '-1', class: 'page-content' }, brand(true),
        el('h1', {}, 'Atur Ulang Kata Sandi'),
        el('p', {}, 'Buat kata sandi baru untuk akun Anda.'),
        form));
}
