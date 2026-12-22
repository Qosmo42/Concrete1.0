import { el, button, dataState, routeLink, icon } from './ui.js';

export const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const number = (value) => new Intl.NumberFormat('id-ID').format(value ?? 0);
export function date(value, timezone = 'UTC', withTime = false) {
    if (!value) return 'Belum tersedia';
    const instant = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : /(?:Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value.replace(' ', 'T')}Z`);
    return Number.isNaN(instant.getTime()) ? 'Tanggal tidak tersedia' : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' } : {}), timeZone: timezone }).format(instant);
}
// Waits until typing pauses, so a search runs once per entry instead of once per keystroke.
export const debounce = (fn, ms = 500) => { let timer; return Object.assign((...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); }, { cancel: () => clearTimeout(timer) }); };
export const status = (value) => el('span', { class: `status status--${['approved', 'active', 'accepted', 'completed'].includes(value) ? 'approved' : value === 'revision' ? 'revision' : ['rejected', 'cancelled', 'suspended'].includes(value) ? 'error' : ['submitted', 'pending', 'invited'].includes(value) ? 'pending' : 'todo'}` }, ({ to_do: 'To Do', submitted: 'Submitted', approved: 'Approved', revision: 'Revision', rejected: 'Rejected', cancelled: 'Cancelled', active: 'Active', pending: 'Pending', invited: 'Invited', completed: 'Completed', inactive: 'Inactive', suspended: 'Suspended', deleted: 'Deleted', accepted: 'Accepted', superseded: 'Superseded', draft: 'Draft', published: 'Published', paused: 'Nonaktif', archived: 'Archived' })[value] ?? value);
export const section = (title, ...children) => el('section', { class: 'panel stack' }, el('h2', {}, title), children);
export const facts = (pairs) => el('dl', { class: 'facts' }, pairs.map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value ?? 'Belum tersedia'))));
export const empty = (message = 'Data akan tampil setelah tersedia.') => dataState({ message });

export function hashLink(label, path, params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''));
    return routeLink(label, `${path}${query.size ? `?${query}` : ''}`);
}

export function table(headers, rows) {
    return rows.length ? el('div', { class: 'table-scroll', 'data-columns': headers.length, tabindex: '0', role: 'region', 'aria-label': headers.join(', ') }, el('table', {},
        el('thead', {}, el('tr', {}, headers.map((title) => el('th', { scope: 'col' }, title)))),
        el('tbody', {}, rows.map((cells) => el('tr', {}, cells.map((cell, index) => el('td', { 'data-label': headers[index] }, cell ?? '—'))))),
    )) : empty();
}

// Skeleton shows only if loading lasts past SKELETON_DELAY_MS, so fast loads never flash a placeholder.
const SKELETON_DELAY_MS = 500;
const skeleton = () => el('div', { class: 'skeleton', role: 'status', 'aria-busy': 'true' }, el('span', { class: 'sr-only' }, 'Memuat data…'),
    el('span', { class: 'skeleton-line skeleton-line--title' }), el('span', { class: 'skeleton-line' }), el('span', { class: 'skeleton-line skeleton-line--short' }));

export function remotePanel(load, render, signal) {
    const node = el('div', { class: 'stack async-panel' });
    let version = 0;
    const refresh = async () => {
        if (signal?.aborted) return;
        const current = ++version;
        node.dataset.loading = '';
        const timer = setTimeout(() => { if (current === version && !signal?.aborted) node.replaceChildren(skeleton()); }, SKELETON_DELAY_MS);
        try {
            const result = await load(signal);
            clearTimeout(timer);
            if (!signal?.aborted && current === version) node.replaceChildren(...[render(result, refresh)].flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
        } catch (error) {
            clearTimeout(timer);
            if (signal?.aborted || current !== version) return;
            node.replaceChildren(dataState({ kind: 'error', title: error.status === 403 ? 'Akses atau persetujuan diperlukan' : 'Data belum dapat dimuat', message: `${error.message}${error.retryAfter ? ` Tunggu ${error.retryAfter} detik sebelum mencoba kembali.` : ''}`, action: button('Coba muat kembali', refresh, 'secondary') }));
        } finally {
            if (current === version) delete node.dataset.loading;
        }
    };
    refresh();
    return node;
}

export function collection(api, path, renderRow, { signal, headers, page = 1, pageKey = 'page', intro, noData } = {}) {
    const read = (signal) => api.request(`${path}${path.includes('?') ? '&' : '?'}page=${page}`, { signal });
    return remotePanel(read, (result, refresh) => {
        const rows = result.data ?? [];
        const content = headers ? table(headers, rows.map((row) => renderRow(row, refresh)))
            : rows.length ? rows.map((row) => renderRow(row, refresh)) : empty(typeof noData === 'function' ? noData(result) : noData);
        const params = new URLSearchParams(location.search);
        const current = location.pathname;
        const paging = el('nav', { class: 'state-actions', 'aria-label': 'Halaman daftar' });
        for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
            if (!result[key]) continue;
            const target = Number(new URL(result[key], location.origin).searchParams.get('page'));
            if (!Number.isSafeInteger(target) || target < 1) continue;
            params.set(pageKey, String(target));
            paging.append(hashLink(label, current, Object.fromEntries(params)));
        }
        return [typeof intro === 'function' ? intro(result) : intro, content, paging.childNodes.length ? paging : null].flat().filter(Boolean);
    }, signal);
}

export function safeUrl(value, { apiOnly = false, origin = location.origin } = {}) {
    try {
        const url = new URL(value, origin);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
        if (apiOnly && (url.origin !== origin || !url.pathname.startsWith('/api/'))) return null;
        return url;
    } catch { return null; }
}

export function externalLink(label, value) {
    const url = safeUrl(value);
    return url ? el('a', { class: 'button button--secondary', href: url.href, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }, label) : el('p', {}, 'Tautan tidak tersedia.');
}

export async function downloadFile(api, url, filename, signal) {
    const target = safeUrl(url, { apiOnly: true });
    if (!target) throw new Error('Tautan unduhan tidak tersedia. Muat ulang data untuk memperbaruinya.');
    const blob = await api.request(`${target.pathname.slice(4)}${target.search}`, { signal, responseType: 'blob' });
    if (signal?.aborted) return;
    const objectUrl = URL.createObjectURL(blob);
    const link = el('a', { href: objectUrl, download: filename });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
}

export function downloadButton(api, label, url, filename, signal) {
    const feedback = el('p', { role: 'alert', hidden: true, class: 'form-feedback' });
    const control = button(label, async () => {
        control.disabled = true; feedback.hidden = true;
        try {
            await downloadFile(api, url, filename, signal);
        } catch (error) { if (!signal?.aborted) { feedback.textContent = `${error.message} Muat ulang halaman bila tautan telah kedaluwarsa.`; feedback.hidden = false; } }
        finally { control.disabled = false; }
    }, 'secondary');
    return el('div', { class: 'stack' }, control, feedback);
}

export function privateImage(api, url, label, signal, { autoLoad = false, modal = false, lazy = false } = {}) {
    const content = el('div', { class: 'stack', 'aria-live': 'polite' });
    let objectUrl;
    let observer;
    const clear = () => { observer?.disconnect(); content.querySelector('dialog[open]')?.close(); if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = undefined; content.replaceChildren(); };
    signal?.addEventListener('abort', clear, { once: true });
    const control = button(label, async () => {
        if (objectUrl) { clear(); control.textContent = label; return; }
        control.disabled = true;
        try {
            const target = safeUrl(url, { apiOnly: true });
            if (!target) throw new Error('Tautan privat tidak tersedia. Muat ulang data.');
            const blob = await api.request(`${target.pathname.slice(4)}${target.search}`, { signal, responseType: 'blob' });
            if (signal?.aborted) return;
            if (!blob.type.startsWith('image/')) throw new Error('Pratinjau gambar tidak tersedia. Gunakan unduhan.');
            objectUrl = URL.createObjectURL(blob);
            const photo = el('img', { src: objectUrl, alt: label, class: 'private-image', width: 360, height: 360, loading: 'lazy', decoding: 'async' });
            photo.addEventListener('error', () => { clear(); content.append(el('p', { class: 'form-feedback' }, 'Gambar tidak dapat ditampilkan. Muat ulang tautan.')); control.hidden = false; control.textContent = label; }, { once: true });
            if (modal) {
                const close = button(icon('close'), () => dialog.close(), 'secondary');
                close.setAttribute('aria-label', 'Tutup screenshot');
                close.setAttribute('title', 'Tutup screenshot');
                const dialog = el('dialog', { class: 'auth-dialog review-image-dialog', 'aria-label': label }, close,
                    el('img', { src: objectUrl, alt: label, class: 'private-image' }));
                const open = button(photo, () => { dialog.showModal(); close.focus(); }, 'secondary');
                open.className = 'review-image-trigger';
                open.setAttribute('aria-label', `Perbesar ${label.toLowerCase()}`);
                open.setAttribute('aria-haspopup', 'dialog');
                dialog.addEventListener('close', () => { if (!signal?.aborted && open.isConnected) open.focus(); });
                content.replaceChildren(open, dialog);
                control.hidden = true;
            } else {
                content.replaceChildren(photo); control.textContent = 'Sembunyikan gambar';
            }
        } catch (error) { if (!signal?.aborted) content.replaceChildren(el('p', { class: 'form-feedback', role: 'alert' }, `${error.message} Muat ulang data bila tautan kedaluwarsa.`)); }
        finally { control.disabled = false; }
    }, 'secondary');
    const preview = el('div', { class: 'stack' }, control, content);
    if (autoLoad && lazy && typeof IntersectionObserver !== 'undefined') {
        observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting) || signal?.aborted) return;
            observer.disconnect();
            control.click();
        }, { rootMargin: '80px' });
        observer.observe(preview);
    } else if (autoLoad && !lazy) control.click();
    return preview;
}
