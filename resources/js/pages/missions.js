import { el, icon, button } from '../components/ui.js';
import { inputField, mutationForm } from '../components/forms.js';
import { section, facts, status, number, date, collection, remotePanel, hashLink, externalLink, downloadButton, privateImage, empty } from '../components/data.js';
import { requireConsent } from './member.js';
import { avatar } from '../layouts/shells.js';
import { validateScreenshots } from '../components/screenshot-files.js';
import { navigate } from '../routing/history.js';

const MAX_SCREENSHOTS = 3;
const submissionLabel = version => `Pengajuan #${number(version)}`;
const sameFile = (a, b) => a?.name === b?.name && a?.size === b?.size && a?.lastModified === b?.lastModified;
const fileSize = bytes => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

// Plain-text brief to structure: "Judul:" lines become headings, "- " bullets and "1." lines become lists.
function richText(text) {
    const nodes = [];
    let list = null, kind = null;
    const flush = () => { if (list) nodes.push(list); list = kind = null; };
    for (const raw of String(text ?? '').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) { flush(); continue; }
        const item = line.match(/^\d+[.)]\s+(.+)$/) ?? line.match(/^[-*\u2022]\s+(.+)$/);
        if (item) {
            const type = /^\d/.test(line) ? 'ol' : 'ul';
            if (kind !== type) { flush(); list = el(type, { class: 'mission-bullets' }); kind = type; }
            list.append(el('li', {}, item[1]));
            continue;
        }
        flush();
        nodes.push(line.length <= 60 && line.endsWith(':') ? el('h3', { class: 'mission-richtext-heading' }, line.slice(0, -1)) : el('p', {}, line));
    }
    flush();
    return nodes;
}

function downloadIcon(api, url, signal) {
    const control = downloadButton(api, icon('file-download'), url, 'hai-mission-evidence', signal);
    const trigger = control.querySelector('button');
    trigger.setAttribute('aria-label', 'Unduh screenshot');
    trigger.setAttribute('title', 'Unduh screenshot');
    trigger.classList.add('submission-download');
    return control;
}

