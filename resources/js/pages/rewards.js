import { el, button, icon } from '../components/ui.js';
import { number, date, remotePanel, hashLink, table, empty } from '../components/data.js';
import { inputField, checkField, mutationForm } from '../components/forms.js';
import { showToast } from '../components/toast.js';
import { navigate } from '../routing/history.js';

const typeLabels = { voucher: 'Voucher', discount: 'Diskon', gift: 'Hadiah', platform_voucher: 'Voucher Digital' };
// Known platforms get a proper display name; an admin can still type any other platform key
// (e.g. a future "kimaya"), which falls back to a title-cased version of what they typed.
const platformLabels = { shopee: 'Shopee', tiktok_shop: 'TikTok Shop' };
const platformLabel = (value) => platformLabels[value] ?? (value ? value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : value);
const claimLabels = { pending_verification: 'Menunggu verifikasi', issued: 'Disetujui', fulfilled: 'Selesai', rejected: 'Ditolak', cancelled: 'Dibatalkan', expired: 'Kedaluwarsa', reversed: 'Dikembalikan' };
const claimTones = { pending_verification: 'pending', issued: 'info', fulfilled: 'approved', rejected: 'error',
    expired: 'revision', cancelled: 'muted', reversed: 'todo' };
const isPastExpiry = (iso) => iso !== null && iso !== undefined && new Date(iso) <= new Date();
// A platform voucher claim is issued the instant it's claimed, so the manual-review labels/tones
// ("Disetujui") don't fit; the PIC spec names its own vocabulary (Claimed/Expired) for it.
const claimStatusLabel = (claim) => claim.reward_type === 'platform_voucher' && claim.status === 'issued'
    ? (isPastExpiry(claim.expires_at) ? 'Expired' : 'Claimed') : claimLabels[claim.status];
const claimStatusTone = (claim) => claim.reward_type === 'platform_voucher' && claim.status === 'issued'
    ? (isPastExpiry(claim.expires_at) ? 'muted' : 'info') : claimTones[claim.status] ?? 'error';
// Only what the claim lifecycle can actually produce today (every claim starts already "issued", as
// a platform voucher): the admin filter offers what the Status column really shows, not legacy
// review states (Menunggu verifikasi, Ditolak, ...) that no current code path can reach.
const claimPseudoStatuses = { claimed: 'Claimed', expired: 'Expired' };
// The PIC's own status vocabulary for a platform voucher in the catalog (before it's claimed).
const catalogStatusLabels = { locked: 'Locked', available: 'Available', claimed: 'Claimed', sold_out: 'Sold Out' };
const catalogStatusTones = { locked: 'muted', available: 'approved', claimed: 'info', sold_out: 'error' };
function catalogStatus(reward, balance) {
    if (reward.claimed) return 'claimed';
    if (reward.stock - reward.stock_reserved <= 0) return 'sold_out';
    if (balance < reward.point_cost) return 'locked';
    return 'available';
}
const apiMessages = {
    'Insufficient points.': 'Poin belum cukup untuk menukar reward ini.',
    'Reward is unavailable.': 'Reward sedang tidak tersedia atau stok habis.',
    'The reward quota is reached.': 'Kuota penukaran reward ini sudah tercapai.',
    'Reward eligibility is not met.': 'Reward ini belum dapat ditukar pada hari program Anda.',
    'Claim has expired.': 'Klaim sudah kedaluwarsa.',
    'Voucher is unavailable.': 'Voucher sudah dipakai, kedaluwarsa, atau tidak dapat digunakan.',
};
const offsets = { 'Asia/Jakarta': '+07:00', 'Asia/Makassar': '+08:00', 'Asia/Jayapura': '+09:00', UTC: '+00:00' };

// No admin-uploaded photo shows no photo at all - never a stand-in stock image, so an admin who
// left the image field empty never sees someone else's old upload surface as a false "default".
const mediaFigure = (url, width, height) => url
    ? el('img', { src: url, alt: '', loading: 'lazy', width, height })
    : el('span', { class: 'media-placeholder', 'aria-hidden': 'true' }, icon('rewards'));

// Renders admin-entered text as a clean list, but only adds bullets/numbers when the admin's own
// text has none - if the admin already typed "1." or "-" lines, those are kept verbatim so numbering
// never doubles up.
function richText(text) {
    const raw = (text ?? '').trim();
    if (!raw) return null;
    const lines = raw.split('\n').map((line) => line.trim()).filter(Boolean);
    if (lines.length < 2) return el('p', { class: 'preserve-lines' }, raw);
    if (lines.every((line) => /^(\d+[.)]|[-*•])\s+/.test(line))) return el('div', { class: 'preserve-lines' }, raw);
    return el('ul', { class: 'reward-rich-list' }, lines.map((line) => el('li', {}, line)));
}

const pill = (label, tone = 'todo') => el('span', { class: `status status--${tone}` }, label);
const pageOf = (params, key) => Math.max(1, Number(params.get(key)) || 1);
const failure = (error) => showToast(error.committed ? 'Perubahan telah diproses. Muat ulang halaman.' : apiMessages[error.message] ?? error.message, 'error');

// A closed feature (HTTP 503) keeps showing the Coming Soon card instead of an error.
const guarded = (load) => async (...args) => {
    try { return await load(...args); } catch (error) { if (error.status === 503) return null; throw error; }
};

export function rewardCard(reward) {
    return el('article', { class: 'reward-card' },
        el('span', { class: 'entry-icon' }, icon('rewards')),
        el('div', { class: 'stack' },
            el('h3', {}, reward?.title ?? 'Katalog segera hadir'),
            el('p', {}, reward?.description ?? 'Hadiah akan ditampilkan di sini saat katalog dibuka.')),
        pill('Coming Soon'));
}

function ask({ title, message, fields = [], confirmLabel = 'Lanjutkan' }) {
    return new Promise((resolve) => {
        const dialog = el('dialog', { class: 'auth-dialog kol-confirm-dialog', 'aria-label': title });
        const done = (value) => { dialog.close(); dialog.remove(); resolve(value); };
        const form = el('form', { class: 'feature-form', onSubmit: (event) => {
            event.preventDefault();
            if (form.reportValidity()) done(Object.fromEntries(fields.map(({ name, input }) => [name, input.value.trim()])));
        } }, fields.map(({ node }) => node),
        el('div', { class: 'state-actions' }, button('Batal', () => done(null), 'secondary'), el('button', { type: 'submit', class: 'button button--primary' }, confirmLabel)));
        dialog.append(el('h2', {}, title), message ? el('p', {}, message) : null, form);
        dialog.addEventListener('cancel', (event) => { event.preventDefault(); done(null); });
        document.body.append(dialog);
        dialog.showModal();
    });
}

const reasonField = (value = '') => inputField('reason', 'Alasan', { value, maxlength: 1000, placeholder: 'Tulis alasan singkat' });

function pager(result, path, params, pageKey, noun) {
    const page = pageOf(params, pageKey);
    const nav = el('nav', { class: 'kol-pagination', 'aria-label': `Halaman ${noun}` },
        el('p', {}, result.data.length ? `Halaman ${number(page)} · ${number(result.data.length)} ${noun}` : `Belum ada ${noun}`));
    for (const [key, label] of [['prev_page_url', 'Sebelumnya'], ['next_page_url', 'Berikutnya']]) {
        if (result[key]) nav.append(hashLink(label, path, { ...Object.fromEntries(params), [pageKey]: new URL(result[key], location.origin).searchParams.get('page') }));
    }
    return nav;
}

