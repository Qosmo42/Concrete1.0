import { el, button, icon, passwordToggle } from '../components/ui.js';
import { navigate, replaceRoute } from '../routing/history.js';
import { inputField, checkField, mutationForm, disclosure } from '../components/forms.js';
import { section, facts, status, number, date, remotePanel, collection, hashLink, downloadButton, table, uuidPattern, empty, debounce } from '../components/data.js';
import { missionDetail } from './missions.js';
import { showToast } from '../components/toast.js';
import { walletPanel, leaderboardPanel } from './points.js';
import { avatar } from '../layouts/shells.js';
import { adminBackNavigation } from '../components/admin-back.js';
import { bindPasswordValidation, passwordError, passwordHint } from '../auth/password-policy.js';
import { reportAnalytics, reportView } from './reports.js';

const eventTypes = ['onboarding', 'daily_checkin', 'weekly_reflection', 'healthy_habit_challenge', 'instagram_story', 'instagram_reels', 'tiktok', 'content_insights', 'referral_bonus'];

function socialAccount(label, glyph, handle, available, host) {
    const username = typeof handle === 'string' ? handle.trim().replace(/^@/, '') : '';
    const valid = /^[A-Za-z0-9._]{1,30}$/.test(username) && !username.includes('..') && !username.endsWith('.') && (host !== 'tiktok.com' || username.length <= 24);
    return el('div', { class: 'kol-social-row' }, icon(glyph), el('span', {}, label),
        available && valid ? el('a', { href: `https://${host}/${host === 'tiktok.com' ? '@' : ''}${encodeURIComponent(username)}`, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }, `@${username}`)
            : el('span', { class: 'unavailable-value' }, available ? username ? `@${username}` : 'Belum ditambahkan' : 'Belum tersedia dari API'));
}

function kolProgramDay(member) {
    if (member.status === 'deleted') return '—';
    const progress = member.progress;
    if (!progress || progress.program_day === null) return 'Belum tersedia';
    if (progress.state === 'pending_activation') return 'Menunggu aktivasi';
    if (progress.state === 'not_started') return 'Belum dimulai';
    return `${number(progress.program_day)}/${number(progress.total_days)} hari`;
}

function kolCheckinProgress(member) {
    if (member.status === 'deleted' && !member.progress) return '—';
    const percentage = member.progress?.checkins?.percentage;
    return percentage == null ? el('span', { class: 'unavailable-value' }, 'Belum tersedia') : `${number(percentage)}%`;
}

function kolMissionProgress(member) {
    if (member.status === 'deleted' && !member.progress) return '—';
    const missions = member.progress?.missions;
    if (!missions) return el('span', { class: 'unavailable-value' }, 'Belum tersedia');
    return el('div', { class: 'kol-progress' }, el('strong', { 'aria-label': `${number(missions.completed)} dari ${number(missions.total)} assignment disetujui` }, `${number(missions.completed)}/${number(missions.total)}`),
        el('small', {}, missions.total === 0 ? 'Belum ada assignment' : 'Approved / assignment'));
}

function resetPasswordCard({ api, signal, member }) {
    const fields = [
        inputField('password', 'Password Baru', { type: 'password', minlength: 8, maxlength: 72, autocomplete: 'new-password', help: passwordHint }),
        inputField('password_confirmation', 'Konfirmasi Password', { type: 'password', maxlength: 72, autocomplete: 'new-password' }),
    ];
    bindPasswordValidation(fields[0], fields[1]);
    const form = mutationForm({ api, path: `/admin/program-members/${member.id}/password-reset`, method: 'POST', signal, fields,
        label: 'Terapkan Password Baru', notify: null,
        confirm: () => `Terapkan password baru untuk ${member.user.name}? Sesi aktif member akan diakhiri, dan member login kembali memakai password baru ini.`,
        body: (values) => {
            const error = passwordError(values.password, values.password_confirmation);
            if (error) throw new Error(error);
            // The backend still wants a reason for the audit log; it's just not a field the admin has to fill in.
            return { ...values, reason: 'Reset password atas permintaan member.' };
        },
        successMessage: 'Password baru diterapkan. Sampaikan password ini ke member secara langsung.',
        onSuccess: () => { fields[0].input.value = ''; fields[1].input.value = ''; } });
    return el('section', { class: 'panel kol-profile', 'aria-labelledby': 'kol-reset-password-title' },
        el('div', { class: 'kol-profile-group' }, el('h3', { id: 'kol-reset-password-title' }, 'Reset Password'),
            el('p', { class: 'kol-profile-note' }, `Buat password baru untuk member ini jika member lupa password. Admin Operasional yang melakukan reset. Password lama tidak ditampilkan dan tidak dapat dipulihkan.`),
            form));
}

function memberOperations(member, { api, signal }) {
    const gender = ({ male: 'Male', female: 'Female' })[member.user.gender] ?? 'Belum diisi';
    return [el('section', { class: 'panel kol-profile', 'aria-labelledby': 'kol-profile-title' },
        el('header', { class: 'kol-profile-header' }, avatar(member.user.name),
            el('div', {}, el('h2', { id: 'kol-profile-title' }, member.user.name),
                el('p', {}, member.account_status === 'inactive' ? 'Akun Inactive' : 'Akun Active'))),
        el('div', { class: 'kol-profile-body' },
            el('div', { class: 'kol-profile-group' }, el('h3', {}, 'Informasi Member'), facts([
                ['Nama Lengkap', member.user.name], ['Nomor HP', member.user.phone ?? 'Belum ditambahkan'], ['Gender', gender]])),
            el('div', { class: 'kol-profile-group' }, el('h3', {}, 'Akun Sosial Media'),
                socialAccount('Instagram', 'instagram', member.user.instagram_handle, Object.hasOwn(member.user, 'instagram_handle'), 'instagram.com'),
                socialAccount('TikTok', 'tiktok', member.user.tiktok_handle, Object.hasOwn(member.user, 'tiktok_handle'), 'tiktok.com')))),
        resetPasswordCard({ api, signal, member })];
}

function confirmAction(title, message, confirmLabel, tone = 'primary') {
    return new Promise((resolve) => {
        const dialog = el('dialog', { class: 'auth-dialog kol-confirm-dialog', 'aria-labelledby': 'confirm-dialog-title' });
        const done = (value) => { dialog.close(); dialog.remove(); resolve(value); };
        dialog.append(el('h2', { id: 'confirm-dialog-title' }, title), el('p', {}, message),
            el('div', { class: 'state-actions' }, button('Batal', () => done(false), 'secondary'), button(confirmLabel, () => done(true), tone)));
        dialog.addEventListener('cancel', (event) => { event.preventDefault(); done(false); });
        document.body.append(dialog);
        dialog.showModal();
    });
}

const confirmDeactivate = (name) => confirmAction('Nonaktifkan akun?',
    `Apakah Anda yakin ingin menonaktifkan akun ${name}? KOL tidak dapat login dan tidak dihitung sebagai member aktif. Data, submission, dan poin tetap tersimpan.`, 'Ya, Nonaktifkan');

function accountToggle(api, member, signal, refresh) {
    if (member.account_status === 'pending') return el('span', { class: 'status status--pending' }, 'Pending');
    const inactive = member.account_status === 'inactive';
    const toggle = el('button', { type: 'button', class: 'kol-switch', role: 'switch', 'aria-checked': String(!inactive),
        'aria-label': `Status akun ${member.user.name}: ${inactive ? 'Inactive' : 'Active'}. ${inactive ? 'Aktifkan' : 'Nonaktifkan'}` }, el('span', { class: 'kol-switch-thumb' }));
    toggle.addEventListener('click', async () => {
        const next = inactive ? 'active' : 'inactive';
        if (next === 'inactive' && !await confirmDeactivate(member.user.name)) return;
        toggle.disabled = true;
        try {
            await api.request(`/admin/kol-accounts/${member.user_id}/status`, { method: 'PATCH', body: { status: next }, signal });
            if (signal?.aborted) return;
            showToast(next === 'inactive' ? 'Akun KOL dinonaktifkan.' : 'Akun KOL diaktifkan kembali.');
            await refresh();
        } catch (error) {
            if (signal?.aborted) return;
            showToast(error.committed ? 'Perubahan telah diproses. Muat ulang daftar.' : error.message, 'error');
            toggle.disabled = !!error.committed;
        }
    });
    return el('div', { class: 'kol-status-cell' }, toggle,
        el('span', { class: `kol-state kol-state--${inactive ? 'inactive' : 'active'}` }, inactive ? 'Inactive' : 'Active'));
}

