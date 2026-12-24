<script setup lang="ts">
defineProps<{ status: string }>();
</script>

<template>
    <span
        class="inline-flex border-2 border-brand-ink bg-white px-3 py-1 text-xs font-extrabold tracking-wide text-brand-ink"
    >
        {{ status }}
    </span>
</template>
