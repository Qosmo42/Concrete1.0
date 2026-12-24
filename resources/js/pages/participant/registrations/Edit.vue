<script setup lang="ts">
import { Head, Link, router, useForm } from '@inertiajs/vue3';
import { useBrowserLocation } from '@vueuse/core';
import { computed, ref } from 'vue';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';
import ConfirmActionDialog from '@/components/ConfirmActionDialog.vue';
import RegistrationDocumentUpload from '@/components/participant/RegistrationDocumentUpload.vue';
import RegistrationMemberRow from '@/components/participant/RegistrationMemberRow.vue';
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard';

defineOptions({ layout: ParticipantLayout });

type Member = {
    id: number;
    fullName: string;
    schoolName: string | null;
    schoolLevel: string | null;
    nisn: string | null;
    nip: string | null;
    gameId: string | null;
    gameServerId: string | null;
    instrumentRoles: string[];
    role: string;
};
type Document = {
    id: number;
    requirementId: number;
    requirementName: string;
    memberId: number | null;
    filename: string;
    mimeType: string;
    fileSize: number;
    securityStatus: string;
    uploadStatus: string;
};
type Requirement = {
    id: number;
    name: string;
    description: string | null;
    scope: string;
    required: boolean;
    maximumFileSizeKb: number | null;
    allowedMimeTypes: string[];
    groupKey: string | null;
    groupOption: string | null;
    groupPart: string | null;
};

const props = defineProps<{
    registration: {
        id: number;
        code: string;
        teamName: string | null;
        contactEmail: string | null;
        contactPhone: string | null;
        schoolName: string | null;
        province: string | null;
        regencyCity: string | null;
        status: string;
        registrationClosesAt: string | null;
        revisionDeadlineAt: string | null;
        reviewNotes: string | null;
        members: Member[];
        documents: Document[];
        competition: {
            name: string;
            slug: string;
            registrationType: string | null;
            minimumMembers: number | null;
            maximumMembers: number | null;
            substituteLimit: number | null;
            gameIdRequired: boolean;
            serverZoneIdRequired: boolean | null;
            instrumentRolesRequired: boolean;
        };
    };
    availability: { available: boolean; status: string; reason: string | null };
    requirements: Requirement[];
}>();

const form = useForm({
    teamName: props.registration.teamName ?? '',
    contactPhone: props.registration.contactPhone ?? '',
    schoolName: props.registration.schoolName ?? '',
    province: props.registration.province ?? '',
    regencyCity: props.registration.regencyCity ?? '',
    leader: {
        fullName:
            props.registration.members.find(
                (member) => member.role === 'leader',
            )?.fullName ?? '',
        nisn:
            props.registration.members.find(
                (member) => member.role === 'leader',
            )?.nisn ?? '',
        schoolName:
            props.registration.members.find(
                (member) => member.role === 'leader',
            )?.schoolName ?? '',
        schoolLevel:
            props.registration.members.find(
                (member) => member.role === 'leader',
            )?.schoolLevel ?? '',
        gameId:
            props.registration.members.find(
                (member) => member.role === 'leader',
            )?.gameId ?? '',
        gameServerId:
            props.registration.members.find(
                (member) => member.role === 'leader',
            )?.gameServerId ?? '',
        instrumentRoles:
            props.registration.members.find(
                (member) => member.role === 'leader',
            )?.instrumentRoles ?? [],
    },
});
const newMember = useForm({
    memberRole: 'member',
    fullName: '',
    nisn: '',
    nip: '',
    schoolName: '',
    schoolLevel: '',
    gameId: '',
    gameServerId: '',
    instrumentRoles: [] as string[],
});
const dirtyMemberIds = ref<number[]>([]);
const hasUnsavedChanges = computed(
    () => form.isDirty || newMember.isDirty || dirtyMemberIds.value.length > 0,
);
const savedMemberCount = computed(
    () =>
        props.registration.members.filter((member) => member.role !== 'advisor')
            .length,
);
const mainCount = computed(
    () =>
        props.registration.members.filter(
            (member) => member.role === 'leader' || member.role === 'member',
        ).length,
);
const substituteCount = computed(
    () =>
        props.registration.members.filter(
            (member) => member.role === 'substitute',
        ).length,
);
const isClash = computed(
    () => props.registration.competition.slug === 'plai-clash',
);
const rosterComplete = computed(
    () =>
        mainCount.value >=
            (props.registration.competition.minimumMembers ?? 0) &&
        mainCount.value <=
            (props.registration.competition.maximumMembers ??
                Number.MAX_SAFE_INTEGER) &&
        substituteCount.value <=
            (props.registration.competition.substituteLimit ?? 0),
);
const cleanDocumentCount = computed(
    () =>
        props.registration.documents.filter(
            (document) =>
                document.securityStatus === 'clean' &&
                document.uploadStatus === 'uploaded',
        ).length,
);
const pendingDocument = ref<Document | null>(null);
const removingDocument = ref(false);
useUnsavedChangesGuard(hasUnsavedChanges);
function onMemberDirtyChange(id: number, dirty: boolean): void {
    dirtyMemberIds.value = dirty
        ? [...new Set([...dirtyMemberIds.value, id])]
        : dirtyMemberIds.value.filter((memberId) => memberId !== id);
}

