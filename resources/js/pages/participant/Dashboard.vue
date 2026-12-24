<script setup lang="ts">
import { Head, Link, usePage } from '@inertiajs/vue3';
import { computed } from 'vue';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';
import RegistrationStatusBadge from '@/components/participant/RegistrationStatusBadge.vue';
import RevisionNotice from '@/components/participant/RevisionNotice.vue';

defineOptions({ layout: ParticipantLayout });

type RegistrationItem = {
    id: number;
    code: string;
    teamName: string | null;
    status: string;
    submittedAt: string | null;
    updatedAt: string | null;
    reviewNotes: string | null;
    canContinue: boolean;
    actionBlockedReason: string | null;
    competition: { name: string; slug: string };
    eventYear: number;
};

const props = defineProps<{
    summary: {
        total: number;
        byStatus: Record<string, number>;
        scope: 'all_editions';
    };
    recentRegistrations: RegistrationItem[];
    actionRequired: RegistrationItem[];
    upcomingSchedules: {
        id: number;
        title: string;
        description: string | null;
        startsAt: string | null;
        endsAt: string | null;
        location: string | null;
        dateOnly: boolean;
        competition: { name: string; slug: string } | null;
    }[];
    activeEvent: { name: string; year: number } | null;
    availableCompetitions: { name: string; slug: string }[];
    registrationActivationPending: boolean;
    hasCurrentRegistration: boolean;
}>();

const user = computed(() => usePage().props.auth.user);
const statusCards = computed(() => [
    {
        label: 'Semua pendaftaran',
        value: props.summary.total,
        color: 'bg-white',
    },
    {
        label: 'Belum selesai',
        value: props.summary.byStatus.draft ?? 0,
        color: 'bg-brand-lavender',
    },
    {
        label: 'Sedang diperiksa',
        value: props.summary.byStatus.submitted ?? 0,
        color: 'bg-brand-gold/70',
    },
    {
        label: 'Perlu dilengkapi',
        value: props.summary.byStatus.revision_required ?? 0,
        color: 'bg-brand-blue',
    },
]);

const dateLabel = (value: string | null, includeTime = false) => {
    if (!value) return 'Waktu belum diumumkan';
    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'long',
        ...(includeTime ? { timeStyle: 'short' as const } : {}),
        timeZone: 'Asia/Jakarta',
    }).format(new Date(value));
};
</script>

