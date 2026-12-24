<script setup lang="ts">
import { Link, usePage } from '@inertiajs/vue3';
import {
    Bell,
    CalendarDays,
    ClipboardList,
    LayoutDashboard,
    LogOut,
    Megaphone,
    Menu,
    Settings,
    Trophy,
    UserRound,
    X,
} from '@lucide/vue';
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import BrandWordmark from '@/components/public/BrandWordmark.vue';
import { logout } from '@/routes';

defineProps<{ title?: string }>();

const page = usePage();
const mobileOpen = ref(false);
const notificationOpen = ref(false);
const mobileMenuButton = useTemplateRef<HTMLButtonElement>('mobileMenuButton');
const notificationButton =
    useTemplateRef<HTMLButtonElement>('notificationButton');
const user = computed(() => page.props.auth.user);
const dashboardHref = computed(
    () => page.props.auth.dashboardUrl ?? '/dashboard',
);
const flashStatus = computed(() => page.props.flash?.status);
const announcements = computed(
    () =>
        (page.props.participantAnnouncements ?? []) as {
            title: string;
            slug: string;
            publishedAt: string;
        }[],
);
const navigation = computed(() => [
    {
        label: 'Beranda',
        href: dashboardHref.value,
        icon: LayoutDashboard,
        group: 'Utama',
    },
    {
        label: 'Pendaftaran Saya',
        href: '/registrations',
        icon: ClipboardList,
        group: 'Utama',
    },
    {
        label: 'Perlombaan',
        href: '/participant/competitions',
        icon: Trophy,
        group: 'Informasi',
    },
    {
        label: 'Jadwal',
        href: '/participant/schedule',
        icon: CalendarDays,
        group: 'Informasi',
    },
    {
        label: 'Pengumuman',
        href: '/participant/announcements',
        icon: Megaphone,
        group: 'Informasi',
    },
    {
        label: 'Profil',
        href: '/participant/profile',
        icon: UserRound,
        group: 'Akun',
    },
    {
        label: 'Pengaturan',
        href: '/settings/profile',
        icon: Settings,
        group: 'Akun',
    },
]);
const pageTitle = computed(() => {
    const current = navigation.value.find((item) =>
        item.href === dashboardHref.value
            ? page.url === item.href
            : page.url.startsWith(item.href),
    );

    return current?.label ?? 'Area Peserta';
});
const isActive = (href: string) =>
    href === dashboardHref.value
        ? page.url === href
        : page.url.startsWith(href);
const closeMobileMenu = async (): Promise<void> => {
    mobileOpen.value = false;
    await nextTick();
    mobileMenuButton.value?.focus();
};
const closeNotifications = async (): Promise<void> => {
    notificationOpen.value = false;
    await nextTick();
    notificationButton.value?.focus();
};

watch(
    () => page.url,
    () => {
        mobileOpen.value = false;
        notificationOpen.value = false;
    },
);
</script>