export function adminMembers(context) {
    const { api, signal, params } = context;
    const page = Math.max(1, Number(params.get('page')) || 1);
    const state = ['active', 'inactive'].includes(params.get('kol_status')) ? params.get('kol_status') : '';
    const search = (params.get('kol_query') ?? '').trim();
    const sort = ['name', 'start_date', 'status'].includes(params.get('sort')) ? params.get('sort') : '';
    const direction = params.get('direction') === 'desc' ? 'desc' : 'asc';
    const query = params.has('member') ? { member: params.get('member') }
        : { page, ...(state ? { account: state } : {}), ...(search ? { q: search } : {}), ...(sort ? { sort, direction } : {}) };
    return remotePanel(() => api.request(`/admin/program-members?${new URLSearchParams(query)}`, { signal }), (result, refresh) => {
        const listParams = Object.fromEntries([...params].filter(([key]) => key !== 'member' && !key.startsWith('checkin_')));
        if (params.has('member')) {
            const member = result.data[0];
            return [member ? memberOperations(member, { api, signal }) : empty('Detail KOL tidak ditemukan. Kembali ke daftar untuk memilih KOL.')];
        }
        const perPage = result.per_page ?? 15;
        const rows = result.data.map((member, index) => [
            number((result.from ?? ((page - 1) * perPage + 1)) + index),
            el('div', { class: 'kol-identity' }, el('strong', {}, member.user.name)),
            el('div', { class: 'kol-period' }, el('span', {}, member.start_date ? `${date(member.start_date)} – ${date(member.end_date)}` : 'Tanpa program')),
            kolProgramDay(member), kolCheckinProgress(member), kolMissionProgress(member),
            accountToggle(api, member, signal, refresh),
            hashLink('Detail', '/admin/members', { ...listParams, member: member.id }),
        ]);
        const paging = el('nav', { class: 'kol-pagination', 'aria-label': 'Halaman daftar KOL' },
            el('p', {}, result.data.length ? `Halaman ${number(page)} · ${number(result.data.length)} KOL` : state === 'inactive' ? 'Belum ada akun Inactive' : 'Belum ada KOL dalam program'));
        for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
            if (result[key]) paging.append(hashLink(label, '/admin/members', { ...listParams, page: new URL(result[key], location.origin).searchParams.get('page') }));
        }
        const list = el('div', { class: 'kol-list stack' },
            el('p', { class: 'kol-scroll-hint' }, 'Geser tabel untuk melihat semua kolom.'),
            table(['No', 'KOL', 'Periode', 'Hari Program', 'Persentase Check-in', 'Misi', 'Action', 'Detail'], rows), paging);
        return [el('p', { class: 'admin-subtitle' }, 'Peserta program, periode, dan status akun KOL'), kolFilters(context), list,
            el('aside', { class: 'privacy-note' }, 'Berat badan dan foto progres tidak ditampilkan di back office. Akun Inactive tidak dapat login dan tidak dihitung sebagai member aktif; data, submission, dan poin tetap tersimpan.')];
    }, signal);
}

function kolFilters({ params }) {
    const go = (changes) => {
        const next = new URLSearchParams(location.search);
        next.delete('page');
        next.delete('member');
        for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
        navigate(`/admin/members${next.size ? `?${next}` : ''}`);
    };
    const query = inputField('kol_query', 'Cari nama KOL', { required: false, type: 'search', value: params.get('kol_query') ?? '', placeholder: 'Cari nama KOL' });
    query.input.before(icon('search'));
    let timer;
    query.input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => go({ kol_query: query.input.value.trim() }), 400);
    });
    const state = params.get('kol_status') ?? '';
    const chips = el('div', { class: 'kol-status-chips', role: 'group', 'aria-label': 'Filter status akun KOL' },
        [['', 'Semua'], ['active', 'Active'], ['inactive', 'Inactive']].map(([value, label]) => {
            const chip = button(label, () => go({ kol_status: value }), 'secondary');
            chip.setAttribute('aria-pressed', String(value === state));
            return chip;
        }));
    const sort = inputField('kol_sort', 'Urutkan', { required: false, leadingIcon: 'filter', value: params.has('sort') ? `${params.get('sort')}:${params.get('direction') ?? 'asc'}` : '',
        options: [['', 'Terbaru'], ['name:asc', 'Nama A–Z'], ['name:desc', 'Nama Z–A'], ['start_date:asc', 'Periode terdekat'], ['status:asc', 'Status kerja sama']] });
    sort.input.addEventListener('change', () => {
        const [key, direction] = sort.input.value.split(':');
        go({ sort: key, direction: key ? direction : '' });
    });
    return el('form', { class: 'table-tools kol-filters', onSubmit: event => { event.preventDefault(); clearTimeout(timer); go({ kol_query: query.input.value.trim() }); } }, query.node, chips, sort.node);
}

function timezoneOffset(timezone) {
    return ({ 'Asia/Jakarta': '+07:00', 'Asia/Makassar': '+08:00', 'Asia/Jayapura': '+09:00', UTC: '+00:00' })[timezone] ?? '+07:00';
}

