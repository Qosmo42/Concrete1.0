<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import EmptyState from '@/components/public/EmptyState.vue';
import SectionHeading from '@/components/public/SectionHeading.vue';
import TimelineItem from '@/components/public/TimelineItem.vue';
import type {
    PublicEvent,
    PublicMeta,
    PublicTimelineItem,
} from '@/types/public';

const props = defineProps<{
    event: PublicEvent | null;
    timelines: PublicTimelineItem[];
    registration: {
        available: boolean;
        status: string;
        startUrl: string | null;
    };
    meta: PublicMeta;
}>();
const weekdays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const jakartaDate = (value: string) => {
    const parts = new Intl.DateTimeFormat('en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'Asia/Jakarta',
    }).formatToParts(new Date(value));
    const number = (type: string) =>
        Number(parts.find((part) => part.type === type)?.value ?? 0);
    return {
        year: number('year'),
        month: number('month'),
        day: number('day'),
    };
};
const calendarMonths = computed(() => {
    const months = new Map<
        string,
        {
            year: number;
            month: number;
            events: Map<number, PublicTimelineItem[]>;
        }
    >();
    for (const item of props.timelines) {
        if (!item.startsAt) continue;
        const { year, month, day } = jakartaDate(item.startsAt);
        const key = `${year}-${String(month).padStart(2, '0')}`;
        if (!months.has(key))
            months.set(key, { year, month, events: new Map() });
        const events = months.get(key)!.events;
        events.set(day, [...(events.get(day) ?? []), item]);
    }

    return [...months.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, { year, month, events }]) => {
            const firstWeekday =
                (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
            const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
            const cells: ({
                day: number;
                events: PublicTimelineItem[];
            } | null)[] = Array.from({ length: firstWeekday }, () => null);
            for (let day = 1; day <= lastDay; day++) {
                cells.push({ day, events: events.get(day) ?? [] });
            }
            return {
                key,
                label: new Intl.DateTimeFormat('id-ID', {
                    month: 'long',
                    year: 'numeric',
                    timeZone: 'UTC',
                }).format(new Date(Date.UTC(year, month - 1, 1))),
                cells,
            };
        });
});
const timelineRoot = ref<HTMLElement | null>(null);
let motion: gsap.MatchMedia | undefined;
onMounted(() => {
    if (!timelineRoot.value) return;
    gsap.registerPlugin(ScrollTrigger);
    motion = gsap.matchMedia(timelineRoot.value);
    motion.add('(prefers-reduced-motion: no-preference)', () => {
        const items = timelineRoot.value?.querySelectorAll('.timeline-item');
        items?.forEach((item) => {
            gsap.from(item, {
                opacity: 0,
                y: 24,
                duration: 0.45,
                ease: 'power2.out',
                scrollTrigger: { trigger: item, start: 'top 90%', once: true },
            });
        });
    });
});
onBeforeUnmount(() => motion?.revert());
</script>

