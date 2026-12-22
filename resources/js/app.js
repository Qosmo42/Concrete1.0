import { createApiClient } from './api/client.js';
import { createAuthStore } from './auth/store.js';
import { resolveRoute, memberProfileRoutes, isSpaPath } from './routing/routes.js';
import { navigate, replaceRoute } from './routing/history.js';
import { el, button, dataState } from './components/ui.js';
import { roleLayout, recoveryLayout } from './layouts/shells.js';
import { loginPage } from './pages/login.js';
import { forgotPasswordPage, resetPasswordPage } from './pages/password-reset.js';
import { activationPage, takeInvitation } from './pages/activation.js';
import { registrationPage } from './pages/registration.js';
import { programPage } from './pages/program.js';
import { homePage, profilePage } from './pages/member.js';
import { notificationPage, createNotificationState } from './pages/notifications.js';
import { trackerPage } from './pages/tracker.js';
import { memberMissions } from './pages/missions.js';
import { memberPoints, memberLeaderboard } from './pages/points.js';
import { adminRewards } from './pages/rewards.js';
import { adminDashboard, adminMembers, adminMissions, adminReview, adminReports, adminPoints, adminProfile } from './pages/admin.js';

const root = document.getElementById('app');
const api = createApiClient({ onUnauthorized: () => {
    if (auth.getState().status === 'authenticated') auth.expire();
} });
const auth = createAuthStore(api);
const notifications = createNotificationState(api);
let pageController;
const activating = /^\/activation\/?$/.test(location.pathname);
let invitation = activating ? takeInvitation(location, history) : null;
if (!activating && /^#\/(?!\/)/.test(location.hash)) replaceRoute(location.hash.slice(1));
let historyIndex = history.state?.haiIndex ?? 0;
history.replaceState({ ...history.state, haiIndex: historyIndex }, '', location.href);
const pageRenderers = {
    '/member/home': homePage, '/member/tracker': trackerPage, '/member/missions': memberMissions,
    '/member/rewards': memberPoints, '/member/leaderboard': memberLeaderboard, '/member/profile': profilePage, '/member/notifications': notificationPage,
    ...Object.fromEntries(memberProfileRoutes.map(({ path }) => [path, profilePage])),
    '/admin/dashboard': adminDashboard, '/admin/members': adminMembers, '/admin/missions': adminMissions,
    '/admin/submissions': adminReview, '/admin/points': adminPoints, '/admin/reports': adminReports,
};

async function endSession(event) {
    const control = event.currentTarget;
    if (control.disabled) return;
    if (document.querySelector('form[data-dirty]') && !window.confirm('Masukan belum tersimpan. Keluar dari akun dan tinggalkan masukan ini?')) return;
    const label = control.textContent;
    control.disabled = true;
    control.textContent = 'Mengakhiri sesi…';
    try { await auth.logout(); document.querySelector('.flow-toast')?.remove(); } catch (error) {
        control.disabled = false;
        control.textContent = label;
        root.querySelector('.logout-feedback')?.remove();
        const feedback = el('p', { class: 'form-feedback logout-feedback', role: 'alert', tabindex: '-1' }, error.message);
        root.querySelector('main').prepend(feedback);
        feedback.focus();
    }
}

let renderToken = 0;
const SEARCH_BOX = 'input[type="search"][name]';

// Swaps the finished page in. While typing in a search box the old page stays on screen until the new results have loaded,
// and the very same input element is carried over, so focus, caret, selection and keystrokes in between are untouched.
function show(view, token, background) {
    const typing = background ? document.activeElement : null;
    if (!typing?.matches?.(SEARCH_BOX)) { root.replaceChildren(view); return; }
    const commit = () => {
        if (token !== renderToken) return;
        const next = document.activeElement === typing ? view.querySelector(`input[type="search"][name="${typing.name}"]`) : null;
        const [start, end] = [typing.selectionStart, typing.selectionEnd];
        if (next) {
            typing.id = next.id;
            typing.setAttribute('aria-describedby', next.getAttribute('aria-describedby') ?? '');
            next.replaceWith(typing);
        }
        root.replaceChildren(view);
        if (next) { typing.focus({ preventScroll: true }); typing.setSelectionRange(start, end); }
    };
    const loading = () => view.querySelector('[data-loading]');
    if (!loading()) { commit(); return; }
    const watcher = new MutationObserver(() => { if (!loading()) { watcher.disconnect(); clearTimeout(fallback); commit(); } });
    const fallback = setTimeout(() => { watcher.disconnect(); commit(); }, 4000);
    watcher.observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-loading'] });
}

function render({ background = false } = {}) {
    const token = ++renderToken;
    pageController?.abort();
    pageController = new AbortController();
    if (activating) {
        root.replaceChildren(activationPage(api, invitation, pageController.signal));
        invitation = null;
        return;
    }
    const state = auth.getState();
    notifications.setUser(state.status === 'authenticated' && state.user.role === 'member' ? state.user.id : null);
    notifications.activate(null);
    const page = resolveRoute(`${location.pathname}${location.search}`, state);
    if (page.redirect) {
        replaceRoute(page.redirect);
        render();
        return;
    }
    let view;
    let title;
    switch (page.kind) {
        case 'loading':
            title = 'Memuat sesi';
            view = recoveryLayout({ title, showReturn: false, content: dataState({ kind: 'loading', title: 'Memeriksa sesi…', message: 'Mohon tunggu sebentar.' }) });
            break;
        case 'error':
            title = state.error?.status === 403 ? 'Akses tidak tersedia' : 'Sesi belum dapat dimuat';
            view = recoveryLayout({ title, showReturn: false, content: dataState({ kind: 'error', title, message: state.error?.message,
                action: el('div', { class: 'state-actions' }, button('Periksa sesi kembali', () => auth.restore()), button('Akhiri sesi dan masuk', endSession, 'secondary')),
            }) });
            break;
        case 'login':
            title = 'Masuk';
            view = loginPage(auth);
            break;
        case 'register':
            title = 'Daftar KOL';
            view = registrationPage(api, pageController.signal, () => auth.restore());
            break;
        case 'forgot-password':
            title = 'Lupa Kata Sandi';
            view = forgotPasswordPage(api);
            break;
        case 'reset-password':
            title = 'Atur Ulang Kata Sandi';
            view = resetPasswordPage(api);
            break;
        case 'foundation':
            title = page.route.title;
            view = roleLayout({ user: state.user, route: page.route,
                content: page.route.path === '/admin/profile' ? adminProfile({ api, signal: pageController.signal, onAccountChange: (data) => {
                        state.user.name = data.name;
                        root.querySelector('.admin-account .identity strong').textContent = data.name;
                    } })
                    : programPage({ api, notifications, role: state.user.role, params: page.params, path: page.route.path, signal: pageController.signal, render: page.route.view === 'rewards' ? adminRewards : pageRenderers[page.route.path] }),
                params: page.params,
                notifications, signal: pageController.signal,
                onLogout: endSession,
                api,
            });
            break;
        default:
            title = page.kind === 'forbidden' ? 'Akses tidak tersedia' : 'Halaman tidak ditemukan';
            view = recoveryLayout({ title, user: state.user, content: dataState({ kind: 'error', title, message: page.kind === 'forbidden' ? 'Halaman ini tidak tersedia untuk peran akun Anda.' : 'Periksa alamat atau kembali ke halaman utama.' }) });
    }
    document.title = `${title} | HAI+`;
    show(view, token, background);
}

document.querySelector('.skip-link').addEventListener('click', (event) => {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
});
const canLeave = () => !document.querySelector('form[data-dirty]') || window.confirm('Masukan belum tersimpan atau permintaan masih berjalan. Tinggalkan halaman?');
function renderNavigation(searching = false) {
    render({ background: searching });
    if (searching) return;
    document.getElementById('main-content')?.focus();
    window.scrollTo(0, 0);
}
window.addEventListener('hai:navigate', (event) => {
    const url = new URL(event.detail, location.origin);
    if (url.origin !== location.origin || !isSpaPath(url.pathname)) return;
    if (`${url.pathname}${url.search}` === `${location.pathname}${location.search}` || !canLeave()) return;
    // Searching refines the current view: no new history entry per term, and no jump to the top.
    const searching = Boolean(document.activeElement?.matches?.(SEARCH_BOX));
    if (searching) history.replaceState({ haiIndex: historyIndex }, '', `${url.pathname}${url.search}`);
    else history.pushState({ haiIndex: ++historyIndex }, '', `${url.pathname}${url.search}`);
    renderNavigation(searching);
});
document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (activating || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href, location.origin);
    if (url.origin !== location.origin || url.hash || !isSpaPath(url.pathname)) return;
    event.preventDefault();
    navigate(`${url.pathname}${url.search}`);
});
let restoringHistory = false;
window.addEventListener('popstate', (event) => {
    if (restoringHistory) { restoringHistory = false; return; }
    const nextIndex = event.state?.haiIndex;
    if (Number.isInteger(nextIndex) && nextIndex !== historyIndex && !canLeave()) {
        restoringHistory = true;
        history.go(historyIndex - nextIndex);
        return;
    }
    historyIndex = nextIndex ?? 0;
    renderNavigation();
});
window.addEventListener('beforeunload', (event) => { if (document.querySelector('form[data-dirty]')) { event.preventDefault(); event.returnValue = ''; } });
window.addEventListener('hai:refresh', () => { notifications.refresh(); render(); });
window.addEventListener('hai:identity', () => auth.restore({ silent: true }));
window.addEventListener('pageshow', (event) => { if (event.persisted && !activating) { notifications.refresh(); auth.restore(); } });
document.addEventListener('visibilitychange', () => {
    if (!activating && document.visibilityState === 'visible' && auth.getState().status === 'authenticated') { notifications.refresh(); auth.restore({ silent: true }); }
});
matchMedia('(min-width: 1280px)').addEventListener('change', () => {
    const menu = document.getElementById('admin-menu');
    if (menu) menu.open = matchMedia('(min-width: 1280px)').matches;
});
let lastIdentity;
auth.subscribe((state) => {
    const identity = JSON.stringify([state.status, state.user]);
    if (lastIdentity !== identity) { lastIdentity = identity; render(); }
});
render();
if (!activating) auth.restore();
