import { el, icon, button } from '../components/ui.js';
import { navigate, replaceRoute } from '../routing/history.js';
import { inputField, mutationForm } from '../components/forms.js';
import { section, facts, date, number, remotePanel, collection, hashLink, downloadButton, safeUrl, empty, uuidPattern } from '../components/data.js';
import { checkinState, checkinLegend } from '../components/checkin-calendar.js';
import { requireConsent } from './member.js';
import { programPanel, trackerInputAllowed } from '../components/program-time.js';
import { trackerRecords, filterTrackerRecords, programDayLabel } from '../components/tracker-history.js';

const kinds = [['weights', 'Berat badan'], ['activities', 'Aktivitas'], ['photos', 'Foto privat']];
const activityTypes = [['walking', 'Jalan kaki'], ['gym', 'Gym'], ['cycling', 'Bersepeda'], ['other', 'Lainnya']];
const angles = [['front', 'Depan'], ['side', 'Samping']];

function trackerFields(kind, entry = {}, creating = false) {
    if (kind === 'weights') return [inputField('measured_on', 'Tanggal pengukuran (WIB)', { type: 'date', value: entry.measured_on, readonly: true }), inputField('weight_kg', 'Berat (kg)', { type: 'number', value: entry.weight_kg, min: '0.01', max: '9999.99', step: '0.01', inputmode: 'decimal' })];
    if (kind === 'activities') return [inputField('activity_date', 'Tanggal aktivitas', { type: 'date', value: entry.activity_date }), inputField('activity_type', 'Jenis aktivitas', { options: activityTypes, value: entry.activity_type }), inputField('duration_minutes', 'Durasi (menit, opsional)', { type: 'number', value: entry.duration_minutes, required: false, min: 1, max: 65535, step: 1 }), inputField('notes', 'Catatan (opsional)', { type: 'textarea', value: entry.notes, required: false, maxlength: 65535 })];
    return [inputField('captured_on', 'Tanggal foto', { type: 'date', value: entry.captured_on }), inputField('angle', 'Sudut foto', { options: angles, value: entry.angle }), ...(creating ? [inputField('photo', 'Foto privat', { type: 'file', accept: '.png,.jpg,.jpeg,image/png,image/jpeg', help: 'PNG, JPG, atau JPEG · maksimal 5 MB.' })] : [])];
}

function trackerBody(values) {
    const data = { ...values };
    if ('weight_kg' in data) data.weight_kg = Number(data.weight_kg);
    if ('duration_minutes' in data) data.duration_minutes = data.duration_minutes === '' ? null : Number(data.duration_minutes);
    if ('notes' in data && data.notes === '') data.notes = null;
    return data;
}

