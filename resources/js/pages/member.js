import { el, dataState, icon, button } from '../components/ui.js';
import { showToast } from '../components/toast.js';
import { inputField, checkField, mutationForm } from '../components/forms.js';
import { avatar } from '../layouts/shells.js';
import { memberProfileRoutes } from '../routing/routes.js';
import { notificationBell } from './notifications.js';
import { checkinState } from '../components/checkin-calendar.js';
import { programPanel } from '../components/program-time.js';
import { consentDocuments } from '../components/consent-documents.js';
import { section, facts, status, number, date, remotePanel, hashLink, externalLink, downloadFile, empty } from '../components/data.js';
import { rewardsPreview } from './rewards.js';

export const policyNames = { program_terms: 'Ketentuan program', progress_data: 'Pemrosesan tracker pribadi' };

export function consentPanel(context) {
    const { api, policies, signal, refresh } = context;
    return section('Persetujuan data', policies.length ? policies.map((policy) => el('article', { class: 'policy-row stack' }, el('h3', {}, policyNames[policy.type] ?? policy.type),
        el('p', {}, `Versi ${policy.version} · ${policy.accepted ? 'Disetujui' : 'Belum disetujui'}`), externalLink('Baca kebijakan', policy.url),
        mutationForm({ api, path: `/member/consents/${policy.type}`, method: policy.accepted ? 'DELETE' : 'POST', signal,
            fields: policy.accepted ? [] : [checkField('accepted', 'Saya telah membaca dan menyetujui kebijakan ini', { required: true })],
            label: policy.accepted ? 'Cabut persetujuan' : 'Simpan persetujuan',
            body: () => policy.accepted ? undefined : { version: policy.version, accepted: true },
            confirm: policy.accepted ? `${policyNames[policy.type]} akan dicabut. ${policy.type === 'program_terms' ? 'Akses program akan dibatasi.' : policy.type === 'progress_data' ? 'Tracker tidak dapat dibuka sampai Anda menyetujui kembali.' : 'Nama Anda tidak tampil pada leaderboard.'} Data historis tidak otomatis dihapus. Lanjutkan?` : null,
            onSuccess: refresh,
        }),
    )) : dataState({ kind: 'error', title: 'Kebijakan belum tersedia', message: 'Hubungi Operational Admin untuk menyiapkan versi dan URL kebijakan.' }));
}

export function requireConsent(context, type, render) {
    if (!context.selected) return empty('Fitur program akan tersedia setelah ada enrollment pada program aktif. Profil akun tetap dapat digunakan.');
    if (!context.policies.some((policy) => policy.type === type && policy.accepted)) return consentPanel(context);
    return render();
}