function submissionReview({ api, path, signal, data, refresh, timezone, onReviewed, historyPaging }) {
    const versions = data.submissions ?? [];
    const latest = data.latest_submission ?? versions[0];
    const screenshot = (asset, version) => {
        const label = `Screenshot bukti ${submissionLabel(version).toLowerCase()}`;
        const preview = privateImage(api, asset.download_url, label, signal, { autoLoad: true, lazy: true, modal: true });
        preview.classList.add('review-screenshot-preview');
        return el('div', { class: 'review-screenshot' }, preview);
    };
    const contentLink = url => {
        const open = externalLink(icon('external-link'), url);
        open.setAttribute('aria-label', 'Buka link konten di tab baru');
        open.setAttribute('title', 'Buka link konten');
        const link = externalLink(url, url);
        link.className = 'review-content-url';
        return el('div', { class: 'review-content-link' }, icon('link'),
            el('div', { class: 'review-content-link-scroll', tabindex: '0', role: 'region', 'aria-label': 'Link konten, geser horizontal untuk membaca URL lengkap' }, link), open);
    };
    const evidence = (version) => el('div', { class: 'review-version-evidence' },
        version.content_url ? contentLink(version.content_url) : null,
        version.assets.length ? el('div', { class: 'review-screenshots' }, version.assets.map(asset => screenshot(asset, version.version))) : null);
    const timeline = el('aside', { class: 'review-timeline', 'aria-label': 'Riwayat submission dan review' }, el('h3', {}, 'Riwayat'),
        el('ol', {}, versions.map(version => el('li', {}, el('div', { class: 'review-history-heading' }, el('strong', {}, `${submissionLabel(version.version)} dikirim`), status(version.status)),
            el('time', {}, date(version.submitted_at, timezone, true)),
            version.reviews.map(item => el('div', { class: 'review-note' }, status(item.decision), el('p', { class: 'preserve-lines' }, item.comment), el('time', {}, date(item.reviewed_at, timezone, true)))),
            version.id !== latest?.id ? evidence(version) : null)),
        el('li', {}, el('strong', {}, 'Misi ditugaskan'), el('time', {}, date(data.assigned_at, timezone, true)))), historyPaging);
    let review;
    if (data.status === 'submitted' && latest?.status === 'submitted') {
        const decision = inputField('decision', 'Keputusan', { type: 'hidden', value: 'approved' });
        const comment = inputField('comment', 'Catatan untuk KOL', { type: 'textarea', maxlength: 1000, placeholder: 'Tuliskan hasil review atau alasan penolakan…', help: 'Wajib diisi untuk setiap keputusan.' });
        review = mutationForm({ api, path: `${path}/submissions/${latest.id}/review`, signal,
            label: 'Approve', fields: [decision, comment],
            body: values => ({ ...values, comment: values.comment.trim() }),
            confirm: values => values.decision === 'approved' ? `Setujui bukti ${submissionLabel(latest.version).toLowerCase()}? Kredit ${number(data.point_value)} poin akan diperiksa dan diterbitkan oleh server.` : 'Tolak submission ini? Penolakan bersifat final untuk assignment ini, tanpa kredit poin. Member tidak dapat mengirim ulang.', onSuccess: onReviewed ?? refresh });
        review.classList.add('review-decision-form');
        decision.node.hidden = true;
        const approve = review.querySelector('[type=submit]');
        approve.classList.add('button--approve');
        approve.dataset.decision = 'approved';
        approve.prepend(icon('check'));
        const reject = el('button', { type: 'submit', class: 'button button--secondary button--reject', 'data-decision': 'rejected' }, icon('close'), 'Reject');
        review.addEventListener('submit', event => {
            decision.input.value = event.submitter?.dataset.decision ?? 'approved';
        }, true);
        review.append(el('div', { class: 'review-decisions' }, reject, approve),
            el('p', { class: 'review-points-note' }, `Approve menerbitkan +${number(data.point_value)} poin sekali dan tercatat di ledger.`));
        const observer = new MutationObserver(() => {
            reject.disabled = approve.disabled;
        });
        observer.observe(approve, { attributes: true, attributeFilter: ['disabled'] });
        signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
    }
    const memberAvatar = avatar(data.member_name);
    memberAvatar.className = 'review-member-icon';
    return el('div', { class: 'review-submission' },
        el('header', { class: 'review-submission-header' }, memberAvatar,
            el('div', {}, el('h2', {}, data.member_name), el('p', {}, latest ? `${submissionLabel(latest.version)} · WIB` : 'WIB'), data.overdue ? el('strong', { class: 'overdue' }, 'Overdue') : null), status(data.status)),
        facts([['Misi', data.title], ['Deadline KOL', date(data.due_at, timezone, true)], ['Poin jika disetujui', `+${number(data.point_value)} · ${data.type.replaceAll('_', ' ')}`]]),
        el('section', { class: 'review-evidence-section', 'aria-label': 'Bukti submission' },
            el('h3', {}, latest ? `Bukti · ${submissionLabel(latest.version).toLowerCase()}` : 'Bukti'),
            latest?.content_url ? contentLink(latest.content_url) : null,
            el('p', { class: 'review-evidence-caption' }, latest ? `Screenshot (${number(latest.assets.length)}) · klik gambar untuk memperbesar` : 'Belum ada submission.'),
            el('div', { class: 'review-proof-history' },
                el('section', { class: 'review-proof-current', 'aria-label': 'Kondisi saat ini' }, el('h3', {}, 'Kondisi saat ini'),
                    latest?.assets.length ? el('div', { class: 'review-screenshots' }, latest.assets.map(asset => screenshot(asset, latest.version))) : el('p', { class: 'review-no-screenshot' }, 'Tidak ada screenshot pada pengajuan ini.')), timeline)),
        review);
}