function trend(entries) {
    const sorted = [...entries].sort((a, b) => a.measured_on.localeCompare(b.measured_on));
    if (!sorted.length) return empty('Belum ada pengukuran pada periode ini.');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 360 160'); svg.setAttribute('class', 'weight-chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Tren berat badan. Nilai lengkap tersedia pada daftar pengukuran.');
    const low = Math.min(...sorted.map((entry) => entry.weight_kg));
    const high = Math.max(...sorted.map((entry) => entry.weight_kg));
    const defs = document.createElementNS(svg.namespaceURI, 'defs');
    const grad = document.createElementNS(svg.namespaceURI, 'linearGradient');
    grad.setAttribute('id', 'hai-weight-area'); grad.setAttribute('x1', '0'); grad.setAttribute('y1', '0'); grad.setAttribute('x2', '0'); grad.setAttribute('y2', '1');
    const stop1 = document.createElementNS(svg.namespaceURI, 'stop'); stop1.setAttribute('offset', '0%'); stop1.setAttribute('stop-color', '#823b22'); stop1.setAttribute('stop-opacity', '0.22');
    const stop2 = document.createElementNS(svg.namespaceURI, 'stop'); stop2.setAttribute('offset', '100%'); stop2.setAttribute('stop-color', '#ffd597'); stop2.setAttribute('stop-opacity', '0');
    grad.append(stop1, stop2); defs.append(grad); svg.append(defs);
    for (let index = 0; index < 4; index++) {
        const y = 16 + index * 42;
        const grid = document.createElementNS(svg.namespaceURI, 'line');
        grid.setAttribute('x1', '28'); grid.setAttribute('x2', '344'); grid.setAttribute('y1', y); grid.setAttribute('y2', y); grid.setAttribute('class', 'chart-grid');
        const label = document.createElementNS(svg.namespaceURI, 'text');
        label.setAttribute('x', '0'); label.setAttribute('y', y + 4); label.textContent = number(high - (high - low) * index / 3);
        svg.append(grid, label);
    }
    const coords = sorted.map((entry, index) => `${sorted.length === 1 ? 186 : 28 + index / (sorted.length - 1) * 316},${high === low ? 80 : 142 - (entry.weight_kg - low) / (high - low) * 126}`);
    const area = document.createElementNS(svg.namespaceURI, 'polygon');
    area.setAttribute('points', `28,142 ${coords.join(' ')} 344,142`);
    area.setAttribute('fill', 'url(#hai-weight-area)');
    const line = document.createElementNS(svg.namespaceURI, 'polyline');
    line.setAttribute('points', coords.join(' '));
    if (sorted.length > 1) svg.append(area, line);
    sorted.forEach((entry, index) => {
        const dot = document.createElementNS(svg.namespaceURI, 'circle');
        const [x, y] = coords[index].split(',');
        dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('r', '3');
        const title = document.createElementNS(svg.namespaceURI, 'title');
        title.textContent = `${date(entry.measured_on)}: ${number(entry.weight_kg)} kg`;
        dot.append(title); svg.append(dot);
    });
    return el('figure', { class: 'stack' }, svg, el('figcaption', {}, `${date(sorted[0].measured_on)} – ${date(sorted.at(-1).measured_on)} · ${number(low)}–${number(high)} kg. Tidak digunakan untuk penilaian atau poin.`));
}

export function trackerPage(context) {
    return requireConsent(context, 'program_terms', () => programPanel(context, ({ data }) => trackerView({ ...context, home: data })));
}

