<script setup lang="ts">
import { Head, Link, useForm } from '@inertiajs/vue3';
import { ref } from 'vue';
import ConfirmActionDialog from '@/components/ConfirmActionDialog.vue';
import FormValidationSummary from '@/components/FormValidationSummary.vue';
import AdminLayout from '@/layouts/AdminLayout.vue';
import RegistrationStatusBadge from '@/components/participant/RegistrationStatusBadge.vue';
defineOptions({ layout: AdminLayout });
type Registration = {
    id: number;
    code: string;
    status: string;
    teamName: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    submittedAt: string | null;
    reviewedAt: string | null;
    reviewNotes: string | null;
    revisionDeadlineAt: string | null;
    event: { name: string; year: number };
    competition: { id: number; name: string };
    members: {
        id: number;
        name: string;
        school: string | null;
        level: string | null;
        role: string;
        gameId: string | null;
        zoneId: string | null;
        possibleDuplicate: boolean;
    }[];
    documents: {
        id: number;
        requirement: string;
        filename: string;
        size: number;
        mime: string;
        sha256: string | null;
        securityStatus: string;
        uploadStatus: string;
        reviewStatus: string;
        reviewNotes: string | null;
        member: string | null;
        uploadedAt: string | null;
        previewUrl: string | null;
        downloadUrl: string | null;
    }[];
};
const props = defineProps<{
    registration: Registration;
    documentCompleteness: { complete: number; total: number };
    reviewActionsAvailable: boolean;
    revisionActionAvailable: boolean;
    reviewBlockReason: string;
}>();
const approval = useForm({});
const revision = useForm({ instructions: '' });
const rejection = useForm({ reason: '' });
const documentReview = useForm({
    status: 'accepted' as 'accepted' | 'rejected',
    notes: '',
});
const approvalOpen = ref(false);
const revisionOpen = ref(false);
const rejectionOpen = ref(false);
const documentReviewId = ref<number | null>(null);
function date(value: string | null): string {
    return value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'long',
              timeStyle: 'short',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : '—';
}
function approve(): void {
    approval.post(`/admin/registrations/${props.registration.id}/approve`, {
        onSuccess: () => {
            approvalOpen.value = false;
        },
    });
}
function requestRevision(): void {
    revision.post(`/admin/registrations/${props.registration.id}/revision`, {
        onSuccess: () => {
            revisionOpen.value = false;
            revision.reset();
        },
    });
}
function reject(): void {
    rejection.post(`/admin/registrations/${props.registration.id}/reject`, {
        onSuccess: () => {
            rejectionOpen.value = false;
            rejection.reset();
        },
    });
}
function openDocumentReview(id: number, status: 'accepted' | 'rejected'): void {
    documentReviewId.value = id;
    documentReview.status = status;
    documentReview.notes = '';
    documentReview.clearErrors();
}
function reviewDocument(): void {
    if (documentReviewId.value === null) return;
    documentReview.patch(
        `/admin/registrations/${props.registration.id}/documents/${documentReviewId.value}/review`,
        {
            preserveScroll: true,
            onSuccess: () => {
                documentReviewId.value = null;
                documentReview.reset();
            },
        },
    );
}
function setDocumentReviewOpen(open: boolean): void {
    if (!open) documentReviewId.value = null;
}
function securityLabel(status: string): string {
    return (
        {
            pending: 'Menunggu pemindaian',
            unavailable: 'Pemindai tidak tersedia',
            failed: 'Pemeriksaan gagal',
            clean: 'Lolos pemindaian',
            quarantined: 'Dikarantina',
        }[status] ?? 'Status tidak diketahui'
    );
}
</script>
<template>
    <Head title="Tinjau Pendaftaran" />
    <section class="space-y-5">
        <header
            class="flex flex-wrap items-start justify-between gap-4 border-2 border-brand-ink bg-white p-5"
        >
            <div>
                <Link href="/admin/registrations" class="underline"
                    >← Kembali ke daftar</Link
                >
                <h1
                    class="mt-2 font-display text-2xl break-all text-brand-deep-purple"
                >
                    Tinjau pendaftaran
                </h1>
                <p class="mt-1 font-mono">{{ registration.code }}</p>
            </div>
            <RegistrationStatusBadge :status="registration.status" />
        </header>
        <div class="grid gap-4 lg:grid-cols-2">
            <section class="border-2 border-brand-ink bg-white p-5">
                <h2 class="font-display text-xl">Informasi pendaftaran</h2>
                <dl class="mt-4 grid gap-3">
                    <div>
                        <dt class="text-sm text-slate-600">Event</dt>
                        <dd class="font-semibold">
                            {{ registration.event.name }} ·
                            {{ registration.event.year }}
                        </dd>
                    </div>
                    <div>
                        <dt class="text-sm text-slate-600">Perlombaan</dt>
                        <dd class="font-semibold">
                            {{ registration.competition.name }}
                        </dd>
                    </div>
                    <div>
                        <dt class="text-sm text-slate-600">Tim</dt>
                        <dd>{{ registration.teamName || 'Individu' }}</dd>
                    </div>
                    <div>
                        <dt class="text-sm text-slate-600">
                            Kontak pendaftaran
                        </dt>
                        <dd>
                            {{ registration.contactEmail || '—' }} ·
                            {{ registration.contactPhone || '—' }}
                        </dd>
                    </div>
                    <div>
                        <dt class="text-sm text-slate-600">Dikirim</dt>
                        <dd>{{ date(registration.submittedAt) }}</dd>
                    </div>
                    <div
                        v-if="
                            registration.reviewNotes &&
                            registration.status === 'revision_required'
                        "
                    >
                        <dt class="text-sm text-slate-600">Instruksi revisi</dt>
                        <dd class="whitespace-pre-wrap">
                            {{ registration.reviewNotes }}
                        </dd>
                    </div>
                </dl>
            </section>
            <section class="border-2 border-brand-ink bg-white p-5">
                <h2 class="font-display text-xl">Peserta/tim</h2>
                <ul class="mt-3 divide-y divide-slate-200">
                    <li
                        v-for="member in registration.members"
                        :key="member.id"
                        class="py-3"
                    >
                        <p class="font-semibold">
                            {{ member.name }}
                            <span class="font-normal"
                                >·
                                {{
                                    member.role === 'leader'
                                        ? 'Ketua'
                                        : member.role === 'substitute'
                                          ? 'Cadangan'
                                          : member.role === 'advisor'
                                            ? 'Guru pendamping'
                                            : 'Pemain inti'
                                }}</span
                            >
                        </p>
                        <p
                            v-if="member.gameId || member.zoneId"
                            class="text-sm"
                        >
                            User ID: {{ member.gameId || 'Belum diisi' }} · Zone
                            ID: {{ member.zoneId || 'Belum diisi' }}
                        </p>
                        <p
                            v-if="member.possibleDuplicate"
                            class="text-sm font-semibold text-amber-900"
                        >
                            Kemungkinan NISN tercatat pada tim lain. Verifikasi
                            identitas secara manual.
                        </p>
                        <p class="text-sm">
                            {{ member.school || 'Sekolah belum tercatat' }} ·
                            {{
                                member.level?.toUpperCase() ||
                                'Jenjang belum tercatat'
                            }}
                        </p>
                    </li>
                </ul>
            </section>
            <p class="text-sm">
                Batas revisi: {{ date(registration.revisionDeadlineAt) }}
            </p>
        </div>
        <section class="border-2 border-brand-ink bg-white p-5">
            <h2 class="font-display text-xl">Dokumen</h2>
            <p class="mt-2 font-semibold" role="status">
                Kelengkapan aman: {{ documentCompleteness.complete }}/{{
                    documentCompleteness.total
                }}
                berkas wajib telah diunggah dan lolos pemeriksaan keamanan.
            </p>
            <p class="mt-1 text-sm text-slate-700">
                Metadata dipisahkan dari hasil tinjauan manual. Berkas tanpa
                hasil pemindaian aman tetap terkunci.
            </p>
            <p
                v-if="
                    registration.event.year === 2027 &&
                    registration.documents.some(
                        (document) =>
                            document.requirement === 'Surat Delegasi Sekolah',
                    )
                "
                class="mt-3 border-l-4 border-brand-gold bg-brand-lavender/40 p-3 text-sm leading-6"
            >
                Sebelum menerima Surat Delegasi Sekolah, cocokkan seluruh nama
                anggota dengan surat resmi dari sekolah masing-masing. Periksa
                identitas sekolah, lomba, guru pendamping, dan pengesahan
                pejabat sekolah. Tinjauan dokumen pendaftaran hanya mencakup
                Surat Delegasi Sekolah.
            </p>
            <p v-if="!registration.documents.length" class="mt-3">
                Tidak ada dokumen.
            </p>
            <ul v-else class="mt-3 divide-y divide-slate-200">
                <li
                    v-for="doc in registration.documents"
                    :key="doc.id"
                    class="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                    <div class="min-w-0">
                        <strong>{{ doc.requirement }}</strong>
                        <p class="text-sm break-all">
                            {{ doc.filename }} ·
                            {{ (doc.size / 1024).toFixed(0) }} KB
                        </p>
                        <p v-if="doc.member" class="text-sm">
                            Terkait: {{ doc.member }}
                        </p>
                        <p class="text-sm" role="status">
                            Keamanan: {{ securityLabel(doc.securityStatus) }} ·
                            Tinjauan:
                            {{
                                doc.reviewStatus === 'pending'
                                    ? 'Belum ditinjau'
                                    : doc.reviewStatus === 'accepted'
                                      ? 'Diterima'
                                      : 'Perlu perbaikan'
                            }}
                        </p>
                        <p v-if="doc.sha256" class="font-mono text-xs">
                            SHA-256: {{ doc.sha256 }}
                        </p>
                        <p
                            v-if="doc.reviewNotes"
                            class="text-sm whitespace-pre-wrap"
                        >
                            Catatan: {{ doc.reviewNotes }}
                        </p>
                        <img
                            v-if="
                                doc.previewUrl && doc.mime.startsWith('image/')
                            "
                            :src="doc.previewUrl"
                            :alt="`Pratinjau ${doc.requirement}`"
                            class="mt-3 max-h-80 max-w-full border-2 border-brand-ink object-contain"
                        />
                        <video
                            v-else-if="
                                doc.previewUrl && doc.mime.startsWith('video/')
                            "
                            :src="doc.previewUrl"
                            controls
                            preload="metadata"
                            class="mt-3 max-h-80 max-w-full border-2 border-brand-ink"
                        >
                            Peramban tidak mendukung pemutar video.
                        </video>
                        <a
                            v-if="
                                doc.previewUrl && doc.mime === 'application/pdf'
                            "
                            :href="doc.previewUrl"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="mt-2 inline-flex min-h-10 items-center font-bold underline"
                            >Buka pratinjau PDF</a
                        >
                    </div>
                    <div class="flex flex-wrap gap-2">
                        <a
                            v-if="doc.downloadUrl"
                            :href="doc.downloadUrl"
                            class="min-h-11 border-2 border-brand-ink px-3 py-2 font-bold"
                            >Unduh privat</a
                        >
                        <button
                            v-if="
                                doc.securityStatus === 'clean' &&
                                doc.uploadStatus === 'uploaded'
                            "
                            type="button"
                            class="min-h-11 border-2 border-brand-ink px-3 py-2 font-bold"
                            @click="openDocumentReview(doc.id, 'accepted')"
                        >
                            Tandai sesuai
                        </button>
                        <button
                            v-if="
                                doc.securityStatus === 'clean' &&
                                doc.uploadStatus === 'uploaded'
                            "
                            type="button"
                            class="min-h-11 border-2 border-brand-ink px-3 py-2 font-bold"
                            @click="openDocumentReview(doc.id, 'rejected')"
                        >
                            Minta perbaikan
                        </button>
                    </div>
                </li>
            </ul>
        </section>
        <section
            v-if="reviewActionsAvailable"
            class="border-2 border-brand-ink bg-white p-5"
            aria-labelledby="decision-heading"
        >
            <h2 id="decision-heading" class="font-display text-xl">
                Keputusan administrasi
            </h2>
            <p class="mt-2 text-sm">
                Periksa data tim, guru pendamping, dan hasil tinjauan dokumen
                sebelum mengambil keputusan. Nomor pendaftaran bukan bukti
                persetujuan.
            </p>
            <p
                v-if="$page.props.errors.registration"
                class="mt-3 text-sm font-semibold text-red-800"
                role="alert"
            >
                {{ $page.props.errors.registration }}
            </p>
            <div class="mt-4 flex flex-wrap gap-3">
                <button
                    type="button"
                    class="min-h-11 border-2 border-brand-ink bg-[#e8f4e9] px-4 font-bold"
                    @click="approvalOpen = true"
                >
                    Setujui pendaftaran
                </button>
                <button
                    v-if="revisionActionAvailable"
                    type="button"
                    class="min-h-11 border-2 border-brand-ink bg-brand-lavender px-4 font-bold"
                    @click="revisionOpen = true"
                >
                    Minta revisi
                </button>
                <button
                    type="button"
                    class="min-h-11 border-2 border-brand-ink bg-[#fff0ed] px-4 font-bold"
                    @click="rejectionOpen = true"
                >
                    Tolak pendaftaran
                </button>
            </div>
        </section>
        <p v-else class="border-2 border-brand-ink bg-brand-lavender p-4">
            Tindakan tinjauan saat ini ditahan: {{ reviewBlockReason }}
        </p>
        <ConfirmActionDialog
            v-model:open="approvalOpen"
            title="Setujui pendaftaran?"
            description="Pastikan data dan dokumen telah diperiksa. Persetujuan akan mengubah status pendaftaran dan memberi tahu peserta."
            confirm-label="Ya, setujui"
            :processing="approval.processing"
            @confirm="approve"
        >
            <FormValidationSummary :errors="approval.errors" />
        </ConfirmActionDialog>
        <ConfirmActionDialog
            v-model:open="revisionOpen"
            title="Minta revisi pendaftaran?"
            description="Instruksi akan ditampilkan kepada peserta. Revisi hanya tersedia sesuai batas waktu yang disetujui."
            confirm-label="Kirim instruksi"
            :processing="revision.processing"
            :confirm-disabled="revision.instructions.trim().length < 10"
            @confirm="requestRevision"
        >
            <FormValidationSummary :errors="revision.errors" />
            <label class="grid gap-1 text-sm font-semibold"
                >Instruksi untuk peserta<textarea
                    v-model="revision.instructions"
                    class="min-h-28 border-2 border-brand-ink bg-white p-2"
                    minlength="10"
                    maxlength="3000"
                />
            </label>
            <p
                v-if="revision.errors.instructions"
                class="text-sm text-red-800"
                role="alert"
            >
                {{ revision.errors.instructions }}
            </p>
        </ConfirmActionDialog>
        <ConfirmActionDialog
            v-model:open="rejectionOpen"
            title="Tolak pendaftaran?"
            description="Alasan penolakan dicatat untuk penanganan administrasi. Keputusan akan mengubah status pendaftaran."
            confirm-label="Ya, tolak"
            :processing="rejection.processing"
            :confirm-disabled="rejection.reason.trim().length < 10"
            destructive
            @confirm="reject"
        >
            <FormValidationSummary :errors="rejection.errors" />
            <label class="grid gap-1 text-sm font-semibold"
                >Alasan (catatan internal)<textarea
                    v-model="rejection.reason"
                    class="min-h-28 border-2 border-brand-ink bg-white p-2"
                    minlength="10"
                    maxlength="3000"
                />
            </label>
            <p
                v-if="rejection.errors.reason"
                class="text-sm text-red-800"
                role="alert"
            >
                {{ rejection.errors.reason }}
            </p>
        </ConfirmActionDialog>
        <ConfirmActionDialog
            :open="documentReviewId !== null"
            :title="
                documentReview.status === 'accepted'
                    ? 'Tandai dokumen sesuai?'
                    : 'Minta perbaikan dokumen?'
            "
            description="Keputusan ini dicatat dalam riwayat tinjauan. Pemeriksaan keamanan berkas harus sudah selesai."
            confirm-label="Simpan tinjauan"
            :processing="documentReview.processing"
            @update:open="setDocumentReviewOpen"
            @confirm="reviewDocument"
        >
            <FormValidationSummary :errors="documentReview.errors" />
            <label class="grid gap-1 text-sm font-semibold"
                >Catatan tinjauan (opsional)<textarea
                    v-model="documentReview.notes"
                    class="min-h-24 border-2 border-brand-ink bg-white p-2"
                    maxlength="2000"
                />
            </label>
            <p
                v-if="
                    documentReview.errors.notes || documentReview.errors.status
                "
                class="text-sm text-red-800"
                role="alert"
            >
                {{
                    documentReview.errors.notes || documentReview.errors.status
                }}
            </p>
        </ConfirmActionDialog>
    </section>
</template>
