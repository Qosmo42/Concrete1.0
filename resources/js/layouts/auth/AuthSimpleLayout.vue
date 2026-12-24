<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import BrandWordmark from '@/components/public/BrandWordmark.vue';
import FestivalPrint from '@/components/FestivalPrint.vue';
import PercikPose from '@/components/public/PercikPose.vue';
import '../../../css/auth.css';
import { home } from '@/routes';

defineProps<{
    title?: string;
    description?: string;
    mascotPose?: 'welcome' | 'thinking';
    posterTopAligned?: boolean;
}>();
</script>

<template>
    <Head
        ><meta head-key="robots" name="robots" content="noindex,nofollow"
    /></Head>
    <div
        class="festival-auth"
        :class="{ 'festival-auth--split-scroll': posterTopAligned }"
    >
        <header class="auth-masthead">
            <Link :href="home()" aria-label="PLAI COLLECTIVA, beranda"
                ><BrandWordmark
            /></Link>
        </header>
        <div class="auth-spread">
            <aside
                class="auth-poster"
                :class="{ 'auth-poster--top': posterTopAligned }"
                aria-label="PLAI COLLECTIVA"
            >
                <div class="auth-poster-title">
                    <p>Festival kompetisi pelajar</p>
                    <strong>COLLECTIVA</strong>
                </div>
                <PercikPose
                    v-if="mascotPose"
                    :pose="mascotPose"
                    class="auth-mascot-pose"
                />
                <FestivalPrint v-else />
                <p class="auth-credit">
                    Politeknik Artificial Intelligence<br />Budi Mulia Dua
                </p>
            </aside>
            <main class="auth-main">
                <div class="auth-form">
                    <h1 :key="title">{{ title }}</h1>
                    <p class="auth-description">{{ description }}</p>
                    <slot />
                </div>
            </main>
        </div>
    </div>
</template>
