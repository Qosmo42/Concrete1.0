<script setup lang="ts">
import { Head } from '@inertiajs/vue3';
import AppearanceTabs from '@/components/AppearanceTabs.vue';
import Heading from '@/components/Heading.vue';
import { edit } from '@/routes/appearance';

defineOptions({
    layout: {
        breadcrumbs: [
            {
                title: 'Tampilan',
                href: edit(),
            },
        ],
    },
});
</script>

<template>
    <Head title="Tampilan akun" />

    <h1 class="sr-only">Tampilan akun</h1>

    <div class="space-y-6">
        <Heading
            variant="small"
            title="Tampilan akun"
            description="Pilih tampilan yang paling nyaman untukmu."
        />
        <AppearanceTabs />
    </div>
</template>