const saveIdentity = () =>
    form.patch(`/registrations/${props.registration.id}`, {
        preserveScroll: true,
        onSuccess: () => form.defaults(),
    });
const location = useBrowserLocation();
const steps = [
    { hash: '#identity', label: '1. Identitas' },
    { hash: '#members', label: '2. Peserta' },
    { hash: '#documents', label: '3. Dokumen' },
];
const addMember = () =>
    newMember.post(`/registrations/${props.registration.id}/members`, {
        preserveScroll: true,
        onSuccess: () => newMember.reset(),
    });
const documentFor = (requirement: Requirement, memberId: number | null) =>
    props.registration.documents.find(
        (item) =>
            item.requirementId === requirement.id &&
            item.memberId === memberId &&
            item.uploadStatus === 'uploaded',
    ) ?? null;
const removeDocument = () => {
    if (!pendingDocument.value) return;
    removingDocument.value = true;
    router.delete(
        `/registrations/${props.registration.id}/documents/${pendingDocument.value.id}`,
        {
            preserveScroll: true,
            onSuccess: () => {
                pendingDocument.value = null;
            },
            onFinish: () => {
                removingDocument.value = false;
            },
        },
    );
};
function setDocumentDialogOpen(open: boolean): void {
    if (!open) pendingDocument.value = null;
}
</script>

