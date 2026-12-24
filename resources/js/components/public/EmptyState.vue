<script setup lang="ts">
import { Inbox } from '@lucide/vue';

defineProps<{
    title: string;
    description: string;
}>();
</script>

<template>
    <div
        class="flex items-start gap-4 border-l-4 border-brand-purple bg-brand-lavender/45 p-5 sm:gap-6 sm:p-8"
    >
        <Inbox
            aria-hidden="true"
            class="mt-1 size-6 shrink-0 text-brand-purple"
        />
        <div class="min-w-0">
            <p class="font-display text-lg text-brand-deep-purple">
                {{ title }}
            </p>
            <p class="mt-2 max-w-2xl leading-7 text-brand-ink/80">
                {{ description }}
            </p>
        </div>
    </div>
</template>
