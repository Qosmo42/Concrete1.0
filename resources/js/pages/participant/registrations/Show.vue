<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';
import RegistrationStatusBadge from '@/components/participant/RegistrationStatusBadge.vue';
import RegistrationProgress from '@/components/participant/RegistrationProgress.vue';
import RevisionNotice from '@/components/participant/RevisionNotice.vue';

defineOptions({ layout: ParticipantLayout });

const props = defineProps<{
    registration: {
        id: number;
        code: string;
        teamName: string | null;
        contactEmail: string | null;
        contactPhone: string | null;
        status: string;
        submittedAt: string | null;
        updatedAt: string | null;
        schoolName: string | null;
        province: string | null;
        regencyCity: string | null;
        statusHistory: {
            status: string;
            at: string | null;
            note: string | null;
        }[];
        eventYear: number;
        actionBlockedReason: string | null;
        reviewNotes: string | null;
        members: {
            id: number;
            fullName: string;
            schoolName: string | null;
            schoolLevel: string | null;
            role: string;
        }[];
        documents: {
            id: number;
            requirementId: number;
            filename: string;
            requirementName: string;
            memberId: number | null;
            fileSize: number;
            uploadedAt: string | null;
            securityStatus: string;
            uploadStatus: string;
            reviewStatus: string;
        }[];
        competition: {
            name: string;
            registrationType: string | null;
            minimumMembers: number | null;
            maximumMembers: number | null;
        };
    };
    requirements: {
        id: number;
        name: string;
        scope: string;
        required: boolean;
        groupKey: string | null;
        groupOption: string | null;
        groupPart: string | null;
    }[];
    editable: boolean;
    availability: { available: boolean; status: string; reason: string | null };
}>();

const requirementStatus = (requirementId: number, scope: string) => {
    const requirement = props.requirements.find(
        (item) => item.id === requirementId,
    );
    const required = requirement?.required ?? false;
    const counts = (id: number, targetScope: string) => {
        const members = props.registration.members.filter((member) =>
            targetScope === 'advisor'
                ? member.role === 'advisor'
                : targetScope === 'substitute'
                  ? member.role === 'substitute'
                  : targetScope === 'participant' || targetScope === 'member'
                    ? ['leader', 'member'].includes(member.role)
                    : false,
        );
        const expected = targetScope === 'registration' ? 1 : members.length;
        const memberIds = members.map((member) => member.id);
        const uploaded = props.registration.documents.filter(
            (item) =>
                item.requirementId === id &&
                (targetScope === 'registration'
                    ? item.memberId === null
                    : item.memberId !== null &&
                      memberIds.includes(item.memberId)) &&
                item.securityStatus === 'clean' &&
                item.uploadStatus === 'uploaded',
        ).length;
        return { expected, uploaded };
    };
    if (requirement?.groupKey) {
        const group = props.requirements.filter(
            (item) => item.groupKey === requirement.groupKey && item.required,
        );
        const options = new Map<string, typeof group>();
        for (const item of group) {
            const option = item.groupOption ?? '';
            options.set(option, [...(options.get(option) ?? []), item]);
        }
        const complete = [...options.values()].some((option) =>
            option.every((item) => {
                const count = counts(item.id, item.scope);
                return count.expected > 0 && count.uploaded >= count.expected;
            }),
        );
        return {
            required: true,
            uploaded: complete ? 1 : 0,
            expected: 1,
            complete,
            group: true,
        };
    }
    const { expected, uploaded } = counts(requirementId, scope);
    return {
        required,
        uploaded,
        expected,
        complete: expected > 0 && uploaded >= expected,
        group: false,
    };
};

const fileSizeLabel = (bytes: number) =>
    `${Math.max(1, Math.round(bytes / 1024))} KB`;
const dateLabel = (value: string | null) =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : 'Waktu tidak tersedia';
const statusLabel = (status: string) =>
    ({
        draft: 'Belum selesai',
        submitted: 'Sedang diperiksa',
        revision_required: 'Perlu dilengkapi',
        approved: 'Pendaftaran diterima',
        rejected: 'Pendaftaran belum diterima',
        withdrawn: 'Pendaftaran dibatalkan',
    })[status] ?? 'Status diperbarui';
</script>