export function homePage(context) {
    const { api, base, signal, selected, refresh } = context;
    if (selected && !context.policies.some((policy) => policy.type === 'program_terms' && policy.accepted)) {
        return [section('Program Anda', el('h3', {}, selected.program.name),
            facts([['Periode', `${date(selected.start_date)} – ${date(selected.end_date)}`], ['Status', status(selected.status)]]),
            el('p', {}, 'Anda berhasil masuk. Persetujuan ketentuan program diperlukan sebelum membuka check-in, misi, dan ringkasan poin.')), consentPanel(context)];
    }
    return requireConsent(context, 'program_terms', () => programPanel(context, ({ data }, reloadHome) => {
        const duration = selected.program.duration_days;
        const attendance = data.checkin_progress.percentage;
        const checked = data.checkin_dates.includes(data.today);
        const inPeriod = data.day !== null;
        const checkin = mutationForm({ api, path: `${base}/checkins`, signal, fields: [], body: () => ({}), label: checked ? 'Check-in hari ini sudah tersimpan' : 'Check-in hari ini', onSuccess: refresh,
            onError: error => { if ([409, 422].includes(error.status)) reloadHome(); } });
        checkin.querySelector('[type=submit]').disabled = checked || !inPeriod || data.status !== 'active';
        const serverNow = api.serverNow?.();
        const start = new Date(`${data.today}T12:00:00Z`);
        start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
        const calendar = el('ol', { class: 'week-calendar', 'aria-label': 'Check-in minggu ini' }, Array.from({ length: 7 }, (_, index) => {
            const day = new Date(start); day.setUTCDate(day.getUTCDate() + index);
            const iso = day.toISOString().slice(0, 10);
            const [state, label] = checkinState(data, iso);
            return el('li', { class: `calendar-day--${state}`, 'aria-current': iso === data.today ? 'date' : null, 'aria-label': `${date(iso)}: ${label}` },
                el('span', {}, new Intl.DateTimeFormat('id-ID', { weekday: 'short', timeZone: 'UTC' }).format(day)), el('strong', {}, day.getUTCDate()));
        }));
        const greetingDate = document.querySelector('.home-greeting p');
        if (greetingDate) greetingDate.textContent = date(data.today, data.timezone);
        return el('div', { class: 'home-grid' },
            el('section', { class: 'progress-panel stack' }, el('h2', {}, selected.program.name),
                el('p', { class: 'program-day' }, data.day === null ? 'Di luar periode program' : [el('strong', {}, `Day ${number(data.day)}`), el('span', {}, ` / ${number(duration)}`)]),
                el('p', { class: 'program-end' }, `Selesai ${date(data.end_date)}`),
                el('div', { class: 'day-ring', style: `--progress:${attendance}%`, 'aria-hidden': 'true' }, el('strong', {}, `${number(attendance)}%`), el('span', {}, 'kehadiran')),
                el('progress', { class: 'sr-only', max: data.checkin_progress.total, value: data.checkin_progress.completed, 'aria-label': `Kehadiran ${data.checkin_progress.completed} dari ${data.checkin_progress.total} hari` }),
                el('p', { class: 'streak-pill' }, icon('flame'), `${number(data.streak)} hari beruntun`)),
            el('section', { class: 'panel stack checkin-card' },
                el('div', { class: 'checkin-head' }, el('h2', {}, 'Check-in hari ini'), checked ? checkinReward(api, base, data, signal) : el('span', { class: 'status' }, 'Harian')),
                el('p', {}, `${new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' }).format(new Date(`${data.today}T12:00:00+07:00`))}${serverNow ? ` · ${new Intl.DateTimeFormat('id-ID', { timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(serverNow)}` : ''} WIB`),
                el('p', { class: 'checkin-deadline' }, 'Batas check-in hari ini: 23:59 WIB.'), checkin,
                !checked && (!inPeriod || data.status !== 'active') ? el('p', {}, 'Check-in tersedia pada hari program aktif.') : null),
            section('Minggu ini', calendar, hashLink('Lihat Riwayat Check-in', '/member/tracker', { membership: selected.id, tab: 'activities', section: 'checkins' })),
            el('section', { class: 'panel stack home-missions' },
                el('div', { class: 'home-section-head' }, el('h2', {}, 'Misi terdekat'), hashLink('Lihat semua', '/member/missions', { membership: selected.id })),
                data.mission_reminders.length ? data.mission_reminders.map(mission => {
                    const link = hashLink([
                        el('span', { class: 'entry-icon', 'aria-hidden': 'true' }, icon('missions')),
                        el('div', { class: 'home-mission-copy' }, el('p', { class: 'home-mission-label' }, 'Misi'), el('h3', {}, mission.title)),
                        el('div', { class: 'home-mission-meta' },
                            el('span', {}, icon('calendar'), `Tenggat ${date(mission.due_at, data.timezone, true)}`), status(mission.status)),
                    ], '/member/missions', { membership: selected.id, assignment: mission.id });
                    link.className = 'home-mission-card';
                    return link;
                }) : empty('Tidak ada misi yang perlu dikirim saat ini.')),
            rewardsPreview({ api, base, signal, selected }),
            section('Pintasan', el('div', { class: 'home-stats' },
                homeCard('wallet', 'Saldo poin', number(data.wallet_balance), '/member/rewards', { membership: selected.id, view: 'ledger' }),
                homeCard('trophy', 'Lihat ranking', 'Peringkat program', '/member/rewards', { membership: selected.id }),
                homeCard('tracker', 'Progress saya', 'Berat & foto', '/member/tracker', { membership: selected.id }),
                homeCard('people', 'Catat aktivitas', 'Jalan, gym, dll.', '/member/tracker', { membership: selected.id, tab: 'activities' }))),
        );
    }));
}

function homeCard(iconName, label, detail, path, params) {
    const link = hashLink([
        el('span', { class: 'home-shortcut-icon' }, icon(iconName)),
        el('strong', {}, label),
        el('span', { class: 'home-shortcut-detail' }, detail),
    ], path, params);
    link.className = 'home-stat-link';
    return link;
}

export function checkinPoints(transactions, today, timezone) {
    const entry = transactions.find(entry => entry.event_type === 'daily_checkin' && date(entry.created_at, timezone) === date(today));
    return entry && Number.isSafeInteger(entry.points_delta) ? entry.points_delta : null;
}

export async function loadCheckinPoints(api, base, data, signal) {
    let page = 1;
    while (page) {
        const wallet = await api.request(`${base}/wallet?page=${page}`, { signal });
        const points = checkinPoints(wallet.transactions.data, data.today, data.timezone);
        if (points !== null) return points;
        const next = Number(new URLSearchParams(wallet.transactions.next_page_url?.split('?')[1]).get('page'));
        if (!Number.isSafeInteger(next) || next <= page) break;
        page = next;
    }
    return null;
}

function checkinReward(api, base, data, signal) {
    const reward = remotePanel(() => loadCheckinPoints(api, base, data, signal), points => {
        return el('span', { class: 'status checkin-reward' }, points === null ? 'Check-in selesai' : `${points > 0 ? '+' : ''}${number(points)} Poin`);
    }, signal);
    reward.classList.add('checkin-reward-state');
    return reward;
}

export function profilePage(context) {
    const { api, signal, selected, path, params } = context;
    if (path === '/member/profile/edit' || path === '/member/profile/social') {
        return remotePanel(() => api.request('/member/profile', { signal }), ({ data }, reloadProfile) => {
            const social = path === '/member/profile/social';
            const fields = social ? [
                inputField('instagram_handle', 'Username Instagram', { value: data.instagram_handle, required: false, maxlength: 64, spellcheck: 'false', autocapitalize: 'none' }),
                inputField('tiktok_handle', 'Username TikTok', { value: data.tiktok_handle, required: false, maxlength: 64, spellcheck: 'false', autocapitalize: 'none' }),
            ] : [inputField('name', 'Nama lengkap', { value: data.name, maxlength: 255, autocomplete: 'name' })];
            let gender;
            if (!social) {
                const phone = inputField('phone', 'Nomor Telepon', { type: 'tel', value: data.phone, required: Boolean(data.phone), maxlength: 32, autocomplete: 'tel', placeholder: '08xxxxxxxxxx', help: 'Gunakan nomor seluler Indonesia, diawali 08 atau +62.' });
                gender = inputField('gender', 'Male', { type: 'radio', value: 'male', required: true });
                gender.input.checked = data.gender === 'male';
                const male = gender.input;
                const female = el('input', { id: `${male.id}-female`, type: 'radio', name: 'gender', value: 'female', required: true, checked: data.gender === 'female', 'aria-describedby': gender.error.id });
                gender.node = el('fieldset', { class: 'profile-gender', tabindex: '-1', 'aria-describedby': gender.error.id },
                    el('legend', {}, 'Gender'),
                    el('div', { class: 'profile-radio-options' },
                        el('label', { for: male.id }, male, el('span', {}, 'Male')),
                        el('label', { for: female.id }, female, el('span', {}, 'Female'))), gender.error);
                gender.input = gender.node;
                fields.push(phone, gender);
            }
            const form = mutationForm({ api, path: '/member/profile', method: 'PATCH', signal, label: 'Simpan Perubahan', fields,
                    body: values => {
                        if (!social && !data.phone && !values.phone.trim()) delete values.phone;
                        return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value === '' ? null : value]));
                    },
                    onSuccess: () => { if (!social) window.dispatchEvent(new Event('hai:identity')); reloadProfile(); },
                });
            return section(social ? 'Username sosial media' : 'Informasi pribadi', form);
        }, signal);
    }
    if (path === '/member/profile/data-rights') return [
        selected ? privacyPanel(context) : registrationMeasurements(context),
    ];
    if (path === '/member/profile/privacy') return privacySettings(context);
    return remotePanel(() => api.request('/member/profile', { signal }), ({ data }) => [
        el('header', { class: 'profile-hero' }, notificationBell(context), el('p', { class: 'profile-heading' }, 'Profile'), avatar(data.name, true), el('h2', {}, data.name), el('p', { class: 'profile-email' }, data.email), selected ? status(selected.status) : null),
        el('h2', { class: 'profile-menu-heading' }, 'Pengaturan akun'),
        el('nav', { class: 'profile-menu', 'aria-label': 'Pengaturan Profile' }, [
            ...memberProfileRoutes.map(route => {
            const link = hashLink([el('span', { class: 'entry-icon' }, icon(route.icon)), el('span', { class: 'profile-menu-copy' }, el('span', { class: 'profile-menu-label' }, route.title), el('span', { class: 'profile-menu-description' }, route.description)), el('span', { class: 'profile-chevron', 'aria-hidden': 'true' }, '›')], route.path,
                { membership: selected?.id, program_page: params.get('program_page') });
            link.className = 'profile-menu-link';
            return link;
        })]),
    ], signal);
}

