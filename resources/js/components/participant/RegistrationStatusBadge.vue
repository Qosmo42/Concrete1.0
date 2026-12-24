<script setup lang="ts">
import {
    registrationStatusLabel,
    registrationStatusTone,
} from '@/lib/registrationStatus';

defineProps<{ status: string }>();
</script>

<template>
    <span
        class="inline-flex min-h-8 items-center rounded-full border border-brand-ink/10 px-3 py-1 text-sm font-bold"
        :class="registrationStatusTone(status)"
    >
        {{ registrationStatusLabel(status) }}
    </span>
</template>