<template>
    <Head :title="meta.title">
        <meta
            head-key="description"
            name="description"
            :content="meta.description"
        />
        <link head-key="canonical" rel="canonical" :href="meta.canonical" />
        <meta head-key="robots" name="robots" :content="meta.robots" />
    </Head>
    <section
        class="public-page-hero public-page-hero--blue public-page-hero--schedule"
    >
        <div class="public-container">
            <SectionHeading
                as="h1"
                eyebrow="JADWAL RESMI"
                title="Catat tanggalnya!"
                :description="
                    event
                        ? `Jadwal edisi ${event.year} dalam Waktu Indonesia Barat (WIB).`
                        : 'Semua waktu mengikuti Waktu Indonesia Barat (WIB).'
                "
            />
        </div>
        <span class="page-hero-shape" aria-hidden="true">✳</span>
    </section>
    <section
        ref="timelineRoot"
        class="public-section public-container timeline-page-content"
    >
        <div
            class="mb-7 flex flex-wrap items-center justify-between gap-4 border-2 border-brand-ink bg-brand-lavender p-4 shadow-[4px_4px_0_#37265f]"
        >
            <p class="font-bold text-brand-deep-purple" role="status">
                {{ registration.status }}
            </p>
            <a
                v-if="registration.available && registration.startUrl"
                :href="registration.startUrl"
                class="public-button public-button--gold"
                >Daftar Sekarang ↗</a
            >
        </div>
        <a
            v-if="timelines.length"
            href="/timeline/calendar.ics"
            class="public-inline-link mb-7 inline-flex"
            >Unduh kalender (.ics) ↗</a
        >
        <section
            v-if="calendarMonths.length"
            aria-labelledby="calendar-heading"
            class="mb-14"
        >
            <h2
                id="calendar-heading"
                class="mb-5 font-display text-2xl text-brand-deep-purple sm:text-3xl"
            >
                Kalender kegiatan
            </h2>
            <div class="grid gap-6 xl:grid-cols-2">
                <section
                    v-for="month in calendarMonths"
                    :key="month.key"
                    class="min-w-0 border-2 border-brand-ink bg-white p-3 shadow-[5px_5px_0_#37265f] sm:p-5"
                    :aria-label="month.label"
                >
                    <h3
                        class="mb-4 font-display text-xl text-brand-deep-purple capitalize"
                    >
                        {{ month.label }}
                    </h3>
                    <div
                        class="grid grid-cols-7 gap-1 text-center text-xs font-bold text-brand-purple sm:gap-2"
                    >
                        <span v-for="day in weekdays" :key="day">{{
                            day
                        }}</span>
                    </div>
                    <ol class="mt-2 grid grid-cols-7 gap-1 sm:gap-2">
                        <li
                            v-for="(cell, index) in month.cells"
                            :key="index"
                            class="min-h-12 min-w-0 border p-1 sm:min-h-24 sm:p-2"
                            :class="
                                cell?.events.length
                                    ? 'border-brand-purple bg-brand-lavender/50'
                                    : 'border-brand-ink/15'
                            "
                        >
                            <template v-if="cell">
                                <span
                                    class="text-xs font-black text-brand-deep-purple sm:text-sm"
                                    >{{ cell.day }}</span
                                >
                                <span
                                    v-if="cell.events.length"
                                    class="sr-only"
                                    >{{
                                        cell.events
                                            .map((item) => item.title)
                                            .join(', ')
                                    }}</span
                                >
                                <span
                                    v-if="cell.events.length"
                                    class="mt-1 block size-2 rounded-full bg-brand-bright-purple sm:hidden"
                                    aria-hidden="true"
                                ></span>
                                <ul
                                    v-if="cell.events.length"
                                    class="mt-1 hidden space-y-1 sm:block"
                                    aria-hidden="true"
                                >
                                    <li
                                        v-for="(
                                            item, eventIndex
                                        ) in cell.events"
                                        :key="eventIndex"
                                        class="border-l-2 border-brand-bright-purple pl-1 text-[10px] leading-tight break-words text-brand-ink"
                                    >
                                        {{ item.title }}
                                    </li>
                                </ul>
                            </template>
                        </li>
                    </ol>
                </section>
            </div>
            <p class="mt-4 text-sm text-brand-ink/75">
                Kegiatan tanpa jam resmi ditampilkan sebagai agenda sepanjang
                hari. Lihat detailnya pada alur kegiatan di bawah.
            </p>
        </section>
        <h2
            v-if="timelines.length"
            class="mb-6 font-display text-2xl text-brand-deep-purple sm:text-3xl"
        >
            Alur kegiatan
        </h2>
        <div v-if="timelines.length" class="timeline-list timeline-list--page">
            <TimelineItem
                v-for="(item, index) in timelines"
                :key="`${item.title}-${index}`"
                :item="item"
                :event-starts-at="event?.startsAt"
                :event-ends-at="event?.endsAt"
            />
        </div>
        <EmptyState
            v-else
            title="Jadwal lengkap akan diumumkan di sini."
            description="Pantau terus, ya. Kami akan menambahkan jadwal setelah panitia mengumumkan informasi resminya."
        />
    </section>
</template>

<style scoped>
.timeline-page-content {
    padding-top: clamp(2.5rem, 5vw, 4rem);
}
.timeline-list--page {
    position: relative;
    display: grid;
    gap: 1.25rem;
    margin: 0;
    border: 0;
    padding: 0 0 0 2rem;
}
.timeline-list--page::before {
    content: '';
    position: absolute;
    inset: 0 auto 0 0.5rem;
    width: 3px;
    background: var(--color-brand-purple);
}
.timeline-list--page :deep(.timeline-item) {
    border: 2px solid var(--color-brand-ink);
    background: white;
    padding: 1.25rem;
    box-shadow: 4px 4px 0 var(--color-brand-deep-purple);
}
.timeline-list--page :deep(.timeline-item__marker) {
    top: 1.4rem;
    left: -2.15rem;
}
.timeline-list--page :deep(.timeline-item:nth-child(4n + 2)) {
    box-shadow: 4px 4px 0 var(--color-brand-bright-purple);
}
.timeline-list--page :deep(.timeline-item:nth-child(4n + 3)) {
    box-shadow: 4px 4px 0 var(--color-brand-gold);
}
.timeline-list--page :deep(.timeline-item:nth-child(4n + 4)) {
    box-shadow: 4px 4px 0 var(--color-brand-blue);
}
.timeline-list--page :deep(.timeline-item--registration) {
    background: var(--color-brand-lavender);
}
@media (min-width: 768px) {
    .timeline-list--page {
        padding: 0;
    }
    .timeline-list--page::before {
        left: 50%;
    }
    .timeline-list--page :deep(.timeline-item) {
        width: calc(50% - 2rem);
    }
    .timeline-list--page :deep(.timeline-item:nth-child(odd)) {
        justify-self: start;
    }
    .timeline-list--page :deep(.timeline-item:nth-child(even)) {
        justify-self: end;
    }
    .timeline-list--page
        :deep(.timeline-item:nth-child(odd) .timeline-item__marker) {
        right: -2.7rem;
        left: auto;
    }
    .timeline-list--page
        :deep(.timeline-item:nth-child(even) .timeline-item__marker) {
        left: -2.35rem;
    }
}
</style>