function missionDateTime(value, timezone) {
    if (!value) return '';
    const utc = /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value.replace(' ', 'T')}Z`;
    const local = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(utc));
    return `${local.replace(' ', 'T')}${timezoneOffset(timezone)}`;
}

function missionForm(context, mission, refresh, rules) {
    const { api, signal, selected } = context;
    const evidence = mission?.evidence ?? {};
    const title = inputField('title', 'Judul misi', { value: mission?.title, maxlength: 255, placeholder: 'Reels: Rutinitas pagi bersama Haiping' });
    const type = inputField('type', 'Tipe konten', { type: 'hidden', value: mission?.type ?? 'story' });
    const dynamicPoints = !mission || mission.status === 'draft' || evidence.point_policy === 'current_rule';
    const currentRule = () => {
        const event = ({ story: 'instagram_story', reels: 'instagram_reels' })[type.input.value] ?? type.input.value;
        const matching = rules.filter(rule => rule.event_type === event);
        return matching.length === 1 ? matching[0] : null;
    };
    const pointValue = el('strong', { 'aria-live': 'polite' });
    const updatePoints = () => {
        const points = dynamicPoints ? currentRule()?.points : mission.point_value;
        pointValue.textContent = points == null ? 'Aturan poin belum tersedia' : `${number(points)} poin`;
    };
    updatePoints();
    const contentTypes = [['story', 'Instagram Story'], ['reels', 'Instagram Reels'], ['tiktok', 'TikTok']];
    const legacyType = mission && !contentTypes.some(([value]) => value === mission.type);
    const typeChoices = el('fieldset', { class: 'mission-content-types' }, el('legend', {}, 'Tipe konten'),
        el('div', { class: 'mission-type-options' }, contentTypes.map(([value, label]) => {
            const radio = el('input', { type: 'radio', name: 'content_type', value, checked: type.input.value === value,
                disabled: legacyType || mission?.recipient_count > 0, onChange: () => { type.input.value = value; updatePoints(); } });
            return el('label', {}, radio, el('span', {}, label));
        })), legacyType ? el('p', { class: 'mission-assignment-note' }, `Tipe historis: ${missionTypeLabels[mission.type] ?? mission.type}`) : null, type.input, type.error);
    const brief = inputField('brief', 'Brief', { type: 'textarea', value: mission?.brief, maxlength: 65535,
        placeholder: 'Tunjukkan rutinitas pagimu selama program: bangun, minum air, aktivitas ringan, lalu sarapan. Gaya natural, tidak perlu klaim hasil atau angka berat badan.' });
    const publish = inputField('publish_at', 'Published Date', { type: 'datetime-local', step: 1,
        value: missionDateTime(mission?.publish_at ?? new Date().toISOString(), selected.timezone).slice(0, 19) });
    const assignmentEnd = inputField('assignment_end_at', 'Batas Penerimaan (opsional)', { type: 'datetime-local', step: 1, required: false,
        help: 'Kosongkan = tanpa batas tanggal.',
        value: missionDateTime(mission?.assignment_end_at ?? mission?.deadline_at, selected.timezone).slice(0, 19) });
    const duration = inputField('mission_duration_days', 'Mission Duration (hari)', { help: 'Dihitung sejak KOL menerima misi.', type: 'number', value: mission?.mission_duration_days ?? 1, min: 1, max: 365, step: 1 });
    const estimate = el('p', { class: 'mission-assignment-note', role: 'status' });
    const updateEstimate = () => {
        const days = Number(duration.input.value);
        const end = assignmentEnd.input.value ? new Date(`${assignmentEnd.input.value.length === 16 ? `${assignmentEnd.input.value}:00` : assignmentEnd.input.value}${timezoneOffset(selected.timezone)}`) : null;
        estimate.textContent = !Number.isInteger(days) || days < 1 ? ''
            : end && Number.isFinite(end.getTime())
                ? `Deadline terakhir: ${date(new Date(end.getTime() + days * 86400000).toISOString(), selected.timezone, true)} (${selected.timezone}).`
                : `Tanpa batas penerimaan · zona waktu ${selected.timezone}.`;
    };
    assignmentEnd.input.addEventListener('input', updateEstimate);
    duration.input.addEventListener('input', updateEstimate);
    updateEstimate();
    const link = checkField('evidence_link', 'Link Konten', { checked: !mission || ['link', 'both', 'either'].includes(evidence.mode) });
    const screenshot = checkField('evidence_screenshot', 'Screenshot', { checked: !mission || ['screenshot', 'both', 'either'].includes(evidence.mode) });
    let evidenceChanged = false;
    for (const field of [link, screenshot]) field.input.addEventListener('change', () => { evidenceChanged = true; });
    if (mission?.status === 'published' && mission.mission_duration_days != null) {
        publish.input.readOnly = true;
        duration.input.readOnly = true;
    }
    const fields = [title, type, brief, publish, assignmentEnd, duration, link, screenshot];
    const deliverables = [];
    const deliverableRows = el('div', { class: 'mission-deliverables' });
    let requestedStatus = 'published';
    const form = mutationForm({ api, path: mission ? `/admin/missions/${mission.id}` : '/admin/missions', method: mission ? 'PUT' : 'POST', signal,
        label: 'Publikasikan', fields, body: (values) => {
            if (dynamicPoints && !currentRule()) throw new Error('Konfigurasikan aturan poin tipe konten ini melalui Aturan Poin terlebih dahulu.');
            const mode = !evidenceChanged && evidence.mode === 'either' ? 'either'
                : values.evidence_link && values.evidence_screenshot ? 'both' : values.evidence_link ? 'link' : values.evidence_screenshot ? 'screenshot' : 'none';
            if (requestedStatus === 'published' && mode === 'none') throw new Error('Pilih minimal satu persyaratan bukti sebelum publikasi.');
            const scheduled = {};
            for (const name of ['publish_at', 'assignment_end_at']) {
                if (name === 'assignment_end_at' && !values[name]) { scheduled[name] = null; continue; }
                const value = values[name].length === 16 ? `${values[name]}:00` : values[name];
                if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(value)) throw new Error('Lengkapi tanggal dan waktu jadwal misi.');
                scheduled[name] = `${value}${timezoneOffset(selected.timezone)}`;
            }
            return { title: values.title, type: values.type, brief: values.brief, ...scheduled,
                mission_duration_days: Number(values.mission_duration_days), status: requestedStatus,
                ...(!mission ? { program_id: selected.id } : {}), parent_mission_id: mission?.parent_mission_id ?? null,
                evidence: { mode, deliverables: deliverables.map(({ field }) => values[field.name].trim()).filter(Boolean),
                    late_submission_allowed: evidence.late_submission_allowed ?? false, late_revision_allowed: evidence.late_revision_allowed ?? false } };
        }, confirm: () => requestedStatus === 'draft' ? 'Simpan misi sebagai draft?' : 'Publikasikan misi dengan assignment otomatis kepada KOL yang eligible?', onSuccess: refresh });
    const addDeliverable = (value = '') => {
        if (form.hasAttribute('aria-busy') || deliverables.length >= 50) return;
        const field = inputField(`deliverable_${deliverableRows.dataset.sequence ?? 0}`, 'Deliverable', { value, required: false, maxlength: 1000, placeholder: 'Contoh: 1 Reels durasi 30-60 detik' });
        deliverableRows.dataset.sequence = Number(deliverableRows.dataset.sequence ?? 0) + 1;
        field.node.querySelector('label').classList.add('sr-only');
        const item = { field };
        const remove = button(icon('trash'), () => {
            if (form.hasAttribute('aria-busy')) return;
            fields.splice(fields.indexOf(field), 1);
            deliverables.splice(deliverables.indexOf(item), 1);
            row.remove();
            addButton.focus();
            form.dispatchEvent(new Event('input', { bubbles: true }));
        }, 'text');
        remove.setAttribute('aria-label', 'Hapus deliverable');
        remove.title = 'Hapus deliverable';
        const row = el('div', { class: 'mission-deliverable-row' }, field.node, remove);
        fields.push(field);
        deliverables.push(item);
        deliverableRows.append(row);
    };
    const addButton = button('+ Tambah deliverable', () => {
        addDeliverable();
        deliverables.at(-1)?.field.input.focus();
        form.dispatchEvent(new Event('input', { bubbles: true }));
    }, 'text');
    (evidence.deliverables?.length ? evidence.deliverables : ['']).forEach(addDeliverable);
    const feedback = form.querySelector('[aria-live]');
    const submit = form.querySelector('[type="submit"]');
    form.classList.add('mission-form');
    form.id = 'admin-mission-form';
    submit.setAttribute('form', form.id);
    submit.dataset.missionStatus = 'published';
    const draft = el('button', { type: 'submit', form: form.id, class: 'button button--secondary', 'data-mission-status': 'draft',
        disabled: mission?.status === 'published' || mission?.status === 'archived' }, 'Simpan Draft');
    submit.disabled = mission?.status === 'archived';
    form.addEventListener('submit', event => { requestedStatus = event.submitter?.dataset.missionStatus ?? 'published'; }, true);
    form.replaceChildren(title.node, typeChoices, brief.node,
        el('div', { class: 'mission-deliverables-section' }, el('h3', {}, 'Deliverables'), deliverableRows, addButton),
        el('fieldset', { class: 'mission-evidence' }, el('legend', {}, 'Persyaratan Bukti'), link.node, screenshot.node),
        el('div', { class: 'mission-form-row' }, publish.node, assignmentEnd.node, duration.node,
            el('div', { class: 'mission-point-readout' }, el('span', {}, 'Poin saat Approved'), pointValue)),
        estimate, feedback);
    return { form, submit, draft };
}

const missionTypeLabels = { weekly_reflection: 'Refleksi mingguan', healthy_habit_challenge: 'Challenge', instagram_story: 'Instagram Story', instagram_reels: 'Instagram Reels', instagram_reels_tiktok: 'Instagram Reels / TikTok (historis)', content_insights: 'Content insights', story: 'Instagram Story', reels: 'Instagram Reels', tiktok: 'TikTok' };

function missionProgress(mission) {
    return el('div', { class: 'submission-tracker' },
        el('span', {}, `${number(mission.submitted_count)}/${number(mission.recipient_count)} terkirim`),
        mission.recipient_count > 0 ? el('progress', { value: mission.submitted_count, max: mission.recipient_count, 'aria-label': `Assignment terkirim untuk ${mission.title}` }) : null);
}

function adminMissionDetail(context, mission, listParams) {
    const { api, selected, signal, params } = context;
    const evidence = mission.evidence ?? {};
    const end = mission.assignment_end_at ?? mission.deadline_at;
    return [el('div', { class: 'admin-tools' }, hashLink('Edit misi', '/admin/missions', { ...listParams, editor: mission.id })),
        el('div', { class: 'admin-mission-detail' },
            section('Informasi Misi', el('div', { class: 'mission-detail-head' }, el('h3', {}, mission.title), status(mission.status)), facts([
                ['Tipe misi', missionTypeLabels[mission.type] ?? mission.type], ['Poin', `${number(mission.point_value)} poin`],
                ['Publish Date', date(mission.publish_at, selected.timezone, true)], ['Batas Penerimaan', end ? date(end, selected.timezone, true) : 'Tanpa batas'],
                ['Mission Duration', mission.mission_duration_days == null ? 'Belum tersedia' : `${number(mission.mission_duration_days)} hari sejak assignment`],
            ])),
            section('Brief & Deliverables', el('p', { class: 'mission-brief' }, mission.brief || 'Brief belum tersedia.'),
                evidence.deliverables?.length ? el('ol', { class: 'mission-bullets mission-checklist' }, evidence.deliverables.map(item => el('li', {}, item))) : null, facts([
                ['Bukti yang dikirim', ({ link: 'Link konten', screenshot: 'Screenshot', both: 'Link dan screenshot', either: 'Link atau screenshot', none: 'Tanpa bukti' })[evidence.mode] ?? 'Belum tersedia'],
            ])),
            section('Penerima Misi', missionProgress(mission), collection(api, `/admin/missions/${mission.id}/assignments`, assignment => [
                assignment.name, status(assignment.status), date(assignment.assigned_at, selected.timezone, true), date(assignment.due_at, selected.timezone, true),
            ], { signal, headers: ['KOL', 'Status', 'Diterima pada', `Deadline pribadi (${selected.timezone})`], page: params.get('assignment_page') ?? 1, pageKey: 'assignment_page' })))];
}

let closeOpenMissionMenu = null;

function missionActionsMenu(missionTitle, items) {
    if (!items.length) return null;
    const onOutside = (event) => { if (!wrap.contains(event.target)) close(); };
    const onKey = (event) => { if (event.key === 'Escape') { close(); trigger.focus(); } };
    const onScroll = () => close();
    const close = () => {
        menu.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        document.removeEventListener('click', onOutside, true);
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('scroll', onScroll, true);
        if (closeOpenMissionMenu === close) closeOpenMissionMenu = null;
    };
    const trigger = el('button', { type: 'button', class: 'button button--secondary mission-icon-action mission-more-trigger',
        'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-label': `Aksi lainnya untuk ${missionTitle}`, title: 'Aksi lainnya',
        onClick: () => {
            const opening = menu.hidden;
            closeOpenMissionMenu?.();
            if (!opening) return;
            const rect = trigger.getBoundingClientRect();
            menu.style.top = `${rect.bottom + 6}px`;
            menu.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
            menu.hidden = false;
            trigger.setAttribute('aria-expanded', 'true');
            document.addEventListener('click', onOutside, true);
            document.addEventListener('keydown', onKey);
            document.addEventListener('scroll', onScroll, true);
            closeOpenMissionMenu = close;
        } }, icon('more-vertical'));
    const menu = el('div', { class: 'mission-more-menu', role: 'menu', hidden: true }, items);
    menu.addEventListener('click', () => close());
    const wrap = el('div', { class: 'mission-more-wrap' }, trigger, menu);
    return wrap;
}

function missionFilters(params, counts) {
    const go = (changes) => {
        const next = new URLSearchParams(location.search);
        next.delete('page');
        for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
        navigate(`/admin/missions?${next}`);
    };
    const query = inputField('mission_query', 'Cari nama misi', { type: 'search', required: false, value: params.get('mission_query') ?? '', placeholder: 'Cari nama misi' });
    query.input.before(icon('search'));
    let timer;
    query.input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => go({ mission_query: query.input.value.trim() }), 400);
    });
    const state = ['draft', 'published', 'paused', 'overdue'].includes(params.get('mission_status')) ? params.get('mission_status') : '';
    const chips = el('div', { class: 'kol-status-chips', role: 'group', 'aria-label': 'Tab status misi' },
        [['', 'Semua', null], ['draft', 'Draft', counts?.draft], ['published', 'Published', counts?.published], ['paused', 'Nonaktif', counts?.paused], ['overdue', 'Overdue', counts?.overdue]].map(([value, label, total]) => {
            const chip = button(total == null ? label : `${label} (${number(total)})`, () => go({ mission_status: value }), 'secondary');
            chip.setAttribute('aria-pressed', String(value === state));
            return chip;
        }));
    const sort = inputField('mission_sort', 'Urutkan', { required: false, leadingIcon: 'filter', value: params.has('sort') ? `${params.get('sort')}:${params.get('direction') ?? 'desc'}` : '',
        options: [['', 'Terbaru'], ['title:asc', 'Nama A–Z'], ['deadline_at:asc', 'Deadline terdekat'], ['publish_at:desc', 'Publikasi terbaru']] });
    sort.input.addEventListener('change', () => {
        const [key, direction] = sort.input.value.split(':');
        go({ sort: key, direction: key ? direction : '' });
    });
    return el('form', { class: 'table-tools kol-filters', onSubmit: event => { event.preventDefault(); clearTimeout(timer); go({ mission_query: query.input.value.trim() }); } }, query.node, chips, sort.node);
}

export function adminMissions(context) {
    const { api, selected, signal, params } = context;
    if (!selected) return empty('Master program belum tersedia.');
    const listParams = { program: selected.id, page: params.get('page'), mission_query: params.get('mission_query'), mission_status: params.get('mission_status'), sort: params.get('sort'), direction: params.get('direction') };
    const listQuery = () => new URLSearchParams({ program_id: selected.id, page: params.get('page') ?? 1,
        ...(params.get('mission_query') ? { q: params.get('mission_query') } : {}),
        ...(['draft', 'published', 'paused', 'overdue'].includes(params.get('mission_status')) ? { status: params.get('mission_status') } : {}),
        ...(['title', 'deadline_at', 'publish_at'].includes(params.get('sort')) ? { sort: params.get('sort'), direction: params.get('direction') === 'asc' ? 'asc' : 'desc' } : {}) });
    const editor = (mission, refresh) => remotePanel(() => api.request('/admin/point-rules?active=1', { signal }), result => {
        const { form, submit, draft } = missionForm(context, mission, mission ? refresh : () => navigate(`/admin/missions?program=${selected.id}`), result.data);
        return [el('div', { class: 'mission-editor-actions' }, draft, submit),
            el('div', { class: 'mission-editor' }, section('Detail misi', form), section('Penerima Misi',
                mission ? [el('p', { class: 'mission-assignment-note' }, `${number(mission.recipient_count)} penerima · ${number(mission.submitted_count)} sudah mengirim dari ${number(mission.recipient_count)} assignment.`),
                    mission.recipient_count ? collection(api, `/admin/missions/${mission.id}/assignments`, assignment => el('article', { class: 'list-row stack' },
                        el('strong', {}, assignment.name), status(assignment.status), facts([['Deadline KOL', date(assignment.due_at, selected.timezone, true)]])),
                    { signal, page: params.get('assignment_page') ?? 1, pageKey: 'assignment_page' })
                    : empty('Belum ada penerima. KOL aktif yang memenuhi jadwal akan menerima misi otomatis.')]
                    : el('p', { class: 'mission-assignment-note' }, 'Penerima dibuat otomatis saat misi dipublikasikan.')))];
    }, signal);
    if (params.get('editor') === 'new') return editor(null);
    if (params.has('editor') || params.has('mission')) return remotePanel(() => api.request(`/admin/missions?${new URLSearchParams({ program_id: selected.id, mission: params.get('editor') ?? params.get('mission') })}`, { signal }),
        ({ data }, refresh) => {
            const mission = data[0];
            return mission ? params.has('editor') ? editor(mission, refresh) : adminMissionDetail(context, mission, listParams)
                : empty('Misi tidak tersedia pada halaman ini.');
        }, signal);
    const create = hashLink('Buat misi', '/admin/missions', { ...listParams, editor: 'new' });
    create.className = 'button button--primary';
    return [el('div', { class: 'admin-tools' }, create), remotePanel(
        () => api.request(`/admin/missions?${listQuery()}`, { signal }), (result, refresh) => {
            const missions = result.data;
            const page = Number(params.get('page') ?? 1);
            const rows = missions.map((mission, index) => {
                const view = hashLink(icon('eye'), '/admin/missions', { ...listParams, mission: mission.id });
                view.className = 'button button--secondary mission-icon-action';
                view.setAttribute('aria-label', `Lihat detail ${mission.title}`);
                view.title = `Lihat detail ${mission.title}`;
                const title = el('strong', { class: 'mission-title-link' }, mission.title);
                const edit = hashLink([icon('pencil'), el('span', {}, 'Edit misi')], '/admin/missions', { ...listParams, editor: mission.id });
                edit.className = 'mission-more-item';
                const canToggle = mission.status === 'published' || mission.status === 'paused';
                const activation = canToggle ? el('button', { type: 'button', class: 'mission-more-item', onClick: async () => {
                    const action = mission.status === 'paused' ? 'resume' : 'pause';
                    if (activation.disabled) return;
                    if (action === 'pause' && !await confirmAction('Nonaktifkan misi?',
                        `Nonaktifkan misi "${mission.title}"? KOL yang sedang mengerjakan tidak bisa mengirim submission sampai diaktifkan kembali. Riwayat dan poin yang sudah ada tetap tersimpan.`,
                        'Ya, Nonaktifkan')) return;
                    activation.disabled = true;
                    try {
                        await api.request(`/admin/missions/${mission.id}/activation`, { method: 'POST', signal, body: { action } });
                        if (signal?.aborted) return;
                        showToast(action === 'pause' ? 'Misi dinonaktifkan.' : 'Misi diaktifkan kembali.');
                        await refresh();
                    } catch (error) {
                        if (signal?.aborted) return;
                        showToast(error.message, 'error');
                        activation.disabled = false;
                    }
                } }, icon(mission.status === 'paused' ? 'check' : 'close'), el('span', {}, mission.status === 'paused' ? 'Aktifkan misi' : 'Nonaktifkan misi')) : null;
                const canDelete = mission.status === 'draft' || mission.status === 'paused';
                const remove = canDelete ? el('button', { type: 'button', class: 'mission-more-item mission-more-item--danger', onClick: async () => {
                    if (remove.disabled) return;
                    if (!await confirmAction('Hapus misi?', `Hapus misi "${mission.title}"? Misi diarsipkan dan tidak muncul lagi, sedangkan riwayat submission dan poin tetap tersimpan.`, 'Ya, Hapus', 'danger')) return;
                    remove.disabled = true;
                    try {
                        await api.request(`/admin/missions/${mission.id}`, { method: 'DELETE', signal });
                        if (signal?.aborted) return;
                        showToast('Misi berhasil dihapus.');
                        if (missions.length === 1 && page > 1) {
                            navigate(`/admin/missions?${new URLSearchParams({ ...Object.fromEntries(params), page: String(page - 1) })}`);
                        } else await refresh();
                    } catch (error) {
                        if (signal?.aborted) return;
                        showToast(error.committed ? 'Perubahan telah diproses. Muat ulang daftar sebelum mencoba kembali.' : error.message, 'error');
                        remove.disabled = !!error.committed;
                    }
                } }, icon('trash'), el('span', {}, 'Hapus misi')) : null;
                return [number((result.from ?? ((page - 1) * (result.per_page ?? 15) + 1)) + index),
                    title,
                    missionTypeLabels[mission.type] ?? mission.type,
                    el('div', { class: 'kol-period mission-schedule' }, el('span', {}, `Publikasi: ${date(mission.publish_at, selected.timezone)}`),
                        el('small', {}, `${mission.mission_duration_days == null ? 'Durasi -' : `${number(mission.mission_duration_days)} hari`} · ${mission.assignment_end_at ?? mission.deadline_at ? `s.d. ${date(mission.assignment_end_at ?? mission.deadline_at, selected.timezone)}` : 'tanpa batas'}`)),
                    number(mission.point_value), missionProgress(mission), mission.overdue ? el('span', { class: 'status status--error' }, 'Overdue') : status(mission.status),
                    el('div', { class: 'mission-row-actions' }, view, missionActionsMenu(mission.title, [edit, activation, remove].filter(Boolean)))];
            });
            const paging = el('nav', { class: 'kol-pagination', 'aria-label': 'Halaman daftar misi' },
                el('p', {}, missions.length ? `Halaman ${number(page)} · ${number(missions.length)} misi` : 'Belum ada misi dalam program'));
            for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
                if (result[key]) paging.append(hashLink(label, '/admin/missions', { ...listParams, page: new URL(result[key], location.origin).searchParams.get('page') }));
            }
            const list = el('div', { class: 'kol-list mission-list stack' },
                el('p', { class: 'kol-scroll-hint' }, 'Geser tabel untuk melihat semua kolom.'),
                table(['No', 'Nama Misi', 'Tipe Misi', 'Periode/Jadwal', 'Poin', 'Submission Progress', 'Status', 'Aksi'], rows), paging);
            return [missionFilters(params, result.counts), list];
        }, signal)];
}

export function adminReview(context) {
    const { api, signal, params } = context;
    const waiting = value => {
        if (!value) return 'Belum tersedia';
        const instant = new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value.replace(' ', 'T')}Z`);
        if (Number.isNaN(instant.getTime())) return 'Belum tersedia';
        const minutes = Math.max(0, Math.floor((Date.now() - instant.getTime()) / 60000));
        return minutes >= 1440 ? `${number(Math.floor(minutes / 1440))} hari lalu` : minutes >= 60 ? `${number(Math.floor(minutes / 60))} jam lalu` : minutes ? `${number(minutes)} menit lalu` : 'Baru saja';
    };
    const reviewStatus = ['submitted', 'approved', 'rejected'].includes(params.get('status')) ? params.get('status') : 'submitted';
    const count = el('span', {}, '…');
    const type = inputField('review_type', 'Filter tipe misi', { required: false, value: params.get('type') ?? '', options: [['', 'Semua Misi'], ['reels', 'Instagram Reels'], ['instagram_story', 'Instagram Story'], ['tiktok', 'TikTok']] });
    type.node.classList.add('review-mission-filter');
    type.node.append(el('span', { class: 'review-filter-icon', 'aria-hidden': 'true' }, icon('filter')), el('span', { class: 'review-filter-chevron', 'aria-hidden': 'true' }));
    type.input.addEventListener('change', () => {
        const query = new URLSearchParams(params);
        if (type.input.value) query.set('type', type.input.value); else query.delete('type');
        query.delete('assignment');
        query.delete('page');
        query.delete('history_page');
        navigate(`/admin/submissions${query.size ? `?${query}` : ''}`);
    });
    const filters = el('nav', { class: 'review-status-filters', 'aria-label': 'Status submission' },
        ['submitted', 'approved', 'rejected'].map(value => {
            const query = Object.fromEntries([...params].filter(([key]) => !['assignment', 'page', 'history_page'].includes(key)));
            const active = value === reviewStatus;
            const link = hashLink([value[0].toUpperCase() + value.slice(1), active ? count : null], '/admin/submissions', { ...query, status: value });
            link.className = `review-filter${active ? ' review-filter--active' : ''}`;
            if (active) link.setAttribute('aria-current', 'page');
            return link;
        }));
    const detail = el('section', { class: 'review-detail', 'aria-label': 'Detail submission' }, empty('Memuat antrean submission.'));
    let selectedAssignment = params.get('assignment');
    const requestParams = new URLSearchParams({ status: reviewStatus, page: params.get('page') ?? '1',
        per_page: params.get('per_page') ?? '20', ...(type.input.value ? { type: type.input.value } : {}) });
    let refreshQueue;
    let queueRequest;
    let detailController;
    let detailKey;
    const items = [];
    const loadDetail = (id, historyPage = 1) => {
        const key = `${id}:${historyPage}`;
        if (signal?.aborted || key === detailKey) return;
        detailController?.abort();
        detailController = new AbortController();
        detailKey = key;
        selectedAssignment = id;
        items.forEach(([itemId, link]) => itemId === id ? link.setAttribute('aria-current', 'page') : link.removeAttribute('aria-current'));
        const query = new URLSearchParams(params);
        query.set('assignment', id);
        if (Number(historyPage) > 1) query.set('history_page', historyPage); else query.delete('history_page');
        replaceRoute(`/admin/submissions?${query}`);
        adminBackNavigation(document.getElementById('main-content'), '/admin/submissions', query);
        detail.replaceChildren(missionDetail({ api, path: `/admin/mission-assignments/${id}`, signal: detailController.signal,
            admin: true, timezone: 'Asia/Jakarta', historyPage,
            onHistoryPage: page => selectDetail(id, page),
            onReviewed: () => {
                detailController.abort();
                detailKey = null;
                selectedAssignment = null;
                query.delete('assignment');
                query.delete('history_page');
                replaceRoute(`/admin/submissions?${query}`);
                adminBackNavigation(document.getElementById('main-content'), '/admin/submissions', query);
                detail.replaceChildren(empty('Memuat antrean submission.'));
                refreshQueue?.();
            } }));
    };
    const selectDetail = (id, historyPage = 1) => {
        if (detail.querySelector('form[aria-busy]')) return;
        if (`${id}:${historyPage}` === detailKey) return;
        if (detail.querySelector('form[data-dirty]') && !window.confirm('Masukan belum tersimpan. Tinggalkan detail ini?')) return;
        loadDetail(id, historyPage);
    };
    const queue = el('section', { class: 'panel review-queue', 'aria-label': 'Antrean submission' }, remotePanel(() => {
        queueRequest ??= api.request(`/admin/mission-submissions?${requestParams}`, { signal }).catch(error => {
            if (!signal?.aborted && !detailKey) detail.replaceChildren(empty('Daftar submission belum tersedia. Muat kembali antrean.'));
            throw error;
        }).finally(() => { queueRequest = null; });
        return queueRequest;
    }, (result, refresh) => {
        refreshQueue = refresh;
        count.textContent = number(result.data.length);
        items.length = 0;
        const rows = result.data.map(assignment => {
            const memberAvatar = avatar(assignment.member_name);
            memberAvatar.className = 'review-queue-avatar';
            const link = hashLink([
                memberAvatar,
                el('div', { class: 'review-queue-copy' }, el('strong', {}, assignment.member_name), el('p', {}, assignment.title)),
                el('span', { class: 'review-queue-wait', 'data-submitted-at': assignment.submitted_at }, waiting(assignment.submitted_at)),
                el('span', { class: 'review-queue-version' }, assignment.submission_version == null ? 'Pengajuan belum tersedia' : `Pengajuan #${number(assignment.submission_version)}`,
                    ' · ', el('time', {}, `${date(assignment.submitted_at, 'Asia/Jakarta', true)} WIB`)),
            ], '/admin/submissions', { ...Object.fromEntries([...params].filter(([key]) => key !== 'history_page')), assignment: assignment.id });
            link.className = 'review-queue-item';
            link.addEventListener('click', event => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                selectDetail(assignment.id);
            });
            items.push([assignment.id, link]);
            return link;
        });
        const selected = result.data.find(item => item.id === selectedAssignment)?.id ?? result.data[0]?.id;
        items.forEach(([id, link]) => { if (id === selected) link.setAttribute('aria-current', 'page'); });
        if (selected) loadDetail(selected, selected === params.get('assignment') ? params.get('history_page') ?? 1 : 1);
        else {
            detailController?.abort();
            detailKey = null;
            selectedAssignment = null;
            const query = new URLSearchParams(params);
            query.delete('assignment');
            query.delete('history_page');
            replaceRoute(`/admin/submissions${query.size ? `?${query}` : ''}`);
            detail.replaceChildren(empty('Tidak ada submission untuk ditinjau pada halaman ini.'));
        }
        const paging = el('nav', { class: 'state-actions review-queue-pagination', 'aria-label': 'Halaman submission' },
            el('span', {}, `Halaman ${number(result.current_page)} · ${number(result.data.length)} submission`));
        for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
            if (!result[key]) continue;
            const query = Object.fromEntries([...params].filter(([name]) => !['assignment', 'history_page'].includes(name)));
            paging.append(hashLink(label, '/admin/submissions', { ...query, page: new URL(result[key], location.origin).searchParams.get('page') }));
        }
        return [el('div', { class: 'review-queue-scroll', tabindex: '0', 'aria-label': 'Daftar submission' }, rows.length ? rows : empty('Tidak ada submission untuk filter ini.')), paging];
    }, signal));
    const clock = setInterval(() => {
        queue.querySelectorAll('[data-submitted-at]').forEach(item => { item.textContent = waiting(item.dataset.submittedAt); });
    }, 60000);
    signal?.addEventListener('abort', () => { clearInterval(clock); detailController?.abort(); }, { once: true });
    return el('div', { class: 'submission-review' },
        el('div', { class: 'review-toolbar' }, filters, type.node),
        el('div', { class: 'review-grid' }, queue, detail));
}

