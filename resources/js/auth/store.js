import { ApiError } from '../api/client.js';

export const roles = ['member', 'operational_admin'];

export function createAuthStore(api) {
    let state = { status: 'loading', user: null, error: null };
    let version = 0;
    let restoring;
    const listeners = new Set();
    const publish = (next) => {
        state = next;
        listeners.forEach((listener) => listener(state));
    };
    const accept = (response) => {
        const user = response?.data;
        if (!user || typeof user.id !== 'string' || typeof user.name !== 'string' || !roles.includes(user.role)) {
            throw new ApiError(403);
        }
        return { status: 'authenticated', user: { id: user.id, name: user.name, role: user.role }, error: null };
    };

    async function restore({ silent = false } = {}) {
        if (restoring) return restoring;
        const current = ++version;
        const hadSession = state.status === 'authenticated';
        if (!silent || !hadSession) publish({ status: 'loading', user: null, error: null });
        restoring = (async () => {
            try {
                const next = accept(await api.request('/me'));
                if (current === version) publish(next);
            } catch (error) {
                if (current === version) publish({ status: error.status === 401 ? 'guest' : 'error', user: null, error: error.status === 401 && !hadSession ? null : error });
            }
        })().finally(() => { restoring = null; });
        return restoring;
    }

    return {
        getState: () => state,
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
        restore,
        expire() {
            version++;
            publish({ status: 'guest', user: null, error: new ApiError(401) });
        },
        async login(email, password) {
            const current = ++version;
            let response;
            try { response = await api.request('/login', { method: 'POST', body: { email, password } }); } catch (error) {
                if (!error.committed) throw error;
                response = await api.request('/me');
            }
            if (current === version) publish(accept(response));
        },
        async logout() {
            try { await api.request('/session', { method: 'DELETE' }); } catch (error) {
                if (error.status !== 401 && !error.committed) throw error;
            }
            version++;
            publish({ status: 'guest', user: null, error: null });
        },
    };
}
