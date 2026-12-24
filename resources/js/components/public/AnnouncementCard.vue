<script setup lang="ts">
import { Link } from '@inertiajs/vue3';
import type { PublicAnnouncement } from '@/types/public';
import { announcementCategoryLabel } from '@/lib/announcementCategories';

defineProps<{ announcement: PublicAnnouncement }>();

const formatDate = (value: string | null): string =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'long',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : 'Tanggal diumumkan kemudian';
</script>

<template>
    <article class="announcement-card">
        <div
            class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-bold text-brand-purple"
        >
            <span
                v-if="announcement.isImportant"
                class="bg-brand-gold px-2 py-1 text-xs font-extrabold text-brand-deep-purple"
                >Kabar penting</span
            >
            <span>{{ announcementCategoryLabel(announcement.category) }}</span>
        </div>
        <time
            v-if="announcement.publishedAt"
            :datetime="announcement.publishedAt"
            class="mt-3 block text-sm text-brand-ink/75"
            >{{ formatDate(announcement.publishedAt) }}</time
        >
        <h3
            class="mt-3 font-display text-xl leading-tight text-brand-deep-purple"
        >
            {{ announcement.title }}
        </h3>
        <p
            v-if="announcement.competition"
            class="mt-2 text-sm font-bold text-brand-ink/70"
        >
            {{ announcement.competition.name }}
        </p>
        <p class="mt-3 leading-7 text-brand-ink/80">
            {{ announcement.summary || announcement.excerpt }}
        </p>
        <Link
            :href="`/announcements/${encodeURIComponent(announcement.slug)}`"
            class="mt-5 inline-flex min-h-11 items-center font-extrabold text-brand-deep-purple underline decoration-2 underline-offset-4 hover:text-brand-bright-purple focus-visible:outline-2 focus-visible:outline-offset-4"
        >
            Baca pengumuman<span class="sr-only">
                {{ announcement.title }}</span
            > <span class="ml-2" aria-hidden="true">↗</span>
        </Link>
    </article>
</template>
