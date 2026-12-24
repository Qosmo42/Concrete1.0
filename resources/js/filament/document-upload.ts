type UploadSession = {
    id: string;
    requirementId: number;
    memberId: number | null;
    fileName: string;
    fileSize: number;
    expectedChunks: number;
};

type UploadState = {
    chunkSize: number;
    receivedChunks: { index: number; size: number }[];
};

const xsrf = (): string => {
    const cookie = document.cookie
        .split('; ')
        .find((item) => item.startsWith('XSRF-TOKEN='));
    return cookie
        ? decodeURIComponent(cookie.split('=').slice(1).join('='))
        : '';
};

const formatBytes = (bytes: number): string => {
    if (bytes >= 1024 * 1024) {
        return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MiB`;
    }
    if (bytes >= 1024) {
        return `${Math.round(bytes / 1024)} KiB`;
    }
    return `${bytes} B`;
};

const request = async (
    url: string,
    init: RequestInit = {},
): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    if (init.method && init.method !== 'GET') {
        headers.set('X-XSRF-TOKEN', xsrf());
    }
    const response = await fetch(url, {
        ...init,
        headers,
        credentials: 'same-origin',
    });
    if (response.redirected && new URL(response.url).pathname === '/login') {
        throw new Error(
            'Sesi masuk berakhir. Masuk kembali, lalu pilih file yang sama untuk melanjutkan.',
        );
    }
    if (!response.ok) {
        let message = `Permintaan gagal (${response.status}).`;
        try {
            const data: {
                message?: string;
                errors?: Record<string, string[]>;
            } = await response.json();
            const first = data.errors && Object.values(data.errors).flat()[0];
            message = first || data.message || message;
        } catch {
            // Keep the HTTP status when the response cannot be parsed.
        }
        const error = new Error(message) as Error & {
            status: number;
            retryAfter: number;
        };
        error.status = response.status;
        error.retryAfter = Number(response.headers.get('Retry-After')) || 0;
        throw error;
    }
    return response;
};

const wait = (ms: number): Promise<void> =>
    new Promise((resolve) => window.setTimeout(resolve, ms));

function initialize(form: HTMLElement): void {
    if (form.dataset.initialized === 'true') return;
    form.dataset.initialized = 'true';

    const registrationId = Number(form.dataset.registrationId);
    const requirementId = Number(form.dataset.requirementId);
    const maxBytes = Number(form.dataset.maxBytes);
    const fixedMemberId = form.dataset.memberId
        ? Number(form.dataset.memberId)
        : null;

    const fileInput =
        form.querySelector<HTMLInputElement>('input[name="file"]');
    const memberInput = form.querySelector<HTMLSelectElement>(
        'select[name="memberId"]',
    );
    const dropzone = form.querySelector<HTMLElement>('[data-dropzone]');
    const selectedWrap = form.querySelector<HTMLElement>(
        '[data-selected-file]',
    );
    const selectedName = form.querySelector<HTMLElement>(
        '[data-selected-name]',
    );
    const selectedSize = form.querySelector<HTMLElement>(
        '[data-selected-size]',
    );
    const progressWrap = form.querySelector<HTMLElement>(
        '[data-progress-wrap]',
    );
    const progress = form.querySelector<HTMLProgressElement>('progress');
    const percentLabel = form.querySelector<HTMLElement>(
        '[data-upload-percent]',
    );
    const message = form.querySelector<HTMLElement>('[data-upload-message]');
    const submit = form.querySelector<HTMLButtonElement>(
        '[data-upload-submit]',
    );
    const cancel = form.querySelector<HTMLButtonElement>(
        '[data-upload-cancel]',
    );
    if (!fileInput || !progress || !message || !submit || !cancel) return;

    const base = `/registrations/${registrationId}/uploads`;
    let controller: AbortController | null = null;
    let droppedFile: File | null = null;

    const setMessage = (
        value: string,
        state: 'idle' | 'busy' | 'success' | 'error' = 'idle',
    ): void => {
        message.textContent = value;
        message.dataset.state = state;
        message.setAttribute('role', state === 'error' ? 'alert' : 'status');
    };

    const setProgress = (value: number): void => {
        const clamped = Math.max(0, Math.min(100, Math.round(value)));
        progress.value = clamped;
        if (percentLabel) {
            percentLabel.textContent = `${clamped}%`;
        }
    };

    const setBusy = (busy: boolean): void => {
        fileInput.disabled = busy;
        if (memberInput) memberInput.disabled = busy;
        submit.disabled = busy;
        dropzone?.classList.toggle('is-disabled', busy);
        cancel.hidden = !busy;
        cancel.disabled = !busy;
        if (progressWrap) progressWrap.hidden = !busy;
    };

    const activeFile = (): File | null =>
        droppedFile ?? fileInput.files?.[0] ?? null;

    const updateSelectedDisplay = (): void => {
        const file = activeFile();
        if (!file) {
            if (selectedWrap) selectedWrap.hidden = true;
            return;
        }
        if (selectedName) selectedName.textContent = file.name;
        if (selectedSize) selectedSize.textContent = formatBytes(file.size);
        if (selectedWrap) selectedWrap.hidden = false;
        if (maxBytes > 0 && file.size > maxBytes) {
            setMessage(
                `Ukuran berkas (${formatBytes(file.size)}) melebihi batas persyaratan (${formatBytes(maxBytes)}).`,
                'error',
            );
        } else {
            setMessage('', 'idle');
        }
    };

    fileInput.addEventListener('change', () => {
        droppedFile = null;
        updateSelectedDisplay();
    });

    if (dropzone) {
        ['dragenter', 'dragover'].forEach((eventName) => {
            dropzone.addEventListener(eventName, (event) => {
                event.preventDefault();
                if (!fileInput.disabled) {
                    dropzone.classList.add('is-dragover');
                }
            });
        });

        ['dragleave', 'dragend'].forEach((eventName) => {
            dropzone.addEventListener(eventName, () => {
                dropzone.classList.remove('is-dragover');
            });
        });

        dropzone.addEventListener('drop', (event) => {
            event.preventDefault();
            dropzone.classList.remove('is-dragover');
            if (fileInput.disabled) return;
            const files = event.dataTransfer?.files;
            if (!files || files.length === 0) return;
            droppedFile = files[0];
            updateSelectedDisplay();
        });
    }

    cancel.addEventListener('click', () => {
        cancel.disabled = true;
        controller?.abort();
        setMessage('Membatalkan unggahan…', 'busy');
    });

    submit.addEventListener('click', async () => {
        const file = activeFile();
        if (!file) {
            fileInput.focus();
            setMessage(
                'Pilih berkas terlebih dahulu sebelum mengunggah.',
                'error',
            );
            return;
        }
        if (file.size === 0) {
            setMessage('Berkas kosong. Pilih berkas lain.', 'error');
            return;
        }
        if (maxBytes > 0 && file.size > maxBytes) {
            setMessage(
                `Ukuran berkas melebihi batas persyaratan (${formatBytes(maxBytes)}).`,
                'error',
            );
            return;
        }
        const memberId = memberInput
            ? Number(memberInput.value)
            : fixedMemberId;
        if (memberInput && !memberId) {
            memberInput.focus();
            setMessage('Pilih peserta yang terkait dengan dokumen.', 'error');
            return;
        }

        let activeSession: string | null = null;
        controller = new AbortController();
        setBusy(true);
        setProgress(0);
        setMessage('Menyiapkan unggahan…', 'busy');
        try {
            const listResponse = await request(base, {
                signal: controller.signal,
            });
            const list: { sessions: UploadSession[] } =
                await listResponse.json();
            const resumable = list.sessions.find(
                (item) =>
                    item.requirementId === requirementId &&
                    item.memberId === memberId &&
                    item.fileName === file.name &&
                    item.fileSize === file.size,
            );
            let sessionId = resumable?.id;
            let expectedChunks = resumable?.expectedChunks;
            if (!sessionId || !expectedChunks) {
                const createResponse = await request(base, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        requirementId,
                        memberId,
                        fileName: file.name,
                        fileSize: file.size,
                    }),
                    signal: controller.signal,
                });
                const created: { id: string; expectedChunks: number } =
                    await createResponse.json();
                sessionId = created.id;
                expectedChunks = created.expectedChunks;
            }
            activeSession = sessionId;
            const resumeResponse = await request(`${base}/${sessionId}`, {
                signal: controller.signal,
            });
            const state: UploadState = await resumeResponse.json();
            const received = new Set(
                state.receivedChunks.map((chunk) => chunk.index),
            );
            let uploadedBytes = state.receivedChunks.reduce(
                (total, chunk) => total + chunk.size,
                0,
            );
            setProgress((uploadedBytes / file.size) * 100);
            for (let index = 0; index < expectedChunks; index++) {
                if (received.has(index)) {
                    continue;
                }
                const start = index * state.chunkSize;
                const part = file.slice(start, start + state.chunkSize);
                const chunk = new FormData();
                chunk.append('file', part, `chunk-${index}.bin`);
                let attempts = 0;
                while (true) {
                    try {
                        await request(`${base}/${sessionId}/chunks/${index}`, {
                            method: 'PUT',
                            body: chunk,
                            signal: controller.signal,
                        });
                        break;
                    } catch (error) {
                        attempts++;
                        const status =
                            error instanceof Error && 'status' in error
                                ? Number(error.status)
                                : 0;
                        if (
                            controller.signal.aborted ||
                            attempts >= 3 ||
                            (status >= 400 && status < 500 && status !== 429)
                        )
                            throw error;
                        const retryAfter =
                            error instanceof Error && 'retryAfter' in error
                                ? Number(error.retryAfter) * 1000
                                : 0;
                        setMessage(
                            'Koneksi terputus. Mencoba kembali…',
                            'busy',
                        );
                        await wait(Math.max(400 * attempts, retryAfter));
                    }
                }
                uploadedBytes += part.size;
                const percent = Math.round((uploadedBytes / file.size) * 100);
                setProgress(percent);
                setMessage(`Mengunggah ${percent}%`, 'busy');
            }
            const finalizeResponse = await request(
                `${base}/${sessionId}/finalize`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}',
                    signal: controller.signal,
                },
            );
            const result: { securityStatus: string } =
                await finalizeResponse.json();
            activeSession = null;
            fileInput.value = '';
            droppedFile = null;
            updateSelectedDisplay();
            if (['failed', 'quarantined'].includes(result.securityStatus)) {
                setMessage('Berkas belum dapat digunakan.', 'error');
            } else {
                setMessage(
                    result.securityStatus === 'clean'
                        ? 'Berkas lolos pemeriksaan keamanan.'
                        : 'Berkas tersimpan privat. Periksa status pemindaian.',
                    'success',
                );
            }
            (form.isConnected ? form : window).dispatchEvent(
                new CustomEvent('registration-documents-changed', {
                    bubbles: true,
                }),
            );
        } catch (error) {
            if (controller.signal.aborted) {
                try {
                    if (activeSession) {
                        await request(`${base}/${activeSession}`, {
                            method: 'DELETE',
                        });
                    }
                    setMessage('Unggahan dibatalkan.');
                } catch {
                    setMessage('Sesi unggah belum dapat dibatalkan.', 'error');
                }
            } else {
                setMessage(
                    error instanceof Error ? error.message : 'Unggahan gagal.',
                    'error',
                );
            }
        } finally {
            controller = null;
            setBusy(false);
        }
    });
}

function initializeAll(): void {
    document
        .querySelectorAll<HTMLElement>('[data-collectiva-upload]')
        .forEach(initialize);
}

document.addEventListener('click', async (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>(
        '[data-document-delete]',
    );
    if (
        !button?.dataset.documentDelete ||
        !window.confirm('Hapus dokumen ini?')
    )
        return;
    button.disabled = true;
    try {
        await request(button.dataset.documentDelete, { method: 'DELETE' });
        button.dispatchEvent(
            new CustomEvent('registration-documents-changed', {
                bubbles: true,
            }),
        );
    } catch (error) {
        button.disabled = false;
        window.alert(
            error instanceof Error
                ? error.message
                : 'Dokumen belum dapat dihapus.',
        );
    }
});

document.addEventListener('DOMContentLoaded', initializeAll);
document.addEventListener('livewire:navigated', initializeAll);
new MutationObserver((mutations) => {
    if (
        mutations.some((mutation) =>
            Array.from(mutation.addedNodes).some(
                (node) =>
                    node instanceof Element &&
                    (node.matches('[data-collectiva-upload]') ||
                        node.querySelector('[data-collectiva-upload]')),
            ),
        )
    )
        initializeAll();
}).observe(document.documentElement, { childList: true, subtree: true });
initializeAll();
