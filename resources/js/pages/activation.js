import { el, brand } from '../components/ui.js';
import { authLayout } from '../layouts/shells.js';
import { inputField, checkField, mutationForm } from '../components/forms.js';
import { remotePanel, externalLink, downloadButton } from '../components/data.js';
import { bindPasswordValidation, passwordError, passwordHint } from '../auth/password-policy.js';

export function takeInvitation(location, history) {
    const fragment = new URLSearchParams(location.hash.replace(/^#/, ''));
    const token = fragment.get('invitation_token');
    history.replaceState(null, '', location.pathname);
    return token === null ? null : /^[a-f0-9]{64}$/.test(token) ? token : '';
}

export function activationPage(api, token, signal) {
    let started = token === null;
    const content = remotePanel(async () => {
        if (!started) {
            if (!token) throw new Error('Link undangan tidak valid. Minta Operational Admin mengirim undangan baru.');
            try { await api.request('/activation/session', { method: 'POST', body: { invitation_token: token }, signal }); }
            catch (error) { if (!error.committed) throw error; }
            started = true;
            token = null;
        }
        const [policies, agreements] = await Promise.all([
            api.request('/activation/policies', { signal }), api.request('/activation/agreements', { signal }),
        ]);
        if (!policies.data?.program_terms) throw new Error('Ketentuan program belum tersedia. Hubungi Operational Admin.');
        return { policies: policies.data, agreements: agreements.data };
    }, ({ policies, agreements }) => {
        const fields = [
            inputField('name', 'Nama lengkap', { maxlength: 255, autocomplete: 'name' }),
            inputField('password', 'Password baru', { type: 'password', minlength: 8, maxlength: 72, autocomplete: 'new-password', help: passwordHint }),
            inputField('password_confirmation', 'Ulangi password', { type: 'password', maxlength: 72, autocomplete: 'new-password' }),
        ];
        bindPasswordValidation(fields[1], fields[2]);
        const consents = Object.entries(policies).filter(([type]) => ['program_terms', 'progress_data'].includes(type)).map(([type, policy]) => {
            const label = { program_terms: 'Saya menyetujui ketentuan program', progress_data: 'Saya menyetujui pemrosesan tracker pribadi (opsional)' }[type];
            const field = checkField(`consents.${type}`, `${label} · versi ${policy.version}`, { required: type === 'program_terms' });
            field.node.append(externalLink('Baca kebijakan', policy.url));
            return field;
        });
        const agreementFields = agreements.filter((agreement) => agreement.status === 'pending').map((agreement) => {
            const field = checkField(`agreements.${agreement.id}`, `Saya menerima agreement versi ${agreement.document_version}`, { required: true });
            field.node.append(downloadButton(api, 'Unduh agreement', `/api/activation/agreements/${agreement.id}/download`, 'hai-agreement.pdf', signal));
            return field;
        });
        return mutationForm({ api, path: '/activation/completion', fields: [...fields, ...consents, ...agreementFields], signal, label: 'Aktifkan akun',
            body: (values) => {
                const error = passwordError(values.password, values.password_confirmation);
                if (error) throw new Error(error);
                return { name: values.name, password: values.password, password_confirmation: values.password_confirmation,
                    consents: Object.fromEntries(consents.filter(({ name }) => values[name]).map(({ name }) => { const type = name.slice(9); return [type, policies[type].version]; })),
                    agreements: Object.fromEntries(agreementFields.map(({ name }) => { const id = name.slice(11); return [id, agreements.find((agreement) => agreement.id === id).document_version]; })),
                };
            },
            onSuccess: () => location.replace('/login?activated=1'),
        });
    }, signal);
    return authLayout(el('main', { id: 'main-content', tabindex: '-1', class: 'page-content' }, brand(true), el('h1', {}, 'Aktivasi akun'),
        el('p', {}, 'Lengkapi akun undangan Anda. Persetujuan tracker pribadi bersifat opsional. Nama akun digunakan pada leaderboard program.'), content,
        el('a', { class: 'button button--secondary', href: '/login' }, 'Kembali ke halaman masuk')));
}
