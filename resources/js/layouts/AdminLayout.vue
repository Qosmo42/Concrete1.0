<script setup lang="ts">
import { Head, Link, usePage } from '@inertiajs/vue3';
import { computed, nextTick, ref, useTemplateRef } from 'vue';
import { logout } from '@/routes';
import BrandWordmark from '@/components/public/BrandWordmark.vue';

defineProps<{ title?: string }>();
const page = usePage();
const open = ref(false);
const mobileMenuButton = useTemplateRef<HTMLButtonElement>('mobileMenuButton');
const flash = computed(
    () => (page.props.flash as { status?: string } | undefined)?.status,
);
const navigation = [
    { label: 'Ringkasan', href: '/admin', group: 'Workspace' },
    { label: 'Pendaftaran', href: '/admin/registrations', group: 'Workspace' },
    { label: 'Edisi acara', href: '/admin/events', group: 'Manajemen Acara' },
    {
        label: 'Kompetisi',
        href: '/admin/competitions',
        group: 'Manajemen Acara',
    },
    {
        label: 'Persyaratan',
        href: '/admin/requirements',
        group: 'Manajemen Acara',
    },
    {
        label: 'Timeline',
        href: '/admin/timelines',
        group: 'Konten',
    },
    {
        label: 'Pengumuman',
        href: '/admin/announcements',
        group: 'Konten',
    },
    {
        label: 'Partner',
        href: '/admin/partners',
        group: 'Konten',
    },
    { label: 'Riwayat aktivitas', href: '/admin/activity', group: 'Sistem' },
    { label: 'Pengaturan', href: '/settings/profile', group: 'Sistem' },
];
const active = (href: string) =>
    href === '/admin' ? page.url === href : page.url.startsWith(href);
const closeMobileMenu = async (): Promise<void> => {
    open.value = false;
    await nextTick();
    mobileMenuButton.value?.focus();
};
</script>

<template>
    <Head
        ><meta head-key="robots" name="robots" content="noindex,nofollow"
    /></Head>
    <div class="admin-workspace min-h-screen text-brand-ink">
        <a
            href="#admin-main"
            class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-white focus:p-3"
            >Lewati ke konten</a
        >
        <header
            class="sticky top-0 z-30 flex h-16 items-center justify-between border-b-2 border-brand-ink bg-brand-deep-purple px-4 text-white lg:hidden"
        >
            <button
                type="button"
                ref="mobileMenuButton"
                class="min-h-11 min-w-11 border-2 border-white/70 px-3 font-bold focus-visible:outline-2"
                :aria-expanded="open"
                aria-controls="admin-mobile-nav"
                :aria-label="
                    open
                        ? 'Tutup navigasi administrator'
                        : 'Buka navigasi administrator'
                "
                @click="open = !open"
                @keydown.esc="closeMobileMenu"
            >
                {{ open ? 'Tutup' : 'Menu' }}
            </button>
            <span class="font-bold">PLAI COLLECTIVA · Admin</span>
            <Link
                :href="logout()"
                method="post"
                as="button"
                class="min-h-11 px-2 underline"
                >Keluar</Link
            >
        </header>
        <aside
            class="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r-2 border-brand-ink bg-brand-deep-purple text-white lg:flex"
        >
            <div class="border-b border-white/20 px-5 py-5">
                <BrandWordmark class="text-white" />
                <p
                    class="mt-3 text-xs font-bold tracking-widest text-brand-gold uppercase"
                >
                    Ruang kerja panitia
                </p>
            </div>
            <nav
                aria-label="Navigasi administrator"
                class="flex-1 space-y-6 overflow-y-auto px-3 py-5"
            >
                <div
                    v-for="group in [
                        ...new Set(navigation.map((item) => item.group)),
                    ]"
                    :key="group"
                >
                    <p
                        class="px-3 pb-2 text-xs font-bold tracking-wide text-white/65 uppercase"
                    >
                        {{ group }}
                    </p>
                    <div class="space-y-1">
                        <Link
                            v-for="item in navigation.filter(
                                (entry) => entry.group === group,
                            )"
                            :key="item.href"
                            :href="item.href"
                            :aria-current="
                                active(item.href) ? 'page' : undefined
                            "
                            class="block min-h-11 rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
                            :class="
                                active(item.href)
                                    ? 'bg-white/15 text-brand-gold'
                                    : 'text-white/85 hover:bg-white/10 hover:text-white'
                            "
                            >{{ item.label }}</Link
                        >
                    </div>
                </div>
            </nav>
            <div class="space-y-2 border-t border-white/20 p-4 text-sm">
                <Link href="/settings/profile" class="block underline"
                    >Profil dan keamanan</Link
                ><Link
                    :href="logout()"
                    method="post"
                    as="button"
                    class="min-h-11 w-full text-left underline"
                    >Keluar</Link
                >
            </div>
        </aside>
        <div
            v-if="open"
            id="admin-mobile-nav"
            class="fixed inset-x-0 top-16 z-40 max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-b-2 border-brand-ink bg-brand-deep-purple p-4 text-white lg:hidden"
            @keydown.esc="closeMobileMenu"
        >
            <nav aria-label="Navigasi administrator mobile" class="space-y-1">
                <Link
                    v-for="item in navigation"
                    :key="item.href"
                    :href="item.href"
                    :aria-current="active(item.href) ? 'page' : undefined"
                    class="block min-h-11 border-2 px-3 py-2 font-semibold"
                    :class="
                        active(item.href)
                            ? 'border-brand-gold bg-brand-gold text-brand-ink'
                            : 'border-transparent'
                    "
                    @click="open = false"
                    >{{ item.label }}</Link
                ><Link
                    href="/settings/security"
                    class="block min-h-11 px-3 py-2 underline"
                    @click="open = false"
                    >Keamanan</Link
                >
            </nav>
        </div>
        <main id="admin-main" class="min-w-0 lg:ml-64">
            <div
                class="hidden h-16 items-center justify-between border-b-2 border-brand-ink bg-white px-8 lg:flex"
            >
                <div>
                    <p class="text-xs text-slate-600">
                        PLAI COLLECTIVA · Ruang panitia
                    </p>
                    <p class="font-semibold">
                        {{
                            title ||
                            navigation.find((item) => active(item.href))
                                ?.label ||
                            'Ruang kerja panitia'
                        }}
                    </p>
                </div>
                <Link href="/settings/security" class="underline"
                    >Keamanan akun</Link
                >
            </div>
            <div class="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
                <div
                    v-if="flash"
                    role="status"
                    class="border-2 border-brand-ink bg-[#e8f4e9] px-4 py-3 font-semibold"
                >
                    {{ flash }}
                </div>
                <slot />
            </div>
        </main>
    </div>
</template>
