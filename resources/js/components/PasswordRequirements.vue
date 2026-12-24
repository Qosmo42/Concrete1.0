<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ rules: string }>();
const minimum = computed(() => /minlength:\s*(\d+)/.exec(props.rules)?.[1]);
const parts = computed(() => {
    const labels = {
        upper: 'huruf besar',
        lower: 'huruf kecil',
        digit: 'angka',
        special: 'simbol',
    };
    return Object.entries(labels)
        .filter(([key]) => props.rules.includes('required: ' + key + ';'))
        .map(([, label]) => label)
        .join(', ');
});
</script>
<template>
    <p v-if="minimum" class="password-hint">
        Gunakan minimal {{ minimum }} karakter<span v-if="parts">
            dengan {{ parts }}</span
        >.
    </p>
</template>