function trackerView(context) {
    const { api, base, signal, params, selected } = context;
    const tab = params.get('tab') === 'checkins' ? 'activities' : kinds.some(([kind]) => kind === params.get('tab')) ? params.get('tab') : 'activities';
    if ((tab === 'weights' && ['create', 'edit'].includes(params.get('view'))) || (tab === 'photos' && params.get('view') === 'edit')) {
        return requireConsent(context, 'program_terms', () => requireConsent(context, 'progress_data', () => recordPage(context, tab)));
    }
    if (tab === 'activities' && ['create', 'history', 'edit'].includes(params.get('view'))) {
        return requireConsent(context, 'program_terms', () => requireConsent(context, 'progress_data', () => activityPage(context)));
    }
    if (tab === 'photos' && params.get('view') === 'upload') {
        return requireConsent(context, 'program_terms', () => requireConsent(context, 'progress_data', () => [trackerBack(context, 'photos'),
            section('Foto progres', photoForm(context))]));
    }
    return requireConsent(context, 'program_terms', () => [
        el('nav', { class: 'tabs tracker-tabs', 'aria-label': 'Jenis tracker' }, ['activities', 'weights', 'photos'].map((kind) => { const link = hashLink(({ weights: 'Berat', photos: 'Foto', activities: 'Aktivitas' })[kind], '/member/tracker', { membership: selected.id, program_page: params.get('program_page'), tab: kind }); if (kind === tab) link.setAttribute('aria-current', 'page'); return link; })),
        requireConsent(context, 'progress_data', () => [
                tab !== 'activities' ? el('aside', { class: 'tracker-banner' }, icon(tab === 'weights' ? 'scale' : 'camera'), el('div', {}, el('h2', {}, tab === 'weights' ? 'Tracker Berat' : 'Tracker Foto'), el('p', {}, tab === 'weights' ? 'Catat berat badan hari ini. Riwayat progres tetap tersimpan.' : 'Simpan foto progres pribadi selama Day 1–90.'))) : null,
                tab === 'photos' ? el('p', { class: 'privacy-note' }, 'Foto bersifat opsional dan privat. Tidak tampil di leaderboard, profil publik, atau panel admin.') : null,
                tab === 'activities' && selected.status === 'active' ? section('Catat aktivitas', el('p', {}, 'Tidak wajib untuk check-in dan tidak menambah poin.'), el('div', { class: 'activity-choices' }, activityTypes.map(([value, label]) => hashLink([icon(({walking:'walking',gym:'gym',cycling:'cycling',other:'spark'})[value]), el('span', {}, label)], '/member/tracker', { membership: selected.id, tab, view: 'create', activity: value })))) : null,
                selected.status !== 'active' ? el('p', {}, 'Penambahan catatan tersedia selama program aktif. Riwayat tetap dapat dilihat.') : null,
                tab === 'weights' ? remotePanel(async () => ({ data: [...await loadRecords(context, 'weights')].sort((a, b) => b.measured_on.localeCompare(a.measured_on)) }), (result) => [
                    el('section', { class: 'panel latest-weight' }, el('h2', {}, 'Catatan terakhir'),
                        el('div', { class: 'latest-weight-value' }, result.data.length ? [el('p', {class:'metric'}, `${number(result.data[0].weight_kg)} kg`), el('p', {}, date(result.data[0].measured_on))] : el('p', {}, 'Belum ada pengukuran.')),
                        weightAction(context, result.data)),
                    section('Grafik pribadi', trend(filterTrackerRecords(result.data, 'measured_on', context.home.today, params))),
                    el('p', {class:'privacy-note'}, 'Grafik ini hanya catatan pribadi. Berat badan tidak memengaruhi poin atau peringkat.'),
                ], signal) : null,
                tab === 'weights' ? remotePanel(() => api.request(`${base}/initial-measurements`, { signal }), ({ data }) => section('Baseline pribadi', facts([['BB awal (kg)', data.initial_weight_kg === null ? 'Belum tersedia atau sudah dihapus' : number(data.initial_weight_kg)], ['TB awal (cm)', data.initial_height_cm === null ? 'Belum tersedia atau sudah dihapus' : number(data.initial_height_cm)]])), signal) : null,
                tab === 'photos' ? section('Tambah foto progres', el('div', {class:'photo-choices'}, angles.map(([value,label]) => trackerInputAllowed(context.home) ? hashLink([icon('camera'), el('span',{}, label)], '/member/tracker', { membership: selected.id, tab, view: 'upload', angle: value }) : el('button', { type: 'button', class: 'button button--secondary', disabled: true }, icon('camera'), label))), el('p', { class: 'photo-upload-hint' }, trackerInputAllowed(context.home) ? 'PNG, JPG, JPEG · maks. 5 MB' : 'Unggah foto tersedia selama Day 1–90 pada program aktif.')) : null,
                ['weights', 'photos'].includes(tab) ? trackerHistory(context, tab) : null,
                tab === 'activities' ? section('Riwayat aktivitas', el('p', {}, 'Lihat dan kelola catatan aktivitas Anda.'), hashLink('Lihat riwayat aktivitas', '/member/tracker', { membership: selected.id, tab, view: 'history' })) : null,
            ]),
        tab === 'activities' ? (() => {
            const calendar = checkinCalendar(context.home, context);
            if (params.get('section') === 'checkins' || params.get('tab') === 'checkins') requestAnimationFrame(() => { if (!signal.aborted) { calendar.scrollIntoView({ block: 'start' }); calendar.focus({ preventScroll: true }); } });
            return calendar;
        })() : null,
    ]);
}

function trackerBack({ selected, params }, tab, view) {
    const history = ['weights', 'photos'].includes(tab) ? { filter: params.get('filter'), from: params.get('from'), to: params.get('to'), page: params.get('page') } : {};
    const link = hashLink(view === 'history' ? 'Kembali ke riwayat aktivitas' : 'Kembali ke Tracker', '/member/tracker', { membership: selected.id, program_page: params.get('program_page'), tab, view, page: view ? params.get('page') : null, ...history });
    link.className = 'member-back';
    return link;
}