/* ---------- Member KOL ---------- */

// A plain <a href>, like routeLink/hashLink build, but with its own class instead of the button look.
const tileLink = (path, params, className, ...children) => el('a', { href: `${path}?${new URLSearchParams(params)}`, class: className }, children);

// balance is omitted on the home teaser (rewardsPreview), which skips the Locked/progress treatment.
export function catalogTile(reward, membershipId, balance) {
    const left = reward.stock - reward.stock_reserved;
    const isPlatformVoucher = reward.reward_type === 'platform_voucher';
    const brandLine = isPlatformVoucher ? [reward.brand, platformLabel(reward.platform)].filter(Boolean).join(' · ') : typeLabels[reward.reward_type];
    const status = isPlatformVoucher && balance !== undefined ? catalogStatus(reward, balance) : null;
    return tileLink('/member/rewards', { membership: membershipId, reward: reward.id }, 'reward-tile',
        el('span', { class: 'reward-tile-media' },
            mediaFigure(reward.image_url, 320, 240),
            reward.image_url ? el('span', { class: 'reward-tile-badge', 'aria-hidden': 'true' }, icon('rewards')) : null,
            status ? pill(catalogStatusLabels[status], catalogStatusTones[status]) : null),
        el('span', { class: 'reward-tile-body' },
            el('span', { class: 'reward-tile-brand' }, brandLine),
            el('span', { class: 'reward-tile-title' }, reward.name),
            el('span', { class: 'reward-tile-points' }, el('b', {}, number(reward.point_cost)), ' Poin'),
            status === 'locked'
                ? el('span', { class: 'reward-progress' }, el('progress', { value: balance, max: Math.max(1, reward.point_cost) }),
                    el('span', { class: 'reward-progress-label' }, `${number(balance)}/${number(reward.point_cost)} Poin`))
                : el('span', { class: 'reward-tile-stock' }, left > 0 ? `Sisa ${number(left)}` : 'Stok habis')));
}

function catalogView({ api, signal, base, params, selected }) {
    return remotePanel(guarded(async () => {
        const [result, wallet] = await Promise.all([
            api.request(`${base}/rewards?page=${pageOf(params, 'reward_page')}`, { signal }),
            api.request(`${base}/wallet`, { signal }),
        ]);
        return { result, balance: wallet.balance };
    }), (data) => {
        if (!data) return rewardCard();
        const { result, balance } = data;
        return el('div', { class: 'stack reward-section' }, el('h2', { class: 'reward-section-heading' }, 'Semua Reward'),
            result.data.length ? el('div', { class: 'reward-grid' }, result.data.map((reward) => catalogTile(reward, selected.id, balance)))
                : empty('Belum ada reward yang bisa ditukar saat ini.'),
            pager(result, '/member/rewards', params, 'reward_page', 'reward'));
    }, signal);
}

// Home page teaser (reference: "Rewards Preview"): a horizontal strip of the first few rewards, with
// its own "See All >" link to the full catalog. Reuses catalogTile; the 1:1 crop is a CSS override.
export function rewardsPreview({ api, base, signal, selected }) {
    return remotePanel(guarded(() => api.request(`${base}/rewards?page=1`, { signal })), (result) => {
        if (!result || !result.data.length) return null;
        return el('section', { class: 'panel stack' },
            el('div', { class: 'home-section-head' }, el('h2', {}, 'Rewards'), hashLink('Lihat semua ›', '/member/rewards', { membership: selected.id })),
            el('div', { class: 'reward-preview-row' }, result.data.slice(0, 8).map((reward) => catalogTile(reward, selected.id))));
    }, signal);
}

// A routed page (not a modal), per the reference: full-bleed photo, Info/How to Use/T&C tabs, Redeem pinned below.
function rewardDetail({ api, signal, base, params, selected, refresh }) {
    const rewardId = params.get('reward');
    const back = hashLink([icon('arrow-left'), 'Kembali ke Reward'], '/member/rewards', { membership: selected.id });
    back.className = 'reward-detail-back-link';
    return remotePanel(async () => {
        const [{ data: reward }, wallet] = await Promise.all([
            api.request(`${base}/rewards/${rewardId}`, { signal }), api.request(`${base}/wallet`, { signal }),
        ]);
        return { reward, balance: wallet.balance };
    }, ({ reward, balance }) => {
        const left = reward.stock - reward.stock_reserved;
        const isPlatformVoucher = reward.reward_type === 'platform_voucher';
        const status = isPlatformVoucher ? catalogStatus(reward, balance) : null;
        const tabs = { how_to_use: ['How to Use', reward.how_to_use], terms: ['T&C', reward.terms] };
        const activeTab = Object.hasOwn(tabs, params.get('reward_tab')) ? params.get('reward_tab') : 'how_to_use';
        const tabNav = el('nav', { class: 'reward-detail-tabs', 'aria-label': 'Cara pakai dan syarat reward' },
            Object.entries(tabs).map(([key, [label]]) => {
                const link = hashLink(label, '/member/rewards', { membership: selected.id, reward: rewardId, reward_tab: key === 'how_to_use' ? '' : key });
                if (activeTab === key) link.setAttribute('aria-current', 'page');
                return link;
            }));
        const redeemLabel = status === 'claimed' ? 'Sudah Diklaim' : status === 'sold_out' ? 'Sold Out' : status === 'locked' ? 'Poin Belum Cukup'
            : (left > 0 ? (isPlatformVoucher ? `Tukar ${number(reward.point_cost)} Poin` : 'Redeem') : 'Kuota habis');
        const redeem = el('button', { type: 'button', class: 'button button--primary reward-detail-redeem' }, redeemLabel);
        redeem.disabled = status ? status !== 'available' : left <= 0;
        redeem.addEventListener('click', async () => {
            redeem.disabled = true;
            redeem.textContent = 'Memproses…';
            try {
                await api.request(`${base}/reward-claims`, { method: 'POST', signal, body: { reward_id: reward.id, idempotency_key: crypto.randomUUID() } });
                if (isPlatformVoucher) {
                    showToast('Voucher berhasil diklaim. Lihat kodenya di My Vouchers.');
                    refresh();
                    navigate(`/member/rewards?${new URLSearchParams({ membership: selected.id, rtab: 'vouchers' })}`);
                } else {
                    showToast('Permintaan penukaran dikirim. Admin akan memverifikasinya.');
                    refresh();
                    navigate(`/member/rewards?${new URLSearchParams({ membership: selected.id })}`);
                }
            } catch (error) {
                if (!signal?.aborted) failure(error);
                redeem.disabled = false;
                redeem.textContent = redeemLabel;
            }
        });
        return [back,
            el('div', { class: 'reward-detail-media' }, mediaFigure(reward.image_url),
                status ? pill(catalogStatusLabels[status], catalogStatusTones[status]) : null),
            el('div', { class: 'reward-detail-body' },
                el('p', { class: 'reward-detail-brand' }, isPlatformVoucher ? [reward.brand, reward.discount_label].filter(Boolean).join(' · ') : 'HAI+'),
                el('h1', {}, reward.name),
                el('div', { class: 'reward-detail-row' },
                    el('p', { class: 'reward-detail-points' }, el('strong', {}, number(reward.point_cost)), ' Poin'),
                    el('p', { class: 'reward-detail-stock' }, left > 0 ? `Sisa ${number(left)}` : 'Stok habis')),
                status === 'locked' ? el('div', { class: 'reward-progress' }, el('progress', { value: balance, max: Math.max(1, reward.point_cost) }),
                    el('span', { class: 'reward-progress-label' }, `${number(balance)}/${number(reward.point_cost)} Poin untuk membuka voucher ini`)) : null,
                tabNav, el('div', { class: 'reward-detail-tab-body' }, richText(tabs[activeTab][1]) ?? el('p', { class: 'preserve-lines' }, 'Belum ada informasi.'))),
            redeem];
    }, signal);
}

