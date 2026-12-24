<script setup lang="ts">
import AuthLayout from '@/layouts/auth/AuthSimpleLayout.vue';

const {
    title = '',
    description = '',
    mascotPose,
    posterTopAligned = false,
} = defineProps<{
    title?: string;
    description?: string;
    mascotPose?: 'welcome' | 'thinking';
    posterTopAligned?: boolean;
}>();
</script>

<template>
    <AuthLayout
        :title="title"
        :description="description"
        :mascot-pose="mascotPose"
        :poster-top-aligned="posterTopAligned"
    >
        <slot />
    </AuthLayout>
</template>
