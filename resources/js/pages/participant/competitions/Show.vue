<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';

defineOptions({ layout: ParticipantLayout });

const props = defineProps<{
    event: { name: string; year: number };
    competition: {
        name: string;
        slug: string;
        description: string | null;
        registrationType: string | null;
        minimumMembers: number | null;
        maximumMembers: number | null;
        startsAt: string | null;
        registrationOpensAt: string | null;
        registrationClosesAt: string | null;
        registrationAvailable: boolean;
        registrationStatus: string;
        registrationReason: string | null;
        startUrl: string;
    };
}>();

const dateLabel = (value: string | null) =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'long',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : 'Belum diumumkan';
</script>

<template>
    <Head :title="`${props.competition.name} — Area Peserta`" />
    <main class="mx-auto max-w-5xl space-y-6">
        <Link
            href="/participant/competitions"
            class="inline-flex min-h-11 items-center font-bold underline underline-offset-4"
            >← Semua perlombaan</Link
        >
        <header
            class="border-2 border-brand-deep-purple bg-brand-lavender p-6 shadow-brutal sm:p-8"
        >
            <p
                class="text-sm font-extrabold tracking-widest text-brand-purple uppercase"
            >
                {{ event.name }} · {{ event.year }}
            </p>
            <h1
                class="mt-3 font-display text-3xl text-brand-deep-purple sm:text-4xl"
            >
                {{ competition.name }}
            </h1>
            <p v-if="competition.description" class="mt-4 max-w-3xl leading-7">
                {{ competition.description }}
            </p>
        </header>
        <section
            aria-labelledby="competition-details"
            class="grid gap-5 md:grid-cols-2"
        >
            <div class="border-2 border-brand-ink bg-white p-6">
                <h2
                    id="competition-details"
                    class="font-display text-xl text-brand-deep-purple"
                >
                    Detail lomba
                </h2>
                <dl class="mt-4 space-y-3 text-sm">
                    <div>
                        <dt class="font-bold">Tanggal lomba</dt>
                        <dd>{{ dateLabel(competition.startsAt) }}</dd>
                    </div>
                    <div v-if="competition.registrationType === 'team'">
                        <dt class="font-bold">Ukuran tim</dt>
                        <dd>
                            {{
                                competition.minimumMembers ??
                                'Belum ditetapkan'
                            }}–{{
                                competition.maximumMembers ?? 'Belum ditetapkan'
                            }}
                            orang
                        </dd>
                    </div>
                    <div>
                        <dt class="font-bold">Pendaftaran dibuka</dt>
                        <dd>
                            {{ dateLabel(competition.registrationOpensAt) }}
                        </dd>
                    </div>
                    <div>
                        <dt class="font-bold">Pendaftaran ditutup</dt>
                        <dd>
                            {{ dateLabel(competition.registrationClosesAt) }}
                        </dd>
                    </div>
                </dl>
            </div>
            <div class="border-2 border-brand-ink bg-white p-6">
                <h2 class="font-display text-xl text-brand-deep-purple">
                    Pendaftaran
                </h2>
                <p class="mt-4 font-bold text-brand-purple">
                    {{ competition.registrationStatus }}
                </p>
                <p
                    v-if="competition.registrationReason"
                    class="mt-2 text-sm leading-6"
                >
                    {{ competition.registrationReason }}
                </p>
                <p class="mt-4 text-sm leading-6">
                    Cukup ketua tim yang memiliki akun dan mengisi pendaftaran.
                    Anggota tidak perlu membuat akun; data mereka diisi ketua
                    pada formulir tim.
                </p>
                <a
                    :href="competition.startUrl"
                    class="public-button public-button--gold mt-5 inline-flex"
                    >{{
                        competition.registrationAvailable
                            ? 'Daftar sebagai ketua tim'
                            : 'Lihat halaman pendaftaran'
                    }}</a
                >
                <Link
                    href="/registrations"
                    class="mt-5 inline-flex min-h-11 items-center font-bold underline underline-offset-4"
                    >Lihat pendaftaran saya</Link
                >
            </div>
        </section>
    </main>
</template>