// A claimed platform voucher still usable: active (issued, not past its expiry). Kept separate from
// a "finished" one (used up by expiry) so the My Vouchers tab only ever shows what's actionable.
const isActivePlatformVoucherClaim = (claim) => claim.reward_type === 'platform_voucher' && claim.status === 'issued' && !isPastExpiry(claim.expires_at);

// A square icon-only button (copy) - the label lives in aria-label/title, not on the face.
const iconButton = (iconName, label, onClick, tone = 'secondary') => el('button',
    { type: 'button', class: `button button--${tone} reward-icon-button`, 'aria-label': label, title: label, onClick }, icon(iconName));

// Same icon-only convention admin tables already use (point rules' Edit/Hapus): a 44px secondary
// button, icon only, label in aria-label/title.
const tableIconButton = (iconName, label, onClick) => {
    const btn = button(icon(iconName), onClick, 'secondary');
    btn.classList.add('mission-icon-action');
    btn.setAttribute('aria-label', label);
    btn.title = label;
    return btn;
};

// The claim's own T&C and usage guide (snapshotted at claim time, so a later admin edit to the
// reward can't change what this member already received) - its own dialog, not a tab, since it's
// scoped to one already-claimed voucher rather than the live reward.
function voucherDetailDialog(claim) {
    const dialog = el('dialog', { class: 'auth-dialog kol-confirm-dialog', 'aria-label': `Detail ${claim.reward_name}` });
    const close = () => dialog.close();
    const section = (heading, text) => richText(text) ? el('div', { class: 'stack' }, el('h3', {}, heading), richText(text)) : null;
    dialog.append(el('h2', {}, claim.reward_name),
        el('p', { class: 'reward-detail-brand' }, [claim.brand, platformLabel(claim.platform)].filter(Boolean).join(' · ')),
        section('Panduan Penggunaan', claim.how_to_use),
        section('Syarat & Ketentuan', claim.terms),
        el('div', { class: 'state-actions' }, button('Tutup', close, 'secondary')));
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
}

// Styled like a real coupon: an identity half and a redeem half, torn apart by a perforated line
// (dashed divider + two notches cut into the card's own edges) - exactly where a physical ticket
// would separate the stub a cashier keeps from the part the member actually uses.
// Flat and minimal, per the "Redeem Coupon" reference: a photo banner with the discount headline,
// then one plain info block below it - no dashed/perforated ticket styling.
function voucherClaimTile(claim, timezone) {
    // A direct voucher link (no voucher_code) has nothing to copy: the platform's own page is the
    // whole redemption, so only the "buka voucher" link is offered.
    const hasCode = Boolean(claim.voucher_code);
    const copy = hasCode ? iconButton('copy', 'Salin kode voucher', async () => {
        try { await navigator.clipboard.writeText(claim.voucher_code); showToast('Kode voucher disalin.'); } catch { showToast('Kode tidak dapat disalin. Salin manual.', 'error'); }
    }) : null;
    const shopLabel = `Buka link di ${platformLabel(claim.platform) ?? 'platform'}`;
    const shop = el('a', { class: 'reward-icon-button button button--secondary', href: claim.voucher_url, target: '_blank', rel: 'noopener',
        'aria-label': shopLabel, title: shopLabel }, icon('external-link'));
    const detail = button('Detail Voucher ›', () => voucherDetailDialog(claim), 'secondary');
    detail.classList.add('voucher-claim-detail');
    return el('article', { class: 'voucher-claim-card' },
        el('div', { class: 'voucher-claim-banner' },
            mediaFigure(claim.image_url, 320, 160),
            el('span', { class: 'voucher-claim-platform' }, platformLabel(claim.platform))),
        el('div', { class: 'voucher-claim-info' },
            el('div', { class: 'voucher-claim-head' },
                el('div', { class: 'voucher-claim-identity' },
                    el('span', { class: 'reward-tile-title' }, claim.reward_name),
                    el('span', { class: 'reward-tile-brand' }, claim.brand)),
                el('div', { class: 'voucher-claim-head-actions' }, copy, shop)),
            hasCode ? el('code', { class: 'voucher-code' }, claim.voucher_code) : null,
            // A legacy claim from before the URL-type field was retired can still have no code of its
            // own (a direct voucher link never had one); this keeps that old data displaying cleanly.
            hasCode ? el('span', { class: 'reward-tile-stock' }, 'Salin kode, buka link, lalu masukkan kode saat checkout.')
                : el('span', { class: 'reward-tile-stock' }, 'Klik tombol untuk langsung membuka voucher di platform.'),
            el('div', { class: 'voucher-claim-foot' },
                el('span', { class: 'reward-tile-stock' }, `Berlaku s.d. ${date(claim.expires_at, timezone)}`), detail)));
}

function myVouchersView({ api, signal, base, params, selected }) {
    return remotePanel(guarded(() => api.request(`${base}/reward-claims?page=${pageOf(params, 'claim_page')}`, { signal })), (result) => {
        if (!result) return null;
        const timezone = selected?.program?.timezone;
        const active = result.data.filter(isActivePlatformVoucherClaim);
        return el('div', { class: 'stack reward-section' }, el('h2', { class: 'reward-section-heading' }, 'Voucher Saya'),
            active.length ? el('div', { class: 'voucher-claim-grid' }, active.map((claim) => voucherClaimTile(claim, timezone)))
                : empty('Belum ada voucher aktif. Klaim reward untuk mendapatkannya.'));
    }, signal);
}

function historyView({ api, signal, base, params, selected, refresh }) {
    const cancel = async (claim) => {
        if (!await ask({ title: 'Batalkan penukaran?', message: `Penukaran ${claim.reward_name} dibatalkan dan ${number(claim.points_spent)} poin dikembalikan.`, confirmLabel: 'Ya, batalkan' })) return;
        try {
            await api.request(`${base}/reward-claims/${claim.id}/cancellation`, { method: 'POST', signal, body: { reason: 'Dibatalkan oleh member.' } });
            showToast('Penukaran dibatalkan. Poin dikembalikan.');
            refresh();
        } catch (error) { if (!signal?.aborted) failure(error); }
    };
    return remotePanel(guarded(() => api.request(`${base}/reward-claims?page=${pageOf(params, 'claim_page')}`, { signal })), (result) => {
        if (!result) return null;
        const timezone = selected?.program?.timezone;
        // A still-usable voucher lives in My Vouchers; only its finished (expired) or legacy history stays here.
        const rows = result.data.filter((claim) => !isActivePlatformVoucherClaim(claim));
        return el('div', { class: 'stack reward-section' }, el('h2', { class: 'reward-section-heading' }, 'Riwayat Penukaran'),
            rows.length ? el('div', { class: 'reward-list' }, rows.map((claim) => {
                const isPlatformVoucher = claim.reward_type === 'platform_voucher';
                return el('article', { class: 'reward-card reward-item' },
                    el('span', { class: 'entry-icon' }, icon('wallet')),
                    el('div', { class: 'stack' }, el('h3', {}, claim.reward_name),
                        el('p', { class: 'reward-meta' }, isPlatformVoucher
                            ? `${[claim.brand, platformLabel(claim.platform)].filter(Boolean).join(' · ')} · ${date(claim.claimed_at, timezone, true)}`
                            : `${number(claim.points_spent)} poin · ${date(claim.claimed_at, timezone, true)}`),
                        isPlatformVoucher && claim.voucher_code ? el('code', { class: 'voucher-code' }, claim.voucher_code) : null),
                    el('div', { class: 'reward-buy' }, pill(claimStatusLabel(claim), claimStatusTone(claim)),
                        claim.status === 'pending_verification' ? button('Batalkan', () => cancel(claim), 'secondary') : null));
            })) : empty('Belum ada riwayat penukaran.'),
            pager(result, '/member/rewards', params, 'claim_page', 'penukaran'));
    }, signal);
}

