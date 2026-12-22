export const passwordHint = 'Minimal 8 karakter, kombinasi huruf besar, huruf kecil, angka, dan simbol.';

export function passwordError(password, confirmation = password) {
    if (Array.from(password).length < 8 || new TextEncoder().encode(password).length > 72 || password.includes('\0')
        || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[\p{P}\p{S}]/u.test(password)) {
        return 'Kata sandi belum memenuhi ketentuan.';
    }
    return password === confirmation ? '' : 'Konfirmasi kata sandi tidak cocok.';
}

export function bindPasswordValidation(password, confirmation) {
    const update = () => {
        for (const [field, message] of [
            [password, password.input.value ? passwordError(password.input.value) : ''],
            [confirmation, confirmation.input.value ? passwordError(password.input.value, confirmation.input.value) : ''],
        ]) {
            field.input.setCustomValidity(message);
            field.error.textContent = message;
            field.error.hidden = !message;
            if (message) field.input.setAttribute('aria-invalid', 'true');
            else field.input.removeAttribute('aria-invalid');
        }
    };
    password.input.addEventListener('input', update);
    confirmation.input.addEventListener('input', update);
}