export function missionDetail({ api, path, signal, admin = false, back, timezone = 'UTC', onReviewed,
    historyPage = new URLSearchParams(location.search).get('history_page') ?? 1, onHistoryPage }) {
    let request;
    return remotePanel(() => {
        request ??= api.request(`${path}?history_page=${encodeURIComponent(historyPage)}`, { signal }).finally(() => { request = null; });
        return request;
    }, ({ data }, refresh) => {
        const historyPaging = el('nav', { class: 'state-actions', 'aria-label': 'Halaman riwayat submission' });
        for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
            const url = data.submission_history?.[key];
            if (!url) continue;
            const page = Number(new URL(url, location.origin).searchParams.get('history_page'));
            if (!Number.isSafeInteger(page) || page < 1) continue;
            historyPaging.append(onHistoryPage ? button(label, () => onHistoryPage(page), 'secondary')
                : hashLink(label, location.pathname, { ...Object.fromEntries(new URLSearchParams(location.search)), history_page: page }));
        }
        if (historyPaging.childNodes.length) historyPaging.prepend(el('span', {}, `Halaman ${number(data.submission_history.current_page)}`));
        if (admin) return submissionReview({ api, path, signal, data, refresh, timezone, onReviewed, historyPaging });
        const versions = data.submissions ?? [];
        const latest = data.latest_submission ?? versions[0];
        const canSubmit = !admin && ['to_do', 'revision'].includes(data.status) && !data.overdue;
        const mode = data.evidence.mode;
        const fields = [
            ...(['link', 'both', 'either'].includes(mode) ? [inputField('content_url', 'Link konten', { type: 'url', maxlength: 2048, required: ['link', 'both'].includes(mode) })] : []),
            ...(['screenshot', 'both', 'either'].includes(mode) ? [inputField('screenshot', 'Screenshot bukti', { type: 'file', multiple: true,
                accept: '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp', required: ['screenshot', 'both'].includes(mode),
                help: `Maksimal ${MAX_SCREENSHOTS} gambar, 5 MB per file. Format JPG, PNG, atau WebP.` })] : []),
        ];
        const screenshotField = fields.find(field => field.name === 'screenshot');
        let checkedFiles = [];
        let selected = [];
        let validationVersion = 0;
        let previewUrls = [];
        if (screenshotField) {
            const { input, error } = screenshotField;
            const counter = el('p', { class: 'screenshot-counter', 'aria-live': 'polite' });
            const previews = el('ul', { class: 'screenshot-previews', 'aria-label': 'Screenshot yang akan dikirim' });
            error.before(counter, previews);
            const revoke = () => { previewUrls.forEach(url => URL.revokeObjectURL(url)); previewUrls = []; };
            signal?.addEventListener('abort', revoke, { once: true });
            const sync = () => {
                const transfer = new DataTransfer();
                selected.forEach(file => transfer.items.add(file));
                input.files = transfer.files;
            };
            const render = () => {
                revoke();
                counter.textContent = `${number(selected.length)} dari ${MAX_SCREENSHOTS} screenshot dipilih`;
                previews.replaceChildren(...selected.map((file, index) => {
                    const url = URL.createObjectURL(file);
                    previewUrls.push(url);
                    const remove = button(icon('close'), () => { selected.splice(index, 1); sync(); render(); check(); }, 'secondary');
                    remove.setAttribute('aria-label', `Hapus ${file.name}`);
                    remove.setAttribute('title', 'Hapus');
                    remove.classList.add('screenshot-remove');
                    return el('li', { class: 'screenshot-preview' }, el('img', { src: url, alt: `Pratinjau ${file.name}`, width: 96, height: 96 }),
                        el('div', {}, el('strong', {}, file.name), el('span', {}, fileSize(file.size))), remove);
                }));
            };
            const show = message => {
                error.textContent = message ?? '';
                error.hidden = !message;
            };
            const check = async (notice) => {
                const current = ++validationVersion;
                checkedFiles = [];
                input.setCustomValidity('Tunggu pemeriksaan screenshot selesai.');
                show(null);
                try {
                    await validateScreenshots(selected);
                    if (signal?.aborted || current !== validationVersion) return;
                    checkedFiles = [...selected];
                    input.setCustomValidity('');
                    input.removeAttribute('aria-invalid');
                    show(notice);
                } catch (failure) {
                    if (signal?.aborted || current !== validationVersion) return;
                    input.setCustomValidity(failure.message);
                    input.setAttribute('aria-invalid', 'true');
                    show(failure.message);
                }
            };
            input.addEventListener('change', () => {
                const merged = [...selected];
                for (const file of input.files) if (!merged.some(known => sameFile(known, file))) merged.push(file);
                const overflow = merged.length > MAX_SCREENSHOTS;
                selected = merged.slice(0, MAX_SCREENSHOTS);
                sync();
                render();
                check(overflow ? `Maksimal ${MAX_SCREENSHOTS} screenshot per pengajuan. Kelebihan file tidak ditambahkan.` : null);
            });
            render();
        }
        const progressBar = el('progress', { max: 100, 'aria-label': 'Proses upload screenshot' });
        const progressLabel = el('p', {}, 'Menyiapkan upload bukti…');
        const uploadProgress = el('div', { class: 'stack screenshot-upload-progress', hidden: true, role: 'status' }, progressBar, progressLabel);
        const submission = canSubmit ? section(data.status === 'revision' ? 'Kirim revisi' : 'Kirim bukti', el('p', {}, `Mode bukti: ${mode}. Poin masuk setelah approval, bukan saat pengiriman.`),
            mutationForm({ api, path: `${path}/submissions`, fields, signal, multipart: true, label: data.status === 'revision' ? 'Kirim revisi' : 'Kirim submission',
                body: values => {
                    const files = values.screenshot ?? [];
                    if (files.length > MAX_SCREENSHOTS) throw new Error(`Maksimal ${MAX_SCREENSHOTS} screenshot per pengajuan.`);
                    if (files.length !== checkedFiles.length || files.some((file, index) => !sameFile(file, checkedFiles[index]))) throw new Error('Tunggu pemeriksaan screenshot selesai atau pilih ulang gambar.');
                    if (mode === 'either' && !values.content_url && !files.length) throw new Error('Masukkan link atau unggah screenshot.');
                    return values;
                }, onUploadProgress: ({ loaded, total }) => {
                    if (signal?.aborted) return;
                    if (!total) {
                        progressBar.removeAttribute('value');
                        progressLabel.textContent = 'Mengunggah bukti…';
                        return;
                    }
                    const percentage = Math.min(100, Math.round(loaded / total * 100));
                    progressBar.value = percentage;
                    progressLabel.textContent = loaded >= total ? 'Upload selesai. Mengoptimalkan dan menyimpan bukti…' : `Mengunggah bukti ${percentage}%`;
                }, errorMessages: { 413: 'Unggahan melebihi batas server. Maksimal 3 screenshot, masing-masing 5 MB.',
                    503: 'Screenshot belum dapat diproses. Coba lagi nanti atau hubungi pengelola.' }, onSuccess: refresh })) : null;
        if (submission) {
            const form = submission.querySelector('form');
            const submit = form.querySelector('[type=submit]');
            form.append(uploadProgress, el('div', {class:'mission-submit-bar'}, el('p', {}, 'Bukti dicek admin sebelum poin diberikan.'), submit));
            const observer = new MutationObserver(() => {
                uploadProgress.hidden = !form.hasAttribute('aria-busy');
                if (!uploadProgress.hidden) {
                    progressBar.removeAttribute('value');
                    progressLabel.textContent = 'Menyiapkan upload bukti…';
                }
            });
            observer.observe(form, { attributes: true, attributeFilter: ['aria-busy'] });
            signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
        }
        if (!admin && back) back.classList.add('mission-back');
        const revisionNote = !admin && data.status === 'revision' ? latest?.reviews?.find((item) => item.decision === 'revision') ?? latest?.reviews?.[0] : null;
        return [back,
            el('section',{class:'panel stack mission-detail-summary'}, el('p',{class:'mission-type'},data.type.replaceAll('_',' ')),el('h2',{},data.title), el('div', { class: 'state-actions' }, status(data.status), data.overdue ? el('strong', { class: 'overdue' }, 'Overdue') : null),
                facts([[admin ? 'Deadline KOL' : 'Deadline pribadi', date(data.due_at, timezone, true)], ['Poin setelah approval', number(data.point_value)]]),
                ),
            revisionNote ? el('section', { class: 'panel stack revision-callout', role: 'status' }, el('h2', {}, 'Perlu revisi'), el('p', { class: 'preserve-lines' }, revisionNote.comment), el('p', { class: 'admin-scope' }, `Ditinjau ${date(revisionNote.reviewed_at, timezone, true)}`)) : null,
            section('Brief', el('div', { class: 'mission-richtext' }, richText(data.brief))),
            data.evidence.deliverables?.length ? section('Deliverables', el('ol', { class: 'mission-bullets mission-checklist' }, data.evidence.deliverables.map(item => el('li', {}, item)))) : null,
            !admin && !canSubmit && data.overdue ? el('p', { class: 'form-feedback' }, 'Misi ini overdue. Pengiriman bukti sudah ditutup.') : null,
            submission,
            section('Riwayat bukti dan review', versions.length ? versions.map((version) => el('article', { class: 'submission-card' },
                el('header', { class: 'submission-card-header' }, el('div', {}, el('h3', {}, submissionLabel(version.version)), el('time', {}, date(version.submitted_at, timezone, true))), status(version.status)),
                version.content_url ? externalLink('Buka link konten', version.content_url) : null,
                version.assets.length ? el('div', { class: 'submission-screenshots' }, version.assets.map((asset, index) => el('div', { class: 'submission-screenshot' },
                    privateImage(api, asset.download_url, `Screenshot ${number(index + 1)}`, signal, { autoLoad: true, lazy: true, modal: true }),
                    downloadIcon(api, asset.download_url, signal)))) : null,
                version.reviews.length ? el('div', { class: 'submission-reviews' }, version.reviews.map((item) => el('div', { class: 'review-note' }, el('div', { class: 'submission-review-heading' }, status(item.decision), el('time', {}, date(item.reviewed_at, timezone, true))), el('p', { class: 'preserve-lines' }, item.comment)))) : el('p', { class: 'submission-pending' }, 'Menunggu review admin.'),
            )) : empty('Belum ada pengajuan bukti.'), historyPaging),
        ];
    }, signal);
}

