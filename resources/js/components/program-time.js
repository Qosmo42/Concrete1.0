import { remotePanel } from './data.js';

export const jakartaDate = instant => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);

export function trackerInputAllowed(data) {
    return data.status === 'active' && Number.isInteger(data.day) && data.day >= 1 && data.day <= 90;
}

export function programPanel({ api, base, signal }, render) {
    let timer, reload, today;
    const panel = remotePanel(() => api.request(`${base}/home`, { signal }), (result, refresh) => {
        reload = refresh;
        today = result.data.today;
        clearTimeout(timer);
        const now = api.serverNow?.();
        const midnight = now ? Date.parse(`${jakartaDate(now)}T00:00:00+07:00`) + 86400000 : null;
        timer = setTimeout(refresh, now ? Math.max(1000, midnight - now.getTime()) : 60000);
        return render(result, refresh);
    }, signal);
    const onVisible = () => {
        if (document.visibilityState !== 'visible') return;
        const now = api.serverNow?.();
        if (!panel.querySelector('form[data-dirty]') || (now && jakartaDate(now) !== today)) reload?.();
    };
    document.addEventListener('visibilitychange', onVisible);
    signal.addEventListener('abort', () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); }, { once: true });
    return panel;
}
