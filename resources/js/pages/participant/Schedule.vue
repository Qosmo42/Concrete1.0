<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';

defineOptions({ layout: ParticipantLayout });

defineProps<{
    event: { name: string; year: number } | null;
    schedules: {
        id: number;
        title: string;
        description: string | null;
        startsAt: string | null;
        endsAt: string | null;
        dateOnly: boolean;
        location: string | null;
        competition: { name: string; slug: string } | null;
    }[];
}>();

const dateLabel = (value: string | null, dateOnly = false) =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'full',
              ...(dateOnly ? {} : { timeStyle: 'short' as const }),
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value)) + (dateOnly ? '' : ' WIB')
        : 'Waktu belum diumumkan';
</script>

<template>
    <Head title="Jadwal Kegiatan Peserta" />
    <main class="mx-auto max-w-5xl space-y-7">
        <header class="border-l-4 border-brand-gold pl-5">
            <p
                class="text-sm font-bold tracking-wide text-brand-purple uppercase"
            >
                {{
                    event ? `${event.name} · ${event.year}` : 'PLAI COLLECTIVA'
                }}
            </p>
            <h1 class="mt-2 font-display text-3xl text-brand-deep-purple">
                Jadwal kegiatan
            </h1>
            <p class="mt-2 text-brand-ink/75">
                Jadwal resmi yang telah diumumkan panitia.
            </p>
        </header>
        <ol v-if="schedules.length" class="space-y-4">
            <li
                v-for="item in schedules"
                :key="item.id"
                class="border-l-4 border-brand-purple bg-white p-5 shadow-sm sm:p-6"
            >
                <p class="text-sm font-bold text-brand-purple">
                    {{ dateLabel(item.startsAt, item.dateOnly) }}
                </p>
                <h2 class="mt-2 font-display text-xl text-brand-deep-purple">
                    {{ item.title }}
                </h2>
                <p v-if="item.description" class="mt-2 text-sm leading-6">
                    {{ item.description }}
                </p>
                <p v-if="item.endsAt" class="mt-2 text-sm">
                    Selesai: {{ dateLabel(item.endsAt, item.dateOnly) }}
                </p>
                <p v-if="item.location" class="mt-1 text-sm">
                    Tempat: {{ item.location }}
                </p>
                <Link
                    v-if="item.competition"
                    :href="`/participant/competitions/${encodeURIComponent(item.competition.slug)}`"
                    class="mt-3 inline-flex min-h-10 items-center font-bold underline underline-offset-4"
                    >{{ item.competition.name }}</Link
                >
            </li>
        </ol>
        <div
            v-else
            class="border-2 border-dashed border-brand-ink/40 bg-white p-8"
        >
            <h2 class="font-display text-xl text-brand-deep-purple">
                Jadwal belum tersedia
            </h2>
            <p class="mt-2 text-brand-ink/75">
                Kegiatan akan tampil setelah informasi resmi dipublikasikan.
            </p>
        </div>
    </main>
</template>