function privacySettings(context) {
    return el('div', { class: 'stack privacy-settings' },
        el('div', { class: 'panel' }, consentDocuments(context.policies, 'h2')));
}

function registrationMeasurements(context) {
    const { api, signal } = context;
    return el('div', { class: 'privacy-actions' },
        privacyAction({ signal, type: 'export', description: 'Unduh berat dan tinggi awal pendaftaran Anda dalam file CSV.',
            confirm: 'Unduh BB/TB awal pendaftaran? Simpan file ini di tempat yang aman.',
            run: () => downloadFile(api, '/api/member/registration?format=csv', `hai-data-pendaftaran-${new Date().toISOString().slice(0, 10)}.csv`, signal) }),
    );
}

function privacyPanel({ api, base, signal }) {
    const filename = entry => `hai-data-pribadi-program-${base.split('/').pop()}-${entry.created_at?.slice(0, 10) ?? new Date().toISOString().slice(0, 10)}.csv`;
    let key, completed;
    return el('div', { class: 'privacy-actions' }, privacyAction({ signal, type: 'export',
            description: 'Unduh salinan data pribadi program ini dalam file CSV.',
            confirm: 'Unduh data pribadi program ini? Simpan file CSV di tempat yang aman.',
            run: async () => {
                key ??= crypto.randomUUID();
                completed ??= (await api.request(`${base}/privacy-requests`, { method: 'POST', body: { type: 'export', idempotency_key: key }, signal })).data;
                if (signal?.aborted) return;
                if (completed.status === 'completed') {
                    await downloadFile(api, `/api${base}/privacy-requests/${completed.id}/export`, filename(completed), signal);
                }
                const message = completed.status === 'completed' ? 'Unduhan CSV telah dimulai.' : 'Ekspor sedang diproses.';
                key = undefined; completed = undefined;
                return message;
            },
        }));
}

