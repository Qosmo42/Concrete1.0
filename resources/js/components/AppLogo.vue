<script setup lang="ts">
import { usePage } from '@inertiajs/vue3';
import AppLogoIcon from '@/components/AppLogoIcon.vue';
import BrandWordmark from '@/components/public/BrandWordmark.vue';

const page = usePage();
const name = page.props.name;
const isParticipant = page.props.auth.user?.role === 'participant';
</script>

<template>
    <BrandWordmark v-if="isParticipant" />
    <template v-else>
        <div
            class="flex aspect-square size-8 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground"
        >
            <AppLogoIcon
                class="size-5 fill-current text-white dark:text-black"
            />
        </div>
        <div class="ml-1 grid flex-1 text-left text-sm">
            <span class="mb-0.5 truncate leading-tight font-semibold">{{
                name
            }}</span>
        </div>
    </template>
</template>
