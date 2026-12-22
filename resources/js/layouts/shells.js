import { el, button, brand, icon, routeLink } from '../components/ui.js';
import { memberRoutes, adminRoutes, homeFor } from '../routing/routes.js';
import { notificationBell } from '../pages/notifications.js';
import { adminBackNavigation } from '../components/admin-back.js';

export function authLayout(content) {
    return el('div', { class: 'member-shell auth-shell' }, content);
}

function submissionBadge(api, signal) {
    const badge = el('span', { class: 'admin-nav-badge', hidden: true });
    api.request('/admin/mission-submissions/pending-count', { signal }).then(({ data }) => {
        if (signal?.aborted || !data.pending) return;
        badge.textContent = data.pending > 99 ? '99+' : String(data.pending);
        badge.hidden = false;
    }).catch(() => {});
    return badge;
}

function navigation(routes, current, className, params, { api, signal } = {}) {
    return el('nav', { class: className, 'aria-label': routes === memberRoutes ? 'Navigasi Member' : 'Navigasi Operational Admin' },
        routes.map((item) => {
            const query = new URLSearchParams([...params].filter(([key]) => ['membership', 'program', 'program_page'].includes(key)));
            if (item.view) query.set('view', item.view);
            const active = (item.path === current || current.startsWith(`${item.path}/`)) && (item.path !== '/admin/points' || (item.view === 'rewards') === (params.get('view') === 'rewards'));
            const link = el('a', { href: `${item.path}${query.size ? `?${query}` : ''}`, 'aria-current': active ? 'page' : null }, icon(item.icon), el('span', {}, item.title));
            if (item.path === '/admin/submissions' && api) link.append(submissionBadge(api, signal));
            return link;
        }),
    );
}

