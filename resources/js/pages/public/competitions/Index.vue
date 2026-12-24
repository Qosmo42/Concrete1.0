<script setup lang="ts">
import { Head } from '@inertiajs/vue3';
import CompetitionCard from '@/components/public/CompetitionCard.vue';
import EmptyState from '@/components/public/EmptyState.vue';
import SectionHeading from '@/components/public/SectionHeading.vue';
import type {
    PublicCompetition,
    PublicEvent,
    PublicMeta,
} from '@/types/public';

defineProps<{
    event: PublicEvent | null;
    competitions: PublicCompetition[];
    meta: PublicMeta;
}>();
</script>

<template>
    <Head :title="meta.title">
        <meta
            head-key="description"
            name="description"
            :content="meta.description"
        />
        <link head-key="canonical" rel="canonical" :href="meta.canonical" />
        <meta head-key="og:title" property="og:title" :content="meta.title" />
        <meta
            head-key="og:description"
            property="og:description"
            :content="meta.description"
        />
        <meta head-key="robots" name="robots" :content="meta.robots" />
    </Head>
    <section class="public-page-hero">
        <div class="public-container">
            <p class="public-eyebrow">
                {{ event ? `EDISI ${event.year}` : 'PLAI COLLECTIVA' }}
            </p>
            <h1
                class="mt-4 max-w-4xl font-display text-4xl leading-tight text-brand-deep-purple sm:text-6xl"
            >
                Temukan arenamu.
            </h1>
            <p class="mt-5 max-w-2xl text-lg leading-8 text-brand-ink/75">
                Cari bidang yang paling kamu suka. Detail dan informasi
                pendaftaran mengikuti pengumuman resmi panitia.
            </p>
        </div>
        <span class="page-hero-shape" aria-hidden="true">✳</span>
    </section>
    <section class="public-section public-container">
        <div
            v-if="competitions.length"
            class="grid gap-5 md:grid-cols-2 xl:grid-cols-3"
        >
            <CompetitionCard
                v-for="competition in competitions"
                :key="competition.slug"
                :competition="competition"
            />
        </div>
        <EmptyState
            v-else
            title="Lomba segera hadir di sini."
            description="Pantau terus kabar dari panitia. Halaman ini menampilkan lomba yang informasinya sudah resmi dibagikan."
        />
    </section>
</template>
