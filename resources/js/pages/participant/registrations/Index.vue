<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';
import RegistrationStatusBadge from '@/components/participant/RegistrationStatusBadge.vue';

defineOptions({ layout: ParticipantLayout });

type Registration = {
    id: number;
    code: string;
    teamName: string | null;
    status: string;
    submittedAt: string | null;
    updatedAt: string | null;
    canContinue: boolean;
    actionBlockedReason: string | null;
    competition: { name: string; slug: string };
    eventYear: number;
};

defineProps<{ registrations: Registration[] }>();

const dateLabel = (value: string | null) =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'medium',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : 'Belum dikirim';
</script>

<template>
    <Head title="Pendaftaran Saya" />
    <section class="mx-auto max-w-5xl space-y-6">
        <header>
            <p
                class="text-sm font-bold tracking-wide text-brand-purple uppercase"
            >
                PLAI COLLECTIVA
            </p>
            <h1 class="mt-2 font-display text-3xl text-brand-deep-purple">
                Pendaftaran Saya
            </h1>
            <p class="mt-2 text-brand-ink/75">
                Semua pendaftaranmu dari berbagai edisi tersimpan di sini.
            </p>
        </header>
        <ul v-if="registrations.length" class="grid gap-4">
            <li
                v-for="item in registrations"
                :key="item.id"
                class="border-2 border-brand-ink bg-white p-5 shadow-brutal"
            >
                <article>
                    <div
                        class="flex flex-wrap items-start justify-between gap-4"
                    >
                        <div class="min-w-0">
                            <p class="text-sm font-bold text-brand-purple">
                                EDISI {{ item.eventYear }} · {{ item.code }}
                            </p>
                            <h2
                                class="mt-2 font-display text-xl text-brand-deep-purple"
                            >
                                {{ item.competition.name }}
                            </h2>
                            <p v-if="item.teamName" class="mt-1">
                                {{ item.teamName }}
                            </p>
                            <p class="mt-2 text-sm">
                                {{
                                    item.status === 'draft'
                                        ? 'Terakhir diperbarui'
                                        : 'Dikirim'
                                }}:
                                {{
                                    dateLabel(
                                        item.status === 'draft'
                                            ? item.updatedAt
                                            : item.submittedAt,
                                    )
                                }}
                            </p>
                        </div>
                        <RegistrationStatusBadge :status="item.status" />
                    </div>
                    <div
                        class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3"
                    >
                        <Link
                            :href="`/registrations/${item.id}`"
                            class="inline-flex min-h-10 items-center font-bold underline underline-offset-4"
                            >Lihat detail</Link
                        >
                        <Link
                            v-if="item.canContinue"
                            :href="`/registrations/${item.id}/edit`"
                            class="public-button public-button--gold"
                            >{{
                                item.status === 'revision_required'
                                    ? 'Perbaiki pendaftaran'
                                    : 'Lanjutkan draf'
                            }}</Link
                        >
                    </div>
                    <p
                        v-if="item.actionBlockedReason"
                        class="mt-3 border-l-4 border-brand-gold bg-brand-gold/20 px-3 py-2 text-sm"
                        role="status"
                    >
                        {{ item.actionBlockedReason }} Perubahan dan pengiriman
                        belum tersedia.
                    </p>
                </article>
            </li>
        </ul>
        <div
            v-else
            class="border-2 border-dashed border-brand-ink/50 bg-white p-8 text-center"
        >
            <h2 class="font-display text-xl text-brand-deep-purple">
                Belum ada pendaftaran
            </h2>
            <p class="mt-2 text-brand-ink/75">
                Jelajahi lomba dan temukan tantangan yang kamu suka. Panitia
                akan mengumumkan saat pendaftaran tersedia.
            </p>
            <Link
                href="/participant/competitions"
                class="mt-5 inline-flex min-h-11 items-center font-bold underline underline-offset-4"
                >Jelajahi perlombaan</Link
            >
        </div>
    </section>
</template>
