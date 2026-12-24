<script setup lang="ts">
defineProps<{ errors: Record<string, string | undefined>; title?: string }>();
</script>

<template>
    <div
        v-if="Object.values(errors).some(Boolean)"
        class="border-l-4 border-red-800 bg-[#fff0ed] px-4 py-3 text-sm text-red-900"
        role="alert"
    >
        <p class="font-bold">{{ title ?? 'Periksa kembali isian berikut:' }}</p>
        <ul class="mt-1 list-inside list-disc">
            <li
                v-for="(message, field) in errors"
                v-show="Boolean(message)"
                :key="field"
            >
                {{ message }}
            </li>
        </ul>
    </div>
</template>
