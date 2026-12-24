<script setup lang="ts">
defineProps<{
    as?: 'h1' | 'h2';
    eyebrow?: string;
    title: string;
    description?: string;
    light?: boolean;
}>();
</script>

<template>
    <div class="max-w-3xl" :class="light ? 'text-white' : 'text-brand-ink'">
        <p v-if="eyebrow" class="public-eyebrow">{{ eyebrow }}</p>
        <component
            :is="as ?? 'h2'"
            class="mt-3 font-display text-3xl leading-tight tracking-tight sm:text-4xl lg:text-5xl"
        >
            {{ title }}
        </component>
        <p
            v-if="description"
            class="mt-4 max-w-2xl text-base leading-7 text-current/75 sm:text-lg"
        >
            {{ description }}
        </p>
    </div>
</template>
