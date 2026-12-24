<script setup lang="ts">
import { Head } from '@inertiajs/vue3';
import LegalDocumentContent, {
    type LegalDocumentView,
} from '@/components/public/LegalDocumentContent.vue';

defineProps<{ document: LegalDocumentView }>();
</script>

<template>
    <Head title="Syarat dan Ketentuan" />
    <LegalDocumentContent
        :document="document"
        other-href="/privacy-policy"
        other-label="Kebijakan Privasi"
    />
</template>