export function adminReports(context) {
    const { api, selected, signal, params } = context;
    if (!selected) return empty('Program belum tersedia.');
    const path = `/admin/programs/${selected.id}/participation`;
    const route = '/admin/reports';
    const view = reportView(params);
    const navigation = el('nav', { class: 'points-tabs reports-tabs', 'aria-label': 'Submenu Report' },
        [['analytics', 'Analytic Programs'], ['participation', 'Partisipasi Member KOL']].map(([value, label]) => {
            const link = hashLink(label, route, { ...Object.fromEntries([...params].filter(([key]) => !['member', 'history_page'].includes(key))), view: value });
            if (view === value) link.setAttribute('aria-current', 'page');
            return link;
        }));
    if (view === 'analytics') return el('div', { class: 'reports-page stack' }, navigation, reportAnalytics(context));
    const listParams = Object.fromEntries([...params].filter(([key]) => !['member', 'history_page'].includes(key)));
    listParams.view = 'participation';
    listParams.status = params.has('status') ? params.get('status') : 'active';
    const requestParams = new URLSearchParams(params.has('member')
        ? { member: params.get('member') }
        : { page: params.get('page') ?? '1', q: params.get('q') ?? '', status: listParams.status ?? '' });
    const participation = remotePanel(() => api.request(`${path}?${requestParams}`, { signal }), (result) => {
        if (params.has('member')) {
            const member = result.data[0];
            return [member ? el('div', { class: 'kol-detail-grid reports-participation-detail' },
                section('Informasi KOL', facts([
                    ['Nama KOL', member.name], ['Program', selected.name],
                    ['Periode program', `${date(member.start_date)} – ${date(member.end_date)}`],
                    ['Status kerja sama', status(member.status)],
                    ['Timezone laporan', 'WIB'],
                    ...(member.deleted_at ? [['Tanggal penghapusan', date(member.deleted_at, 'Asia/Jakarta', true)]] : []),
                ])),
                el('section', { class: 'panel stack reports-participation-summary', 'aria-labelledby': 'participation-summary-title' },
                    el('h2', { id: 'participation-summary-title' }, 'Rekap Partisipasi'),
                    el('div', { class: 'participation-summary-grid' },
                        el('article', { class: 'participation-summary-card' }, el('h3', {}, 'Hari Program'),
                            el('strong', { class: 'participation-summary-value' }, kolProgramDay(member))),
                        el('article', { class: 'participation-summary-card submission-tracker' }, el('h3', {}, 'Total Check-in Valid'),
                            el('strong', { class: 'participation-summary-value' }, member.progress?.checkins ? number(member.progress.checkins.completed) : 'Belum tersedia'),
                            el('span', { class: 'participation-summary-caption' }, kolCheckinProgress(member)),
                            member.progress?.checkins?.percentage != null ? el('progress', { max: 100, value: member.progress.checkins.percentage, 'aria-label': 'Persentase check-in program' }) : null,
                            el('p', {}, `${number(member.checkins)} check-in tercatat`)),
                        el('article', { class: 'participation-summary-card' }, el('h3', {}, 'Misi Selesai'),
                            el('strong', { class: 'participation-summary-value' }, member.progress?.missions ? `${number(member.progress.missions.completed)}/${number(member.progress.missions.total)}` : 'Belum tersedia'),
                            el('p', {}, 'Approved / total assignment'), el('p', {}, `${number(member.submitted_missions)} misi Submitted`)),
                        el('article', { class: 'participation-summary-card' }, el('h3', {}, 'Saldo Poin'),
                            el('strong', { class: 'participation-summary-value' }, member.point_balance == null ? 'Belum tersedia' : number(member.point_balance)))),
                    el('p', { class: 'participation-summary-last' }, `Check-in terakhir: ${member.last_checkin_at ? date(member.last_checkin_at, 'Asia/Jakarta', true) : 'Belum ada check-in'}`)),
                Object.assign(section('Riwayat Partisipasi',
                    collection(api, `/admin/program-members/${member.id}/checkins`, entry => [
                        date(entry.checkin_date), date(entry.checked_in_at, 'Asia/Jakarta', true),
                        status('Tercatat'), entry.source,
                    ], { signal, headers: ['Tanggal Check-in', 'Waktu', 'Status', 'Sumber'], pageKey: 'history_page', page: params.get('history_page') ?? 1 })),
                { className: 'panel stack kol-participation' }),
            ) : empty('Detail partisipasi tidak ditemukan dalam program ini.')];
        }
        const go = (changes) => navigate(`${route}?${new URLSearchParams({ ...listParams, ...changes, page: '1' })}`);
        const query = inputField('q', 'Cari nama KOL', { required: false, type: 'search', value: params.get('q') ?? '', placeholder: 'Cari nama KOL' });
        query.input.before(icon('search'));
        query.input.addEventListener('input', debounce(() => go({ q: query.input.value.trim() })));
        const chips = el('div', { class: 'tabs participation-status', role: 'group', 'aria-label': 'Filter status KOL' },
            [['', 'Semua'], ['active', 'Active'], ['inactive', 'Inactive']].map(([value, label]) => {
                const chip = button(label, () => go({ status: value, q: query.input.value.trim() }), 'secondary');
                chip.setAttribute('aria-pressed', String((listParams.status ?? '') === value));
                return chip;
            }));
        const filters = el('form', { class: 'table-tools kol-filters participation-toolbar reports-table-toolbar', onSubmit: event => {
            event.preventDefault();
            go({ q: query.input.value.trim() });
        } }, query.node, button('Cari', () => go({ q: query.input.value.trim() }), 'secondary'), chips);
        const page = Number(result.current_page ?? 1);
        const paging = el('nav', { class: 'kol-pagination', 'aria-label': 'Halaman partisipasi' },
            el('p', {}, `Halaman ${number(page)} · ${number(result.data.length)} KOL`));
        for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
            if (result[key]) paging.append(hashLink(label, route, { ...listParams, page: new URL(result[key], location.origin).searchParams.get('page') }));
        }
        const rows = result.data.map((member, index) => [
            number((page - 1) * result.per_page + index + 1),
            el('div', { class: 'kol-identity' }, el('strong', {}, member.name)),
            kolProgramDay(member), number(member.progress.checkins.completed), kolCheckinProgress(member),
            member.last_checkin_at ? date(member.last_checkin_at, 'Asia/Jakarta', true) : 'Belum ada check-in',
            status(member.status === 'active' ? 'active' : 'inactive'), hashLink('Detail', route, { ...listParams, member: member.id }),
        ]);
        const caption = el('h2', {}, 'Partisipasi Member KOL');
        const exportFilters = new URLSearchParams({ q: params.get('q') ?? '', status: listParams.status });
        const exportControl = downloadButton(api, [icon('file-download'), 'Export CSV Partisipasi'], `/api${path}/export?${exportFilters}`, 'hai-reports-participation.csv', signal);
        const list = el('div', { class: 'kol-list stack' },
                el('p', { class: 'kol-scroll-hint' }, 'Geser tabel untuk melihat semua kolom.'),
                table(['No', 'Nama KOL', 'Hari Program', 'Total Check-in', 'Persentase Check-in', 'Check-in Terakhir', 'Status', 'Detail'], rows), paging);
        exportControl.classList.add('participation-export');
        return el('div', { class: 'admin-participation stack' },
            el('div', { class: 'participation-header' }, caption, exportControl), filters, list);
    }, signal);
    return el('div', { class: 'reports-page stack' }, navigation, participation);
}

