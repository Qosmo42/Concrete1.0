import { el, icon, button, dataState } from '../components/ui.js';
import { date, hashLink, remotePanel, uuidPattern } from '../components/data.js';
import { navigate } from '../routing/history.js';

// sent_at/date/due_at arrive as "Y-m-d H:i:s" (naive UTC) or "Y-m-d"; same parsing `date()` in data.js uses.
const parseInstant = (value) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value.replace(' ', 'T')}Z`);
const dayKey = (value, timezone) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(parseInstant(value));
const timeOnly = (value, timezone) => new Intl.DateTimeFormat('id-ID', { timeStyle: 'short', timeZone: timezone }).format(parseInstant(value));

function describe(item, timezone) {
    const { event_type: type, payload } = item;
    const due = payload?.due_at ? date(payload.due_at, timezone, true) : null;
    const day = payload?.date ? date(payload.date, timezone) : null;
    if (type === 'mission_status') {
        return ({
            published: ['Misi baru untukmu', due ? `Tenggat pengumpulan: ${due}.` : 'Buka detail untuk melihat brief dan tenggat.'],
            approved: ['Submission disetujui', 'Submission kamu disetujui. Buka detail misi untuk melihat poin yang didapat.'],
            rejected: ['Submission ditolak', 'Submission kamu ditolak. Ketuk untuk melihat alasan dan kirim ulang.'],
            revision: ['Revisi diminta', 'Admin meminta revisi. Ketuk untuk melihat catatannya.'],
        })[payload?.status] ?? ['Pembaruan misi', 'Ada pembaruan untuk misi kamu.'];
    }
    if (type === 'mission_reminder') return ['Misi akan jatuh tempo', due ? `Tenggat pengumpulan: ${due}.` : 'Segera kirim submission sebelum tenggat.'];
    if (type === 'checkin_reminder') return ['Belum check-in hari ini', day ? `Jangan lupa check-in untuk ${day} sebelum hari berganti.` : 'Jangan lupa check-in sebelum hari berganti.'];
    if (type === 'reward_claim_status') {
        return ({
            issued: payload?.reward_type === 'platform_voucher'
                ? ['Reward siap dipakai', 'Kode voucher kamu sudah bisa digunakan.']
                : ['Penukaran reward diproses', 'Reward kamu sedang diproses admin.'],
            fulfilled: ['Reward sudah diberikan', 'Reward kamu sudah diberikan. Buka riwayat penukaran untuk detail.'],
            rejected: ['Penukaran ditolak', 'Penukaran reward kamu ditolak. Poin sudah dikembalikan.'],
            cancelled: ['Penukaran dibatalkan', 'Penukaran reward kamu dibatalkan.'],
            reversed: ['Penukaran dibatalkan admin', 'Admin membatalkan penukaran ini. Poin sudah dikembalikan.'],
            expired: ['Reward kedaluwarsa', 'Voucher reward kamu sudah kedaluwarsa.'],
        })[payload?.status] ?? ['Pembaruan reward', 'Ada pembaruan untuk penukaran reward kamu.'];
    }
    if (type === 'referral_status') {
        return ({
            approved: ['Referral disetujui', 'Undangan referral kamu disetujui.'],
            rejected: ['Referral ditolak', 'Undangan referral kamu ditolak.'],
            joined: ['Teman bergabung lewat referral kamu', 'Kamu mendapat bonus poin referral.'],
        })[payload?.status] ?? ['Pembaruan referral', 'Ada pembaruan untuk referral kamu.'];
    }
    if (type === 'new_reward') return ['Reward baru tersedia', 'Ada reward baru yang bisa kamu klaim. Ketuk untuk melihat.'];
    return ['Notifikasi program', 'Ada pembaruan untuk program kamu.'];
}

const missionIcons = { published: 'missions', approved: 'check', rejected: 'close', revision: 'pencil' };
const categoryIcons = { mission_reminder: 'calendar', checkin_reminder: 'flame', reward_claim_status: 'rewards', referral_status: 'people', new_reward: 'rewards' };
const categoryIcon = (item) => item.event_type === 'mission_status' ? missionIcons[item.payload?.status] ?? 'missions' : categoryIcons[item.event_type] ?? 'bell';

function target(item, selected) {
    const resourceId = uuidPattern.test(item.payload?.resource_id ?? '') ? item.payload.resource_id : null;
    if (!resourceId) return null;
    if (['mission_status', 'mission_reminder'].includes(item.event_type)) return `/member/missions?${new URLSearchParams({ membership: selected.id, assignment: resourceId })}`;
    if (item.event_type === 'reward_claim_status') return `/member/rewards?${new URLSearchParams({ membership: selected.id, rtab: 'history' })}`;
    if (item.event_type === 'new_reward') return `/member/rewards?${new URLSearchParams({ membership: selected.id, reward: resourceId })}`;
    return null;
}

export function createNotificationState(api) {
    let user, base = null, membership = null, controller = new AbortController();
    const counts = new Map(), listeners = new Set();
    const snapshot = () => ({ membership, unread_count: counts.get(base)?.count ?? null });
    const emit = () => listeners.forEach(listener => listener(snapshot()));
    const update = (scope, count) => {
        if (!scope || !Number.isSafeInteger(count) || count < 0) return;
        counts.set(scope, { count });
        if (scope === base) emit();
    };
    const load = scope => {
        if (!scope || counts.has(scope)) return;
        const entry = { count: null, pending: true };
        counts.set(scope, entry);
        api.request(`${scope}/notifications`, { signal: controller.signal }).then(({ unread_count }) => {
            if (counts.get(scope) !== entry) return;
            counts.delete(scope);
            update(scope, unread_count);
        }).catch(() => {
            if (counts.get(scope) === entry) { counts.delete(scope); if (scope === base) emit(); }
        });
    };
    return {
        setUser(id) {
            if (user === id) return;
            controller.abort();
            controller = new AbortController();
            user = id;
            counts.clear();
            base = membership = null;
            emit();
        },
        activate(scope, id = null, { load: fetchCount = true } = {}) {
            base = scope;
            membership = id;
            emit();
            if (fetchCount) load(scope);
        },
        subscribe(listener, signal) {
            if (signal?.aborted) return;
            listeners.add(listener);
            listener(snapshot());
            signal?.addEventListener('abort', () => listeners.delete(listener), { once: true });
        },
        update,
        read(scope) {
            const count = counts.get(scope)?.count;
            if (Number.isSafeInteger(count)) update(scope, Math.max(0, count - 1));
        },
        refresh() {
            if (!base || counts.get(base)?.pending) return;
            counts.delete(base);
            load(base);
        },
    };
}

export function notificationBell({ notifications, signal, params }) {
    const badge = el('span', { class: 'notification-count', hidden: true, 'aria-hidden': 'true' });
    const link = hashLink([icon('bell'), badge], '/member/notifications', Object.fromEntries([...params].filter(([key]) => ['membership', 'program_page'].includes(key))));
    link.className = 'home-notification-link';
    link.setAttribute('aria-label', 'Buka notifikasi');
    notifications.subscribe(({ membership, unread_count }) => {
        const query = new URLSearchParams([...params].filter(([key]) => ['membership', 'program_page'].includes(key)));
        if (membership) query.set('membership', membership);
        link.href = `/member/notifications${query.size ? `?${query}` : ''}`;
        badge.hidden = unread_count === null || unread_count === 0;
        badge.textContent = unread_count > 99 ? '99+' : String(unread_count ?? '');
        link.setAttribute('aria-label', unread_count === null ? 'Buka notifikasi' : `Buka notifikasi, ${unread_count} belum dibaca`);
    }, signal);
    return link;
}

export function notificationPage({ api, base, signal, selected, params, notifications: notificationState }) {
    if (!selected) return dataState({ message: 'Notifikasi tersedia setelah kamu bergabung dengan program.' });
    const page = Number(params.get('page') ?? 1);
    const unreadOnly = params.get('read') === 'unread';
    const query = new URLSearchParams({ page: String(page) });
    if (unreadOnly) query.set('read', 'unread');
    return remotePanel(() => api.request(`${base}/notifications?${query}`, { signal }), ({ notifications, unread_count }, refresh) => {
        notificationState.update(base, unread_count);
        const timezone = selected.program.timezone;
        const feedback = el('p', { class: 'form-feedback', role: 'alert', hidden: true });
        const tabs = el('nav', { class: 'tabs notification-tabs', 'aria-label': 'Filter notifikasi' }, [['', 'Semua'], ['unread', 'Belum dibaca']].map(([value, label]) => {
            const link = hashLink(label, '/member/notifications', { membership: selected.id, read: value, page: '' });
            if ((params.get('read') === 'unread') === (value === 'unread')) link.setAttribute('aria-current', 'page');
            return link;
        }));
        const markAll = unread_count > 0 ? button([icon('check'), 'Tandai semua dibaca'], async () => {
            markAll.disabled = true;
            feedback.hidden = true;
            try {
                await api.request(`${base}/notifications/read-all`, { method: 'PATCH', signal });
                notificationState.update(base, 0);
                refresh();
            } catch (error) {
                if (!signal.aborted) { feedback.textContent = error.message; feedback.hidden = false; markAll.disabled = false; }
            }
        }, 'secondary') : null;
        const groups = new Map([['Hari ini', []], ['Kemarin', []], ['Sebelumnya', []]]);
        const todayKey = dayKey(new Date().toISOString(), timezone);
        const yesterdayKey = dayKey(new Date(Date.now() - 86400000).toISOString(), timezone);
        notifications.data.forEach(item => {
            const key = dayKey(item.sent_at, timezone);
            groups.get(key === todayKey ? 'Hari ini' : key === yesterdayKey ? 'Kemarin' : 'Sebelumnya').push(item);
        });
        const row = (item, recent) => {
            const [title, description] = describe(item, timezone);
            const destination = target(item, selected);
            const control = el('button', { type: 'button', class: 'notification-item', onClick: async () => {
                if (control.disabled) return;
                control.disabled = true;
                feedback.hidden = true;
                try {
                    if (!item.read_at) {
                        await api.request(`${base}/notifications/${item.id}`, { method: 'PATCH', body: { read: true }, signal });
                        notificationState.read(base);
                    }
                    if (destination) navigate(destination);
                    else refresh();
                } catch (error) {
                    if (!signal.aborted) { feedback.textContent = error.message; feedback.hidden = false; control.disabled = false; }
                }
            } }, el('span', { class: 'entry-icon' }, icon(categoryIcon(item))),
            el('span', { class: 'notification-copy' }, el(item.read_at ? 'span' : 'strong', {}, title), el('span', {}, description),
                el('time', {}, recent ? timeOnly(item.sent_at, timezone) : date(item.sent_at, timezone, true))),
            item.read_at ? null : el('span', { class: 'notification-unread', 'aria-label': 'Belum dibaca' }));
            if (!item.read_at) control.classList.add('notification-item--unread');
            return control;
        };
        const sections = [...groups].filter(([, items]) => items.length).map(([label, items]) =>
            el('div', { class: 'notification-group' }, el('h2', { class: 'notification-group-title' }, label),
                el('div', { class: 'notification-list' }, items.map(item => row(item, label !== 'Sebelumnya')))));
        const paging = el('nav', { class: 'state-actions', 'aria-label': 'Halaman notifikasi' });
        for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
            const url = notifications[key];
            if (!url) continue;
            const targetPage = new URL(url, location.origin).searchParams.get('page');
            paging.append(hashLink(label, '/member/notifications', { membership: selected.id, read: unreadOnly ? 'unread' : '', page: targetPage }));
        }
        return [el('div', { class: 'notification-actions' }, tabs, markAll), feedback,
            sections.length ? sections : dataState({ message: unreadOnly ? 'Tidak ada notifikasi yang belum dibaca.' : 'Belum ada notifikasi untuk program ini.' }),
            paging.childNodes.length ? paging : null];
    }, signal);
}
