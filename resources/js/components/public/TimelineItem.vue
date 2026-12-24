<script setup lang="ts">
import { computed } from 'vue';
import {
    CalendarDays,
    Flag,
    Gamepad2,
    Laptop,
    Lightbulb,
    Megaphone,
    Music2,
    Trophy,
} from '@lucide/vue';
import type { PublicTimelineItem } from '@/types/public';

const props = defineProps<{
    item: PublicTimelineItem;
    eventStartsAt?: string | null;
    eventEndsAt?: string | null;
}>();

const registrationMilestone = computed(() =>
    ['registration_open', 'registration_close'].includes(
        props.item.syncKey ?? '',
    ),
);
const icon = computed(() => {
    if (registrationMilestone.value) return CalendarDays;
    if (props.item.syncKey === 'awarding') return Trophy;
    if (props.item.syncKey === 'opening_ceremony') return Flag;
    if (props.item.syncKey === 'finalists_announcement') return Megaphone;
    if (props.item.competition?.slug === 'plai-flaghunt') return Laptop;
    if (props.item.competition?.slug === 'plai-clash') return Gamepad2;
    if (props.item.competition?.slug === 'plai-sonic') return Music2;
    return Lightbulb;
});
const jakartaDay = (value: string): number => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date(value));
    const part = (name: string) =>
        Number(parts.find((item) => item.type === name)?.value ?? 0);
    return Date.UTC(part('year'), part('month') - 1, part('day'));
};
const dayNumber = computed(() => {
    if (!props.eventStartsAt || !props.eventEndsAt || !props.item.startsAt)
        return null;
    const current = jakartaDay(props.item.startsAt);
    const first = jakartaDay(props.eventStartsAt);
    const last = jakartaDay(props.eventEndsAt);
    return current >= first && current <= last
        ? Math.round((current - first) / 86400000) + 1
        : null;
});

const formatDate = (value: string | null, dateOnly: boolean): string => {
    if (!value) return 'Tanggal diumumkan kemudian';

    return (
        new Intl.DateTimeFormat('id-ID', {
            dateStyle: 'long',
            ...(!dateOnly ? { timeStyle: 'short' as const } : {}),
            timeZone: 'Asia/Jakarta',
        }).format(new Date(value)) + (dateOnly ? '' : ' WIB')
    );
};
</script>

<template>
    <article
        class="timeline-item min-w-0"
        :class="{ 'timeline-item--registration': registrationMilestone }"
    >
        <span class="timeline-item__marker" aria-hidden="true"></span>
        <div class="mb-3 flex flex-wrap items-center gap-2">
            <span
                class="inline-flex size-9 items-center justify-center border-2 border-brand-ink bg-brand-gold text-brand-deep-purple"
                aria-hidden="true"
                ><component :is="icon" :size="19"
            /></span>
            <span
                v-if="dayNumber"
                class="border border-brand-deep-purple px-2 py-1 text-xs font-black text-brand-deep-purple"
                >HARI KE-{{ dayNumber }}</span
            >
            <span
                v-if="registrationMilestone"
                class="border border-brand-purple bg-brand-lavender px-2 py-1 text-xs font-black text-brand-deep-purple"
                >PERIODE PENDAFTARAN</span
            >
        </div>
        <div class="flex flex-wrap items-center gap-3">
            <div class="timeline-item__date font-display">
                {{ formatDate(item.startsAt, item.dateOnly) }}
                <template
                    v-if="
                        item.endsAt &&
                        formatDate(item.startsAt, item.dateOnly) !==
                            formatDate(item.endsAt, item.dateOnly)
                    "
                >
                    – {{ formatDate(item.endsAt, item.dateOnly) }}
                </template>
            </div>
            <span
                v-if="item.status"
                class="border border-brand-ink px-2 py-1 text-xs font-bold"
                :class="
                    item.status === 'completed'
                        ? 'bg-brand-lavender'
                        : item.status === 'ongoing'
                          ? 'bg-brand-gold'
                          : 'bg-brand-blue'
                "
            >
                {{
                    item.status === 'completed'
                        ? 'Selesai'
                        : item.status === 'ongoing'
                          ? 'Sedang berlangsung'
                          : 'Akan datang'
                }}
            </span>
        </div>
        <h3 class="mt-2 font-display text-xl text-brand-deep-purple">
            {{ item.title }}
        </h3>
        <p
            v-if="item.description"
            class="mt-2 max-w-2xl leading-7 text-brand-ink/80"
        >
            {{ item.description }}
        </p>
        <p
            v-if="item.competition || item.location"
            class="mt-3 text-sm font-bold text-brand-ink/75"
        >
            <span v-if="item.competition">{{ item.competition.name }}</span>
            <span v-if="item.competition && item.location" aria-hidden="true">
                ·
            </span>
            <span v-if="item.location">{{ item.location }}</span>
        </p>
    </article>
</template>