function activityPage(context) {
    const { api, base, signal, params, selected } = context;
    const view = params.get('view');
    const back = trackerBack(context, 'activities', view === 'edit' ? 'history' : null);
    const returnToHistory = () => { navigate(`/member/tracker?${new URLSearchParams({ membership: selected.id, tab: 'activities', view: 'history' })}`); };
    if (view === 'create') return [back, selected.status === 'active' ? section('Informasi aktivitas', mutationForm({ api, path: `${base}/activities`, signal,
        fields: trackerFields('activities', { activity_type: activityTypes.some(([value]) => value === params.get('activity')) ? params.get('activity') : 'walking' }),
        body: trackerBody, label: 'Simpan aktivitas', onSuccess: returnToHistory })) : empty('Penambahan aktivitas tersedia selama program aktif.')];
    if (view === 'history') return [back, section('Catatan Anda', collection(api, `${base}/activities`, entry => {
        const link = hashLink([el('span', { class: 'entry-icon' }, icon(({ walking: 'walking', gym: 'gym', cycling: 'cycling', other: 'spark' })[entry.activity_type])),
            el('span', { class: 'entry-heading' }, el('strong', {}, activityTypes.find(([type]) => type === entry.activity_type)?.[1] ?? entry.activity_type), el('span', {}, date(entry.activity_date))),
            el('span', {}, entry.duration_minutes ? `${number(entry.duration_minutes)} menit` : 'Lihat catatan'), el('span', { 'aria-hidden': 'true' }, '›')], '/member/tracker',
            { membership: selected.id, tab: 'activities', view: 'edit', entry: entry.id, page: params.get('page') });
        link.className = 'activity-history-link'; return link;
    }, { signal, page: params.get('page') ?? 1 }))];
    if (!uuidPattern.test(params.get('entry') ?? '')) return [back, empty('Catatan aktivitas tidak ditemukan.')];
    return [back, remotePanel(() => api.request(`${base}/activities?page=${params.get('page') ?? 1}`, { signal }), result => {
        const entry = result.data.find(item => item.id === params.get('entry'));
        return entry ? section('Informasi aktivitas', mutationForm({ api, path: `${base}/activities/${entry.id}`, method: 'PATCH', signal,
            fields: trackerFields('activities', entry), body: trackerBody, label: 'Simpan Perubahan', onSuccess: returnToHistory }),
            mutationForm({ api, path: `${base}/activities/${entry.id}`, method: 'DELETE', signal, body: () => undefined, label: 'Hapus aktivitas', confirm: 'Aktivitas ini akan dihapus permanen. Lanjutkan?', onSuccess: returnToHistory }))
            : empty('Catatan aktivitas tidak ditemukan pada halaman ini. Kembali ke riwayat.');
    }, signal)];
}