<template>
    <Head title="Dashboard Peserta" />

    <div class="space-y-8">
        <section
            v-if="actionRequired.length"
            aria-labelledby="next-action-heading"
            class="border-2 border-brand-deep-purple bg-white p-5 shadow-brutal sm:p-6"
        >
            <p class="text-sm font-bold text-brand-purple uppercase">
                Langkah berikutnya
            </p>
            <h2
                id="next-action-heading"
                class="mt-1 font-display text-xl text-brand-deep-purple"
            >
                {{
                    actionRequired[0].status === 'revision_required'
                        ? 'Perbaiki pendaftaranmu'
                        : 'Lanjutkan pendaftaranmu'
                }}
            </h2>
            <p class="mt-2 text-sm">
                {{ actionRequired[0].competition.name }} · Edisi
                {{ actionRequired[0].eventYear }}
            </p>
            <p
                v-if="actionRequired[0].actionBlockedReason"
                class="mt-3 text-sm"
                role="status"
            >
                {{ actionRequired[0].actionBlockedReason }}
            </p>
            <Link
                v-else-if="actionRequired[0].canContinue"
                :href="`/registrations/${actionRequired[0].id}/edit`"
                class="public-button public-button--gold mt-4 inline-flex"
            >
                {{
                    actionRequired[0].status === 'revision_required'
                        ? 'Perbaiki sekarang'
                        : 'Lanjutkan draf'
                }}
            </Link>
        </section>
        <section
            class="grid items-center gap-4 overflow-hidden border-l-4 border-brand-gold bg-brand-deep-purple p-6 text-white sm:p-8 lg:grid-cols-[minmax(0,1fr)_10rem] lg:p-10"
        >
            <div class="max-w-3xl min-w-0">
                <p
                    class="text-sm font-extrabold tracking-[0.16em] text-brand-gold uppercase"
                >
                    {{
                        activeEvent
                            ? `${activeEvent.name} · ${activeEvent.year}`
                            : 'PLAI COLLECTIVA'
                    }}
                </p>
                <h1
                    class="mt-3 font-display text-3xl leading-tight wrap-anywhere sm:text-4xl"
                >
                    Selamat datang, {{ user?.name }}!
                </h1>
                <p class="mt-3 max-w-2xl text-sm text-white/90 sm:text-base">
                    Senang kamu kembali. Lihat kabar terbaru dan siapkan dirimu
                    untuk tantangan COLLECTIVA.
                </p>
                <Link
                    href="/participant/competitions"
                    class="public-button public-button--gold mt-6 inline-flex"
                    >Jelajahi lomba</Link
                >
            </div>
            <img
                src="/images/collectiva/hero/suara.svg"
                alt=""
                width="620"
                height="500"
                class="hidden w-full lg:block"
            />
        </section>

        <section aria-labelledby="summary-heading">
            <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h2
                        id="summary-heading"
                        class="font-display text-2xl text-brand-deep-purple"
                    >
                        Pendaftaran kamu
                    </h2>
                    <p class="mt-1 text-sm text-brand-ink/75">
                        Ringkasan pendaftaranmu di seluruh edisi COLLECTIVA.
                    </p>
                </div>
                <Link
                    href="/registrations"
                    class="font-bold underline underline-offset-4"
                    >Lihat semua</Link
                >
            </div>
            <dl class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div
                    v-for="card in statusCards"
                    :key="card.label"
                    class="min-w-0 border-t-2 border-brand-purple/40 px-4 py-3"
                    :class="card.color"
                >
                    <dt class="text-sm font-semibold">{{ card.label }}</dt>
                    <dd class="mt-2 font-display text-3xl">{{ card.value }}</dd>
                </div>
            </dl>
        </section>

        <section
            aria-labelledby="actions-heading"
            class="border-2 border-brand-ink bg-white p-5 sm:p-6"
        >
            <div class="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h2
                        id="actions-heading"
                        class="font-display text-2xl text-brand-deep-purple"
                    >
                        Yang perlu diperhatikan
                    </h2>
                    <p class="mt-1 text-sm text-brand-ink/75">
                        Tindakan ditampilkan sesuai status dan aturan yang
                        berlaku.
                    </p>
                </div>
            </div>
            <ul v-if="actionRequired.length" class="mt-5 space-y-4">
                <li
                    v-for="item in actionRequired"
                    :key="item.id"
                    class="border-t-2 border-brand-ink/15 pt-4"
                >
                    <div
                        class="flex flex-wrap items-center justify-between gap-3"
                    >
                        <div>
                            <p class="font-bold">{{ item.competition.name }}</p>
                            <p class="mt-1 text-sm">
                                {{ item.code }} · {{ item.eventYear
                                }}<span v-if="item.teamName">
                                    · {{ item.teamName }}</span
                                >
                            </p>
                        </div>
                        <RegistrationStatusBadge :status="item.status" />
                    </div>
                    <RevisionNotice
                        v-if="item.status === 'revision_required'"
                        :notes="item.reviewNotes"
                        class="mt-4"
                    />
                    <p
                        v-if="item.actionBlockedReason"
                        class="mt-3 border-l-4 border-brand-gold bg-brand-gold/20 px-3 py-2 text-sm"
                        role="status"
                    >
                        {{ item.actionBlockedReason }} Tindakan pendaftaran
                        belum tersedia.
                    </p>
                    <Link
                        v-else-if="item.canContinue"
                        :href="`/registrations/${item.id}/edit`"
                        class="mt-3 inline-flex font-bold underline underline-offset-4"
                        >{{
                            item.status === 'revision_required'
                                ? 'Perbaiki pendaftaran'
                                : 'Lanjutkan draf'
                        }}</Link
                    >
                </li>
            </ul>
            <p
                v-else
                class="mt-5 border-l-4 border-brand-purple bg-brand-lavender/60 px-4 py-3 text-sm"
            >
                Belum ada yang perlu kamu lengkapi saat ini.
            </p>
            <div
                v-if="hasCurrentRegistration"
                class="mt-5 border-2 border-brand-purple bg-brand-lavender p-4 text-sm"
                role="status"
            >
                Kamu sudah punya pendaftaran pada edisi ini. Satu akun hanya
                dapat mengikuti satu perlombaan per edisi.
                <Link
                    href="/registrations"
                    class="ml-1 font-bold underline underline-offset-4"
                    >Lihat pendaftaranmu</Link
                >
            </div>
            <div
                v-else-if="registrationActivationPending"
                class="mt-5 border-2 border-brand-ink bg-brand-gold/30 p-4 text-sm"
                role="status"
            >
                Saat ini belum ada kompetisi yang tersedia untuk pendaftaran.
                Pendaftaran baru akan tersedia setelah panitia mengumumkan
                pembukaannya.
            </div>
            <div
                v-else
                class="bg-brand-airy-blue/50 mt-5 border-2 border-brand-ink p-4 text-sm"
            >
                <p class="font-bold">
                    Kompetisi yang tersedia untuk pendaftaran
                </p>
                <ul class="mt-2 list-inside list-disc">
                    <li
                        v-for="competition in availableCompetitions"
                        :key="competition.slug"
                    >
                        <Link
                            :href="`/participant/competitions/${encodeURIComponent(competition.slug)}`"
                            class="underline underline-offset-4"
                            >{{ competition.name }}</Link
                        >
                    </li>
                </ul>
            </div>
        </section>

        <section class="grid gap-8 xl:grid-cols-2">
            <section
                aria-labelledby="recent-heading"
                class="border-2 border-brand-ink bg-white p-5 sm:p-6"
            >
                <div class="flex items-center justify-between gap-3">
                    <h2
                        id="recent-heading"
                        class="font-display text-2xl text-brand-deep-purple"
                    >
                        Pendaftaran terbaru
                    </h2>
                    <Link
                        href="/registrations"
                        class="text-sm font-bold underline underline-offset-4"
                        >Semua pendaftaran</Link
                    >
                </div>
                <ul
                    v-if="recentRegistrations.length"
                    class="mt-4 divide-y-2 divide-brand-ink/10"
                >
                    <li
                        v-for="item in recentRegistrations"
                        :key="item.id"
                        class="flex flex-wrap items-center justify-between gap-3 py-4"
                    >
                        <div class="min-w-0">
                            <Link
                                :href="`/registrations/${item.id}`"
                                class="font-bold text-brand-deep-purple underline underline-offset-4"
                                >{{ item.competition.name }}</Link
                            >
                            <p class="mt-1 truncate text-sm">
                                {{ item.code }} · {{ item.eventYear
                                }}<span v-if="item.teamName">
                                    · {{ item.teamName }}</span
                                >
                            </p>
                        </div>
                        <RegistrationStatusBadge :status="item.status" />
                    </li>
                </ul>
                <div
                    v-else
                    class="mt-5 border-2 border-dashed border-brand-ink/40 p-5"
                >
                    <h3 class="font-bold">Belum ada pendaftaran</h3>
                    <p class="mt-1 text-sm">
                        Jelajahi perlombaan untuk membaca informasi yang sudah
                        diumumkan.
                    </p>
                    <Link
                        href="/participant/competitions"
                        class="mt-3 inline-flex font-bold underline underline-offset-4"
                        >Jelajahi perlombaan</Link
                    >
                </div>
            </section>

            <section
                aria-labelledby="schedule-heading"
                class="border-2 border-brand-ink bg-brand-lavender/60 p-5 sm:p-6"
            >
                <div class="flex items-center justify-between gap-3">
                    <h2
                        id="schedule-heading"
                        class="font-display text-2xl text-brand-deep-purple"
                    >
                        Jadwal mendatang
                    </h2>
                    <Link
                        href="/participant/schedule"
                        class="text-sm font-bold underline underline-offset-4"
                        >Lihat jadwal</Link
                    >
                </div>
                <ol v-if="upcomingSchedules.length" class="mt-4 space-y-4">
                    <li
                        v-for="item in upcomingSchedules"
                        :key="item.id"
                        class="border-l-4 border-brand-purple bg-white p-4"
                    >
                        <p class="text-sm font-bold">
                            {{ dateLabel(item.startsAt, !item.dateOnly) }}
                            <template
                                v-if="
                                    item.endsAt && item.endsAt !== item.startsAt
                                "
                            >
                                – {{ dateLabel(item.endsAt, true) }} WIB
                            </template>
                        </p>
                        <h3 class="mt-1 font-display text-lg">
                            {{ item.title }}
                        </h3>
                        <Link
                            v-if="item.competition"
                            :href="`/participant/competitions/${encodeURIComponent(item.competition.slug)}`"
                            class="mt-1 inline-flex text-sm font-bold underline underline-offset-4"
                            >{{ item.competition.name }}</Link
                        >
                        <p v-if="item.location" class="mt-1 text-sm">
                            {{ item.location }}
                        </p>
                        <p v-if="item.description" class="mt-2 text-sm">
                            {{ item.description }}
                        </p>
                    </li>
                </ol>
                <p v-else class="mt-5 bg-white px-4 py-5 text-sm">
                    Jadwal kegiatan akan diumumkan kemudian.
                </p>
            </section>
        </section>
    </div>
</template>
