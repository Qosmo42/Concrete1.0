<script setup lang="ts">
defineProps<{ notes: string | null }>();
</script>

<template>
    <aside
        class="bg-brand-airy-blue border-2 border-brand-ink p-5 shadow-[3px_3px_0_#22353B]"
        aria-labelledby="revision-title"
    >
        <h2
            id="revision-title"
            class="font-display text-lg text-brand-deep-purple"
        >
            Pendaftaran memerlukan perbaikan
        </h2>
        <p class="mt-2 text-sm">
            Baca catatan penyelenggara. Perubahan hanya dapat dilakukan jika
            pendaftaran dan periode terkait masih mengizinkannya.
        </p>
        <div
            v-if="notes"
            class="mt-3 border-l-4 border-brand-purple bg-white/80 p-3"
        >
            <h3 class="text-sm font-bold">Catatan penyelenggara</h3>
            <p class="mt-1 text-sm whitespace-pre-line">{{ notes }}</p>
        </div>
        <p v-else class="mt-3 text-sm">
            Belum ada catatan perbaikan yang tersedia.
        </p>
    </aside>
</template>