function photoForm(context) {
    const { api, base, signal, selected, params } = context;
    const fields = trackerFields('photos', { captured_on: context.home.today, angle: params.get('angle') === 'side' ? 'side' : 'front' }, true);
    fields.find(field => field.name === 'captured_on').input.min = context.home.start_date;
    fields.find(field => field.name === 'captured_on').input.max = context.home.today;
    const photo = fields.find(field => field.name === 'photo');
    const form = mutationForm({ api, path: `${base}/photos`, signal, fields, body: trackerBody, multipart: true, label: 'Simpan foto',
        onSuccess: () => { navigate(`/member/tracker?${new URLSearchParams({ membership: selected.id, tab: 'photos' })}`); } });
    const submit = form.querySelector('[type=submit]');
    let version = 0;
    photo.input.addEventListener('change', async () => {
        const current = ++version;
        const file = photo.input.files[0];
        photo.input.setCustomValidity(''); photo.input.removeAttribute('aria-invalid'); photo.error.hidden = true;
        if (!file) { submit.disabled = false; return; }
        submit.disabled = true; submit.textContent = 'Mengonversi foto…';
        photo.input.setCustomValidity('Tunggu sampai konversi foto selesai.');
        let bitmap;
        const canvas = document.createElement('canvas');
        try {
            if (!['image/png', 'image/jpeg'].includes(file.type) || !/\.(png|jpe?g)$/i.test(file.name)) throw new Error('Pilih foto PNG, JPG, atau JPEG.');
            if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran foto maksimal 5 MB.');
            // Server already accepts the original PNG/JPEG (HAI_PROGRESS_PHOTO_MIME_TYPES), so when
            // this browser can't encode WebP (older Safari/WebKit), upload the original file instead
            // of blocking the submission.
            if (typeof createImageBitmap === 'function' && typeof DataTransfer === 'function') {
                try { bitmap = await createImageBitmap(file); }
                catch { throw new Error('Foto tidak dapat dibaca. Pilih file PNG, JPG, atau JPEG lain.'); }
                canvas.width = bitmap.width; canvas.height = bitmap.height;
                const drawing = canvas.getContext('2d');
                if (drawing) {
                    drawing.drawImage(bitmap, 0, 0);
                    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.85));
                    if (blob && blob.type === 'image/webp' && blob.size <= 5 * 1024 * 1024) {
                        if (signal.aborted || current !== version) return;
                        const transfer = new DataTransfer();
                        transfer.items.add(new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp' }));
                        photo.input.files = transfer.files;
                    }
                }
            }
            photo.input.setCustomValidity('');
        } catch (error) {
            if (signal.aborted || current !== version) return;
            photo.error.textContent = error.message; photo.error.hidden = false;
            photo.input.setAttribute('aria-invalid', 'true'); photo.input.setCustomValidity(error.message);
        } finally {
            bitmap?.close(); canvas.width = 0; canvas.height = 0;
            if (!signal.aborted && current === version) { submit.disabled = false; submit.textContent = 'Simpan foto'; }
        }
    });
    if (!trackerInputAllowed(context.home)) {
        fields.forEach(field => { field.input.disabled = true; }); submit.disabled = true;
        return el('div', { class: 'stack' }, el('p', { role: 'status' }, 'Unggah foto tersedia selama Day 1–90 pada program aktif.'), el('fieldset', { disabled: true, class: 'tracker-inputs' }, el('legend', { class: 'sr-only' }, 'Foto progres'), form));
    }
    return form;
}

function loadRecords(context, kind) {
    context.records ??= {};
    context.records[kind] ??= trackerRecords(context.api, `${context.base}/${kind}`, context.signal).catch(error => {
        delete context.records[kind]; throw error;
    });
    return context.records[kind];
}

function weightAction(context, entries) {
    const checked = entries.some(entry => entry.measured_on === context.home.today);
    return checked || !trackerInputAllowed(context.home)
        ? el('div', { class: 'stack' }, el('button', { class: 'button button--secondary', type: 'button', disabled: true }, '+ Tambah'), el('p', { role: 'status' }, checked ? 'Kamu sudah mencatat berat badan hari ini.' : 'Pencatatan tersedia selama Day 1–90 pada program aktif.'))
        : hashLink('+ Tambah', '/member/tracker', { membership: context.selected.id, tab: 'weights', view: 'create' });
}