function ruleForm(context, rule, refresh) {
    const { api, signal } = context;
    const name = rule
        ? inputField('event_type', 'Nama aturan poin', { value: missionTypeLabels[rule.event_type] ?? rule.event_type, readOnly: true })
        : inputField('event_type', 'Aturan Poin', { maxlength: 100, placeholder: 'Contoh: Instagram Reels',
            help: `Nama aturan: ${eventTypes.map(event => missionTypeLabels[event] ?? event).join(', ')}.` });
    return mutationForm({ api, path: `/admin/point-rules${rule ? `/${rule.id}` : ''}`, method: rule ? 'PUT' : 'POST', signal, idempotent: true, label: 'Simpan Perubahan', fields: [
        name, inputField('points', 'Nilai poin', { type: 'number', value: rule?.points, min: 0, max: 1000000, step: 1 }), checkField('ranking_eligible', 'Eligible leaderboard', { checked: rule?.ranking_eligible }),
    ], body: values => {
        const entered = values.event_type.trim().toLowerCase();
        const event = rule?.event_type ?? eventTypes.find(key => key === entered || (missionTypeLabels[key] ?? key).toLowerCase() === entered);
        if (!event) throw new Error('Nama aturan poin tidak dikenali. Gunakan salah satu nama aturan yang tercantum.');
        return { event_type: event, points: Number(values.points), ranking_eligible: values.ranking_eligible };
    },
    confirm: 'Simpan versi baru? Misi dengan aturan dinamis memakai nilai terbaru saat approval. Reward published mission lama dan transaksi historis dipertahankan.', onSuccess: refresh });
}

