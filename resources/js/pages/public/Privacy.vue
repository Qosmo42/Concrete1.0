<script setup lang="ts">
import { Head } from '@inertiajs/vue3';
import LegalDocumentContent, {
    type LegalDocumentView,
} from '@/components/public/LegalDocumentContent.vue';

defineProps<{ document: LegalDocumentView }>();
</script>

<template>
    <Head title="Kebijakan Privasi" />
    <LegalDocumentContent
        :document="document"
        other-href="/terms-of-service"
        other-label="Syarat dan Ketentuan"
    />
</template>
