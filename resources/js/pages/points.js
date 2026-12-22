import { el, icon } from '../components/ui.js';
import { avatar } from '../layouts/shells.js';
import { inputField } from '../components/forms.js';
import { number, date, remotePanel, hashLink, table, empty } from '../components/data.js';
import { requireConsent } from './member.js';
import { memberRewardSections } from './rewards.js';

export function walletPanel({ api, path, signal, params, admin = false, timezone = 'UTC' }) {
    return remotePanel(() => api.request(`${path}/wallet?page=${params.get('ledger_page') ?? 1}`, { signal }), (wallet) => {
        const paging = el('nav', { class: 'state-actions', 'aria-label': 'Halaman ledger' });
        for (const [url, label] of [[wallet.transactions.prev_page_url, 'Poin sebelumnya'], [wallet.transactions.next_page_url, 'Poin berikutnya']]) {
            if (url) paging.append(hashLink(label, location.pathname, { ...Object.fromEntries(params), ledger_page: new URL(url, location.origin).searchParams.get('page') }));
        }
        if (!admin) {
            const ledger = params.get('view') === 'ledger';
            const filter = ['in', 'out'].includes(params.get('flow')) ? params.get('flow') : 'all';
            const rows = wallet.transactions.data.filter((entry) => filter === 'in' ? entry.points_delta > 0 : filter === 'out' ? entry.points_delta < 0 : true);
            return [el('section', {class: ledger ? 'panel stack ledger-balance' : 'wallet-card stack'},
                el('p', {class:'wallet-label'},icon('wallet'),'Poin'), el('p', {class:'wallet-value'},number(wallet.balance)),
                ledger ? null : hashLink('Riwayat ›','/member/rewards',{...Object.fromEntries(params),view:'ledger'}),
                el('p',{},ledger ? 'Saldo wallet berbeda dari skor leaderboard.' : 'Bisa ditukar hadiah saat katalog dibuka')),
                ledger ? [
                    el('nav', { class: 'tabs ledger-tabs', 'aria-label': 'Filter mutasi poin pada halaman ini' }, [['all', 'Semua'], ['in', 'Masuk'], ['out', 'Keluar']].map(([value, label]) => {
                        const link = hashLink(label, '/member/rewards', { ...Object.fromEntries(params), flow: value === 'all' ? '' : value });
                        if (filter === value) link.setAttribute('aria-current', 'page');
                        return link;
                    })),
                    el('div',{class:'ledger-list'}, rows.length ? rows.map(entry => el('article',{class:'ledger-entry'},
                        el('span',{class:'entry-icon'},icon(entry.points_delta < 0 ? 'alert' : 'wallet')),
                        el('div',{},el('h2',{},eventLabel(entry.event_type)),el('p',{},date(entry.created_at,timezone,true))),
                        el('div',{class:`ledger-delta${entry.points_delta < 0 ? ' ledger-delta--negative' : ''}`},el('strong',{},`${entry.points_delta > 0 ? '+' : ''}${number(entry.points_delta)}`),el('span',{class:'status'},entry.ranking_eligible ? 'Ranking' : 'Non-ranking')))) : empty('Belum ada mutasi poin untuk filter ini pada halaman ini.')),
                    paging,
                ] : null];
        }
        const search = inputField('ledger_q', 'Cari event pada halaman ledger ini', { type: 'search', required: false, placeholder: 'Cari event pada halaman ini' });
        const searchBox = el('div', { class: 'points-search points-ledger-search', role: 'search' }, search.node, icon('search'));
        const ledger = table(['No', 'Waktu', 'Event', 'Delta', 'Ranking'], wallet.transactions.data.map((entry, index) => [
            number((wallet.transactions.from ?? ((Number(params.get('ledger_page') ?? 1) - 1) * (wallet.transactions.per_page ?? 25) + 1)) + index),
            date(entry.created_at, timezone, true), eventLabel(entry.event_type),
            el('strong', { class: entry.points_delta < 0 ? 'points-delta points-delta--negative' : 'points-delta' }, `${entry.points_delta > 0 ? '+' : ''}${number(entry.points_delta)}`),
            el('span', { class: `status status--${entry.ranking_eligible ? 'approved' : 'todo'}` }, entry.ranking_eligible ? 'Ya' : 'Tidak'),
        ]));
        const noMatches = empty('Tidak ada event yang cocok pada halaman ledger ini.');
        noMatches.hidden = true;
        search.input.addEventListener('input', () => {
            const query = search.input.value.trim().toLocaleLowerCase('id-ID');
            const rows = [...ledger.querySelectorAll('tbody tr')];
            rows.forEach((row, index) => {
                row.hidden = !eventLabel(wallet.transactions.data[index].event_type).toLocaleLowerCase('id-ID').includes(query);
            });
            noMatches.hidden = !rows.length || rows.some(row => !row.hidden);
        });
        paging.classList.add('points-pagination');
        paging.prepend(el('p', {}, `Halaman ${number(params.get('ledger_page') ?? 1)} · ${number(wallet.transactions.data.length)} transaksi · ${timezone}`));
        const headline = el('section', { class: 'points-wallet-headline', 'aria-label': 'Saldo wallet KOL ini' },
            el('div', {}, el('p', { class: 'points-wallet-headline-label' }, icon('wallet'), 'Saldo Wallet KOL Ini'),
                el('strong', { class: 'points-wallet-headline-value' }, `${number(wallet.balance)} poin`),
                el('span', { class: 'points-wallet-headline-hint' }, 'Berubah otomatis saat KOL menukar reward')),
            hashLink('Pilih KOL lain', '/admin/points', Object.fromEntries([...params].filter(([key]) => !['member', 'ledger_page'].includes(key)))));
        return el('div', { class: 'admin-wallet' },
            headline,
            el('div', { class: 'points-header-actions' }, el('button', { type: 'button', class: 'button button--secondary', disabled: true, title: 'Ekspor ledger belum tersedia dari API.' }, icon('file-download'), 'Ekspor CSV')),
            searchBox,
            el('section', { class: 'points-table-card points-ledger-card', 'aria-label': 'Ledger KOL terpilih' }, ledger, noMatches, paging,
                el('aside', { class: 'points-ledger-note' }, icon('shield'), 'Saldo wallet berbeda dari skor leaderboard. Transaksi historis mempertahankan snapshot aturan saat kredit diberikan.')));
    }, signal);
}