export function adminPoints(context) {
    const { api, signal, params, selected } = context;
    const view = ['rules', 'leaderboard'].includes(params.get('view')) ? params.get('view') : 'ledger';
    const navigation = el('nav', { class: 'points-tabs', 'aria-label': 'Points & Leaderboard' }, [['ledger', 'Ledger'], ['leaderboard', 'Leaderboard'], ['rules', 'Aturan Poin']].map(([value, label]) => {
        const link = hashLink(label, '/admin/points', { ...Object.fromEntries([...params].filter(([key]) => ['program', 'program_page', 'member'].includes(key))), view: value === 'ledger' ? '' : value });
        if (view === value) link.setAttribute('aria-current', 'page');
        return link;
    }));
    const caption = el('p', { class: 'points-caption' }, view === 'rules' ? 'Kelola versi aturan poin · ledger dan assignment historis mempertahankan snapshot.' : 'Riwayat poin dan koreksi beralasan · saldo wallet berbeda dari poin ranking.');
    if (view === 'rules') {
        const ruleParams = { ...Object.fromEntries([...params].filter(([key]) => ['program', 'program_page', 'rule_page'].includes(key))), view: 'rules' };
        const saved = () => {
            showToast('Perubahan aturan poin berhasil disimpan.');
            navigate(`/admin/points?${new URLSearchParams({ ...ruleParams, rule_page: '1' })}`);
        };
        if (params.has('rule')) {
            const editor = params.get('rule');
            return el('div', { class: 'admin-points points-rules-page' },
                caption, el('div', { class: 'points-toolbar' }, navigation),
                editor === 'new' ? el('div', { class: 'point-rule-editor stack' }, section('Buat versi aturan', ruleForm(context, null, saved)))
                    : remotePanel(() => api.request(`/admin/point-rules?${new URLSearchParams({ rule: editor })}`, { signal }), result => {
                        const rule = result.data.find(item => item.id === editor && eventTypes.includes(item.event_type));
                        if (!rule) return empty('Aturan tidak tersedia. Kembali ke Aturan Poin untuk memilih aturan.');
                        if (!rule.is_active) return empty('Versi aturan ini sudah menjadi riwayat dan tidak dapat diedit.');
                        return el('div', { class: 'point-rule-editor stack' },
                            section('Edit aturan poin', el('div', { class: 'reward-admin-heading' }, el('h3', {}, missionTypeLabels[rule.event_type] ?? rule.event_type), status('active')),
                                facts([['Efektif mulai (UTC)', date(rule.effective_from, 'UTC', true)], ['Efektif sampai (UTC)', rule.effective_until ? date(rule.effective_until, 'UTC', true) : 'Terbuka']]),
                                ruleForm(context, rule, saved)));
                    }, signal));
        }
        const rules = remotePanel(() => api.request(`/admin/point-rules?active=1&page=${params.get('rule_page') ?? 1}`, { signal }), (result, refresh) => {
            const visible = result.data.filter(rule => eventTypes.includes(rule.event_type));
            const paging = el('nav', { class: 'state-actions', 'aria-label': 'Halaman aturan poin' });
            for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
                if (result[key]) paging.append(hashLink(label, '/admin/points', { ...ruleParams, rule_page: new URL(result[key], location.origin).searchParams.get('page') }));
            }
            return [visible.length ? el('div', { class: 'point-rules-grid' }, visible.map(rule => {
                const edit = rule.is_active ? hashLink(icon('pencil'), '/admin/points', { ...ruleParams, rule: rule.id })
                    : el('button', { type: 'button', disabled: true }, icon('pencil'));
                edit.className = 'button button--secondary mission-icon-action';
                edit.setAttribute('aria-label', `Edit ${rule.event_type}`);
                edit.title = rule.is_active ? 'Edit' : 'Edit tidak tersedia untuk versi riwayat';
                const remove = button(icon('trash'), () => { dialog.showModal(); cancel.focus(); }, 'secondary');
                remove.classList.add('mission-icon-action');
                remove.disabled = !rule.is_active;
                remove.setAttribute('aria-label', `Hapus ${rule.event_type}`);
                remove.title = rule.is_active ? 'Hapus' : 'Aturan sudah nonaktif; riwayat dipertahankan';
                const cancel = button('Batal', () => dialog.close(), 'secondary');
                const dialog = el('dialog', { class: 'auth-dialog point-rule-delete-dialog', 'aria-label': `Hapus aturan ${rule.event_type}` },
                    el('h2', {}, 'Hapus aturan poin?'),
                    el('p', {}, `Aturan ${rule.event_type} akan dinonaktifkan. Versi aturan dan transaksi historis tetap disimpan.`),
                    mutationForm({ api, path: `/admin/point-rules/${rule.id}`, method: 'DELETE', signal, label: 'Hapus',
                        onSuccess: async () => { dialog.close(); await refresh(); } }), cancel);
                dialog.addEventListener('cancel', event => { if (dialog.querySelector('form[aria-busy]')) event.preventDefault(); });
                dialog.addEventListener('close', () => {
                    const form = dialog.querySelector('form');
                    form.reset(); delete form.dataset.dirty;
                    if (!signal?.aborted && remove.isConnected) remove.focus();
                });
                const observer = new MutationObserver(() => { cancel.disabled = dialog.querySelector('form').hasAttribute('aria-busy'); });
                observer.observe(dialog.querySelector('form'), { attributes: true, attributeFilter: ['aria-busy'] });
                signal?.addEventListener('abort', () => { observer.disconnect(); if (dialog.open) dialog.close(); }, { once: true });
                return el('article', { class: 'panel stack point-rule-card' },
                el('div', { class: 'reward-admin-heading' }, el('h2', {}, missionTypeLabels[rule.event_type] ?? rule.event_type), status(rule.is_active ? 'active' : 'Riwayat')),
                el('p', { class: 'point-rule-value' }, el('strong', {}, number(rule.points)), ' poin'),
                el('p', { class: 'point-rule-meta' }, rule.ranking_eligible ? 'Eligible leaderboard' : 'Non-ranking'),
                el('p', { class: 'point-rule-meta' }, `Mulai ${date(rule.effective_from, 'UTC', true)} UTC`),
                rule.effective_until ? el('p', { class: 'point-rule-meta' }, `Sampai ${date(rule.effective_until, 'UTC', true)} UTC`) : null,
                el('div', { class: 'point-rule-actions' }, edit, remove), dialog);
            })) : empty('Belum ada aturan Phase 1 pada halaman ini.'), paging.childNodes.length ? paging : null];
        }, signal);
        return el('div', { class: 'admin-points points-rules-page' },
            caption, el('div', { class: 'points-toolbar' }, navigation, hashLink('Buat versi aturan', '/admin/points', { ...ruleParams, rule: 'new' })), rules);
    }
    if (view === 'leaderboard') return el('div', { class: 'admin-points points-leaderboard-page' }, caption, el('div', { class: 'points-toolbar' }, navigation),
        selected ? leaderboardPanel({ ...context, path: `/admin/programs/${selected.id}`, routePath: '/admin/points', key: 'program' }) : empty('Program belum tersedia.'));
    if (params.has('member')) return el('div', { class: 'admin-points points-ledger-page' }, caption, el('div', { class: 'points-toolbar' }, navigation),
        walletPanel({ ...context, path: `/admin/program-members/${params.get('member')}`, admin: true, timezone: 'UTC' }));
    const search = inputField('q', 'Cari nama KOL', { type: 'search', required: false, value: params.get('q') ?? '', placeholder: 'Cari nama KOL', maxlength: 100 });
    const searchForm = el('form', { class: 'points-search', role: 'search' }, search.node, icon('search'));
    const applySearch = () => {
        const query = new URLSearchParams(params);
        query.delete('page');
        if (search.input.value.trim()) query.set('q', search.input.value.trim()); else query.delete('q');
        navigate(`/admin/points${query.size ? `?${query}` : ''}`);
    };
    const searchLater = debounce(applySearch);
    search.input.addEventListener('input', searchLater);
    searchForm.addEventListener('submit', event => { event.preventDefault(); searchLater.cancel(); applySearch(); });
    const page = params.get('page') ?? '1';
    const members = remotePanel(() => api.request(`/admin/program-members?page=${page}&q=${encodeURIComponent(params.get('q') ?? '')}`, { signal }), result => {
        const paging = el('nav', { class: 'kol-pagination', 'aria-label': 'Halaman wallet KOL' }, el('p', {}, `Halaman ${number(page)} · ${number(result.data.length)} KOL`));
        for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
            if (result[key]) paging.append(hashLink(label, '/admin/points', { ...Object.fromEntries(params), page: new URL(result[key], location.origin).searchParams.get('page') }));
        }
        return [el('p', { class: 'points-table-caption' }, 'Pilih KOL untuk melihat wallet dan ledger · seluruh program'),
            table(['No', 'Nama KOL', 'Program', 'Ledger'], result.data.map((member, index) => [
                number((result.from ?? ((Number(page) - 1) * (result.per_page ?? 25) + 1)) + index), el('strong', {}, member.user.name), member.program.name,
                hashLink('Buka ledger', '/admin/points', { ...Object.fromEntries(params), member: member.id }),
            ])), paging];
    }, signal);
    return el('div', { class: 'admin-points points-wallet-picker' }, caption,
        el('div', { class: 'points-header-actions' }, el('button', { type: 'button', class: 'button button--secondary', disabled: true, title: 'Ekspor ledger belum tersedia dari API.' }, icon('file-download'), 'Ekspor CSV')),
        el('div', { class: 'points-toolbar' }, navigation, searchForm),
        el('section', { class: 'points-table-card', 'aria-label': 'Pilih wallet KOL' }, members));
}