export function memberRewardSections(context) {
    if (context.params.has('reward')) return rewardDetail(context);
    const views = { catalog: ['Rewards', catalogView], vouchers: ['My Vouchers', myVouchersView], history: ['Riwayat', historyView] };
    const active = Object.hasOwn(views, context.params.get('rtab')) ? context.params.get('rtab') : 'catalog';
    const nav = el('nav', { class: 'tabs reward-tabs', 'aria-label': 'Rewards, voucher saya, dan riwayat' }, Object.entries(views).map(([value, [label]]) => {
        const link = hashLink(label, '/member/rewards', { ...Object.fromEntries(context.params), rtab: value === 'catalog' ? '' : value });
        if (active === value) link.setAttribute('aria-current', 'page');
        return link;
    }));
    return [nav, views[active][1](context)];
}

/* ---------- Admin Operasional ---------- */

// Shared by both reward dialogs: a fixed header and footer around a scrolling field area, so a
// long form never pushes Save/Cancel off-screen. `submit` is the mutationForm's own submit button,
// detached from `form` and re-homed in the footer via the `form` attribute (it still submits the
// same <form>, just from outside its DOM subtree).
function rewardDialogShell(titleText, form, submit, close) {
    form.id = `reward-form-${crypto.randomUUID()}`;
    submit.setAttribute('form', form.id);
    const dialog = el('dialog', { class: 'auth-dialog reward-dialog', 'aria-label': titleText });
    dialog.append(
        el('div', { class: 'reward-dialog-header' }, el('h2', {}, titleText)),
        el('div', { class: 'reward-dialog-body' }, form),
        el('div', { class: 'reward-dialog-footer' }, button('Batal', close, 'secondary'), submit),
    );
    return dialog;
}

// Shared by both reward dialogs: a clickable/droppable image area (click, or drag a file onto it)
// with an inline preview, replacing a bare file input. Still backed by the same `image` (file) and
// `remove_image` (checkbox) fields the backend already expects - only their presentation changes.
function rewardImageField(reward, { help } = {}) {
    const imageField = inputField('image', 'Gambar (opsional, PNG/JPG, maks 5 MB)', { type: 'file', required: false,
        accept: '.jpg,.jpeg,.png,image/jpeg,image/png', help });
    const removeField = reward?.image_url ? checkField('remove_image', 'Hapus gambar saat ini', { checked: false }) : null;
    if (removeField) removeField.node.hidden = true;
    const input = imageField.input;
    const hasImage = Boolean(reward?.image_url);
    const preview = el('img', { src: reward?.image_url ?? '', alt: '', hidden: !hasImage });
    const empty = el('div', { class: 'upload-dropzone-empty' }, icon('camera'), el('p', {}, 'Klik atau seret gambar ke sini'));
    const removeButton = el('button', { type: 'button', class: 'upload-dropzone-remove', 'aria-label': 'Hapus gambar', hidden: !hasImage }, icon('close'));
    const dropzone = el('div', { class: 'upload-dropzone', role: 'button', tabindex: '0' });
    input.before(dropzone);
    input.hidden = true;
    dropzone.append(input, preview, empty, removeButton);
    const setChosen = (chosen) => { preview.hidden = !chosen; empty.hidden = chosen; removeButton.hidden = !chosen; };
    const open = () => input.click();
    dropzone.addEventListener('click', (event) => { if (event.target !== removeButton && !removeButton.contains(event.target)) open(); });
    dropzone.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
    dropzone.addEventListener('dragover', (event) => { event.preventDefault(); dropzone.classList.add('is-dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
    dropzone.addEventListener('drop', (event) => {
        event.preventDefault();
        dropzone.classList.remove('is-dragover');
        if (event.dataTransfer.files[0]) { input.files = event.dataTransfer.files; input.dispatchEvent(new Event('change')); }
    });
    let previewUrl;
    input.addEventListener('change', () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        const file = input.files[0];
        if (!file) return;
        previewUrl = URL.createObjectURL(file);
        preview.src = previewUrl;
        setChosen(true);
        if (removeField) removeField.input.checked = false;
    });
    removeButton.addEventListener('click', (event) => {
        event.stopPropagation();
        input.value = '';
        if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = undefined; }
        setChosen(false);
        if (removeField) removeField.input.checked = true;
    });
    return { imageField, removeField, dispose: () => { if (previewUrl) URL.revokeObjectURL(previewUrl); } };
}

// Platform's searchable, DB-backed dropdown: pick an existing marketplace or add a brand-new one
// inline (no nested modal) via POST /admin/reward-platforms, auto-selected once it's saved. The
// visible input shows the display name; resolveSlug() recovers the canonical slug actually sent to
// the API, from a server-confirmed source only (never re-derived by guessing at the name's
// punctuation), so it can never diverge from what the backend considers a valid platform.
function platformComboboxField({ api, signal, reward }) {
    const field = inputField('platform', 'Platform', { value: reward?.platform ? platformLabel(reward.platform) : '',
        maxlength: 32, placeholder: 'Cari atau pilih platform', autocomplete: 'off' });
    const input = field.input;
    input.dataset.slug = reward?.platform ?? '';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    const listId = `${input.id}-list`;
    input.setAttribute('aria-controls', listId);
    let options = [];
    let loaded = false;

    const list = el('ul', { id: listId, class: 'combobox-panel combobox-list', role: 'listbox', hidden: true });
    const addNameInput = el('input', { type: 'text', maxlength: 32, placeholder: 'Nama platform baru' });
    const addError = el('p', { class: 'field-error', hidden: true });
    const addSave = button('Simpan', async () => {
        const name = addNameInput.value.trim();
        if (!name) return;
        addError.hidden = true;
        addSave.disabled = true;
        try {
            const created = (await api.request('/admin/reward-platforms', { method: 'POST', signal, body: { name } })).data;
            options.push(created);
            choose(created);
        } catch (error) {
            addError.textContent = error.errors?.name?.[0] ?? 'Gagal menyimpan platform.';
            addError.hidden = false;
        } finally {
            addSave.disabled = false;
        }
    }, 'secondary');
    const addCancel = button('Batal', () => { addBox.hidden = true; list.hidden = false; renderList(input.value); }, 'text');
    const addBox = el('div', { class: 'combobox-panel combobox-add', hidden: true },
        el('p', {}, 'Tambah platform baru'), addNameInput, addError, el('div', { class: 'combobox-add-actions' }, addSave, addCancel));
    const wrap = el('div', { class: 'combobox' });
    input.before(wrap);
    wrap.append(input, el('span', { class: 'combobox-chevron', 'aria-hidden': 'true' }, icon('chevrons-up-down')), list, addBox);

    function choose(option) {
        input.value = option.name;
        input.dataset.slug = option.slug;
        closeList();
        input.focus();
    }
    function openAddForm(prefill) {
        list.hidden = true;
        addBox.hidden = false;
        addError.hidden = true;
        addNameInput.value = prefill;
        addNameInput.focus();
    }
    // Deleting a platform only retires it from the picker (reward_platforms carries no foreign key to
    // rewards.platform), so the backend refuses while an active voucher still uses it.
    async function deletePlatform(option) {
        if (!window.confirm(`Hapus platform "${option.name}"? Platform ini tidak bisa dipilih lagi untuk voucher baru.`)) return;
        try {
            await api.request(`/admin/reward-platforms/${option.slug}`, { method: 'DELETE', signal, body: { reason: 'Platform dihapus dari form voucher.' } });
            options = options.filter((item) => item.slug !== option.slug);
            if (input.dataset.slug === option.slug) { input.value = ''; delete input.dataset.slug; }
            renderList(input.value);
            showToast('Platform dihapus.');
        } catch (error) { if (!signal?.aborted) failure(error); }
    }
    function renderList(query) {
        const q = query.trim().toLowerCase();
        const matches = q ? options.filter((option) => option.name.toLowerCase().includes(q)) : options;
        const items = matches.map((option) => {
            const del = el('button', { type: 'button', class: 'combobox-option-delete', 'aria-label': `Hapus platform ${option.name}`, title: 'Hapus platform' }, icon('trash'));
            del.addEventListener('mousedown', (event) => event.preventDefault());
            del.addEventListener('click', (event) => { event.stopPropagation(); deletePlatform(option); });
            const item = el('li', { role: 'option', tabindex: '-1' }, el('span', { class: 'combobox-option-label' }, option.name), del);
            item.addEventListener('mousedown', (event) => { if (event.target === del || del.contains(event.target)) return; event.preventDefault(); choose(option); });
            return item;
        });
        if (q && !options.some((option) => option.name.toLowerCase() === q)) {
            const addItem = el('li', { class: 'combobox-add-trigger', role: 'option', tabindex: '-1' }, `+ Tambah platform "${query.trim()}"`);
            addItem.addEventListener('mousedown', (event) => { event.preventDefault(); openAddForm(query.trim()); });
            items.push(addItem);
        }
        list.replaceChildren(...items);
        list.hidden = items.length === 0;
    }
    async function ensureLoaded() {
        if (loaded) return;
        loaded = true;
        try {
            options = (await api.request('/admin/reward-platforms', { signal })).data;
            const match = reward?.platform && options.find((option) => option.slug === reward.platform);
            if (match && input.value === platformLabel(reward.platform)) input.value = match.name;
        } catch { /* keep the initial value; server-side validation still guards the submitted slug */ }
    }
    function openList() {
        addBox.hidden = true;
        input.setAttribute('aria-expanded', 'true');
        ensureLoaded().then(() => renderList(input.value));
    }
    function closeList() {
        input.setAttribute('aria-expanded', 'false');
        list.hidden = true;
        addBox.hidden = true;
    }
    input.addEventListener('focus', openList);
    input.addEventListener('input', () => { delete input.dataset.slug; renderList(input.value); });
    // A plain blur (e.g. tabbing away) should close the panel, but focus moving to the inline add-
    // platform form (typing the name, clicking Simpan/Batal) must not: those controls live inside
    // `wrap` too, so only close once focus has actually left the whole widget.
    input.addEventListener('blur', () => setTimeout(() => { if (!wrap.contains(document.activeElement)) closeList(); }, 120));
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') closeList();
        else if (event.key === 'Enter' && !list.hidden) { event.preventDefault(); closeList(); }
    });

    return { ...field, resolveSlug: () => input.dataset.slug || (options.find((option) => option.name.toLowerCase() === input.value.trim().toLowerCase())?.slug ?? '') };
}