function rankMark(rank) {
    if (rank > 3) return el('span', { class: 'leaderboard-rank-number', 'aria-label': `Peringkat ${number(rank)}` }, number(rank));
    const label = ['emas', 'perak', 'perunggu'][rank - 1];
    return el('strong', { class: 'leaderboard-medal', 'data-rank': rank, role: 'img', 'aria-label': `Peringkat ${number(rank)}, medali ${label}` },
        icon('medal'));
}

// Top three get a coloured trophy or medal chip with the number; rank 4+ stays a plain number.
function adminRank(rank) {
    if (rank > 3) return el('span', { class: 'leaderboard-rank-number', 'aria-label': `Peringkat ${number(rank)}` }, number(rank));
    const label = ['emas', 'perak', 'perunggu'][rank - 1];
    return el('strong', { class: 'leaderboard-medal leaderboard-medal--table', 'data-rank': rank, role: 'img', 'aria-label': `Peringkat ${number(rank)}, ${rank === 1 ? 'juara' : 'medali'} ${label}` },
        icon(rank === 1 ? 'trophy' : 'medal'), number(rank));
}

export function leaderboardPanel({ api, path, signal, key, params = new URLSearchParams(), selected, full = false }) {
    const member = key === 'membership';
    const page = full ? Number(params.get('page') ?? 1) : 1;
    const panel = remotePanel(() => api.request(`${path}/leaderboard${member ? `?page=${page}` : ''}`, { signal }), result => {
        const range = result.starts_on && result.ends_on ? `${date(result.starts_on)} – ${date(result.ends_on)}` : 'Selama program';
        if (!member) return [el('div', { class: 'leaderboard-toolbar' }, el('p', {}, `${range} · ${result.timezone}`)),
            el('section', { class: 'points-table-card points-ranking-card', 'aria-label': 'Leaderboard' },
                table(['Peringkat', 'Nama KOL', 'Poin ranking'], result.data.slice(0, 50).map(entry => [adminRank(entry.rank), entry.display_name, number(entry.points)])),
                el('p', { class: 'points-table-caption' }, `50 peserta teratas yang terdaftar di leaderboard · menampilkan ${number(Math.min(result.data.length, 50))} dari ${number(result.total)} peserta dengan poin ranking. Nama mengikuti akun Member KOL.`))];

        const self = result.self;
        const shortRange = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
            .formatRange(new Date(`${result.starts_on}T12:00:00Z`), new Date(`${result.ends_on}T12:00:00Z`));
        const summary = self ? el('section', { class: 'leaderboard-summary', 'aria-label': 'Ranking kamu' },
            el('div', { class: 'leaderboard-summary-heading' }, icon('trophy'), el('h2', {}, 'Poin ranking program'), el('span', { title: range }, shortRange)),
            el('p', {}, el('strong', {}, number(self.points)), el('span', {}, self.rank === null ? 'poin · belum masuk peringkat' : self.rank > 50 ? 'poin · di luar 50 besar' : `poin · peringkat #${number(self.rank)} dari ${number(result.total)}`))) : null;
        if (full) {
            const visibleTotal = Math.min(result.total ?? result.data.length, result.limit ?? 50);
            const lastPage = result.last_page ?? Math.max(1, Math.ceil(visibleTotal / 10));
            const pageLink = (label, destination) => hashLink(label, '/member/leaderboard', {
                membership: selected.id, program_page: params.get('program_page'), page: destination,
            });
            const paging = el('nav', { class: 'leaderboard-pagination', 'aria-label': 'Halaman Leaderboard' },
                page > 1 ? pageLink('Sebelumnya', page - 1) : null,
                el('span', {}, `Halaman ${number(page)} dari ${number(lastPage)} · ${number(visibleTotal)} peserta`),
                page < lastPage ? pageLink('Berikutnya', page + 1) : null);
            return [summary, el('p', { class: 'leaderboard-page-caption' }, `${number(visibleTotal)} peserta teratas · ${range}`),
                result.data.length ? el('ol', { class: 'leaderboard-list leaderboard-page-list', start: (page - 1) * 10 + 1, 'aria-label': 'Peringkat 1 sampai 50' },
                    result.data.map(entry => el('li', { 'data-self': String(entry.is_self) },
                        rankMark(entry.rank), avatar(entry.display_name), el('strong', {}, `${entry.display_name}${entry.is_self ? ' (kamu)' : ''}`), el('b', {}, `${number(entry.points)} poin`))))
                    : empty('Belum ada peserta dengan poin ranking selama program ini.'),
                lastPage > 1 ? paging : null];
        }
        const open = hashLink(['Lihat Leaderboard', icon('arrow-right')], '/member/leaderboard', {
            membership: selected.id, program_page: params.get('program_page'),
        });
        open.className = 'leaderboard-open';
        return [summary,
            el('div', { class: 'leaderboard-section-heading' }, el('h2', { class: 'leaderboard-heading' }, 'Leaderboard'), open),
            result.data.length ? el('div', { class: 'leaderboard-podium-card' },
                el('ol', { class: 'leaderboard-podium', 'aria-label': 'Peringkat teratas' }, result.data.slice(0, 3).map((entry, index) => el('li', { 'data-place': index + 1, 'data-rank': entry.rank, 'data-self': String(entry.is_self) },
                    avatar(entry.display_name), rankMark(entry.rank), el('span', {}, `${entry.display_name}${entry.is_self ? ' (kamu)' : ''}`), el('b', {}, `${number(entry.points)} poin`)))),
                el('p', {}, 'Peringkat dihitung dari poin partisipasi, bukan berat badan.'))
                : empty('Belum ada peserta dengan poin ranking selama program ini.')];
    }, signal);
    panel.classList.add(member ? 'member-leaderboard' : 'admin-leaderboard');
    return panel;
}

