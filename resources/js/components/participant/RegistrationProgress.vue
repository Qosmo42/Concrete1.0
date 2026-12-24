<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ status: string; submittedAt: string | null }>();
const stage = computed(() => {
    if (props.status === 'draft') return 1;
    if (['submitted', 'revision_required'].includes(props.status)) return 2;
    return 3;
});
const outcome = computed(() => {
    if (props.status === 'approved') return 'Pendaftaran diterima';
    if (props.status === 'rejected') return 'Pendaftaran belum diterima';
    if (props.status === 'withdrawn') return 'Pendaftaran dibatalkan';
    if (props.status === 'revision_required')
        return 'Ada berkas yang perlu kamu lengkapi';
    if (props.status === 'submitted')
        return 'Pendaftaranmu sedang diperiksa panitia';
    return 'Belum selesai';
});
const submittedLabel = computed(() => {
    if (!props.submittedAt) return null;
    return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Jakarta',
    }).format(new Date(props.submittedAt));
});
</script>

<template>
    <section
        aria-label="Progres pendaftaran"
        class="rounded-2xl border border-brand-ink/10 bg-white p-5 shadow-sm sm:p-6"
    >
        <h2 class="font-display text-lg text-brand-deep-purple">
            Perjalanan pendaftaranmu
        </h2>
        <ol class="mt-4 grid gap-3 sm:grid-cols-3">
            <li
                v-for="(label, index) in [
                    'Lengkapi data',
                    'Kirim pendaftaran',
                    'Hasil pemeriksaan',
                ]"
                :key="label"
                class="flex items-start gap-3 border-t-4 pt-3"
                :class="
                    index + 1 <= stage
                        ? 'border-brand-purple'
                        : 'border-brand-ink/20'
                "
                :aria-current="index + 1 === stage ? 'step' : undefined"
            >
                <span
                    class="flex size-7 shrink-0 items-center justify-center border-2 border-brand-ink text-xs font-extrabold"
                    :class="index + 1 <= stage ? 'bg-brand-gold' : 'bg-white'"
                    >{{ index + 1 }}</span
                >
                <span class="text-sm font-semibold">{{ label }}</span>
            </li>
        </ol>
        <p class="mt-4 text-sm font-semibold">{{ outcome }}</p>
        <p v-if="submittedLabel" class="mt-1 text-sm text-brand-ink/75">
            Terkirim {{ submittedLabel }}
        </p>
        <p v-if="status === 'submitted'" class="mt-2 text-sm">
            Pendaftaran yang dikirim masih menunggu pemeriksaan panitia.
        </p>
    </section>
</template>
