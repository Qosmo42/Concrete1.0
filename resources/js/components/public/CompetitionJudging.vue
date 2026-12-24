<script setup lang="ts">
import type { PublicCompetitionContent } from '@/types/public';

defineProps<{ stages: PublicCompetitionContent['judging'] }>();
</script>

<template>
    <section
        v-if="stages.length"
        class="judging detail-reveal"
        aria-labelledby="judging-heading"
    >
        <p class="judging-eyebrow">PENILAIAN</p>
        <h2 id="judging-heading">Bagaimana karyamu dinilai?</h2>
        <div v-for="stage in stages" :key="stage.id" class="judging-stage">
            <h3>{{ stage.title }}</h3>
            <ul class="judging-list">
                <li v-for="criterion in stage.criteria" :key="criterion.id">
                    <div class="judging-label">
                        <span>{{ criterion.label }}</span
                        ><strong>{{ criterion.weight }}%</strong>
                    </div>
                    <div class="judging-track" aria-hidden="true">
                        <div
                            class="judging-fill"
                            :style="{ width: `${criterion.weight}%` }"
                        ></div>
                    </div>
                </li>
            </ul>
        </div>
    </section>
</template>

<style scoped>
.judging {
    margin-top: 4rem;
    padding: clamp(1.4rem, 4vw, 2.5rem);
    background: var(--color-brand-lavender);
    color: var(--color-brand-deep-purple);
}
.judging-eyebrow {
    font-size: 0.7rem;
    font-weight: 800;
    letter-spacing: 0.13em;
}
.judging h2 {
    margin-top: 0.5rem;
}
.judging-stage {
    margin-top: 2rem;
}
.judging-stage h3 {
    font-weight: 800;
    font-size: 1.1rem;
}
.judging-list {
    display: grid;
    gap: 1.15rem;
    list-style: none;
    padding: 0;
    margin: 1.25rem 0 0;
}
.judging-label {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    font-size: 0.9rem;
}
.judging-label strong {
    flex-shrink: 0;
}
.judging-track {
    height: 0.5rem;
    margin-top: 0.45rem;
    background: white;
    overflow: hidden;
}
.judging-fill {
    height: 100%;
    background: var(--color-brand-purple);
    transform-origin: left;
}
</style>