export function roleLayout({ user, route, content, onLogout, notifications, signal, params = new URLSearchParams(), api }) {
    const logout = button('Keluar', onLogout, 'secondary');
    const main = el('main', { id: 'main-content', tabindex: '-1', class: 'page-content' }, el('h1', {}, route.title), content);
    if (user.role === 'member') {
        main.classList.add('member-page', `member-page--${route.path.split('/').at(-1)}`);
        const detail = route.path === '/member/missions' && params.has('assignment');
        if (route.path.startsWith('/member/profile/')) {
            main.classList.add('profile-subpage');
            const query = new URLSearchParams([...params].filter(([key]) => ['membership', 'program_page'].includes(key)));
            const back = routeLink([icon('arrow-left'), el('span', {}, 'Kembali ke Profile')], `/member/profile${query.size ? `?${query}` : ''}`, 'profile-back');
            main.querySelector('h1').before(back);
        }
        if (route.path === '/member/notifications') {
            const query = new URLSearchParams([...params].filter(([key]) => ['membership', 'program_page'].includes(key)));
            main.querySelector('h1').before(routeLink('Kembali', `/member/home${query.size ? `?${query}` : ''}`, 'member-back'));
        }
        if (route.path === '/member/leaderboard') {
            const query = new URLSearchParams([...params].filter(([key]) => ['membership', 'program_page'].includes(key)));
            main.querySelector('h1').before(routeLink([icon('arrow-left'), el('span', {}, 'Kembali ke Rewards')],
                `/member/rewards${query.size ? `?${query}` : ''}`, 'profile-back'));
        }
        if (detail) { main.classList.add('mission-detail-page'); main.querySelector('h1').textContent = 'Detail misi'; }
        if (['/member/home', '/member/profile'].includes(route.path)) main.querySelector('h1').classList.add('sr-only');
        if (['/member/home', '/member/tracker', '/member/missions', '/member/rewards'].includes(route.path) && !detail && !params.get('view')) {
            main.prepend(el('header', { class: 'home-greeting member-header' }, avatar(user.name),
                el('div', {}, el('strong', {}, `Halo, ${user.name}`), el('p', {}, 'Selamat datang di HAI+')),
                notificationBell({ notifications, signal, params })));
        }
        if (route.path === '/member/tracker') {
            const activityTitle = params.get('tab') === 'activities' ? ({ create: 'Catat aktivitas', history: 'Riwayat aktivitas', edit: 'Detail aktivitas' })[params.get('view')] : null;
            const photoTitle = params.get('tab') === 'photos' ? ({ upload: 'Unggah foto progres', edit: 'Kelola foto progres' })[params.get('view')] ?? 'Tracker Foto' : null;
            const weightTitle = params.get('tab') === 'weights' ? ({ create: 'Tambah berat badan', edit: 'Kelola catatan berat' })[params.get('view')] : null;
            main.querySelector('h1').textContent = activityTitle ?? photoTitle ?? weightTitle ?? 'Tracker';
            if (!params.get('view')) main.querySelector('h1').after(el('p', { class: 'member-subtitle' }, 'Progress Saya · hanya kamu yang bisa melihat'));
        }
        if (route.path === '/member/rewards') main.querySelector('h1').after(el('p', { class: 'member-subtitle' }, 'Poin, peringkat, dan hadiah'));
        if (route.path === '/member/missions' && !detail) main.querySelector('h1').after(el('p', {class:'member-subtitle'}, 'Misi untuk program ini'));
        if (route.path === '/member/profile') {
            logout.replaceChildren(icon('log-out'), el('span', {}, 'Keluar Akun'));
            main.append(el('div', { class: 'profile-logout' }, logout));
        }
        return el('div', { class: `member-shell member-app${route.path === '/member/notifications' ? '' : ' member-app--white'}` }, main, navigation(memberRoutes,
            route.path === '/member/leaderboard' ? '/member/rewards' : route.path, 'member-nav', params));
    }

    const nav = navigation(adminRoutes, route.path, 'admin-nav', params, { api, signal });
    const menu = el('details', { class: 'admin-menu', id: 'admin-menu', open: matchMedia('(min-width: 1280px)').matches }, el('summary', {}, 'Menu operasional'), nav);
    menu.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !matchMedia('(min-width: 1280px)').matches) {
            menu.open = false;
            menu.querySelector('summary').focus();
        }
    });
    main.classList.add(`admin-page--${route.path.split('/').at(-1)}`);
    if (route.path === '/admin/reports' && params.has('member')) main.querySelector('h1').textContent = 'Reports · Detail Partisipasi';
    if (route.path === '/admin/members' && params.has('member')) main.querySelector('h1').textContent = 'Detail KOL';
    if (route.path === '/admin/missions' && params.has('mission') && !params.has('editor')) {
        main.querySelector('h1').textContent = 'Detail misi';
        main.classList.add('admin-page--mission-detail');
    }
    if (route.path === '/admin/missions' && params.has('editor')) {
        main.querySelector('h1').textContent = params.get('editor') === 'new' ? 'Buat misi' : 'Edit misi';
        main.classList.add('admin-page--mission-editor');
    }
    adminBackNavigation(main, route.path, params);
    logout.replaceChildren(icon('log-out'), el('span', {}, 'Logout'));
    const accountAvatar = avatar(user.name);
    accountAvatar.className = 'admin-account-avatar';
    const identity = el('span', { class: 'admin-account-identity' }, el('strong', { title: user.name }, user.name), el('span', {}, 'Admin Operational'));
    const account = el('details', { class: 'admin-account' },
        el('summary', { class: 'admin-account-trigger', 'aria-label': `Menu akun ${user.name}` },
            el('span', { class: 'admin-account-row' }, accountAvatar, identity, icon('chevrons-up-down'))),
        el('div', { class: 'admin-account-popover' },
            el('a', { href: '/admin/profile' }, icon('profile'), el('span', {}, 'Settings')),
            logout));
    return el('div', { class: `admin-shell${route.path === '/admin/dashboard' ? ' admin-shell--dashboard' : route.path === '/admin/members' ? ' admin-shell--members' : ''}` },
        el('aside', { class: 'admin-sidebar' }, el('header', { class: 'admin-brand' }, brand(), el('span', {}, 'Back office')), menu, account),
        main,
    );
}

export function avatar(name, large = false) {
    return el('span', { class: `avatar${large ? ' avatar--large' : ''}`, 'aria-hidden': 'true' }, String(name ?? '').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase());
}

export function recoveryLayout({ title, content, user, showReturn = true }) {
    return authLayout(el('main', { id: 'main-content', tabindex: '-1', class: 'page-content recovery-page' }, brand(true), el('h1', {}, title), content,
        showReturn ? routeLink(user ? 'Kembali ke halaman utama' : 'Kembali ke halaman masuk', user ? homeFor(user.role) : '/login') : null));
}
