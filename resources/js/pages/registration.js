import { el, button, brand, icon, passwordToggle } from '../components/ui.js';
import { authLayout } from '../layouts/shells.js';
import { inputField, checkField, mutationForm } from '../components/forms.js';
import { remotePanel } from '../components/data.js';
import { consentDocuments } from '../components/consent-documents.js';
import { showToast } from '../components/toast.js';
import { replaceRoute } from '../routing/history.js';
import { bindPasswordValidation, passwordError, passwordHint } from '../auth/password-policy.js';

function attachPasswordToggle(field) {
    const toggle = passwordToggle(field.input);
    field.node.classList.add('auth-field');
    field.node.append(icon('lock'), toggle);
    return field;
}

function attachFieldIcon(field, glyph) {
    field.node.classList.add('auth-field', 'auth-field--icon');
    field.node.append(icon(glyph));
    return field;
}

export function registrationPayload(values) {
    const error = passwordError(values.password, values.password_confirmation);
    if (error) throw new Error(error);
    if (!/^(?:0|62)8\d{7,11}$/.test(values.phone)) throw new Error('Isi nomor HP Indonesia yang valid, diawali 08 atau 628.');
    if (!['male', 'female'].includes(values.gender)) throw new Error('Pilih gender Male atau Female.');
    for (const [key, label, min, max] of [['initial_weight_kg', 'Berat badan', 20, 350], ['initial_height_cm', 'Tinggi badan', 80, 250]]) {
        if (!/^\d+(?:\.\d{1,2})?$/.test(values[key]) || Number(values[key]) < min || Number(values[key]) > max) throw new Error(`${label} harus antara ${min} dan ${max}, maksimal dua desimal.`);
    }
    return {
        name: values.name.trim(), email: values.email.trim().toLowerCase(), phone: values.phone,
        password: values.password, password_confirmation: values.password_confirmation, gender: values.gender,
        initial_weight_kg: values.initial_weight_kg, initial_height_cm: values.initial_height_cm,
    };
}