// Pasting hundreds of codes one by one is the slow path; this lets the admin pick an .xlsx/.csv
// file exported from Seller Centre/Excel instead and appends its codes into the same textarea, so
// the existing paste-based validation/parsing on the backend (one code per line) needs no change.
// A header row names voucher_code (required) plus optional voucher_name/platform/expiry_date/
// description for the admin's own bookkeeping - only voucher_code is ever read back.
const TEMPLATE_HEADERS = ['voucher_code', 'voucher_name', 'platform', 'expiry_date', 'description'];
// Column width in characters, roughly proportional to what each header's values actually need.
const TEMPLATE_COLUMN_WIDTHS = [20, 28, 14, 14, 32];
const TEMPLATE_HEADER_STYLE = { fill: { patternType: 'solid', fgColor: { rgb: '000000' } }, font: { bold: true, color: { rgb: 'FFFFFF' } } };

// This ~900KB spreadsheet library is only ever needed by the admin's bulk voucher-code
// import/template, so it is fetched on first use instead of bundled into every page load
// (including Member's mobile shell, which never touches it).
let xlsxModule;
const loadXlsx = () => (xlsxModule ??= import('xlsx-js-style').then((module) => module.default));

function buildTemplateWorkbook(XLSX) {
    const sheet = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS]);
    TEMPLATE_HEADERS.forEach((_, column) => { sheet[XLSX.utils.encode_cell({ r: 0, c: column })].s = TEMPLATE_HEADER_STYLE; });
    sheet['!cols'] = TEMPLATE_COLUMN_WIDTHS.map((wch) => ({ wch }));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Template');

    return workbook;
}

/** Rows as arrays (header row included), read from either an .xlsx workbook or a .csv text file. */
async function readSpreadsheetRows(file) {
    const isCsv = /\.csv$/i.test(file.name);
    const isXlsx = /\.xlsx$/i.test(file.name);
    if (!isCsv && !isXlsx) {
        throw new Error('File harus berformat .xlsx atau .csv.');
    }
    const XLSX = await loadXlsx();
    let workbook;
    try {
        workbook = isCsv ? XLSX.read(await file.text(), { type: 'string' }) : XLSX.read(await file.arrayBuffer(), { type: 'array' });
    } catch {
        throw new Error('File tidak dapat dibaca. Pastikan formatnya benar.');
    }
    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    return sheet ? XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, defval: '' })
        .map((row) => row.map((cell) => String(cell ?? '').trim())) : [];
}

