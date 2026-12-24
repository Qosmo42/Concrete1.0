<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';

defineOptions({ layout: ParticipantLayout });

const props = defineProps<{
    event: { name: string; year: number };
    announcement: {
        title: string;
        slug: string;
        summary: string | null;
        content: string;
        category: string;
        publishedAt: string | null;
        important: boolean;
        competition: { name: string; slug: string } | null;
    };
}>();

const dateLabel = (value: string | null) =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'long',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : 'Tanggal belum diumumkan';
</script>

<template>
    <Head :title="`${props.announcement.title} — Pengumuman Peserta`" />
    <main class="mx-auto max-w-4xl space-y-6">
        <Link
            href="/participant/announcements"
            class="inline-flex min-h-11 items-center font-bold underline underline-offset-4"
            >← Semua pengumuman</Link
        >
        <article
            class="border-2 border-brand-ink bg-white p-6 shadow-brutal sm:p-9"
        >
            <p
                class="text-sm font-extrabold tracking-wide text-brand-purple uppercase"
            >
                {{ event.name }} · {{ event.year }} ·
                {{ announcement.category }}
            </p>
            <h1
                class="mt-3 font-display text-3xl leading-tight text-brand-deep-purple"
            >
                {{ announcement.title }}
            </h1>
            <p class="mt-3 text-sm text-brand-ink/70">
                Diterbitkan {{ dateLabel(announcement.publishedAt) }}
            </p>
            <p
                v-if="announcement.summary"
                class="mt-6 border-l-4 border-brand-gold pl-4 leading-7 font-semibold"
            >
                {{ announcement.summary }}
            </p>
            <div class="mt-6 text-base leading-8 whitespace-pre-line">
                {{ announcement.content }}
            </div>
            <Link
                v-if="announcement.competition"
                :href="`/participant/competitions/${encodeURIComponent(announcement.competition.slug)}`"
                class="mt-7 inline-flex min-h-11 items-center font-bold text-brand-purple underline underline-offset-4"
                >Lihat {{ announcement.competition.name }}</Link
            >
        </article>
    </main>
</template>