function privacyAction({ signal, type, description, confirm, run }) {
    const label = 'Ekspor Data';
    const titleId = `privacy-${type}-title`;
    const descriptionId = `privacy-${type}-description`;
    const feedback = el('p', { hidden: true, 'aria-live': 'polite' });
    const cancel = button('Batal', () => dialog.close(), 'secondary');
    const approve = button('Unduh CSV', async () => {
        if (control.disabled) return;
        dialog.close();
        control.disabled = true;
        control.textContent = 'Menyiapkan CSV…';
        card.setAttribute('aria-busy', 'true');
        feedback.hidden = true;
        try {
            const message = await run();
            if (signal?.aborted) return;
            feedback.className = 'success-feedback';
            feedback.textContent = message ?? 'Unduhan CSV telah dimulai.';
            feedback.hidden = false;
            showToast(feedback.textContent);
        } catch (error) {
            if (signal?.aborted) return;
            feedback.className = 'form-feedback';
            feedback.textContent = `CSV belum dapat diunduh. Coba lagi.${error.retryAfter ? ` Tunggu ${error.retryAfter} detik.` : ''}`;
            feedback.hidden = false;
            showToast(feedback.textContent, 'error');
        } finally {
            card.removeAttribute('aria-busy');
            control.disabled = false;
            control.textContent = label;
        }
    }, 'primary');
    const dialog = el('dialog', { class: 'auth-dialog privacy-dialog', 'aria-labelledby': titleId, 'aria-describedby': descriptionId },
        el('h2', { id: titleId }, 'Konfirmasi ekspor'), el('p', { id: descriptionId }, confirm), cancel, approve);
    const control = button(label, () => { dialog.showModal(); cancel.focus(); }, 'primary');
    dialog.addEventListener('close', () => { if (!signal?.aborted) control.focus(); });
    signal?.addEventListener('abort', () => { if (dialog.open) dialog.close(); }, { once: true });
    const card = el('section', { class: 'panel stack privacy-action' },
        el('span', { class: 'entry-icon' }, icon('file-download')),
        el('h2', {}, 'Ekspor Data Pribadi'), el('p', {}, description), control, feedback, dialog);
    return card;
}