export function adminDashboard(context) {
    const { api, selected, signal, params } = context;
    if (!selected) return empty('Master program belum tersedia.');
    const dashboardPath = `/admin/programs/${selected.id}/dashboard`;
    return remotePanel(() => api.request(dashboardPath, { signal }), ({ data }) => {
        let period = 'week', initialTrend = data.checkin_trend, refreshTrend;
        const controls = el('div', { class: 'participation-status dashboard-trend-period', role: 'group', 'aria-label': 'Periode tren check-in' });
        for (const [value, label] of [['week', 'Week'], ['month', 'Month']]) {
            const control = button(label, () => {
                if (period === value || !refreshTrend) return;
                period = value;
                for (const item of controls.children) item.setAttribute('aria-pressed', String(item === control));
                refreshTrend();
            }, 'secondary');
            control.setAttribute('aria-pressed', String(value === period));
            controls.append(control);
        }
        const trend = remotePanel(() => {
            if (initialTrend) {
                const checkin_trend = initialTrend;
                initialTrend = null;
                return Promise.resolve({ data: { checkin_trend } });
            }
            return api.request(`${dashboardPath}?period=${period}&only=checkin_trend`, { signal });
        }, ({ data: chart }, refresh) => {
            refreshTrend = refresh;
            const month = period === 'month';
            const days = chart.checkin_trend;
            const maximum = Math.max(1, ...days.map(day => day.checkins));
            const average = days.length ? days.reduce((sum, day) => sum + day.checkins, 0) / days.length : 0;
            return [el('p', {}, `Jumlah check-in · ${month ? 30 : 7} hari terakhir · WIB`, el('strong', { class: 'dashboard-trend-average' }, `rata-rata ${number(Math.round(average * 10) / 10)}/hari`)),
                el('ol', { class: `checkin-trend${month ? ' checkin-trend--month' : ''}`, 'aria-label': 'Check-in harian program terpilih' }, days.map((day, index) => {
                    const label = `${date(day.date)}: ${number(day.checkins)} check-in`;
                    return el('li', { class: month && index % 7 !== 0 && index !== 29 ? 'trend-tick--quiet' : '', title: label },
                        el('strong', {}, number(day.checkins)),
                        el('div', { class: 'trend-bar', role: 'img', 'aria-label': label },
                            el('span', { style: `height:${day.checkins / maximum * 100}%` })),
                        el('span', {}, new Intl.DateTimeFormat('id-ID', { day: 'numeric', ...(month ? {} : { month: 'short' }), timeZone: 'UTC' }).format(new Date(`${day.date}T12:00:00Z`))));
                }))];
        }, signal);
        trend.classList.add('dashboard-trend-body');
        const reportsLink = hashLink([el('span', {}, 'Buka Reports'), icon('arrow-right')], '/admin/reports', Object.fromEntries(params));
        reportsLink.className = 'dashboard-link';
        const trendCard = el('section', { class: 'panel stack' },
            el('div', { class: 'dashboard-trend-heading' }, el('h2', {}, 'Tren check-in harian'), controls),
            trend, reportsLink);
        const daysLeft = dueAt => Math.ceil((Date.parse(dueAt) - Date.parse(data.today)) / 86400000);
        const urgency = days => days <= 1 ? 'danger' : days <= 3 ? 'warning' : 'neutral';
        return [
        el('div', { class: 'dashboard-heading' },
            el('p', { class: 'admin-scope' }, `${date(data.today, data.timezone)} · ${selected.name} · ${data.timezone}`)),
        el('div',{class:'admin-kpis'},
            kpi('Submission perlu ditinjau',data.pending_submissions,'missions','/admin/submissions',{program:selected.id},{tone:'action',active:data.pending_submissions>0}),
            kpi('Check-in Compliance',data.summary?.checkin_compliance == null ? '—' : `${number(data.summary.checkin_compliance)}%`,'calendar','/admin/reports',{program:selected.id},{tone:'medium'}),
            kpi('KOL aktif',data.active_kols,'people','/admin/members',{program:selected.id,kol_status:'active'},{tone:'soft'}),
            kpi('Total Poin',number(data.leaderboard_points_total ?? 0),'wallet','/admin/points',{program:selected.id,view:'leaderboard'},{tone:'dark'})),
        el('div',{class:'dashboard-columns'},
            trendCard,
            (() => {
                const seeAll = hashLink([el('span', {}, 'Lihat semua'), icon('arrow-right')], '/admin/missions', Object.fromEntries(params));
                seeAll.className = 'dashboard-link';
                return section('Misi jatuh tempo',data.due_missions.length ? data.due_missions.map(mission => {
                    const left = daysLeft(mission.due_at);
                    return el('article',{class:`deadline-row deadline-row--${urgency(left)}`},
                        el('div',{class:'deadline-row-head'},el('strong',{},mission.title),
                            el('span',{class:'deadline-badge'},left < 0 ? 'Lewat tenggat' : left === 0 ? 'Jatuh tempo hari ini' : `${number(left)} hari lagi`)),
                        el('p',{},`Deadline terdekat: ${date(mission.due_at,data.timezone,true)}`),
                        el('div',{class:'submission-tracker'},
                            el('span',{},`${number(mission.submitted_count)}/${number(mission.recipient_count)} terkirim`),
                            el('progress',{value:mission.submitted_count,max:mission.recipient_count,'aria-label':`Assignment terkirim untuk ${mission.title}`})));
                })
                    : empty('Tidak ada misi jatuh tempo dalam 7 hari.'),seeAll);
            })()),
        (() => {
            const reviewQueue = section('Antrean review terbaru',
                table(['No.','Misi','Tenggat','Status','Aksi'],data.review_queue.map((assignment,index) => [number(index + 1),assignment.title,date(assignment.due_at,data.timezone,true),status(assignment.status),
                    hashLink([icon('eye'),'Review'],'/admin/submissions',{program:selected.id,assignment:assignment.id})])));
            reviewQueue.classList.add('dashboard-review-queue');
            return reviewQueue;
        })()
        ];
    },signal);
}

