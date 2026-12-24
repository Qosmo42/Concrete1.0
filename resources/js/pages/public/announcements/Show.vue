<script setup lang="ts">
import { Head } from '@inertiajs/vue3';
import type { PublicEvent, PublicMeta } from '@/types/public';

defineProps<{
    event: PublicEvent;
    announcement: {
        title: string;
        slug: string;
        content: string;
        publishedAt: string | null;
        competition: { name: string; slug: string } | null;
    };
    meta: PublicMeta;
}>();

const formatDate = (value: string | null): string =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'long',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : 'Tanggal diumumkan kemudian';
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
    <section class="public-page-hero public-page-hero--lavender">
        <div class="public-container relative z-10">
            <p class="public-eyebrow">
                {{ formatDate(announcement.publishedAt) }}
                <span v-if="announcement.competition"
                    >· {{ announcement.competition.name }}</span
                >
            </p>
            <h1
                class="mt-4 max-w-4xl font-display text-4xl leading-tight text-brand-deep-purple sm:text-6xl"
            >
                {{ announcement.title }}
            </h1>
        </div>
        <span class="page-hero-shape" aria-hidden="true">✦</span>
    </section>
    <article class="public-section public-container max-w-3xl!">
        <div
            class="announcement-content mx-auto max-w-prose text-[1.05rem] leading-[1.85] wrap-anywhere"
        >
            {{ announcement.content }}
        </div>
    </article>
</template>
