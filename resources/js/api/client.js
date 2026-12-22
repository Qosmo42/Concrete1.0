const messages = {
    0: 'Koneksi gagal. Periksa jaringan lalu coba lagi.',
    401: 'Sesi telah berakhir. Silakan masuk kembali.',
    403: 'Akses tidak tersedia untuk akun ini.',
    404: 'Data tidak tersedia.',
    409: 'Data telah berubah atau tindakan sudah diproses. Muat ulang sebelum mencoba lagi.',
    419: 'Sesi keamanan perlu diperbarui. Silakan coba lagi.',
    422: 'Periksa kembali isian Anda.',
    429: 'Terlalu banyak permintaan. Tunggu sebelum mencoba lagi.',
    503: 'Layanan belum tersedia. Silakan coba lagi nanti.',
};

export class ApiError extends Error {
    // For every status but 409, the backend always sanitizes the body to a generic phrase
    // (ApiErrorResponse::sanitize), so the table below stays authoritative there. A 409 is the one
    // case it deliberately lets a real business reason through (e.g. "Reward ini pernah diklaim dan
    // tidak bisa dihapus permanen."), so that message is preferred when the server sent one.
    constructor(status, { errors = {}, retryAfter = null, committed = false, message } = {}) {
        super(status === 409 && message ? message : (messages[status] ?? 'Permintaan gagal. Silakan coba lagi nanti.'));
        this.name = 'ApiError';
        this.status = status;
        this.errors = errors;
        this.retryAfter = retryAfter;
        this.committed = committed;
    }
}

export function xsrfToken(cookie) {
    const value = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('XSRF-TOKEN='));
    try {
        return value ? decodeURIComponent(value.slice('XSRF-TOKEN='.length)) : null;
    } catch {
        return null;
    }
}

export function createApiClient({ fetch: send = globalThis.fetch, cookie = () => document.cookie, onUnauthorized = () => {} } = {}) {
    let csrfRequest;
    let serverClock;

    const serverNow = () => serverClock ? new Date(serverClock.time + performance.now() - serverClock.received) : null;

    function upload(path, options) {
        return new Promise((resolve, reject) => {
            if (options.signal?.aborted) { reject(options.signal.reason); return; }
            const target = new URL(`/api${path}`, location.origin);
            const xhr = new XMLHttpRequest();
            const abort = () => xhr.abort();
            const cleanup = () => options.signal?.removeEventListener('abort', abort);
            xhr.open(options.method, target.href);
            xhr.withCredentials = true;
            xhr.timeout = 120000;
            xhr.setRequestHeader('Cache-Control', 'no-store');
            Object.entries(options.headers).forEach(([name, value]) => { if (value != null) xhr.setRequestHeader(name, value); });
            xhr.upload.onprogress = event => options.onUploadProgress({ loaded: event.loaded, total: event.lengthComputable ? event.total : null });
            xhr.onload = () => {
                cleanup();
                if (!xhr.status || xhr.responseURL !== target.href) { reject(new ApiError(0)); return; }
                const headers = new Headers();
                for (const name of ['Content-Type', 'Date', 'Retry-After']) {
                    const value = xhr.getResponseHeader(name);
                    if (value) headers.set(name, value);
                }
                resolve(new Response(xhr.responseText || null, { status: xhr.status, headers }));
            };
            xhr.onerror = xhr.ontimeout = () => { cleanup(); reject(new ApiError(0)); };
            xhr.onabort = () => { cleanup(); reject(options.signal?.reason ?? new DOMException('Upload dibatalkan.', 'AbortError')); };
            options.signal?.addEventListener('abort', abort, { once: true });
            try { xhr.send(options.body); } catch (error) { cleanup(); reject(error); }
        });
    }

    async function transport(path, options) {
        try {
            if (options.onUploadProgress && options.body instanceof FormData) return await upload(path, options);
            return await send(`/api${path}`, {
                ...options,
                credentials: 'include',
                cache: 'no-store',
                redirect: 'error',
                signal: options.signal
                    ? AbortSignal.any([options.signal, AbortSignal.timeout(30000)])
                    : AbortSignal.timeout(30000),
            });
        } catch (error) {
            if (options.signal?.aborted) throw error;
            throw new ApiError(0);
        }
    }

    function csrf() {
        csrfRequest ??= transport('/csrf-cookie', { headers: { Accept: 'application/json' } })
            .then((response) => {
                if (!response.ok) throw new ApiError(response.status, { retryAfter: response.headers.get('Retry-After') });
                if (!xsrfToken(cookie())) throw new ApiError(419);
            }).finally(() => { csrfRequest = null; });
        return csrfRequest;
    }

    async function request(path, { method = 'GET', body, signal, responseType = 'json', onUploadProgress } = {}) {
        if (typeof path !== 'string' || !/^\/[a-z]/i.test(path) || /[\\#]|%2e|%2f|%5c/i.test(path) || !new URL(`/api${path}`, 'https://hai.invalid').pathname.startsWith('/api/')) {
            throw new TypeError('API path must stay inside /api.');
        }
        method = method.toUpperCase();
        const mutation = !['GET', 'HEAD'].includes(method);
        if (mutation) await csrf();

        async function attempt(retry) {
            const headers = { Accept: 'application/json' };
            if (mutation) headers['X-XSRF-TOKEN'] = xsrfToken(cookie());
            const multipart = body instanceof FormData;
            if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
            const response = await transport(path, {
                method, signal, headers, ...(onUploadProgress ? { onUploadProgress } : {}),
                body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
            });
            const serverTime = Date.parse(response.headers.get('Date'));
            if (Number.isFinite(serverTime)) serverClock = { time: serverTime, received: performance.now() };
            if (response.status === 419 && mutation && retry) {
                // Laravel rejects CSRF before executing the mutation; retry only that rejection.
                await csrf();
                return attempt(false);
            }
            if (response.status === 401) onUnauthorized();
            if (response.ok && responseType === 'blob') return response.blob();
            let data = null;
            if (response.status !== 204 && method !== 'HEAD') {
                try {
                    const raw = await response.text();
                    data = raw === '' && response.status === 201 ? null : JSON.parse(raw);
                } catch {
                    if (response.ok) throw new ApiError(502, { committed: mutation });
                }
            }
            if (!response.ok) {
                throw new ApiError(response.status, {
                    errors: response.status === 422 && data?.errors && typeof data.errors === 'object' ? data.errors : {},
                    retryAfter: response.headers.get('Retry-After'),
                    message: typeof data?.message === 'string' && data.message.trim() !== '' ? data.message : undefined,
                });
            }
            if (mutation && ['/login', '/session', '/activation/session', '/activation/completion', '/registration/context', '/registration'].includes(path)) {
                try { await csrf(); } catch {
                    throw new ApiError(419, { committed: true });
                }
            }
            return data;
        }
        return attempt(true);
    }

    return { request, serverNow };
}