function trackerHistory(context, kind) {
    const { signal, params, home } = context;
    const query = { ...Object.fromEntries(params), tab: kind, view: null, page: 1 };
    const selectedFilter = ['7', '30', 'all', 'custom'].includes(params.get('filter')) ? params.get('filter') : '7';
    const filter = inputField('filter', 'Periode riwayat', { value: selectedFilter, options: [['7', '7 hari terakhir'], ['30', '30 hari terakhir'], ['all', 'Semua Riwayat'], ['custom', 'Tanggal khusus']] });
    const changeFilter = values => { navigate(hashLink('', '/member/tracker', { ...query, ...values }).getAttribute('href')); };
    filter.input.addEventListener('change', () => {
        const day = home.today < home.start_date ? home.start_date : home.today > home.end_date ? home.end_date : home.today;
        changeFilter({ filter: filter.input.value, from: filter.input.value === 'custom' ? day : null, to: filter.input.value === 'custom' ? day : null });
    });
    const from = inputField('from', 'Dari tanggal', { type: 'date', required: false, value: params.get('from'), min: home.start_date, max: home.end_date });
    const to = inputField('to', 'Sampai tanggal', { type: 'date', required: false, value: params.get('to'), min: params.get('from') || home.start_date, max: home.end_date });
    from.input.addEventListener('change', () => { to.input.min = from.input.value || home.start_date; });
    const custom = el('form', { class: 'tracker-date-filter', onSubmit: event => { event.preventDefault(); if (event.currentTarget.reportValidity()) changeFilter({ filter: 'custom', from: from.input.value, to: to.input.value }); } }, from.node, to.node, el('button', { type: 'submit', class: 'button button--secondary' }, 'Terapkan'));
    return section(kind === 'weights' ? 'Riwayat berat badan' : 'Galeri saya', filter.node, selectedFilter === 'custom' ? custom : null,
        remotePanel(() => loadRecords(context, kind), entries => {
            const field = kind === 'weights' ? 'measured_on' : 'captured_on';
            const filtered = filterTrackerRecords(entries, field, home.today, params);
            const size = kind === 'weights' ? 7 : 6;
            const pages = Math.max(1, Math.ceil(filtered.length / size));
            const requested = Number(params.get('page'));
            const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pages) : 1;
            const visible = filtered.slice((page - 1) * size, page * size);
            const rows = visible.map(entry => {
                const label = `${date(entry[field])} · ${programDayLabel(entry[field], home.start_date)}`;
                const edit = hashLink(kind === 'weights' ? [el('span', { class: 'entry-heading' }, el('strong', {}, label), el('span', {}, 'Kelola catatan')), el('strong', {}, `${number(entry.weight_kg)} kg`), el('span', { 'aria-hidden': 'true' }, '›')] : 'Kelola foto', '/member/tracker', {
                    ...Object.fromEntries(params), membership: context.selected.id, tab: kind, view: 'edit', entry: entry.id, source_page: entry.source_page, page,
                });
                if (kind === 'weights') { edit.className = 'weight-history-link'; return edit; }
                return el('article', { class: 'photo-session stack' }, el('h3', {}, label), photoTile(context, entry), edit);
            });
            const previous = page > 1 ? hashLink('Sebelumnya', '/member/tracker', { ...Object.fromEntries(params), tab: kind, page: page - 1 }) : el('button', { type: 'button', class: 'button button--secondary', disabled: true }, 'Sebelumnya');
            const next = page < pages ? hashLink('Berikutnya', '/member/tracker', { ...Object.fromEntries(params), tab: kind, page: page + 1 }) : el('button', { type: 'button', class: 'button button--secondary', disabled: true }, 'Berikutnya');
            return [rows.length ? el('div', { class: kind === 'photos' ? 'photo-gallery-grid' : 'stack' }, rows) : empty('Tidak ada riwayat pada periode ini.'),
                el('nav', { class: 'tracker-pagination', 'aria-label': 'Halaman riwayat' }, previous, el('span', { role: 'status' }, `${page} / ${pages}`), next)];
        }, signal));
}