<template>
    <Head
        :title="`${registration.status === 'revision_required' ? 'Perlu revisi' : 'Draf'} ${registration.competition.name}`"
    />
    <section class="mx-auto max-w-5xl space-y-6">
        <header class="flex flex-wrap items-end justify-between gap-4">
            <div>
                <p class="text-sm font-bold text-brand-purple uppercase">
                    {{
                        registration.status === 'revision_required'
                            ? 'PERLU REVISI'
                            : 'DRAF'
                    }}
                    {{ registration.code }}
                </p>
                <h1 class="mt-2 font-display text-3xl text-brand-deep-purple">
                    {{
                        registration.status === 'revision_required'
                            ? 'Perbaiki pendaftaran'
                            : 'Lengkapi pendaftaran'
                    }}
                </h1>
                <p class="mt-2">{{ registration.competition.name }}</p>
            </div>
            <Link
                :href="`/registrations/${registration.id}`"
                class="font-bold underline"
                >Lihat detail</Link
            >
        </header>

        <nav
            aria-label="Tahapan pendaftaran"
            class="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
            <a
                v-for="step in steps"
                :key="step.hash"
                :href="step.hash"
                :aria-current="
                    (location.hash || '#identity') === step.hash
                        ? 'location'
                        : undefined
                "
                class="registration-step"
                >{{ step.label }}</a
            >
            <Link
                :href="`/registrations/${registration.id}/review`"
                class="registration-step"
                >4. Periksa kembali</Link
            >
        </nav>
        <div class="flex flex-wrap gap-x-5 gap-y-1 text-sm" role="status">
            <span>{{ savedMemberCount }} peserta tercatat</span>
            <span
                >Pemain utama {{ mainCount }}/{{
                    registration.competition.maximumMembers ?? '—'
                }}</span
            >
            <span v-if="registration.competition.substituteLimit"
                >Cadangan {{ substituteCount }}/{{
                    registration.competition.substituteLimit
                }}</span
            >
            <span>{{
                rosterComplete
                    ? 'Jumlah roster sesuai'
                    : 'Jumlah roster belum sesuai'
            }}</span>
            <span
                >{{ cleanDocumentCount }} berkas lolos pemeriksaan
                keamanan</span
            >
            <span v-if="hasUnsavedChanges" class="font-bold text-amber-900"
                >Ada perubahan yang belum disimpan.</span
            >
        </div>
        <p class="text-sm">
            Pendaftaran dan revisi ditutup 10 Januari 2027 pukul 00.00 WIB.
            Batas ini tidak termasuk pukul 00.00.
        </p>
        <p class="text-sm">
            Setelah dikirim, data anggota hanya dapat diubah jika panitia
            meminta revisi sebelum batas tersebut. Satu NISN tidak dapat
            digunakan pada lebih dari satu tim atau lomba dalam edisi ini.
        </p>
        <p
            v-if="
                registration.status === 'revision_required' &&
                registration.reviewNotes
            "
            class="border-2 border-brand-ink bg-brand-lavender p-3 text-sm"
            role="status"
        >
            Arahan revisi admin: {{ registration.reviewNotes }}
        </p>
        <p v-if="isClash" class="text-sm">
            PLAI CLASH memerlukan 5 pemain inti, termasuk ketua, dan boleh
            menambah 1 pemain cadangan. Isi User ID dan Zone ID Mobile Legends
            untuk setiap pemain, misalnya 123456789 dan 1234. Jangan masukkan
            kata sandi akun game.
        </p>

        <div
            v-if="!availability.available"
            class="border-2 border-brand-ink bg-brand-gold/50 p-4"
            role="status"
        >
            <h2 class="font-bold">Pendaftaran belum dapat dikirim</h2>
            <p class="mt-1">
                {{
                    availability.reason ||
                    'Informasi pendaftaran belum lengkap.'
                }}
            </p>
        </div>

        <section id="identity" class="registration-panel">
            <h2 class="font-display text-xl text-brand-deep-purple">
                Identitas peserta
            </h2>
            <p class="mt-1 text-sm">
                Email kontak mengikuti email akunmu yang sudah dikonfirmasi.
            </p>
            <form
                class="mt-5 grid gap-4 sm:grid-cols-2"
                @submit.prevent="saveIdentity"
            >
                <label class="grid gap-1 text-sm font-semibold"
                    >Nama lengkap ketua/peserta
                    <input
                        v-model="form.leader.fullName"
                        :disabled="!availability.available || form.processing"
                        required
                        maxlength="160"
                        class="registration-input"
                    />
                </label>
                <label
                    v-if="registration.competition.gameIdRequired"
                    class="grid gap-1 text-sm font-semibold"
                    >User ID Mobile Legends ketua<input
                        v-model="form.leader.gameId"
                        :disabled="!availability.available || form.processing"
                        required
                        inputmode="numeric"
                        maxlength="100"
                        class="registration-input"
                /></label>
                <label
                    v-if="
                        registration.competition.serverZoneIdRequired === true
                    "
                    class="grid gap-1 text-sm font-semibold"
                    >Zone ID Mobile Legends ketua<input
                        v-model="form.leader.gameServerId"
                        :disabled="!availability.available || form.processing"
                        required
                        inputmode="numeric"
                        maxlength="100"
                        class="registration-input"
                /></label>
                <label
                    v-if="registration.competition.instrumentRolesRequired"
                    class="grid gap-1 text-sm font-semibold"
                    >Instrumen/peran ketua<input
                        :value="form.leader.instrumentRoles.join(', ')"
                        :disabled="!availability.available || form.processing"
                        required
                        class="registration-input"
                        @input="
                            form.leader.instrumentRoles = (
                                $event.target as HTMLInputElement
                            ).value
                                .split(',')
                                .map((item) => item.trim())
                                .filter(Boolean)
                        "
                /></label>
                <label class="grid gap-1 text-sm font-semibold"
                    >NISN ketua
                    <input
                        v-model="form.leader.nisn"
                        :disabled="!availability.available || form.processing"
                        required
                        maxlength="64"
                        class="registration-input"
                    />
                </label>
                <label class="grid gap-1 text-sm font-semibold"
                    >Nama sekolah
                    <input
                        v-model="form.leader.schoolName"
                        :disabled="!availability.available || form.processing"
                        required
                        maxlength="255"
                        class="registration-input"
                    />
                </label>
                <label class="grid gap-1 text-sm font-semibold"
                    >Jenjang sekolah
                    <select
                        v-model="form.leader.schoolLevel"
                        :disabled="!availability.available || form.processing"
                        required
                        class="registration-input"
                    >
                        <option value="">Pilih jenjang</option>
                        <option value="sma">SMA</option>
                        <option value="smk">SMK</option>
                        <option value="ma">MA</option>
                        <option value="sederajat">Sederajat</option>
                    </select>
                </label>
                <label class="grid gap-1 text-sm font-semibold"
                    >Provinsi<input
                        v-model="form.province"
                        :disabled="!availability.available || form.processing"
                        required
                        maxlength="120"
                        class="registration-input"
                /></label>
                <label class="grid gap-1 text-sm font-semibold"
                    >Kabupaten/kota<input
                        v-model="form.regencyCity"
                        :disabled="!availability.available || form.processing"
                        required
                        maxlength="120"
                        class="registration-input"
                /></label>
                <label class="grid gap-1 text-sm font-semibold"
                    >Nama sekolah tim<input
                        v-model="form.schoolName"
                        :disabled="!availability.available || form.processing"
                        required
                        maxlength="255"
                        class="registration-input"
                /></label>
                <label
                    v-if="registration.competition.registrationType === 'team'"
                    class="grid gap-1 text-sm font-semibold"
                    >Nama tim
                    <input
                        v-model="form.teamName"
                        :disabled="!availability.available || form.processing"
                        maxlength="160"
                        required
                        class="registration-input"
                    />
                </label>
                <label class="grid gap-1 text-sm font-semibold"
                    >Nomor WhatsApp kontak
                    <input
                        v-model="form.contactPhone"
                        :disabled="!availability.available || form.processing"
                        maxlength="32"
                        inputmode="tel"
                        required
                        class="registration-input"
                    />
                </label>
                <p
                    v-if="
                        form.errors.leader ||
                        form.errors.teamName ||
                        form.errors.contactPhone
                    "
                    class="text-sm font-semibold text-red-800 sm:col-span-2"
                    role="alert"
                >
                    {{
                        form.errors.leader ||
                        form.errors.teamName ||
                        form.errors.contactPhone
                    }}
                </p>
                <button
                    class="public-button public-button--gold justify-self-start"
                    type="submit"
                    :disabled="form.processing || !availability.available"
                >
                    {{ form.processing ? 'Menyimpan…' : 'Simpan identitas' }}
                </button>
                <p role="status" class="self-center text-sm font-semibold">
                    {{ form.recentlySuccessful ? 'Identitas tersimpan.' : '' }}
                </p>
            </form>
        </section>

        <section id="members" class="registration-panel">
            <h2 class="font-display text-xl text-brand-deep-purple">Peserta</h2>
            <p class="mt-1 text-sm">
                Ketua dihitung sebagai satu peserta. Ketentuan jumlah mengikuti
                konfigurasi resmi lomba.
            </p>
            <div class="mt-4 grid gap-3">
                <RegistrationMemberRow
                    v-for="member in registration.members"
                    :key="member.id"
                    :registration-id="registration.id"
                    :member="member"
                    :competition="registration.competition"
                    :disabled="!availability.available"
                    @dirty-change="onMemberDirtyChange"
                />
            </div>
            <form
                v-if="registration.competition.registrationType === 'team'"
                class="mt-5 grid gap-3 border-2 border-dashed border-brand-ink/50 p-4 sm:grid-cols-2"
                @submit.prevent="addMember"
            >
                <h3 class="font-bold sm:col-span-2">Tambah anggota</h3>
                <label class="grid gap-1 text-sm font-semibold"
                    >Peran<select
                        v-model="newMember.memberRole"
                        class="registration-input"
                    >
                        <option value="member">Peserta utama</option>
                        <option
                            v-if="registration.competition.substituteLimit"
                            value="substitute"
                        >
                            Pemain cadangan
                        </option>
                        <option value="advisor">Guru pembimbing</option>
                    </select></label
                >
                <label class="grid gap-1 text-sm font-semibold"
                    >Nama lengkap<input
                        v-model="newMember.fullName"
                        :disabled="
                            !availability.available || newMember.processing
                        "
                        required
                        maxlength="160"
                        class="registration-input"
                /></label>
                <label
                    v-if="newMember.memberRole !== 'advisor'"
                    class="grid gap-1 text-sm font-semibold"
                    >NISN<input
                        v-model="newMember.nisn"
                        required
                        maxlength="64"
                        class="registration-input"
                /></label>
                <label v-else class="grid gap-1 text-sm font-semibold"
                    >NIP guru<input
                        v-model="newMember.nip"
                        required
                        maxlength="64"
                        class="registration-input"
                /></label>
                <label
                    v-if="newMember.memberRole !== 'advisor'"
                    class="grid gap-1 text-sm font-semibold"
                    >Nama sekolah<input
                        v-model="newMember.schoolName"
                        :disabled="
                            !availability.available || newMember.processing
                        "
                        required
                        maxlength="255"
                        class="registration-input"
                /></label>
                <label
                    v-if="newMember.memberRole !== 'advisor'"
                    class="grid gap-1 text-sm font-semibold"
                    >Jenjang<select
                        v-model="newMember.schoolLevel"
                        :disabled="
                            !availability.available || newMember.processing
                        "
                        required
                        class="registration-input"
                    >
                        <option value="">Pilih jenjang</option>
                        <option value="sma">SMA</option>
                        <option value="smk">SMK</option>
                        <option value="ma">MA</option>
                        <option value="sederajat">Sederajat</option>
                    </select></label
                >
                <label
                    v-if="
                        registration.competition.gameIdRequired &&
                        newMember.memberRole !== 'advisor'
                    "
                    class="grid gap-1 text-sm font-semibold"
                    >User ID Mobile Legends<input
                        v-model="newMember.gameId"
                        required
                        inputmode="numeric"
                        class="registration-input"
                /></label>
                <label
                    v-if="
                        registration.competition.serverZoneIdRequired ===
                            true && newMember.memberRole !== 'advisor'
                    "
                    class="grid gap-1 text-sm font-semibold"
                    >Zone ID Mobile Legends<input
                        v-model="newMember.gameServerId"
                        required
                        inputmode="numeric"
                        class="registration-input"
                /></label>
                <label
                    v-if="
                        registration.competition.instrumentRolesRequired &&
                        newMember.memberRole !== 'advisor'
                    "
                    class="grid gap-1 text-sm font-semibold"
                    >Instrumen/peran<input
                        :value="newMember.instrumentRoles.join(', ')"
                        required
                        class="registration-input"
                        @input="
                            newMember.instrumentRoles = (
                                $event.target as HTMLInputElement
                            ).value
                                .split(',')
                                .map((item) => item.trim())
                                .filter(Boolean)
                        "
                /></label>
                <button
                    class="public-button public-button--secondary justify-self-start"
                    type="submit"
                    :disabled="newMember.processing || !availability.available"
                >
                    Tambah anggota
                </button>
                <p
                    v-if="
                        newMember.errors.fullName ||
                        Object.values(newMember.errors).length
                    "
                    class="text-sm text-red-800 sm:col-span-2"
                    role="alert"
                >
                    {{
                        newMember.errors.fullName ||
                        Object.values(newMember.errors)[0]
                    }}
                </p>
            </form>
            <p v-else class="mt-3 text-sm">
                Format ini tidak memerlukan daftar anggota tambahan.
            </p>
        </section>

        <section id="documents" class="registration-panel">
            <h2 class="font-display text-xl text-brand-deep-purple">
                Dokumen persyaratan
            </h2>
            <p class="mt-1 text-sm">
                Berkas disimpan secara privat dan hanya dapat diakses oleh
                pemilik pendaftaran.
            </p>
            <p
                v-if="
                    requirements.some(
                        (item) => item.name === 'Surat Delegasi Sekolah',
                    )
                "
                class="mt-4 border-l-4 border-brand-gold bg-brand-lavender/40 p-4 text-sm leading-6"
            >
                Siapkan satu PDF berisi surat delegasi dari setiap sekolah asal
                anggota tim. Pastikan nama peserta, lomba, guru pendamping,
                identitas sekolah, dan pengesahan pejabat sekolah terbaca.
                Gunakan format surat dari masing-masing sekolah; COLLECTIVA
                tidak menyediakan template. Perizinan orang tua atau wali
                dikoordinasikan oleh sekolah dan surat izinnya tidak perlu
                diunggah di sini.
            </p>
            <div v-if="requirements.length" class="mt-4 grid gap-4">
                <p
                    v-if="requirements.some((item) => item.groupKey)"
                    class="border-2 border-brand-ink bg-brand-lavender/40 p-3 text-sm"
                >
                    Beberapa lampiran merupakan pilihan alternatif. Untuk grup
                    dokumen gabungan, unggah salah satu opsi yang ditampilkan;
                    jangan mengunggah opsi gabungan dan terpisah sekaligus.
                    Struktur resmi masih menunggu konfirmasi penyelenggara.
                </p>
                <template
                    v-for="requirement in requirements"
                    :key="requirement.id"
                >
                    <RegistrationDocumentUpload
                        v-if="requirement.scope === 'registration'"
                        :registration-id="registration.id"
                        :requirement="requirement"
                        :disabled="!availability.available"
                        :members="
                            registration.members.map(({ id, fullName }) => ({
                                id,
                                fullName,
                            }))
                        "
                        :document="documentFor(requirement, null)"
                    />
                    <template
                        v-else
                        v-for="member in registration.members.filter((item) =>
                            requirement.scope === 'advisor'
                                ? item.role === 'advisor'
                                : requirement.scope === 'substitute'
                                  ? item.role === 'substitute'
                                  : requirement.scope === 'participant' ||
                                      requirement.scope === 'member'
                                    ? ['leader', 'member'].includes(item.role)
                                    : false,
                        )"
                        :key="`${requirement.id}-${member.id}`"
                    >
                        <RegistrationDocumentUpload
                            :registration-id="registration.id"
                            :requirement="requirement"
                            :disabled="!availability.available"
                            :members="[member]"
                            :document="documentFor(requirement, member.id)"
                        />
                    </template>
                </template>
            </div>
            <p
                v-else
                class="mt-3 border-2 border-dashed border-brand-ink/40 p-4"
            >
                Belum ada persyaratan dokumen yang dikonfigurasi.
            </p>
            <div v-if="registration.documents.length" class="mt-5 space-y-2">
                <h3 class="font-bold">Berkas tersimpan</h3>
                <div
                    v-for="document in registration.documents"
                    :key="document.id"
                    class="flex flex-wrap justify-between gap-3 border-b py-2 text-sm"
                >
                    <a
                        v-if="
                            document.securityStatus === 'clean' &&
                            document.uploadStatus === 'uploaded'
                        "
                        :href="`/registrations/${registration.id}/documents/${document.id}`"
                        class="font-semibold underline"
                        >{{ document.filename }}</a
                    >
                    <span v-else
                        >{{ document.filename }} · Menunggu pemeriksaan
                        keamanan</span
                    >
                    <button
                        type="button"
                        class="font-bold text-red-800 underline"
                        :disabled="!availability.available"
                        @click="pendingDocument = document"
                    >
                        Hapus
                    </button>
                </div>
            </div>
        </section>

        <div class="flex flex-wrap justify-between gap-4">
            <Link
                href="/registrations"
                class="public-button public-button--secondary"
                >Kembali ke daftar</Link
            >
            <Link
                v-if="availability.available"
                :href="`/registrations/${registration.id}/review`"
                class="public-button public-button--gold"
                >Tinjau pendaftaran</Link
            >
        </div>
        <ConfirmActionDialog
            :open="pendingDocument !== null"
            title="Hapus dokumen?"
            :description="`Berkas ${pendingDocument?.filename ?? ''} akan dihapus dari draf pendaftaran.`"
            confirm-label="Hapus dokumen"
            :processing="removingDocument"
            destructive
            @update:open="setDocumentDialogOpen"
            @confirm="removeDocument"
        />
    </section>
</template>
