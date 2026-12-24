<script setup lang="ts">
import { useForm } from '@inertiajs/vue3';
import { computed, onMounted, ref, watch } from 'vue';

const props = defineProps<{
    registrationId: number;
    disabled?: boolean;
    requirement: {
        id: number;
        name: string;
        description: string | null;
        scope: string;
        required: boolean;
        maximumFileSizeKb: number | null;
        allowedMimeTypes: string[];
        groupKey?: string | null;
        groupOption?: string | null;
        groupPart?: string | null;
    };
    members: { id: number; fullName: string }[];
    document: {
        id: number;
        filename: string;
        memberId: number | null;
        securityStatus: string;
        uploadStatus: string;
    } | null;
}>();

const form = useForm<{
    requirementId: number;
    memberId: number | null;
    file: File | null;
}>({
    requirementId: props.requirement.id,
    memberId:
        props.requirement.scope !== 'registration' && props.members.length === 1
            ? props.members[0].id
            : null,
    file: null,
});

const fileInput = ref<HTMLInputElement | null>(null);
const dragging = ref(false);
const uploadError = ref('');
const retryNotice = ref('');
const resumable = ref<{
    id: string;
    fileName: string;
    fileSize: number;
    expectedChunks: number;
} | null>(null);
const sessionsLoading = ref(true);
const chunkProgress = ref(0);
const chunkBusy = ref(false);
let activeRequest: XMLHttpRequest | null = null;
let cancellationRequested = false;
const isVideoUpload = computed(() =>
    Boolean(form.file && form.file.size > 1.5 * 1024 * 1024),
);
const progress = computed(
    () => form.progress?.percentage ?? chunkProgress.value,
);
const maximumFileSizeLabel = computed(() => {
    if (!props.requirement.maximumFileSizeKb) return null;
    const sizeMiB = props.requirement.maximumFileSizeKb / 1024;
    return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(sizeMiB)} MiB`;
});
const permittedFormats = computed(() =>
    props.requirement.allowedMimeTypes
        .map((mime) => {
            const labels: Record<string, string> = {
                'application/pdf': 'PDF',
                'image/jpeg': 'JPG',
                'image/png': 'PNG',
                'video/mp4': 'MP4',
                'video/quicktime': 'MOV',
            };
            return labels[mime];
        })
        .filter((label): label is string => Boolean(label))
        .filter((label, index, values) => values.indexOf(label) === index)
        .join(', '),
);
const xsrf = () =>
    decodeURIComponent(
        document.cookie
            .split('; ')
            .find((item) => item.startsWith('XSRF-TOKEN='))
            ?.split('=')
            .slice(1)
            .join('=') ?? '',
    );
const isLoginRedirect = (response: Response) => {
    if (!response.redirected) return false;

    try {
        return new URL(response.url).pathname === '/login';
    } catch {
        return false;
    }
};
const sessionExpiredMessage =
    'Sesi masuk berakhir. Silakan masuk kembali, lalu pilih file yang sama untuk melanjutkan.';
const setFile = (file: File | undefined) => {
    if (!file) return;
    form.file = file;
    uploadError.value = '';
};

onMounted(async () => {
    try {
        const response = await fetch(
            `/registrations/${props.registrationId}/uploads`,
            {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            },
        );
        if (!response.ok) return;
        const data = (await response.json()) as {
            sessions: {
                id: string;
                requirementId: number;
                memberId: number | null;
                fileName: string;
                fileSize: number;
                expectedChunks: number;
            }[];
        };
        resumable.value =
            data.sessions.find(
                (item) =>
                    item.requirementId === props.requirement.id &&
                    item.memberId === form.memberId,
            ) ?? null;
    } catch {
        // Listing resumable sessions is best effort; standard upload remains available.
    } finally {
        sessionsLoading.value = false;
    }
});
watch(
    () => form.memberId,
    async () => {
        sessionsLoading.value = true;
        resumable.value = null;
        try {
            const response = await fetch(
                `/registrations/${props.registrationId}/uploads`,
                {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                },
            );
            const data = response.ok
                ? ((await response.json()) as {
                      sessions: {
                          id: string;
                          requirementId: number;
                          memberId: number | null;
                          fileName: string;
                          fileSize: number;
                          expectedChunks: number;
                      }[];
                  })
                : null;
            resumable.value =
                data?.sessions.find(
                    (item) =>
                        item.requirementId === props.requirement.id &&
                        item.memberId === form.memberId,
                ) ?? null;
        } catch {
            resumable.value = null;
        } finally {
            sessionsLoading.value = false;
        }
    },
);

const ordinaryUpload = () =>
    form.post(`/registrations/${props.registrationId}/documents`, {
        forceFormData: true,
        preserveScroll: true,
    });

function requestChunk(
    url: string,
    body: FormData,
    percentage: number,
): Promise<void> {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        activeRequest = xhr;
        xhr.open('PUT', url);
        xhr.withCredentials = true;
        xhr.setRequestHeader('Accept', 'application/json');
        const token = xsrf();
        if (token) xhr.setRequestHeader('X-XSRF-TOKEN', token);
        xhr.upload.onprogress = (event) => {
            if (event.lengthComputable)
                chunkProgress.value = Math.min(
                    100,
                    percentage +
                        (event.loaded / event.total) *
                            (100 / resumable.value!.expectedChunks),
                );
        };
        xhr.onload = () => {
            try {
                if (new URL(xhr.responseURL).pathname === '/login') {
                    reject(
                        Object.assign(new Error(sessionExpiredMessage), {
                            status: 401,
                            retryAfterMs: 0,
                        }),
                    );
                    return;
                }
            } catch {
                // Continue with the request status when the response URL is unavailable.
            }

            if (xhr.status >= 200 && xhr.status < 300) {
                resolve();
                return;
            }

            const retryAfter = xhr.getResponseHeader('Retry-After');
            const retryAt = retryAfter
                ? /^\d+$/.test(retryAfter)
                    ? Date.now() + Number(retryAfter) * 1000
                    : Date.parse(retryAfter)
                : Number.NaN;
            const retryAfterMs = Number.isFinite(retryAt)
                ? Math.max(0, retryAt - Date.now())
                : 0;
            reject(
                Object.assign(
                    new Error('Potongan gagal diunggah. Silakan coba lagi.'),
                    { status: xhr.status, retryAfterMs },
                ),
            );
        };
        xhr.onerror = () =>
            reject(new Error('Koneksi terputus saat mengunggah.'));
        xhr.onabort = () => reject(new Error('Unggahan dibatalkan.'));
        xhr.send(body);
    });
}

async function resumableUpload(): Promise<void> {
    if (!form.file) return;
    cancellationRequested = false;
    chunkBusy.value = true;
    uploadError.value = '';
    retryNotice.value = '';
    try {
        let session = resumable.value;
        if (
            !session ||
            session.fileName !== form.file.name ||
            session.fileSize !== form.file.size
        ) {
            const response = await fetch(
                `/registrations/${props.registrationId}/uploads`,
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-XSRF-TOKEN': xsrf(),
                    },
                    body: JSON.stringify({
                        requirementId: props.requirement.id,
                        memberId: form.memberId,
                        fileName: form.file.name,
                        fileSize: form.file.size,
                    }),
                },
            );
            if (isLoginRedirect(response)) {
                throw new Error(sessionExpiredMessage);
            }
            if (!response.ok)
                throw new Error(
                    'Sesi unggah tidak dapat dibuat. Periksa koneksi dan batas unggah server.',
                );
            const data = (await response.json()) as {
                id: string;
                expectedChunks: number;
            };
            session = {
                id: data.id,
                fileName: form.file.name,
                fileSize: form.file.size,
                expectedChunks: data.expectedChunks,
            };
            resumable.value = session;
        }
        const resumeResponse = await fetch(
            `/registrations/${props.registrationId}/uploads/${session.id}`,
            {
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
            },
        );
        if (isLoginRedirect(resumeResponse)) {
            throw new Error(sessionExpiredMessage);
        }
        if (!resumeResponse.ok)
            throw new Error('Sesi unggah kedaluwarsa. Silakan mulai ulang.');
        const state = (await resumeResponse.json()) as {
            chunkSize: number;
            receivedChunks: { index: number }[];
        };
        const received = new Set(
            state.receivedChunks.map((chunk) => chunk.index),
        );
        for (let index = 0; index < session.expectedChunks; index++) {
            if (received.has(index)) continue;
            const start = index * state.chunkSize;
            const body = new FormData();
            body.append(
                'file',
                form.file.slice(
                    start,
                    Math.min(form.file.size, start + state.chunkSize),
                ),
                `chunk-${index}.bin`,
            );
            let attempts = 0;
            while (true) {
                try {
                    await requestChunk(
                        `/registrations/${props.registrationId}/uploads/${session.id}/chunks/${index}`,
                        body,
                        (index / session.expectedChunks) * 100,
                    );
                    break;
                } catch (error) {
                    attempts++;
                    const status =
                        error instanceof Error &&
                        'status' in error &&
                        typeof error.status === 'number'
                            ? error.status
                            : 0;
                    if (
                        attempts >= 3 ||
                        (status >= 400 && status < 500 && status !== 429)
                    ) {
                        throw error;
                    }
                    const retryAfterMs =
                        error instanceof Error &&
                        'retryAfterMs' in error &&
                        typeof error.retryAfterMs === 'number'
                            ? error.retryAfterMs
                            : 0;
                    const backoffMs = Math.max(400 * attempts, retryAfterMs);
                    const jitterMs = retryAfterMs > 0 ? Math.random() * 250 : 0;
                    retryNotice.value =
                        status === 429
                            ? `Batas unggah sementara tercapai. Mencoba lagi sekitar ${Math.ceil((backoffMs + jitterMs) / 1000)} detik.`
                            : 'Koneksi unggah terputus. Mencoba lagi…';
                    await new Promise((resolve) =>
                        window.setTimeout(resolve, backoffMs + jitterMs),
                    );
                    retryNotice.value = '';
                    if (cancellationRequested) return;
                }
            }
        }
        const xsrfToken = xsrf();
        const finalizeResponse = await fetch(
            `/registrations/${props.registrationId}/uploads/${session.id}/finalize`,
            {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-XSRF-TOKEN': xsrfToken,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({}),
            },
        );
        if (isLoginRedirect(finalizeResponse)) {
            throw new Error(sessionExpiredMessage);
        }
        if (!finalizeResponse.ok)
            throw new Error(
                'Berkas belum dapat difinalisasi. Sesi dapat dilanjutkan kembali.',
            );
        resumable.value = null;
        chunkProgress.value = 100;
        window.location.reload();
    } catch (error) {
        if (!cancellationRequested)
            uploadError.value =
                error instanceof Error ? error.message : 'Unggahan gagal.';
    } finally {
        retryNotice.value = '';
        chunkBusy.value = false;
        activeRequest = null;
    }
}

function upload(): void {
    if (isVideoUpload.value) void resumableUpload();
    else ordinaryUpload();
}

async function cancelUpload(): Promise<void> {
    cancellationRequested = true;
    activeRequest?.abort();
    form.cancel();
    if (resumable.value) {
        await fetch(
            `/registrations/${props.registrationId}/uploads/${resumable.value.id}`,
            {
                method: 'DELETE',
                credentials: 'same-origin',
                headers: { Accept: 'application/json', 'X-XSRF-TOKEN': xsrf() },
            },
        );
        resumable.value = null;
    }
    chunkBusy.value = false;
}
</script>

<template>
    <form
        class="upload-dropzone grid gap-4 rounded-2xl border border-brand-ink/15 bg-white p-4 sm:p-5"
        @submit.prevent="upload"
    >
        <div>
            <h3 class="font-bold">
                {{ requirement.name }}
                <span v-if="requirement.required">{{
                    requirement.groupKey
                        ? '· Wajib (opsi alternatif)'
                        : '· Wajib'
                }}</span>
            </h3>
            <p v-if="requirement.description" class="mt-1 text-sm">
                {{ requirement.description }}
            </p>
            <p
                v-if="requirement.groupKey"
                class="mt-1 text-xs font-semibold text-brand-deep-purple"
            >
                {{
                    requirement.groupOption === 'combined'
                        ? 'Opsi gabungan'
                        : `Opsi terpisah · ${requirement.groupPart === 'pact' ? 'Pakta Integritas' : 'AI Usage Log'}`
                }}
            </p>
        </div>
        <p v-if="document" class="text-sm" role="status">
            {{ document.filename }} ·
            {{
                document.securityStatus === 'clean' &&
                document.uploadStatus === 'uploaded'
                    ? 'Pemeriksaan keamanan selesai'
                    : document.securityStatus === 'unavailable'
                      ? 'Menunggu pemeriksaan keamanan'
                      : 'Belum dapat digunakan; pemeriksaan belum selesai'
            }}
        </p>
        <label
            v-if="requirement.scope !== 'registration'"
            class="upload-file-label grid gap-2 rounded-xl border border-dashed border-brand-purple/35 bg-brand-lavender/25 p-4 text-sm font-semibold transition-colors"
            >Untuk peserta
            <select
                v-model.number="form.memberId"
                :disabled="disabled || form.processing"
                required
                class="registration-input"
            >
                <option :value="null">Pilih peserta</option>
                <option
                    v-for="member in members"
                    :key="member.id"
                    :value="member.id"
                >
                    {{ member.fullName }}
                </option>
            </select>
        </label>
        <label
            class="grid gap-1 text-sm font-semibold"
            :class="dragging ? 'border-brand-purple bg-brand-lavender/30' : ''"
            @dragover.prevent="dragging = true"
            @dragleave.prevent="dragging = false"
            @drop.prevent="
                dragging = false;
                setFile($event.dataTransfer?.files?.[0]);
            "
            >Pilih berkas sesuai persyaratan
            <input
                ref="fileInput"
                type="file"
                :disabled="disabled || form.processing || sessionsLoading"
                :accept="requirement.allowedMimeTypes.join(',')"
                required
                class="registration-input"
                @change="
                    setFile(($event.target as HTMLInputElement).files?.[0])
                "
            />
        </label>
        <p v-if="maximumFileSizeLabel" class="text-xs text-brand-ink/75">
            Format {{ permittedFormats || 'sesuai ketentuan'
            }}<span> · Maksimum {{ maximumFileSizeLabel }}</span>.
        </p>
        <p v-if="form.file" class="text-xs" aria-live="polite">
            {{ form.file.name }} ·
            {{ (form.file.size / 1024 / 1024).toFixed(1) }} MiB
        </p>
        <div
            v-if="form.processing || chunkBusy"
            class="grid gap-2"
            role="status"
            aria-live="polite"
        >
            <progress
                :aria-label="`Kemajuan unggahan ${requirement.name}`"
                class="h-3 w-full accent-brand-purple"
                max="100"
                :value="progress"
            >
                {{ progress }}%
            </progress>
            <span class="text-sm">Mengunggah {{ Math.round(progress) }}%</span>
            <button
                type="button"
                class="justify-self-start font-semibold underline"
                @click="cancelUpload"
            >
                Batalkan unggahan
            </button>
        </div>
        <p
            v-if="uploadError"
            class="text-sm font-semibold text-red-800"
            role="alert"
        >
            {{ uploadError }}
        </p>
        <p
            v-if="retryNotice"
            class="text-sm font-semibold text-brand-deep-purple"
            role="status"
            aria-live="polite"
        >
            {{ retryNotice }}
        </p>
        <p
            v-if="
                resumable &&
                form.file?.name === resumable.fileName &&
                form.file?.size === resumable.fileSize
            "
            class="text-sm text-brand-deep-purple"
            role="status"
        >
            Sesi unggah ditemukan. Pilih file yang sama untuk melanjutkan.
        </p>
        <p
            v-if="form.errors.file || form.errors.memberId"
            class="text-sm font-semibold text-red-800"
            role="alert"
        >
            {{ form.errors.file || form.errors.memberId }}
        </p>
        <button
            class="public-button public-button--secondary justify-self-start"
            type="submit"
            :disabled="
                disabled ||
                form.processing ||
                chunkBusy ||
                sessionsLoading ||
                !form.file
            "
        >
            {{
                form.processing
                    ? 'Sedang mengunggah…'
                    : document
                      ? 'Ganti dokumen'
                      : 'Unggah dokumen'
            }}
        </button>
    </form>
</template>