function photoTile(context, entry) {
    const { api, signal } = context;
    let objectUrl;
    signal.addEventListener('abort', () => { if (objectUrl) URL.revokeObjectURL(objectUrl); }, { once: true });
    const preview = el('div', { class: 'photo-preview-slot' });
    const loadPreview = () => remotePanel(async () => {
        const target = safeUrl(entry.download_url, { apiOnly: true });
        if (!target) throw new Error('Tautan foto tidak tersedia. Muat ulang galeri.');
        return api.request(`${target.pathname.slice(4)}${target.search}`, { signal, responseType: 'blob' });
    }, blob => {
        if (!blob.type.startsWith('image/')) throw new Error('Foto tidak dapat ditampilkan. Muat ulang galeri.');
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = URL.createObjectURL(blob);
        const label = `Foto ${entry.angle === 'front' ? 'depan' : 'samping'}, ${date(entry.captured_on)} · ${programDayLabel(entry.captured_on, context.home.start_date)}`;
        const close = button('Tutup foto', () => dialog.close(), 'secondary');
        const dialog = el('dialog', { class: 'auth-dialog photo-preview-dialog', 'aria-label': label }, el('h2', {}, label), el('img', { src: objectUrl, alt: label, class: 'private-image', width: 960, height: 1280 }), close);
        const open = button('', () => { dialog.showModal(); close.focus(); }, 'secondary');
        open.className = 'photo-preview-button'; open.setAttribute('aria-label', `Perbesar ${label}`);
        dialog.addEventListener('close', () => { if (!signal.aborted && open.isConnected) open.focus(); });
        signal.addEventListener('abort', () => { if (dialog.open) dialog.close(); }, { once: true });
        open.append(el('img', { class: 'photo-thumbnail', src: objectUrl, alt: label, loading: 'lazy', width: 360, height: 270, onError: event => {
            event.currentTarget.replaceWith(el('p', { class: 'form-feedback', role: 'alert' }, 'Gambar tidak dapat ditampilkan. Muat ulang galeri atau unduh foto.'));
        } }));
        return el('div', {}, open, dialog);
    }, signal);
    if (typeof IntersectionObserver === 'function') {
        const lazy = new IntersectionObserver(entries => {
            if (entries.some(item => item.isIntersecting)) { lazy.disconnect(); if (!signal.aborted) preview.replaceChildren(loadPreview()); }
        }, { rootMargin: '120px' });
        lazy.observe(preview);
        signal.addEventListener('abort', () => lazy.disconnect(), { once: true });
    } else preview.append(loadPreview());
    const remove = mutationForm({ api, path: `${context.base}/photos/${entry.id}`, method: 'DELETE', signal, body: () => undefined, label: 'Hapus foto', confirm: 'Foto ini akan dihapus permanen. Hapus foto?', onSuccess: context.refresh });
    remove.classList.add('photo-delete');
    const submit = remove.querySelector('button[type="submit"]');
    submit.className = 'icon-action'; submit.setAttribute('aria-label', `Hapus foto ${entry.angle === 'front' ? 'depan' : 'samping'}, ${date(entry.captured_on)}`);
    const showClose = () => { if (!remove.hasAttribute('aria-busy')) submit.replaceChildren(icon('close')); };
    showClose();
    const observer = new MutationObserver(showClose); observer.observe(remove, { attributes: true, attributeFilter: ['aria-busy'] });
    signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    return el('div', { class: 'photo-tile stack' }, preview, remove, el('p', {}, icon('lock'), entry.angle === 'front' ? 'Depan' : 'Samping'));
}