function addBulkCodeUpload(codesField) {
    const upload = el('input', { type: 'file', accept: '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', hidden: true });
    const pick = el('button', { type: 'button', class: 'button button--secondary' }, icon('file-download'), 'Unggah XLSX/CSV Kode Voucher');
    const template = el('button', { type: 'button', class: 'button button--secondary' }, icon('file-download'), 'Unduh Template XLSX');
    const quota = el('p', { class: 'reward-unique-quota', role: 'status' });
    const summary = el('p', { class: 'reward-bulk-summary', role: 'status' });
    const currentCodes = () => codesField.input.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const updateQuota = () => { quota.textContent = `Kuota klaim (otomatis): ${new Set(currentCodes()).size} kode.`; };
    codesField.input.addEventListener('input', updateQuota);
    template.addEventListener('click', async () => {
        const XLSX = await loadXlsx();
        const buffer = XLSX.write(buildTemplateWorkbook(XLSX), { bookType: 'xlsx', type: 'array' });
        const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const link = el('a', { href: url, download: 'template-kode-voucher.xlsx' });
        document.body.append(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    });
    pick.addEventListener('click', () => upload.click());
    upload.addEventListener('change', async () => {
        const file = upload.files[0];
        upload.value = '';
        if (!file) return;
        summary.classList.remove('is-error');
        let rows;
        try {
            rows = await readSpreadsheetRows(file);
        } catch (error) {
            summary.textContent = error.message;
            summary.classList.add('is-error');
            return;
        }
        if (rows.length === 0) {
            summary.textContent = 'File kosong.';
            summary.classList.add('is-error');
            return;
        }
        const header = rows[0].map((cell) => cell.toLowerCase());
        const codeIndex = header.indexOf('voucher_code');
        const dataRows = codeIndex === -1 ? rows : rows.slice(1);
        const column = codeIndex === -1 ? 0 : codeIndex;
        const seen = new Set(currentCodes());
        const added = [];
        let empty = 0, duplicate = 0;
        for (const row of dataRows) {
            const code = (row[column] ?? '').trim();
            if (!code) { empty += 1; continue; }
            if (seen.has(code)) { duplicate += 1; continue; }
            seen.add(code);
            added.push(code);
        }
        const current = codesField.input.value.trim();
        codesField.input.value = current ? `${current}\n${added.join('\n')}` : added.join('\n');
        updateQuota();
        summary.textContent = added.length === 0 && empty === 0 && duplicate === 0 ? 'File tidak berisi kode.'
            : `${added.length} kode berhasil diimpor.`
                + (empty ? ` ${empty} baris kosong dilewati.` : '') + (duplicate ? ` ${duplicate} kode duplikat dilewati.` : '');
    });
    updateQuota();
    codesField.node.append(el('div', { class: 'reward-bulk-upload' }, template, pick, upload), quota, summary);
}

function rewardDialog({ api, signal, program, reward, onSaved }) {
    const zone = program.timezone ?? 'Asia/Jakarta';
    const day = (iso) => iso ? new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(iso)) : '';
    const text = (name, label, options) => inputField(name, label, options);
    const { imageField, removeField, dispose } = rewardImageField(reward);
    const fields = [
        text('name', 'Nama reward', { value: reward?.name, maxlength: 255 }),
        // platform_voucher is created and edited through platformVoucherDialog only; this legacy form never offers it.
        text('reward_type', 'Jenis', { value: reward?.reward_type ?? 'voucher', leadingIcon: 'rewards',
            options: Object.entries(typeLabels).filter(([key]) => key !== 'platform_voucher') }),
        imageField, ...(removeField ? [removeField] : []),
        text('point_cost', 'Harga poin', { type: 'number', min: 1, value: reward?.point_cost }),
        text('stock', 'Stok', { type: 'number', min: 0, value: reward?.stock ?? 10 }),
        text('per_member_quota', 'Kuota per KOL', { type: 'number', min: 1, value: reward?.per_member_quota ?? 1 }),
        text('minimum_program_day', 'Mulai hari program ke-', { type: 'number', min: 1, value: reward?.minimum_program_day ?? 1 }),
        text('voucher_valid_days', 'Masa berlaku voucher (hari)', { type: 'number', min: 1, max: 365, value: reward?.voucher_valid_days ?? 30 }),
        text('starts_on', 'Mulai tayang', { type: 'date', value: day(reward?.starts_at) || day(new Date().toISOString()) }),
        text('expires_on', 'Berakhir', { type: 'date', value: day(reward?.expires_at) }),
        text('info', 'Info', { type: 'textarea', required: false, value: reward?.info, maxlength: 5000 }),
        text('how_to_use', 'How to Use', { type: 'textarea', required: false, value: reward?.how_to_use, maxlength: 5000 }),
        text('terms', 'Syarat & Ketentuan (T&C)', { type: 'textarea', value: reward?.terms, maxlength: 5000 }),
        checkField('is_active', 'Tampilkan ke KOL', { checked: reward?.is_active ?? true }),
    ];
    let dialog;
    const close = () => dialog.close();
    const form = mutationForm({ api, signal, path: reward ? `/admin/rewards/${reward.id}` : '/admin/rewards', method: reward ? 'PUT' : 'POST',
        multipart: true, fields, label: reward ? 'Simpan perubahan' : 'Tambah reward', successMessage: reward ? 'Reward diperbarui.' : 'Reward ditambahkan.',
        body: (v) => ({ program_id: program.id, name: v.name, reward_type: v.reward_type, point_cost: Number(v.point_cost), stock: Number(v.stock),
            per_member_quota: Number(v.per_member_quota), minimum_program_day: Number(v.minimum_program_day), voucher_valid_days: Number(v.voucher_valid_days),
            starts_at: `${v.starts_on}T00:00:00${offsets[zone] ?? '+07:00'}`, expires_at: `${v.expires_on}T23:59:59${offsets[zone] ?? '+07:00'}`,
            info: v.info, how_to_use: v.how_to_use, terms: v.terms, is_active: v.is_active, fulfillment: 'manual',
            image: v.image, remove_image: v.remove_image ?? false,
            reason: reward ? 'Reward diperbarui oleh admin.' : 'Reward baru.' }),
        onSuccess: async () => { close(); await onSaved(); } });
    form.classList.add('reward-form');
    const submit = form.querySelector('button[type="submit"]');
    submit.remove();
    dialog = rewardDialogShell(reward ? 'Edit reward' : 'Tambah reward', form, submit, close);
    dialog.addEventListener('close', () => { dispose(); dialog.remove(); });
    document.body.append(dialog);
    dialog.showModal();
}

