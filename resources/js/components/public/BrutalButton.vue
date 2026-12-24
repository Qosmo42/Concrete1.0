<script setup lang="ts">
import { Link } from '@inertiajs/vue3';
import { computed } from 'vue';

const props = withDefaults(
    defineProps<{
        href: string;
        tone?: 'gold' | 'purple' | 'light' | 'ghost-light' | 'ink';
        size?: 'md' | 'lg';
    }>(),
    {
        tone: 'gold',
        size: 'md',
    },
);

const isHashLink = computed(() => props.href.startsWith('#'));
</script>

<template>
    <a
        v-if="isHashLink"
        :href="href"
        class="public-button"
        :class="[`public-button--${tone}`, `public-button--${size}`]"
    >
        <slot />
    </a>
    <Link
        v-else
        :href="href"
        class="public-button"
        :class="[`public-button--${tone}`, `public-button--${size}`]"
    >
        <slot />
    </Link>
</template>