function kpi(label,value,glyph,path,params,{tone='neutral',active=true}={}) {
    const card = hashLink([icon(glyph),el('h2',{},label),el('strong',{class:'metric'},typeof value === 'string' ? value : number(value))],path,params);
    card.className = `panel admin-kpi admin-kpi--${tone}${active ? '' : ' admin-kpi--calm'}`;
    return card;
}

export function adminProfile({ api, signal, onAccountChange }) {
    const passwordField = (name, label, autocomplete, attributes = {}) => {
        const field = inputField(name, label, { type: 'password', maxlength: 72, autocomplete, ...attributes });
        field.node.classList.add('admin-password-field');
        field.node.append(passwordToggle(field.input));
        return field;
    };
    return remotePanel(() => api.request('/me', { signal }), ({ data }) => {
        const passwordFields = [passwordField('current_password', 'Kata sandi saat ini', 'current-password', { maxlength: 255 }),
            passwordField('password', 'Kata sandi baru', 'new-password', { minlength: 8, help: passwordHint }),
            passwordField('password_confirmation', 'Konfirmasi kata sandi baru', 'new-password')];
        bindPasswordValidation(passwordFields[1], passwordFields[2]);
        const profilePanel = section('Profil', mutationForm({ api, path: '/admin/account', method: 'PATCH', signal, label: 'Simpan Perubahan', notify: null,
            fields: [inputField('name', 'Nama Admin', { value: data.name, maxlength: 255, autocomplete: 'name' }),
                inputField('email', 'Email', { type: 'email', value: data.email, maxlength: 255, autocomplete: 'email', spellcheck: 'false' })],
            onSuccess: ({ data: updated }) => onAccountChange(updated),
        }));
        const passwordPanel = section('Password', mutationForm({ api, path: '/admin/account/password', method: 'PATCH', signal, label: 'Ubah Password', notify: null,
            fields: passwordFields,
            successMessage: 'Kata sandi berhasil diperbarui.',
            body: values => {
                const error = passwordError(values.password, values.password_confirmation);
                if (error) throw new Error(error);
                return values;
            },
            onSuccess: () => passwordFields.forEach(({ input }) => { input.value = ''; }),
        }));
        passwordPanel.hidden = true;
        const tabs = [['Profil', 'profile', profilePanel], ['Password', 'lock', passwordPanel]].map(([label, glyph, panel], index) => {
            const tab = el('button', { type: 'button', role: 'tab', id: `admin-settings-tab-${index}`, 'aria-controls': `admin-settings-panel-${index}`,
                'aria-selected': index === 0 ? 'true' : 'false', tabindex: index === 0 ? '0' : '-1' }, icon(glyph), el('span', {}, label));
            panel.id = `admin-settings-panel-${index}`;
            panel.setAttribute('role', 'tabpanel');
            panel.setAttribute('aria-labelledby', tab.id);
            tab.addEventListener('click', () => {
                tabs.forEach((item, position) => {
                    item.setAttribute('aria-selected', item === tab ? 'true' : 'false');
                    item.tabIndex = item === tab ? 0 : -1;
                    [profilePanel, passwordPanel][position].hidden = item !== tab;
                });
            });
            return tab;
        });
        const tablist = el('div', { class: 'admin-settings-tabs', role: 'tablist', 'aria-label': 'Pengaturan akun' }, tabs);
        tablist.addEventListener('keydown', (event) => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault();
            const next = tabs[(tabs.indexOf(document.activeElement) + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
            next.click();
            next.focus();
        });
        return el('div', { class: 'admin-settings' },
            tablist, profilePanel, passwordPanel,
        );
    }, signal);
}
