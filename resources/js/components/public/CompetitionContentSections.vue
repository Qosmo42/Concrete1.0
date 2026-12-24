<script setup lang="ts">
import type { PublicCompetitionContent } from '@/types/public';

defineProps<{ sections: PublicCompetitionContent['sections'] }>();
</script>

<template>
    <section
        v-for="section in sections"
        :key="section.id"
        class="competition-story detail-reveal"
        :aria-labelledby="`content-${section.id}`"
    >
        <h2 :id="`content-${section.id}`">{{ section.title }}</h2>
        <ol v-if="section.id === 'journey'" class="journey-list">
            <li v-for="item in section.items" :key="item">{{ item }}</li>
        </ol>
        <ul v-else class="story-list">
            <li v-for="item in section.items" :key="item">{{ item }}</li>
        </ul>
    </section>
</template>

<style scoped>
.competition-story {
    margin-top: 3.5rem;
}
.competition-story h2 {
    max-width: 20ch;
}
.journey-list,
.story-list {
    display: grid;
    gap: 1rem;
    margin-top: 1.5rem;
    padding: 0;
    list-style: none;
}
.journey-list {
    counter-reset: journey;
}
.journey-list li {
    counter-increment: journey;
    display: grid;
    grid-template-columns: 2.5rem minmax(0, 1fr);
    gap: 0.85rem;
    align-items: start;
    padding: 0.7rem 0;
    border-bottom: 1px solid
        color-mix(in srgb, var(--color-brand-ink) 16%, transparent);
}
.journey-list li::before {
    content: counter(journey, decimal-leading-zero);
    color: var(--color-brand-purple);
    font-weight: 800;
    font-size: 0.85rem;
}
.story-list li {
    position: relative;
    padding-left: 1.35rem;
    line-height: 1.75;
}
.story-list li::before {
    content: '';
    position: absolute;
    top: 0.68em;
    left: 0;
    width: 0.48rem;
    height: 0.48rem;
    background: var(--color-brand-purple);
    transform: rotate(45deg);
}
</style>