export function registrationPage(api, signal, onRegistered) {
    const content = remotePanel(async () => {
        try { return (await api.request('/registration/context', { signal })).data; }
        catch (error) {
            if (error.status === 503) error.message = 'Pendaftaran belum tersedia karena kebijakan privasi dan ketentuan program belum siap. Silakan coba lagi nanti.';
            throw error;
        }
    }, (context) => {
        const { policies } = context;
        const fields = [
            attachFieldIcon(inputField('name', 'Nama lengkap', { maxlength: 255, autocomplete: 'name', placeholder: 'Nama lengkap sesuai identitas' }), 'profile'),
            attachFieldIcon(inputField('email', 'Email', { type: 'email', maxlength: 255, autocomplete: 'username', spellcheck: 'false', autocapitalize: 'none', placeholder: 'nama@email.com' }), 'email'),
            inputField('phone', 'Nomor HP', { type: 'tel', inputmode: 'numeric', pattern: '(0|62)8[0-9]{7,11}', maxlength: 14, autocomplete: 'tel', placeholder: '081234567890' }),
            attachPasswordToggle(inputField('password', 'Kata sandi', { type: 'password', minlength: 8, maxlength: 72, autocomplete: 'new-password', help: passwordHint })),
            attachPasswordToggle(inputField('password_confirmation', 'Konfirmasi kata sandi', { type: 'password', maxlength: 72, autocomplete: 'new-password' })),
            inputField('gender', 'Gender', { options: [['', 'Pilih gender'], ['male', 'Male'], ['female', 'Female']] }),
            inputField('initial_weight_kg', 'Berat badan', { type: 'number', inputmode: 'decimal', min: 20, max: 350, step: '0.01', placeholder: 'Contoh: 63.5' }),
            inputField('initial_height_cm', 'Tinggi badan', { type: 'number', inputmode: 'decimal', min: 80, max: 250, step: '0.01', placeholder: 'Contoh: 165' }),
        ];
        bindPasswordValidation(fields[3], fields[4]);
        const phone = fields.find(field => field.name === 'phone').input;
        phone.addEventListener('input', () => { phone.value = phone.value.replace(/[^0-9]/g, ''); });
        const types = ['program_terms', 'progress_data'];
        const checks = [
            checkField('program_terms', 'Saya telah membaca dan menyetujui Ketentuan Program Haiping 90 Days Slimming Program.', { required: true }),
            checkField('progress_data', 'Saya telah membaca dan menyetujui pemrosesan data tracker pribadi sesuai ketentuan privasi HAI+.', { required: true }),
        ];
        const consent = el('dialog', { class: 'auth-dialog registration-dialog', 'aria-labelledby': 'consent-title' });
        let reviewed = false;
        const form = mutationForm({
            api, path: '/registration', fields: [...fields, ...checks], signal, notify: showToast, label: 'Tinjau Privasi & Persetujuan',
            errorMessages: {
                409: 'Email atau nomor HP sudah terdaftar, atau versi kebijakan telah diperbarui. Muat ulang halaman lalu periksa kembali isian Anda.',
            },
            onError: error => {
                const index = fields.findIndex(field => error.errors?.[field.name]);
                if (index >= 0) showStep(index < 5 ? 0 : 1);
            },
            body: (values) => {
                const payload = registrationPayload(values);
                if (!reviewed || !checks.every(field => field.input.checked)) throw new Error('Baca dan setujui kedua dokumen sebelum membuat akun.');
                return { ...payload, consents: Object.fromEntries(types.map((type, index) => [type, { version: policies[type].version, accepted: checks[index].input.checked }])) };
            },
            onSuccess: async (_, form) => {
                form.querySelector('[type=submit]').dataset.committed = 'true';
                showToast('Akun berhasil dibuat.');
                replaceRoute('/member/home');
                await onRegistered();
            },
        });
        form.noValidate = true;
        const submit = form.querySelector('[type=submit]');
        const titles = ['Informasi Akun', 'Informasi Profil', 'Privasi & Persetujuan'];
        const steps = titles.map((title, index) => el('li', {},
            el('span', { class: 'registration-step-marker', 'aria-hidden': 'true' },
                el('span', { class: 'registration-step-number' }, index + 1), icon('check')),
            el('span', { class: 'registration-step-label' }, title)));
        const stepper = el('ol', { class: 'registration-stepper', 'aria-label': 'Tahap pendaftaran' }, steps);
        const panels = titles.map(title => el('section', { class: 'registration-step stack' }, el('h2', { tabindex: '-1' }, title)));
        panels[0].append(...fields.slice(0, 5).map(field => field.node));
        panels[1].append(...fields.slice(5).map(field => field.node));
        panels[2].append(el('p', {}, 'Baca Ketentuan Program dan Pemrosesan Tracker Pribadi sebelum membuat akun.'));
        let step = 0;
        const validFields = group => group.every(({ input }) => input.reportValidity());
        const next = button('Lanjutkan', () => {
            if (!validFields(step === 0 ? fields.slice(0, 5) : fields.slice(5))) return;
            if (step === 0 && fields[3].input.value !== fields[4].input.value) {
                showToast('Konfirmasi kata sandi belum sama.', 'error'); fields[4].input.focus(); return;
            }
            showStep(step + 1);
        });
        const back = button('Kembali', () => showStep(step - 1), 'secondary');
        function showStep(index) {
            step = index;
            panels.forEach((panel, i) => { panel.hidden = i !== step; });
            steps.forEach((item, i) => {
                item.classList.toggle('is-complete', i < step);
                item.setAttribute('aria-label', `${titles[i]}${i < step ? ', selesai' : ''}`);
                if (i === step) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
            });
            next.hidden = step === 2; back.hidden = step === 0; submit.hidden = step !== 2;
            panels[step].querySelector('h2').focus();
        }
        form.prepend(stepper, ...panels);
        form.append(back, next, consent);
        const agree = button('Setuju & Buat Akun', () => {
            if (agree.disabled) return;
            reviewed = true;
            consent.close();
            form.requestSubmit();
        });
        const updateAgreement = () => {
            let valid = false;
            try { registrationPayload(Object.fromEntries(fields.map(({ name, input }) => [name, input.value]))); valid = fields.every(({ input }) => input.checkValidity()); } catch { valid = false; }
            agree.disabled = !checks.every(field => field.input.checked) || !valid;
        };
        consent.append(el('h2', { id: 'consent-title', tabindex: '-1' }, 'Privasi & Persetujuan'),
            consentDocuments(types.map(type => ({ type, ...policies[type] }))),
            ...checks.map(field => field.node), agree, button('Kembali', () => consent.close(), 'secondary'));
        consent.addEventListener('input', updateAgreement);
        fields.forEach(({ input }) => input.addEventListener('input', () => {
            reviewed = false; checks.forEach(field => { field.input.checked = false; }); updateAgreement();
        }));
        form.addEventListener('submit', event => {
            if (form.getAttribute('aria-busy') === 'true') return;
            if (reviewed && step === 2 && checks.every(field => field.input.checked)) return;
            event.preventDefault(); event.stopImmediatePropagation();
            if (step < 2) { next.click(); return; }
            for (const [index, field] of fields.entries()) {
                if (!field.input.checkValidity()) { showStep(index < 5 ? 0 : 1); field.input.reportValidity(); return; }
            }
            try { registrationPayload(Object.fromEntries(fields.map(({ name, input }) => [name, input.value]))); }
            catch (error) { showStep(0); showToast(error.message, 'error'); return; }
            checks.forEach(field => { field.input.checked = false; });
            updateAgreement(); consent.showModal(); consent.querySelector('h2').focus();
        }, true);
        showStep(0);
        return [
            el('div', { class: 'auth-form' }, form),
            el('aside', { class: 'auth-privacy' }, icon('shield'), el('p', {}, 'BB/TB awal bersifat privat dan hanya bisa dilihat pemilik akun.')),
        ];
    }, signal);

    return authLayout(el('main', { id: 'main-content', tabindex: '-1', class: 'login-page registration-page' },
        el('header', { class: 'auth-banner' },
            brand(true),
            el('p', { class: 'brand-tagline' }, 'HAIPING 90 DAYS SLIMMING PROGRAM'),
            el('h1', {}, 'Daftar Akun KOL'),
            el('p', { class: 'auth-intro' }, 'Buat akun HAI+ untuk mencatat progres pribadi dan mengikuti misi program.')),
        el('div', { class: 'auth-content' }, content),
        el('p', { class: 'auth-account-link registration-entry' }, 'Sudah punya akun? ',
            el('a', { href: '/login' }, 'Masuk di sini')),
    ));
}