export function memberPoints(context) {
    if (context.params.get('view') === 'ledger') return requireConsent(context, 'program_terms', () => [hashLink('Kembali ke Rewards','/member/rewards',{membership:context.selected.id}), walletPanel({...context,path:context.base,timezone:context.selected.program.timezone})]);
    // The reward detail page is its own focused screen: no wallet/leaderboard panels stacked above it.
    if (context.params.has('reward')) return requireConsent(context, 'program_terms', () => memberRewardSections(context));
    return requireConsent(context, 'program_terms', () => [
        walletPanel({ ...context, path: context.base, timezone:context.selected.program.timezone }),
        leaderboardPanel({ ...context, path: context.base, routePath: '/member/rewards', key: 'membership' }),
        memberRewardSections(context),
    ]);
}

export function memberLeaderboard(context) {
    if (!context.selected) return empty('Program belum tersedia.');
    return requireConsent(context, 'program_terms', () => leaderboardPanel({ ...context, path: context.base, key: 'membership', full: true }));
}

const eventLabel = value => ({daily_checkin:'Daily check-in',onboarding:'Onboarding selesai',weekly_reflection:'Refleksi mingguan',healthy_habit_challenge:'Healthy habit challenge',instagram_story:'Misi Story',instagram_reels:'Misi Reels',tiktok:'Misi TikTok',instagram_reels_tiktok:'Misi Reels / TikTok',content_insights:'Content insights',mission_approved:'Misi disetujui',participation_reversal:'Pembalikan poin',reward_debit:'Penukaran reward',reward_refund:'Pengembalian poin reward',admin_adjustment:'Koreksi admin'})[value] ?? value.replaceAll('_',' ');
