import { el } from '../components/ui.js';
import { navigate } from '../routing/history.js';
import { remotePanel, hashLink } from '../components/data.js';
import { inputField } from '../components/forms.js';

export function programPage({ api, notifications, role, params, path, signal, render }) {
    const member = role === 'member';
    const prefix = member ? '/member' : '/admin';
    return remotePanel(async () => {
        const [programs, consents] = await Promise.all([api.request(`${prefix}/programs?page=${params.get('program_page') ?? 1}`, { signal }),
            member ? api.request('/member/consents', { signal }) : null]);
        return { programs, policies: consents?.data ?? [] };
    }, ({ programs, policies }) => {
        const key = member ? 'membership' : 'program';
        const selected = programs.data.find((program) => program.id === params.get(key))
            ?? (!params.has(key) ? programs.data.find((program) => program.status === 'active') ?? programs.data[0] : null);
        if (member) notifications.activate(selected ? `${prefix}/programs/${selected.id}` : null, selected?.id, { load: path !== '/member/notifications' });
        const selector = inputField(key, member ? 'Keikutsertaan program' : 'Program', { options: programs.data.map((program) => [program.id, `${program.program?.name ?? program.name}${program.status ? ` · ${program.status}` : ''}`]), value: selected?.id,
            leadingIcon: ['/admin/points', '/admin/reports'].includes(path) ? 'filter' : undefined });
        const switcher = el('form', { class: 'program-switcher' }, selector.node, el('button', { type: 'submit', class: 'button button--secondary' }, 'Pilih program'));
        if (path === '/admin/points') {
            switcher.classList.add('points-program-switcher');
            selector.node.classList.add('points-program-filter');
        }
        switcher.addEventListener('submit', (event) => {
            event.preventDefault();
            const next = new URLSearchParams({ [key]: selector.input.value, ...(params.has('program_page') ? { program_page: params.get('program_page') } : {}) });
            if (path === '/admin/points' && params.get('view') === 'leaderboard') next.set('view', 'leaderboard');
            navigate(`${path}?${next}`);
        });
        const pages = el('nav', { class: 'state-actions', 'aria-label': 'Halaman pilihan program' });
        for (const [url, label] of [[programs.prev_page_url, 'Program sebelumnya'], [programs.next_page_url, 'Program berikutnya']]) {
            if (url) pages.append(hashLink(label, path, { program_page: new URL(url, location.origin).searchParams.get('page') }));
        }
        const context = selected ? { api, notifications, signal, params, path, selected, policies, base: `${prefix}/programs/${selected.id}`, refresh: () => { window.dispatchEvent(new Event('hai:refresh')); } } : null;
        const hideProgramControls = !member && (['/admin/dashboard', '/admin/members'].includes(path) || path === '/admin/missions' && params.has('editor') || path === '/admin/points' && params.get('view') !== 'leaderboard');
        const showSwitcher = !hideProgramControls && programs.data.length && (programs.data.length > 1 || pages.childNodes.length);
        return [showSwitcher ? switcher : !member && selected && !hideProgramControls ? el('p',{class:'admin-program-caption'},selected.name) : null, !hideProgramControls && pages.childNodes.length ? pages : null,
            member && !programs.data.length ? el('section', { class: 'panel stack' }, el('h2', {}, 'Belum ada program aktif'), el('p', {}, 'Akun Anda sudah aktif. Program dan periode ditentukan oleh pengelola. Profil tetap dapat digunakan. Keluar dan masuk kembali untuk memeriksa program terbaru.')) : null,
            context && member && !['approved', 'active', 'completed'].includes(selected.status) && !path.startsWith('/member/profile')
                ? el('section', { class: 'panel stack' }, el('h2', {}, 'Akses program belum tersedia'),
                    el('p', {}, ({ suspended: 'Keikutsertaan Anda sedang ditangguhkan. Hubungi pengelola untuk meninjau status program.', rejected: 'Keikutsertaan Anda tidak disetujui untuk program ini.', invited: 'Enrollment lama belum memenuhi persyaratan program. Hubungi pengelola.' })[selected.status] ?? 'Status keikutsertaan belum mengizinkan akses program.'),
                    hashLink('Buka profil', '/member/profile', { membership: selected.id }))
                : context && selected.onboarding_pending && !path.startsWith('/member/profile')
                ? el('section', { class: 'panel stack' }, el('h2', {}, 'Lengkapi persyaratan program'), el('p', {}, 'Pendaftaran telah disetujui. Tinjau consent dan agreement sebelum aktivitas program dibuka.'), hashLink('Buka profil dan agreement', '/member/profile', { membership: selected.id }))
                : context ? render(context) : render({ api, notifications, signal, params, path, selected: null, policies, base: null, refresh: () => window.dispatchEvent(new Event('hai:refresh')) }),
        ].filter(Boolean);
    }, signal);
}