<template>
    <Head title="Detail Pendaftaran" />
    <section class="mx-auto max-w-5xl space-y-6">
        <header class="flex flex-wrap items-end justify-between gap-4">
            <div>
                <p
                    class="text-sm font-bold tracking-wide text-brand-purple uppercase"
                >
                    PENDAFTARAN · EDISI {{ registration.eventYear }}
                </p>
                <h1 class="mt-2 font-display text-3xl text-brand-deep-purple">
                    {{ registration.competition.name }}
                </h1>
                <p class="mt-2 text-sm break-all">
                    Nomor pendaftaran: <strong>{{ registration.code }}</strong>
                </p>
            </div>
            <RegistrationStatusBadge :status="registration.status" />
        </header>

        <RevisionNotice
            v-if="registration.status === 'revision_required'"
            :notes="registration.reviewNotes"
        />
        <Link
            v-if="editable"
            :href="`/registrations/${registration.id}/edit`"
            class="public-button public-button--gold inline-flex"
            >{{
                registration.status === 'revision_required'
                    ? 'Perbaiki pendaftaran'
                    : 'Lanjutkan draf'
            }}</Link
        >

        <div
            v-if="registration.actionBlockedReason"
            class="border-2 border-brand-ink bg-brand-gold/30 p-4 text-sm"
            role="status"
        >
            <h2 class="font-bold">Perubahan pendaftaran belum tersedia</h2>
            <p class="mt-1">{{ registration.actionBlockedReason }}</p>
        </div>

        <RegistrationProgress
            :status="registration.status"
            :submitted-at="registration.submittedAt"
        />
        <section
            v-if="registration.statusHistory.length"
            class="border-2 border-brand-ink bg-white p-5"
        >
            <h2 class="font-display text-xl text-brand-deep-purple">
                Riwayat status
            </h2>
            <ol class="mt-3 space-y-3">
                <li
                    v-for="(entry, index) in registration.statusHistory"
                    :key="`${entry.status}-${index}`"
                    class="border-l-4 border-brand-purple pl-3"
                >
                    <p class="font-semibold">{{ statusLabel(entry.status) }}</p>
                    <time v-if="entry.at" class="text-sm text-slate-600">{{
                        dateLabel(entry.at)
                    }}</time>
                    <p
                        v-if="entry.note"
                        class="mt-1 text-sm whitespace-pre-wrap"
                    >
                        {{ entry.note }}
                    </p>
                </li>
            </ol>
        </section>

        <section class="border-2 border-brand-ink bg-white p-5 sm:p-6">
            <h2 class="font-display text-xl text-brand-deep-purple">
                Informasi pendaftaran
            </h2>
            <dl class="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                    <dt class="text-sm font-bold">Nama tim</dt>
                    <dd>
                        {{ registration.teamName || 'Pendaftaran individu' }}
                    </dd>
                </div>
                <div>
                    <dt class="text-sm font-bold">Email kontak</dt>
                    <dd class="break-all">
                        {{ registration.contactEmail || 'Belum diisi' }}
                    </dd>
                </div>
                <div v-if="registration.contactPhone">
                    <dt class="text-sm font-bold">WhatsApp kontak</dt>
                    <dd>{{ registration.contactPhone }}</dd>
                </div>
                <div>
                    <dt class="text-sm font-bold">Sekolah</dt>
                    <dd>{{ registration.schoolName || 'Belum diisi' }}</dd>
                </div>
                <div>
                    <dt class="text-sm font-bold">
                        Provinsi dan kabupaten/kota
                    </dt>
                    <dd>
                        {{
                            [registration.regencyCity, registration.province]
                                .filter(Boolean)
                                .join(', ') || 'Belum diisi'
                        }}
                    </dd>
                </div>
                <div>
                    <dt class="text-sm font-bold">Format kompetisi</dt>
                    <dd>
                        {{
                            registration.competition.registrationType === 'team'
                                ? 'Tim'
                                : registration.competition.registrationType ===
                                    'individual'
                                  ? 'Individu'
                                  : 'Belum dikonfigurasi'
                        }}
                    </dd>
                </div>
                <div
                    v-if="
                        registration.competition.registrationType === 'team' &&
                        (registration.competition.minimumMembers ||
                            registration.competition.maximumMembers)
                    "
                >
                    <dt class="text-sm font-bold">
                        Jumlah anggota yang dikonfigurasi
                    </dt>
                    <dd>
                        {{ registration.competition.minimumMembers ?? '—' }}–{{
                            registration.competition.maximumMembers ?? '—'
                        }}
                    </dd>
                </div>
            </dl>
        </section>

        <section class="border-2 border-brand-ink bg-white p-5 sm:p-6">
            <div class="flex flex-wrap items-baseline justify-between gap-3">
                <h2 class="font-display text-xl text-brand-deep-purple">
                    Peserta
                </h2>
                <p class="text-sm">
                    {{
                        registration.members.filter(
                            (member) => member.role !== 'advisor',
                        ).length
                    }}
                    peserta tercatat ·
                    {{
                        registration.members.filter(
                            (member) => member.role === 'advisor',
                        ).length
                    }}
                    pembimbing
                </p>
            </div>
            <ul
                v-if="registration.members.length"
                class="mt-3 divide-y-2 divide-brand-ink/10"
            >
                <li
                    v-for="member in registration.members"
                    :key="member.id"
                    class="flex flex-wrap justify-between gap-2 py-3"
                >
                    <div>
                        <strong>{{ member.fullName }}</strong>
                        <p class="mt-1 text-sm">
                            {{ member.schoolName || 'Sekolah belum diisi'
                            }}<span v-if="member.schoolLevel">
                                · {{ member.schoolLevel.toUpperCase() }}</span
                            >
                        </p>
                    </div>
                    <span class="text-sm font-semibold">{{
                        member.role === 'leader'
                            ? 'Ketua'
                            : member.role === 'advisor'
                              ? 'Guru pembimbing'
                              : member.role === 'substitute'
                                ? 'Pemain cadangan'
                                : 'Anggota'
                    }}</span>
                </li>
            </ul>
            <p v-else class="mt-3 text-sm">Belum ada data peserta.</p>
        </section>

        <section class="border-2 border-brand-ink bg-white p-5 sm:p-6">
            <h2 class="font-display text-xl text-brand-deep-purple">
                Dokumen persyaratan
            </h2>
            <ul v-if="requirements.length" class="mt-4 space-y-3">
                <li
                    v-for="requirement in requirements"
                    :key="requirement.id"
                    class="flex flex-wrap items-center justify-between gap-3 border-b border-brand-ink/15 pb-3"
                >
                    <div>
                        <p class="font-semibold">
                            {{ requirement.name
                            }}<span v-if="requirement.required">{{
                                requirement.groupKey
                                    ? ' · Wajib (opsi alternatif)'
                                    : ' · Wajib'
                            }}</span>
                        </p>
                        <p class="text-sm">
                            {{
                                requirement.scope === 'registration'
                                    ? 'Untuk pendaftaran'
                                    : requirement.scope === 'advisor'
                                      ? 'Untuk guru pembimbing'
                                      : requirement.scope === 'substitute'
                                        ? 'Untuk pemain cadangan'
                                        : 'Untuk ketua dan peserta utama'
                            }}
                        </p>
                    </div>
                    <span
                        v-if="requirement.groupKey"
                        class="text-sm font-bold"
                        :class="
                            requirementStatus(requirement.id, requirement.scope)
                                .complete
                                ? 'text-[#175C2A]'
                                : 'text-[#8B1C1C]'
                        "
                        role="status"
                    >
                        {{
                            requirementStatus(requirement.id, requirement.scope)
                                .complete
                                ? 'Opsi alternatif lengkap'
                                : 'Lengkapi salah satu opsi grup'
                        }}
                    </span>
                    <span
                        v-else
                        class="text-sm font-bold"
                        :class="
                            requirementStatus(requirement.id, requirement.scope)
                                .complete
                                ? 'text-[#175C2A]'
                                : requirement.required
                                  ? 'text-[#8B1C1C]'
                                  : 'text-brand-ink'
                        "
                    >
                        {{
                            requirementStatus(requirement.id, requirement.scope)
                                .uploaded
                        }}{{
                            requirement.scope !== 'registration'
                                ? `/${requirementStatus(requirement.id, requirement.scope).expected}`
                                : ''
                        }}
                        berkas{{
                            requirement.required &&
                            !requirementStatus(
                                requirement.id,
                                requirement.scope,
                            ).complete
                                ? ' · Belum lengkap'
                                : ''
                        }}
                    </span>
                </li>
            </ul>
            <p v-else class="mt-3 text-sm">
                Belum ada persyaratan dokumen yang diumumkan.
            </p>
            <ul v-if="registration.documents.length" class="mt-5 space-y-2">
                <li
                    v-for="document in registration.documents"
                    :key="document.id"
                    class="flex flex-wrap items-center justify-between gap-3 border-2 border-brand-ink/15 p-3"
                >
                    <div>
                        <p class="font-semibold">
                            {{ document.requirementName }}
                        </p>
                        <p class="text-sm break-all">
                            {{ document.filename }} ·
                            {{ fileSizeLabel(document.fileSize) }}
                        </p>
                        <p class="mt-1 text-xs">
                            Diunggah {{ dateLabel(document.uploadedAt) }}
                        </p>
                    </div>
                    <a
                        v-if="
                            document.securityStatus === 'clean' &&
                            document.uploadStatus === 'uploaded'
                        "
                        :href="`/registrations/${registration.id}/documents/${document.id}`"
                        class="inline-flex min-h-10 items-center font-bold underline underline-offset-4"
                        >Unduh berkas privat</a
                    >
                    <span
                        v-else
                        class="text-sm font-semibold text-amber-900"
                        role="status"
                    >
                        Menunggu pemeriksaan keamanan; akses berkas sementara
                        dikunci.
                    </span>
                </li>
            </ul>
            <p v-else class="mt-4 text-sm">Belum ada dokumen yang diunggah.</p>
        </section>

        <div class="flex flex-wrap gap-3">
            <Link
                href="/registrations"
                class="public-button public-button--secondary"
                >Semua pendaftaran</Link
            >
        </div>
    </section>
</template>
