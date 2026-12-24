<script setup lang="ts">
import PublicFooter from '@/components/public/PublicFooter.vue';
import PublicNavbar from '@/components/public/PublicNavbar.vue';
import WelcomeAnnouncement from '@/components/public/WelcomeAnnouncement.vue';

defineProps<{ title?: string }>();
</script>

<template>
    <div class="min-h-screen bg-white text-brand-ink">
        <a href="#main-content" class="public-skip-link">
            Lewati ke konten utama
        </a>
        <PublicNavbar />
        <main id="main-content" class="relative" tabindex="-1">
            <slot />
        </main>
        <PublicFooter />
        <WelcomeAnnouncement />
    </div>
</template>

<style scoped>
main :deep(.public-page-hero--schedule) {
    padding-block: clamp(3.5rem, 6vw, 5rem);
}
main :deep(h1) {
    text-wrap: balance;
    overflow-wrap: anywhere;
}
@media (prefers-reduced-motion: no-preference) {
    main :deep(.public-page-hero > .public-container),
    main :deep(.competition-detail-hero__grid) {
        animation: page-arrival var(--motion-enter) var(--ease-enter);
    }
    @keyframes page-arrival {
        from {
            opacity: 0.88;
            transform: translateY(5px);
        }
        to {
            opacity: 1;
            transform: translateY(0);
        }
    }
}
@supports (interpolate-size: allow-keywords) and
    selector(details::details-content) {
    @media (prefers-reduced-motion: no-preference) {
        main :deep(.faq-item) {
            interpolate-size: allow-keywords;
        }
        main :deep(.faq-item::details-content) {
            block-size: 0;
            overflow: clip;
            transition:
                block-size var(--motion-standard) var(--ease-enter),
                content-visibility var(--motion-standard) allow-discrete;
        }
        main :deep(.faq-item[open]::details-content) {
            block-size: auto;
        }
    }
}
</style>
