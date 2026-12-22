import { el, icon } from './ui.js';
import { hashLink } from './data.js';

export function adminBackTarget(path, params) {
    const keep = keys => Object.fromEntries([...params].filter(([key]) => keys.includes(key)));
    const omit = predicate => Object.fromEntries([...params].filter(([key]) => !predicate(key)));
    if (path === '/admin/members' && params.has('member')) {
        return ['Kembali ke daftar KOL', path, omit(key => key === 'member' || key.startsWith('checkin_'))];
    }
    if (path === '/admin/reports' && params.has('member')) {
        return ['Kembali ke Reports', path, { ...omit(key => ['member', 'history_page'].includes(key)), view: 'participation' }];
    }
    if (path === '/admin/missions' && (params.has('mission') || params.has('editor'))) {
        return ['Kembali ke daftar misi', path, keep(['program', 'page', 'mission_query', 'mission_status'])];
    }
    if (path === '/admin/submissions' && params.has('assignment')) {
        return ['Kembali ke antrean', path, omit(key => ['assignment', 'history_page'].includes(key))];
    }
    if (path === '/admin/points') {
        if (params.get('view') === 'rules') {
            return params.has('rule')
                ? ['Kembali ke Aturan Poin', path, { ...keep(['program', 'program_page', 'rule_page']), view: 'rules' }]
                : ['Kembali ke Points & Leaderboard', path, keep(['program', 'program_page', 'member'])];
        }
        if (params.has('member') && !['leaderboard', 'rewards'].includes(params.get('view'))) {
            return ['Kembali ke Points & Leaderboard', path, omit(key => ['member', 'ledger_page', 'ledger_q'].includes(key))];
        }
    }
    if (path === '/admin/profile') {
        return ['Kembali ke Dashboard', '/admin/dashboard', keep(['program', 'program_page'])];
    }
    return null;
}

export function adminBackNavigation(main, path, params) {
    main.querySelector(':scope > .admin-back-link')?.remove();
    const target = adminBackTarget(path, params);
    if (!target) return;
    const [label, destination, query] = target;
    const link = hashLink([icon('arrow-left'), el('span', {}, label)], destination, query);
    link.className = 'admin-back-link';
    main.querySelector('h1').before(link);
}
