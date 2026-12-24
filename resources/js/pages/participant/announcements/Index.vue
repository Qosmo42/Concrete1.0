<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';

defineOptions({ layout: ParticipantLayout });

defineProps<{
    event: { name: string; year: number } | null;
    announcements: {
        title: string;
        slug: string;
        summary: string | null;
        category: string;
        publishedAt: string | null;
        important: boolean;
        competition: { name: string; slug: string } | null;
    }[];
    pagination: { previous: string | null; next: string | null };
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
    <Head title="Pengumuman Peserta" />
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
                Pengumuman
            </h1>
            <p class="mt-2 text-brand-ink/75">
                Kabar resmi panitia untuk peserta.
            </p>
        </header>
        <ul v-if="announcements.length" class="space-y-4">
            <li v-for="item in announcements" :key="item.slug">
                <article
                    class="border-2 border-brand-ink bg-white p-5 shadow-brutal sm:p-6"
                >
                    <div
                        class="flex flex-wrap items-center gap-2 text-xs font-extrabold tracking-wide uppercase"
                    >
                        <span class="text-brand-purple">{{
                            item.category
                        }}</span>
                        <span
                            v-if="item.important"
                            class="bg-brand-gold px-2 py-1"
                            >Penting</span
                        >
                    </div>
                    <h2
                        class="mt-3 font-display text-xl text-brand-deep-purple"
                    >
                        {{ item.title }}
                    </h2>
                    <p class="mt-2 text-sm text-brand-ink/70">
                        {{ dateLabel(item.publishedAt)
                        }}<span v-if="item.competition">
                            · {{ item.competition.name }}</span
                        >
                    </p>
                    <p v-if="item.summary" class="mt-3 leading-6">
                        {{ item.summary }}
                    </p>
                    <Link
                        :href="`/participant/announcements/${encodeURIComponent(item.slug)}`"
                        class="mt-4 inline-flex min-h-11 items-center font-bold text-brand-purple underline underline-offset-4"
                        >Baca pengumuman</Link
                    >
                </article>
            </li>
        </ul>
        <div
            v-else
            class="border-2 border-dashed border-brand-ink/40 bg-white p-8"
        >
            <h2 class="font-display text-xl text-brand-deep-purple">
                Belum ada pengumuman
            </h2>
            <p class="mt-2 text-brand-ink/75">
                Pengumuman resmi akan tampil di sini setelah dipublikasikan.
            </p>
        </div>
        <nav
            v-if="pagination.previous || pagination.next"
            aria-label="Halaman pengumuman"
            class="flex justify-between gap-4"
        >
            <Link
                v-if="pagination.previous"
                :href="pagination.previous"
                class="inline-flex min-h-11 items-center font-bold underline underline-offset-4"
                >← Sebelumnya</Link
            >
            <span v-else></span>
            <Link
                v-if="pagination.next"
                :href="pagination.next"
                class="inline-flex min-h-11 items-center font-bold underline underline-offset-4"
                >Berikutnya →</Link
            >
        </nav>
    </main>
</template>