<template>
    <div
        class="participant-workspace min-h-screen text-brand-ink md:flex md:h-screen md:overflow-hidden"
    >
        <a
            href="#main-content"
            class="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:border-2 focus:border-brand-ink focus:bg-brand-gold focus:p-3 focus:font-bold"
            >Lewati ke konten utama</a
        >
        <aside
            class="hidden w-64 shrink-0 bg-white md:flex md:h-full md:flex-col md:overflow-hidden"
        >
            <a
                :href="dashboardHref"
                class="flex min-h-20 items-center border-b border-brand-ink/10 px-5"
            >
                <BrandWordmark />
            </a>

            <nav
                aria-label="Navigasi peserta"
                class="flex-1 space-y-7 px-3 py-6"
            >
                <section
                    v-for="group in ['Utama', 'Informasi', 'Akun']"
                    :key="group"
                >
                    <h2
                        class="px-3 pb-2 text-xs font-extrabold tracking-[0.12em] text-brand-ink/65 uppercase"
                    >
                        {{ group }}
                    </h2>
                    <ul class="space-y-1">
                        <li
                            v-for="item in navigation.filter(
                                (entry) => entry.group === group,
                            )"
                            :key="item.href"
                        >
                            <a
                                :href="item.href"
                                :aria-current="
                                    isActive(item.href) ? 'page' : undefined
                                "
                                class="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                                :class="
                                    isActive(item.href)
                                        ? 'bg-brand-lavender text-brand-deep-purple'
                                        : 'hover:bg-white hover:text-brand-purple'
                                "
                            >
                                <component
                                    :is="item.icon"
                                    class="size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>{{ item.label }}</span>
                            </a>
                        </li>
                    </ul>
                </section>
            </nav>

            <div class="border-t border-brand-ink/10 p-4">
                <p class="truncate text-sm font-bold">{{ user?.name }}</p>
                <p class="mt-1 text-xs text-brand-ink/70">Akun peserta</p>
                <Link
                    :href="logout()"
                    method="post"
                    as="button"
                    class="mt-4 flex min-h-10 w-full items-center gap-2 text-left text-sm font-bold text-brand-deep-purple underline underline-offset-4"
                >
                    <LogOut class="size-4" aria-hidden="true" /> Keluar
                </Link>
            </div>
        </aside>

        <div class="min-w-0 flex-1 md:h-full md:overflow-y-auto">
            <header
                class="sticky top-0 z-30 flex min-h-16 items-center justify-between border-b border-brand-ink/10 bg-white/95 px-4 backdrop-blur sm:px-6"
            >
                <div class="flex items-center gap-3">
                    <button
                        type="button"
                        ref="mobileMenuButton"
                        class="inline-flex size-11 items-center justify-center rounded-full border border-brand-ink/15 bg-white md:hidden"
                        :aria-expanded="mobileOpen"
                        aria-controls="participant-mobile-navigation"
                        :aria-label="
                            mobileOpen ? 'Tutup navigasi' : 'Buka navigasi'
                        "
                        @click="mobileOpen = !mobileOpen"
                        @keydown.esc="closeMobileMenu"
                    >
                        <X
                            v-if="mobileOpen"
                            class="size-5"
                            aria-hidden="true"
                        />
                        <Menu v-else class="size-5" aria-hidden="true" />
                    </button>
                    <span class="md:hidden"><BrandWordmark /></span>
                    <div class="hidden md:block">
                        <p
                            class="text-xs font-bold tracking-wide text-brand-purple uppercase"
                        >
                            PLAI COLLECTIVA · {{ pageTitle }}
                        </p>
                        <p v-if="title" class="text-sm">{{ title }}</p>
                    </div>
                </div>
                <div class="flex items-center gap-3">
                    <div class="relative">
                        <button
                            type="button"
                            ref="notificationButton"
                            class="inline-flex size-11 items-center justify-center rounded-full border border-brand-purple/30 bg-brand-lavender text-brand-deep-purple hover:bg-brand-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                            aria-label="Lihat pengumuman acara"
                            aria-controls="participant-notifications"
                            :aria-expanded="notificationOpen"
                            @click="notificationOpen = !notificationOpen"
                            @keydown.esc.stop="closeNotifications"
                        >
                            <Bell class="size-5" aria-hidden="true" />
                        </button>
                        <div
                            v-if="notificationOpen"
                            id="participant-notifications"
                            class="absolute top-full right-0 z-50 mt-2 w-[min(21rem,calc(100vw-2rem))] border-2 border-brand-deep-purple bg-white p-4 shadow-brutal"
                            role="region"
                            aria-label="Pengumuman acara"
                            @keydown.esc.stop="closeNotifications"
                        >
                            <div
                                class="flex items-center justify-between gap-3 border-b border-brand-ink/15 pb-3"
                            >
                                <h2
                                    class="font-display text-base text-brand-deep-purple"
                                >
                                    Kabar acara
                                </h2>
                                <button
                                    type="button"
                                    class="text-sm font-bold underline underline-offset-4"
                                    @click="closeNotifications"
                                >
                                    Tutup
                                </button>
                            </div>
                            <ul
                                v-if="announcements.length"
                                class="max-h-72 divide-y divide-brand-ink/10 overflow-y-auto"
                            >
                                <li
                                    v-for="item in announcements"
                                    :key="item.slug"
                                    class="py-3"
                                >
                                    <Link
                                        :href="`/participant/announcements/${item.slug}`"
                                        class="block text-sm font-bold text-brand-deep-purple underline-offset-4 hover:underline"
                                        >{{ item.title }}</Link
                                    >
                                </li>
                            </ul>
                            <p v-else class="py-4 text-sm">
                                Belum ada pengumuman resmi.
                            </p>
                            <Link
                                href="/participant/announcements"
                                class="inline-flex min-h-11 items-center text-sm font-bold text-brand-deep-purple underline underline-offset-4"
                                >Lihat semua pengumuman</Link
                            >
                        </div>
                    </div>
                    <Link
                        href="/participant/profile"
                        class="hidden max-w-48 truncate text-sm font-semibold underline underline-offset-4 sm:block"
                        >{{ user?.name }}</Link
                    >
                    <Link
                        :href="logout()"
                        method="post"
                        as="button"
                        aria-label="Keluar"
                        class="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-brand-ink/10 bg-white px-3 text-sm font-bold hover:bg-brand-lavender focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple md:hidden"
                    >
                        <LogOut class="size-4" aria-hidden="true" /><span
                            class="hidden sm:inline"
                            >Keluar</span
                        >
                    </Link>
                </div>
            </header>

            <nav
                v-if="mobileOpen"
                id="participant-mobile-navigation"
                aria-label="Navigasi peserta seluler"
                class="border-b border-brand-ink/10 bg-white px-4 py-4 md:hidden"
                @keydown.esc="closeMobileMenu"
            >
                <ul class="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    <li v-for="item in navigation" :key="item.href">
                        <a
                            :href="item.href"
                            :aria-current="
                                isActive(item.href) ? 'page' : undefined
                            "
                            class="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold"
                            :class="
                                isActive(item.href)
                                    ? 'bg-brand-lavender text-brand-deep-purple'
                                    : 'hover:bg-brand-lavender/50'
                            "
                            @click="mobileOpen = false"
                        >
                            <component
                                :is="item.icon"
                                class="size-4"
                                aria-hidden="true"
                            />{{ item.label }}
                        </a>
                    </li>
                </ul>
            </nav>

            <main
                id="main-content"
                class="mx-auto w-full max-w-[1440px] p-4 sm:p-6 lg:p-8"
            >
                <div
                    v-if="flashStatus"
                    class="mb-6 border-2 border-brand-ink bg-brand-gold/60 px-4 py-3 font-semibold"
                    role="status"
                    aria-live="polite"
                >
                    {{ flashStatus }}
                </div>
                <slot />
                <nav
                    aria-label="Dokumen layanan"
                    class="mt-10 flex flex-wrap gap-4 border-t border-brand-ink/15 pt-5 text-sm"
                >
                    <Link
                        href="/privacy-policy"
                        class="font-semibold text-brand-purple underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-brand-purple"
                        >Kebijakan Privasi</Link
                    >
                    <Link
                        href="/terms-of-service"
                        class="font-semibold text-brand-purple underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-brand-purple"
                        >Syarat dan Ketentuan</Link
                    >
                </nav>
            </main>
        </div>
    </div>
</template>
