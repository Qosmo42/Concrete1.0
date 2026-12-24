<script setup lang="ts">
import { Link, usePage } from '@inertiajs/vue3';
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { login, logout } from '@/routes';
import { useMediaQuery } from '@vueuse/core';
import CompetitionNav from '@/components/public/CompetitionNav.vue';
import AnnouncementNav from '@/components/public/AnnouncementNav.vue';
import { index as competitionIndex } from '@/routes/competitions';
import BrandWordmark from '@/components/public/BrandWordmark.vue';

const page = usePage();
const isOpen = ref(false);
const menuButton = useTemplateRef<HTMLButtonElement>('menuButton');
const user = computed(() => page.props.auth.user);
const currentPath = computed(
    () => page.url.split(/[?#]/)[0]?.replace(/\/+$/, '') || '/',
);
const desktop = useMediaQuery('(min-width: 80rem)');
const isActive = (href: string): boolean => {
    const path = href.split('?')[0] || '/';
    if (path === '/') return currentPath.value === '/';
    if (path === competitionIndex.url() || path === '/announcements')
        return (
            currentPath.value === path ||
            currentPath.value.startsWith(`${path}/`)
        );
    return currentPath.value === path;
};
const dashboardHref = computed(() => page.props.auth.dashboardUrl ?? '/');

watch([() => page.url, desktop], () => {
    isOpen.value = false;
});

const closeMenu = async (): Promise<void> => {
    isOpen.value = false;
    await nextTick();
    menuButton.value?.focus();
};

const links = [
    { label: 'Beranda', href: '/' },
    { label: 'Tentang', href: '/about' },
    { label: 'Perlombaan', href: competitionIndex.url() },
    { label: 'Jadwal', href: '/timeline' },
    { label: 'Pengumuman', href: '/announcements' },
    { label: 'FAQ', href: '/faq' },
    { label: 'Kontak', href: '/contact' },
];
</script>

<template>
    <header class="public-navbar">
        <div
            class="public-container flex min-h-[76px] items-center justify-between gap-4"
        >
            <Link
                href="/"
                aria-label="PLAI COLLECTIVA, beranda"
                class="shrink-0"
                ><BrandWordmark
            /></Link>
            <nav
                v-if="desktop"
                aria-label="Navigasi utama"
                class="hidden items-center gap-4 xl:flex"
            >
                <template v-for="link in links" :key="link.href">
                    <CompetitionNav
                        v-if="link.href === competitionIndex.url()"
                        :active="isActive(link.href)"
                        :current-path="currentPath"
                    />
                    <AnnouncementNav
                        v-else-if="link.href === '/announcements'"
                        :active="isActive(link.href)"
                        :current-path="currentPath"
                    />
                    <Link
                        v-else
                        :href="link.href"
                        class="public-nav-link"
                        :aria-current="isActive(link.href) ? 'page' : undefined"
                        :data-active="isActive(link.href) || undefined"
                        >{{ link.label }}</Link
                    >
                </template>
            </nav>
            <div class="hidden items-center gap-3 xl:flex">
                <template v-if="user">
                    <a
                        :href="dashboardHref"
                        class="public-button public-button--gold"
                        >{{
                            user.role === 'admin'
                                ? 'Area panitia'
                                : 'Area peserta'
                        }}</a
                    >
                    <Link
                        :href="logout()"
                        method="post"
                        as="button"
                        class="public-nav-link min-h-11"
                        >Keluar</Link
                    >
                </template>
                <template v-else>
                    <Link :href="login()" class="public-nav-link">Masuk</Link>
                    <Link
                        v-if="page.props.auth.canRegister"
                        href="/register"
                        class="public-button public-button--gold"
                        >Buat akun</Link
                    >
                </template>
            </div>
            <button
                type="button"
                ref="menuButton"
                class="public-menu-toggle xl:hidden"
                :aria-expanded="isOpen"
                aria-controls="public-mobile-nav"
                @click="isOpen = !isOpen"
                @keydown.esc="closeMenu"
            >
                <span class="sr-only"
                    >{{ isOpen ? 'Tutup' : 'Buka' }} menu navigasi</span
                >
                <span aria-hidden="true">{{ isOpen ? '×' : '☰' }}</span>
            </button>
        </div>
        <Transition name="mobile-nav">
            <nav
                v-if="isOpen"
                id="public-mobile-nav"
                aria-label="Navigasi seluler"
                class="max-h-[calc(100dvh-76px)] overflow-y-auto overscroll-contain border-t-2 border-brand-ink bg-white px-5 py-4 xl:hidden"
                @keydown.esc="closeMenu"
            >
                <div class="public-container flex flex-col items-stretch gap-1">
                    <template v-for="link in links" :key="link.href">
                        <CompetitionNav
                            v-if="link.href === competitionIndex.url()"
                            :active="isActive(link.href)"
                            :current-path="currentPath"
                            mobile
                            @navigate="isOpen = false"
                        />
                        <AnnouncementNav
                            v-else-if="link.href === '/announcements'"
                            :active="isActive(link.href)"
                            :current-path="currentPath"
                            mobile
                            @navigate="isOpen = false"
                        />
                        <Link
                            v-else
                            :href="link.href"
                            class="public-mobile-link"
                            :aria-current="
                                isActive(link.href) ? 'page' : undefined
                            "
                            :data-active="isActive(link.href) || undefined"
                            @start="isOpen = false"
                            >{{ link.label }}</Link
                        >
                    </template>
                    <template v-if="user">
                        <a
                            :href="dashboardHref"
                            class="public-button public-button--gold mt-3 justify-center"
                            >{{
                                user.role === 'admin'
                                    ? 'Area panitia'
                                    : 'Area peserta'
                            }}</a
                        >
                        <Link
                            :href="logout()"
                            method="post"
                            as="button"
                            class="public-mobile-link min-h-11 text-left"
                            >Keluar</Link
                        >
                    </template>
                    <template v-else>
                        <Link :href="login()" class="public-mobile-link mt-2"
                            >Masuk</Link
                        >
                        <Link
                            v-if="page.props.auth.canRegister"
                            href="/register"
                            class="public-button public-button--gold mt-2 justify-center"
                            >Buat akun</Link
                        >
                    </template>
                </div>
            </nav>
        </Transition>
    </header>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
    .mobile-nav-enter-active {
        transition:
            opacity var(--motion-fast),
            transform var(--motion-fast) var(--ease-enter);
    }
    .mobile-nav-enter-from {
        opacity: 0.8;
        transform: translateY(-3px);
    }
}
.public-nav-link[aria-current='page'],
nav :deep(button[data-active='true']) {
    text-decoration: underline;
    text-underline-offset: 0.34em;
    text-decoration-thickness: 0.11em;
}
</style>