// The only reward kind offered for new creation (PIC policy): a digital discount voucher
// (Shopee/TikTok Shop/anything else the platform catalog holds). No type picker - reward_type is
// always 'platform_voucher' and, once created, immutable (editing an existing one keeps reusing
// this same dialog).
function platformVoucherDialog({ api, signal, program, reward, onSaved }) {
    const zone = program.timezone ?? 'Asia/Jakarta';
    const day = (iso) => iso ? new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(iso)) : '';
    const text = (name, label, options) => inputField(name, label, options);
    const { imageField, removeField, dispose } = rewardImageField(reward,
        { help: 'Disarankan rasio 4:3, min. 800×600px, agar tampil tajam di katalog KOL.' });
    const platformField = platformComboboxField({ api, signal, reward });
    // Codes are created on the marketplace (Seller Centre); admin only distributes them. "unique" = one
    // code per KOL, pasted as a list; "shared" = one code everyone receives.
    const urlField = text('voucher_url', 'URL tujuan', { type: 'url', value: reward?.voucher_url, maxlength: 2048, placeholder: 'https://...',
        help: 'Link produk, voucher, atau toko di marketplace (harus diawali http:// atau https://).' });
    const codeModeField = text('code_mode', 'Jenis kode', { value: reward?.code_mode ?? 'unique',
        options: [['unique', 'Unik per KOL'], ['shared', 'Sama untuk Semua']], help: 'Unik: satu kode satu KOL. Sama: satu kode dipakai semua KOL.' });
    const sharedCodeField = text('voucher_code', 'Kode voucher', { value: reward?.voucher_code, maxlength: 64 });
    const uniqueCodesField = text('voucher_codes', reward ? 'Tambah kode baru' : 'Daftar kode voucher', { type: 'textarea', rows: 6, required: false,
        placeholder: 'Satu kode per baris', help: reward?.code_mode === 'unique'
            ? `Tersedia ${reward.codes_available} dari ${reward.codes_total} kode. Tempel atau impor XLSX/CSV kode baru untuk menambah stok.`
            : 'Tempel kode dari Seller Centre (satu per baris) atau impor XLSX/CSV. Kuota klaim mengikuti jumlah kode.' });
    const stockField = text('stock', 'Kuota klaim', { type: 'number', min: 1, value: reward?.stock ?? 100 });
    addBulkCodeUpload(uniqueCodesField);
    const show = (field, shown, required) => { field.node.style.display = shown ? '' : 'none'; field.input.required = shown && required; };
    const syncMode = () => {
        const unique = codeModeField.input.value === 'unique';
        show(sharedCodeField, !unique, true);
        show(uniqueCodesField, unique, !reward);
        show(stockField, !unique, true);
    };
    codeModeField.input.addEventListener('change', syncMode);
    const voucherInfoFields = [
        text('name', 'Nama voucher', { value: reward?.name, maxlength: 255 }),
        text('brand', 'Brand', { value: reward?.brand, maxlength: 255 }),
        text('discount_label', 'Diskon', { value: reward?.discount_label, maxlength: 100, placeholder: 'Contoh: Diskon 20%' }),
        platformField,
        imageField, ...(removeField ? [removeField] : []),
    ];
    const claimDetailFields = [
        text('point_cost', 'Harga poin', { type: 'number', min: 0, value: reward?.point_cost ?? 0, help: 'Dipotong dari saldo KOL saat klaim. Tidak memengaruhi leaderboard. Isi 0 agar gratis.' }),
        urlField, codeModeField, sharedCodeField, uniqueCodesField, stockField,
    ];
    const periodFields = [
        text('starts_on', 'Mulai tayang', { type: 'date', value: day(reward?.starts_at) || day(new Date().toISOString()) }),
        text('expires_on', 'Berakhir', { type: 'date', value: day(reward?.expires_at) }),
    ];
    const extraFields = [
        text('terms', 'Syarat & Ketentuan (T&C)', { type: 'textarea', value: reward?.terms, maxlength: 5000 }),
        text('how_to_use', 'Panduan penggunaan di marketplace', { type: 'textarea', required: false, value: reward?.how_to_use, maxlength: 5000 }),
        checkField('is_active', 'Tampilkan ke KOL', { checked: reward?.is_active ?? true }),
    ];
    const fields = [...voucherInfoFields, ...claimDetailFields, ...periodFields, ...extraFields];
    let dialog;
    const close = () => dialog.close();
    const form = mutationForm({ api, signal, path: reward ? `/admin/rewards/${reward.id}` : '/admin/rewards', method: reward ? 'PUT' : 'POST',
        multipart: true, fields, label: reward ? 'Simpan perubahan' : 'Tambah voucher', successMessage: reward ? 'Voucher diperbarui.' : 'Voucher ditambahkan.',
        body: (v) => {
            const codeMode = v.code_mode;
            return { program_id: program.id, name: v.name, reward_type: 'platform_voucher', brand: v.brand, discount_label: v.discount_label,
                point_cost: Number(v.point_cost), platform: platformField.resolveSlug(), voucher_url: v.voucher_url,
                code_mode: codeMode, ...(codeMode === 'unique' ? { voucher_codes: v.voucher_codes }
                    : { voucher_code: v.voucher_code, stock: Number(v.stock) }),
                starts_at: `${v.starts_on}T00:00:00${offsets[zone] ?? '+07:00'}`, expires_at: `${v.expires_on}T23:59:59${offsets[zone] ?? '+07:00'}`,
                terms: v.terms, how_to_use: v.how_to_use, is_active: v.is_active, image: v.image, remove_image: v.remove_image ?? false,
                reason: reward ? 'Voucher diperbarui oleh admin.' : 'Voucher baru.' };
        },
        onSuccess: async () => { close(); await onSaved(); } });
    form.classList.add('reward-form');
    syncMode();
    // Regroup the flat field list into labelled sections for readability; mutationForm itself still
    // owns `fields` as a flat array (value extraction, 422 error mapping) and is never aware of this.
    const submit = form.querySelector('button[type="submit"]');
    submit.remove();
    const feedback = form.querySelector('[aria-live]');
    const nodes = fields.map((field) => field.node);
    const section = (title, count, offset) => el('section', { class: 'reward-form-section' }, el('h3', {}, title), ...nodes.slice(offset, offset + count));
    let offset = 0;
    const sections = [['Informasi Voucher', voucherInfoFields.length], ['Detail Klaim', claimDetailFields.length],
        ['Periode', periodFields.length], ['Informasi Tambahan', extraFields.length]].map(([title, count]) => {
        const node = section(title, count, offset);
        offset += count;
        return node;
    });
    form.replaceChildren(...sections, feedback);
    dialog = rewardDialogShell(reward ? 'Edit voucher' : 'Tambah voucher', form, submit, close);
    dialog.addEventListener('close', () => { dispose(); dialog.remove(); });
    document.body.append(dialog);
    dialog.showModal();
}

function adminCatalog({ api, signal, program, onSaved, archived = false }) {
    const archive = async (reward) => {
        const answer = await ask({ title: 'Arsipkan reward?', message: `${reward.name} tidak tampil lagi untuk KOL. Riwayat klaim dan voucher tetap tersimpan.`,
            fields: [reasonField('Reward diarsipkan.')], confirmLabel: 'Arsipkan' });
        if (!answer) return;
        try {
            await api.request(`/admin/rewards/${reward.id}`, { method: 'DELETE', signal, body: { reason: answer.reason } });
            showToast('Reward diarsipkan.');
            await onSaved();
        } catch (error) { if (!signal?.aborted) failure(error); }
    };
    // Only offered once a reward is already archived: undoes destroy(), putting it back in the live
    // catalog as active. A plain confirm, not a reason form - reactivating isn't destructive enough
    // to need one.
    const restore = async (reward) => {
        if (!window.confirm(`Aktifkan kembali "${reward.name}"? Voucher ini akan tampil lagi di katalog KOL.`)) return;
        try {
            await api.request(`/admin/rewards/${reward.id}/restoration`, { method: 'POST', signal, body: { reason: 'Voucher diaktifkan kembali oleh admin.' } });
            showToast('Voucher diaktifkan kembali.');
            await onSaved();
        } catch (error) { if (!signal?.aborted) failure(error); }
    };
    // Only offered once a reward is already archived: permanently removes the row (refused by the
    // backend if it was ever claimed, since reward_claims keeps a restrict-on-delete foreign key to it).
    const hardDelete = async (reward) => {
        const answer = await ask({ title: 'Hapus voucher permanen?', message: `${reward.name} akan dihapus permanen dan tidak bisa dikembalikan.`,
            fields: [reasonField('Voucher diarsipkan dihapus permanen.')], confirmLabel: 'Hapus Permanen' });
        if (!answer) return;
        try {
            await api.request(`/admin/rewards/${reward.id}/permanent`, { method: 'DELETE', signal, body: { reason: answer.reason } });
            showToast('Voucher dihapus permanen.');
            await onSaved();
        } catch (error) { if (!signal?.aborted) failure(error); }
    };
    const editDialog = (reward) => reward.reward_type === 'platform_voucher' ? platformVoucherDialog : rewardDialog;
    return {
        noun: 'reward', statuses: [['', 'Semua status'], ['active', 'Aktif'], ['expired', 'Kadaluwarsa'], ['archived', 'Diarsipkan']],
        toolbar: button('Tambah Voucher', () => platformVoucherDialog({ api, signal, program, onSaved }), 'primary'),
        headers: ['No', 'Reward', 'Jenis', 'Poin', 'Kuota', 'Periode', 'Status', 'Aksi'],
        row: (reward, no) => [number(no), el('div', { class: 'stack' }, el('strong', {}, reward.name),
            reward.reward_type === 'platform_voucher' ? el('small', {}, [reward.brand, platformLabel(reward.platform)].filter(Boolean).join(' · ')) : null),
            typeLabels[reward.reward_type], number(reward.point_cost),
            el('div', { class: 'kol-period' }, el('span', {}, reward.code_mode === 'unique' ? `${number(reward.codes_available)}/${number(reward.codes_total)} kode` : number(reward.stock)), reward.stock_reserved ? el('small', {}, `${number(reward.stock_reserved)} dipesan`) : null),
            `${date(reward.starts_at, program.timezone)} – ${date(reward.expires_at, program.timezone)}`,
            // Expiry wins over the manual "Tampilkan ke KOL" toggle: once expires_at has passed the
            // reward is unusable regardless of is_active, computed live from now() (RewardController),
            // never a stored flag a job would need to flip.
            archived ? pill('Diarsipkan', 'muted') : reward.is_expired ? pill('Kadaluwarsa', 'revision')
                : pill(reward.is_active ? 'Aktif' : 'Nonaktif', reward.is_active ? 'approved' : 'todo'),
            el('div', { class: 'mission-row-actions' }, archived
                ? [tableIconButton('check', 'Aktifkan kembali', () => restore(reward)),
                    tableIconButton('trash', 'Hapus permanen', () => hardDelete(reward))]
                : [tableIconButton('pencil', 'Edit', () => editDialog(reward)({ api, signal, program, reward, onSaved })),
                    tableIconButton('close', 'Arsipkan', () => archive(reward))])],
    };
}