function recordPage(context, tab) {
    const { api, base, signal, params, selected } = context;
    const back = trackerBack(context, tab);
    const done = () => { delete context.records?.[tab]; navigate(hashLink('', '/member/tracker', { ...Object.fromEntries(params), membership: selected.id, tab, view: null, entry: null, day: null, source_page: null }).getAttribute('href')); };
    if (params.get('view') === 'create') return [back, remotePanel(() => loadRecords(context, 'weights'), entries => {
        const recorded = entries.some(entry => entry.measured_on === context.home.today);
        const allowed = trackerInputAllowed(context.home) && !recorded;
        const fields = trackerFields('weights', { measured_on: context.home.today });
        const form = mutationForm({ api, path: `${base}/weights`, signal, fields, body: values => trackerBody({ ...values, measured_on: context.home.today }), label: 'Simpan catatan', onSuccess: done,
            onError: error => { if (error.status === 409 || (error.status === 422 && error.errors.measured_on)) context.refresh(); } });
        fields.forEach(field => { field.input.disabled = !allowed; }); form.querySelector('[type=submit]').disabled = !allowed;
        return section('Pengukuran berat badan', !allowed ? el('p', { role: 'status' }, recorded ? 'Kamu sudah mencatat berat badan hari ini.' : 'Pencatatan tersedia selama Day 1–90 pada program aktif.') : null,
            el('fieldset', { disabled: !allowed, class: 'tracker-inputs' }, el('legend', { class: 'sr-only' }, 'Pengukuran hari ini'), form));
    }, signal)];
    if (tab === 'weights' && !uuidPattern.test(params.get('entry') ?? '')) return [back, empty('Catatan tidak ditemukan.')];
    return [back, remotePanel(() => api.request(`${base}/${tab}?page=${params.get('source_page') ?? params.get('page') ?? 1}`, { signal }), result => {
        const entries = result.data.filter(entry => tab === 'photos' && !params.get('entry') ? entry.captured_on === params.get('day') : entry.id === params.get('entry'));
        return entries.length ? entries.map(entry => section(tab === 'photos' ? `Foto ${entry.angle === 'front' ? 'depan' : 'samping'} · ${date(entry.captured_on)}` : date(entry.measured_on),
            tab === 'photos' ? downloadButton(api, 'Unduh foto privat', entry.download_url, 'hai-progress-photo', signal) : null,
            tab === 'weights' && !trackerInputAllowed(context.home) ? el('p', { role: 'status' }, 'Pencatatan tersedia selama Day 1–90 pada program aktif.') : null,
            el('fieldset', { class: 'tracker-inputs', disabled: tab === 'weights' && !trackerInputAllowed(context.home) }, el('legend', { class: 'sr-only' }, 'Koreksi catatan'),
                mutationForm({ api, path: `${base}/${tab}/${entry.id}`, method: 'PATCH', signal, fields: trackerFields(tab, entry), body: trackerBody, label: 'Simpan Perubahan', onSuccess: done })),
            tab === 'weights' ? mutationForm({ api, path: `${base}/weights/${entry.id}`, method: 'DELETE', signal, body: () => undefined, label: 'Hapus catatan', confirm: 'Catatan ini akan dihapus permanen. Hapus catatan?', onSuccess: done }) : null)) : empty('Catatan tidak ditemukan pada halaman riwayat ini.');
    }, signal)];
}

function checkinCalendar(data, { params }) {
    const calendar = section('Riwayat check-in');
    const content = el('div', { class: 'stack' });
    const firstMonth = data.start_date.slice(0, 7);
    const lastMonth = data.end_date.slice(0, 7);
    let month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('month') ?? '') ? params.get('month') : data.today.slice(0, 7);
    month = month < firstMonth ? firstMonth : month > lastMonth ? lastMonth : month;
    const draw = () => {
        const first = new Date(`${month}-01T12:00:00Z`);
        const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
        const offset = (first.getUTCDay() + 6) % 7;
        const label = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first);
        const move = step => {
            first.setUTCMonth(first.getUTCMonth() + step);
            month = first.toISOString().slice(0, 7);
            params.set('month', month);
            replaceRoute(`/member/tracker?${params}`);
            draw();
            const control = content.querySelector(step < 0 ? 'button:first-child' : 'button:last-child');
            (control.disabled ? content.querySelector('h3') : control).focus();
        };
        const previous = button('', () => move(-1), 'secondary');
        previous.setAttribute('aria-label', 'Bulan sebelumnya'); previous.disabled = month <= firstMonth;
        const next = button('', () => move(1), 'secondary');
        next.setAttribute('aria-label', 'Bulan berikutnya'); next.disabled = month >= lastMonth;
        content.replaceChildren(el('nav', { class: 'calendar-month-nav', 'aria-label': 'Navigasi bulan check-in' }, previous, el('h3', { 'aria-live': 'polite', tabindex: '-1' }, label), next),
            el('ol', { class: 'checkin-calendar', 'aria-label': `Kalender check-in ${label}` },
                ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map(day => el('li', { class: 'calendar-weekday', 'aria-hidden': 'true' }, day)),
                Array.from({ length: offset }, () => el('li', { 'aria-hidden': 'true' })),
                Array.from({ length: count }, (_, index) => {
                    const iso = `${month}-${String(index + 1).padStart(2, '0')}`;
                    const [state, status] = checkinState(data, iso);
                    return el('li', { class: `calendar-day--${state}`, 'aria-current': iso === data.today ? 'date' : null, 'aria-label': `${date(iso)}: ${status}` }, index + 1);
                })));
    };
    draw();
    calendar.append(content, checkinLegend());
    calendar.id = 'tracker-checkins'; calendar.tabIndex = -1;
    return calendar;
}