export function memberMissions(context) {
    const { api, base, signal, selected, params } = context;
    return requireConsent(context, 'program_terms', () => params.has('assignment')
        ? missionDetail({ api, path: `${base}/mission-assignments/${params.get('assignment')}`, signal, timezone: selected.program.timezone, back: hashLink('Kembali ke daftar misi', '/member/missions', { membership: selected.id, program_page: params.get('program_page') }) })
        : collection(api, `${base}/mission-assignments${listQuery(params)}`, (mission) => missionCard(mission, selected.program.timezone,
            hashLink('Lihat brief dan bukti', '/member/missions', { membership: selected.id, program_page: params.get('program_page'), assignment: mission.id })),
        { signal, page: params.get('page') ?? 1,
            noData: () => params.get('q') ? 'Tidak ada misi yang cocok dengan pencarian atau filter.' : params.get('status') === 'overdue' ? 'Tidak ada misi overdue.' : 'Tidak ada misi dengan status ini.',
            intro: (result) => {
                const counts = result.counts ?? {};
                return [el('section', {class:'mission-summary'}, el('strong',{}, `${number(counts.approved)} dari ${number(counts.all)} misi disetujui`), el('p',{}, 'Poin diberikan setelah approval'), el('progress',{max:Math.max(1,counts.all ?? 0),value:counts.approved ?? 0,'aria-label':'Misi disetujui'})),
                    missionTools(params, counts)];
            } }));
}