function adminClaims({ api, signal, program, onSaved }) {
    const act = async (claim, action, title, message, extra = [], reason = '') => {
        const answer = await ask({ title, message, fields: [...extra, reasonField(reason)], confirmLabel: title });
        if (!answer) return;
        try {
            await api.request(`/admin/reward-claims/${claim.id}/transitions`, { method: 'POST', signal,
                body: { action, reason: answer.reason, ...(answer.fulfillment_reference ? { fulfillment_reference: answer.fulfillment_reference } : {}) } });
            showToast('Status klaim diperbarui.');
            await onSaved();
        } catch (error) { if (!signal?.aborted) failure(error); }
    };
    return {
        noun: 'klaim', statuses: [['', 'Semua status'], ...Object.entries(claimPseudoStatuses)],
        headers: ['No', 'KOL', 'Reward', 'Poin', 'Tanggal klaim', 'Status', 'Aksi'],
        row: (claim, no) => [number(no), el('strong', {}, claim.member_name),
            el('div', { class: 'stack' }, el('span', {}, claim.reward_name),
                claim.reward_type === 'platform_voucher' && claim.voucher_code ? el('small', {}, `${[claim.brand, platformLabel(claim.platform)].filter(Boolean).join(' · ')} · ${claim.voucher_code}`) : null),
            number(claim.points_spent), date(claim.claimed_at, program.timezone, true),
            pill(claimStatusLabel(claim), claimStatusTone(claim)),
            claim.status === 'pending_verification' ? el('div', { class: 'mission-row-actions' },
                button('Setujui', () => act(claim, 'approve', 'Setujui', `Setujui penukaran ${claim.reward_name} untuk ${claim.member_name}?`, [], 'Disetujui admin.'), 'primary'),
                button('Tolak', () => act(claim, 'reject', 'Tolak', `Tolak penukaran ini? ${number(claim.points_spent)} poin dikembalikan ke KOL.`), 'secondary'))
                : claim.status === 'issued' && claim.reward_type === 'gift' ? button('Tandai dikirim', () => act(claim, 'fulfill', 'Tandai dikirim', 'Catat nomor resi atau bukti pengiriman hadiah.',
                    [inputField('fulfillment_reference', 'Nomor resi / referensi', { maxlength: 255 })], 'Hadiah dikirim.'), 'secondary') : '—'],
    };
}

const tabs = { catalog: ['Reward Catalog', adminCatalog, '/admin/rewards'], claims: ['Reward Claims', adminClaims, '/admin/reward-claims'] };

export function adminRewards(context) {
    const { api, signal, params, selected } = context;
    if (!selected) return empty('Belum ada program. Buat program terlebih dahulu untuk mengelola reward.');
    const tab = Object.hasOwn(tabs, params.get('tab')) ? params.get('tab') : 'catalog';
    const q = (params.get('reward_query') ?? '').trim();
    const stateFilter = params.get('reward_status') ?? '';
    const page = pageOf(params, 'page');
    const go = (changes) => {
        const next = new URLSearchParams(location.search);
        next.delete('page');
        for (const [key, value] of Object.entries(changes)) value ? next.set(key, value) : next.delete(key);
        navigate(`/admin/points?${next}`);
    };
    const nav = el('nav', { class: 'points-tabs rewards-tabs', 'aria-label': 'Rewards & Vouchers' }, Object.entries(tabs).map(([key, [label]]) => {
        const link = hashLink(label, '/admin/points', { view: 'rewards', program: params.get('program'), tab: key === 'catalog' ? '' : key });
        if (tab === key) link.setAttribute('aria-current', 'page');
        return link;
    }));
    // Claimed/Expired aren't real backend statuses - a platform voucher claim's DB status stays
    // "issued" forever, Claimed vs. Expired is purely today's date vs. its expiry. So this filter
    // fetches every "issued" claim and narrows it client-side, matching it against the exact same
    // claimStatusLabel() the Status column itself renders.
    const isClaimPseudoFilter = tab === 'claims' && Object.hasOwn(claimPseudoStatuses, stateFilter);
    return [el('p', { class: 'admin-subtitle' }, 'Kelola katalog, verifikasi klaim, dan pemakaian voucher KOL'), nav,
        remotePanel(guarded(() => {
            const statusParam = isClaimPseudoFilter ? 'issued' : stateFilter;
            const query = new URLSearchParams({ program: selected.id, page, ...(q ? { q } : {}), ...(statusParam ? { status: statusParam } : {}) });
            return api.request(`${tabs[tab][2]}?${query}`, { signal });
        }), (result, refresh) => {
            if (!result) return [rewardCard()];
            const view = tabs[tab][1]({ api, signal, program: selected, onSaved: refresh, archived: tab === 'catalog' && stateFilter === 'archived' });
            const search = inputField('reward_query', `Cari ${view.noun}`, { type: 'search', required: false, value: q, placeholder: tab === 'catalog' ? 'Cari nama reward' : 'Cari KOL atau reward' });
            search.input.before(icon('search'));
            let timer;
            search.input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => go({ reward_query: search.input.value.trim() }), 400); });
            const select = inputField('reward_status', 'Status', { required: false, leadingIcon: 'filter', value: stateFilter, options: view.statuses });
            select.input.addEventListener('change', () => go({ reward_status: select.input.value }));
            const tools = el('form', { class: 'table-tools kol-filters', onSubmit: (event) => { event.preventDefault(); clearTimeout(timer); go({ reward_query: search.input.value.trim() }); } },
                search.node, select.node, view.toolbar ?? null);
            const data = isClaimPseudoFilter ? result.data.filter((claim) => claimStatusLabel(claim) === claimPseudoStatuses[stateFilter]) : result.data;
            const rows = data.map((item, index) => view.row(item, (result.from ?? ((page - 1) * (result.per_page ?? 15) + 1)) + index));
            return [tools, el('div', { class: 'kol-list stack' }, el('p', { class: 'kol-scroll-hint' }, 'Geser tabel untuk melihat semua kolom.'),
                table(view.headers, rows), pager({ ...result, data }, '/admin/points', new URLSearchParams({ ...Object.fromEntries(params), view: 'rewards' }), 'page', view.noun))];
        }, signal)];
}
