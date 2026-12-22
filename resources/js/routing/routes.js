export const memberRoutes = [
    { path: '/member/home', title: 'Home', icon: 'home', role: 'member' },
    { path: '/member/tracker', title: 'Tracker', icon: 'tracker', role: 'member' },
    { path: '/member/missions', title: 'Missions', icon: 'missions', role: 'member' },
    { path: '/member/rewards', title: 'Rewards', icon: 'rewards', role: 'member' },
    { path: '/member/profile', title: 'Profile', icon: 'profile', role: 'member' },
];

export const memberProfileRoutes = [
    { path: '/member/profile/edit', title: 'Edit Profil', description: 'Nama lengkap, nomor HP, dan gender', icon: 'profile', role: 'member' },
    { path: '/member/profile/social', title: 'Akun Sosial Media', description: 'Username Instagram dan TikTok', icon: 'instagram', role: 'member' },
    { path: '/member/profile/privacy', title: 'Privasi & Persetujuan', description: 'Kebijakan dan agreement program', icon: 'shield', role: 'member' },
    { path: '/member/profile/data-rights', title: 'Hak Data Pribadi', description: 'Ekspor data pribadi', icon: 'lock', role: 'member' },
];

export const memberNotificationRoute = { path: '/member/notifications', title: 'Notifikasi', icon: 'bell', role: 'member' };
export const memberLeaderboardRoute = { path: '/member/leaderboard', title: 'Leaderboard', icon: 'trophy', role: 'member' };

export const adminRoutes = [
    { path: '/admin/dashboard', title: 'Dashboard', icon: 'squares-2x2', role: 'operational_admin' },
    { path: '/admin/members', title: 'KOL Management', icon: 'people', role: 'operational_admin' },
    { path: '/admin/missions', title: 'Missions', icon: 'missions', role: 'operational_admin' },
    { path: '/admin/submissions', title: 'Submission Review', icon: 'clipboard-document-list', role: 'operational_admin' },
    { path: '/admin/points', title: 'Points & Leaderboard', icon: 'wallet', role: 'operational_admin' },
    { path: '/admin/points', view: 'rewards', title: 'Rewards & Vouchers', icon: 'rewards', role: 'operational_admin' },
    { path: '/admin/reports', title: 'Reports', icon: 'chart-no-axes-combined', role: 'operational_admin' },
];

const routes = [{ path: '/login', title: 'Masuk' }, { path: '/register', title: 'Daftar Akun', kind: 'register' },
    { path: '/forgot-password', title: 'Lupa Kata Sandi', kind: 'forgot-password' },
    { path: '/reset-password', title: 'Atur Ulang Kata Sandi', kind: 'reset-password' },
    ...memberRoutes, ...memberProfileRoutes, memberNotificationRoute, memberLeaderboardRoute, ...adminRoutes,
    { path: '/admin/points', view: 'rules', title: 'Aturan Poin', role: 'operational_admin' },
    { path: '/admin/profile', title: 'Settings', icon: 'profile', role: 'operational_admin' }];
export const homeFor = (role) => role === 'member' ? '/member/home' : role === 'operational_admin' ? '/admin/dashboard' : '/login';

export const isSpaPath = (path) => path === '/' || path === '/admin/participation' || routes.some((route) => route.path === path);

export function resolveRoute(url, state) {
    const [path = '/', query = ''] = (url.replace(/^#/, '') || '/').split('?');
    const params = new URLSearchParams(query);
    if (path === '/admin/participation') return { redirect: `/admin/reports${query ? `?${query}` : ''}` };
    for (const [key, value] of params) {
        if ((['membership', 'program', 'member', 'assignment', 'mission'].includes(key) || key === 'editor' && value !== 'new') && !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)) return { kind: 'not-found' };
        if ((key === 'page' || key.endsWith('_page') || key.startsWith('checkin_')) && !/^[1-9]\d{0,5}$/.test(value)) return { kind: 'not-found' };
    }
    if (state.status === 'loading' || state.status === 'error') return { kind: state.status };
    if (path === '/') return { redirect: state.user ? homeFor(state.user.role) : '/login' };
    const route = routes.find((item) => item.path === path && item.view === params.get('view'))
        ?? routes.find((item) => item.path === path && !item.view);
    if (!route) return { kind: 'not-found' };
    if (!route.role) return state.user ? { redirect: homeFor(state.user.role) } : { kind: route.kind ?? 'login', route };
    if (!state.user) return { redirect: '/login' };
    if (route.role !== state.user.role) return { kind: 'forbidden' };
    return { kind: 'foundation', route, params };
}