const missionStatuses = [['', 'Semua', 'all'], ['to_do', 'To Do', 'to_do'], ['submitted', 'Submitted', 'submitted'], ['rejected', 'Rejected', 'rejected'], ['approved', 'Approved', 'approved'], ['overdue', 'Overdue', 'overdue']];

function listQuery(params) {
    const query = new URLSearchParams();
    if (missionStatuses.some(([value]) => value && value === params.get('status'))) query.set('status', params.get('status'));
    const search = (params.get('q') ?? '').trim().slice(0, 100);
    if (search) query.set('q', search);
    return query.size ? `?${query}` : '';
}

// Search box on top, status dropdown below (replaces the old chip row); full width so it fits a phone.
function missionTools(params, counts) {
    const go = changes => {
        // Read the live URL, not the render-time params: while typing, the app keeps this very input (and these handlers) across re-renders.
        const next = new URLSearchParams(location.search);
        for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
        next.delete('page');
        navigate(`/member/missions?${next}`);
    };
    const current = params.get('q') ?? '';
    const box = el('input', { type: 'search', name: 'q', value: current, placeholder: 'Cari judul misi...', maxlength: 100, enterkeyhint: 'search', inputmode: 'search',
        autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Cari judul misi' });
    // Mobile habits: Enter / the keyboard's search key applies; clearing the box (the x button, Backspace, Escape) brings every mission back.
    const clear = () => { if (new URLSearchParams(location.search).get('q')) go({ q: '' }); };
    box.addEventListener('input', () => { if (!box.value.trim()) clear(); });
    box.addEventListener('search', () => { if (!box.value) clear(); });
    box.addEventListener('keydown', event => { if (event.key === 'Escape' && box.value) { box.value = ''; clear(); } });
    const select = (name, label, glyph, value, options) => {
        const field = inputField(name, label, { required: false, leadingIcon: glyph, value, options });
        field.node.querySelector('label').classList.add('sr-only');
        field.input.addEventListener('change', () => go({ [name]: field.input.value }));
        return field.node;
    };
    return el('form', { class: 'mission-tools', role: 'search', onSubmit: event => { event.preventDefault(); go({ q: box.value.trim() }); } },
        el('div', { class: 'mission-search' }, icon('search'), box),
        select('status', 'Filter status misi', 'filter', params.get('status') ?? '', missionStatuses.map(([value, label, key]) => [value, `${label} (${number(counts[key])})`])));
}

export function missionCard(mission, timezone, link) {
    return el('article', {class:`panel mission-card${mission.overdue ? ' mission-card--overdue' : ''}`},
        el('span',{class:'entry-icon'},icon(['instagram_story','story'].includes(mission.type) ? 'instagram' : 'video')),
        el('p',{class:'mission-type'},mission.type.replaceAll('_',' ')), status(mission.status), el('h2',{},mission.title),
        el('div',{class:'mission-meta'}, el('span',{},icon('calendar'),date(mission.due_at,timezone,true)), mission.overdue ? el('strong',{class:'overdue'},'Overdue') : null, el('strong',{class:'points-chip'},`+${number(mission.point_value)} poin`)),link);
}
