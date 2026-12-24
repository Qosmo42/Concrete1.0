<script setup lang="ts">
import { Link, usePage } from '@inertiajs/vue3';
import { computed } from 'vue';
import BrandWordmark from '@/components/public/BrandWordmark.vue';
import WhatsAppIcon from '@/components/public/WhatsAppIcon.vue';
import type { CompetitionNavigation } from '@/types/public';
import { show } from '@/routes/competitions';

const page = usePage<{ competitionNavigation: CompetitionNavigation }>();
const contactPersons = computed(
    () =>
        (page.props.contactPersons as
            | { name: string; phone: string; whatsapp: string }[]
            | undefined) ?? [],
);
</script>

<template>
    <footer
        class="public-footer border-t-2 border-brand-ink bg-[#1e1338] text-white"
    >
        <div
            class="public-container grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1.15fr] lg:py-16"
        >
            <div>
                <Link href="/" aria-label="PLAI COLLECTIVA, beranda"
                    ><BrandWordmark
                /></Link>
                <p class="mt-4 font-display text-lg tracking-tight text-white">
                    PLAI COLLECTIVA
                </p>
                <p class="mt-2 max-w-sm text-sm leading-7 text-white/85">
                    Platform resmi kompetisi tahunan tingkat SMA, SMK, MA, dan
                    sederajat untuk bidang keamanan siber, esports, inovasi
                    teknologi, serta musik.
                </p>
                <p class="mt-4 text-sm font-bold text-brand-gold">
                    Politeknik Artificial Intelligence Budi Mulia Dua
                </p>
                <p class="mt-1 text-xs leading-6 text-white/75">
                    Informasi edisi dan jadwal mengikuti pengumuman resmi
                    panitia.
                </p>
            </div>
            <div>
                <h2
                    class="font-display text-sm tracking-wide text-brand-gold uppercase"
                >
                    Navigasi Utama
                </h2>
                <ul class="mt-4 space-y-3 text-sm">
                    <li><Link href="/" class="footer-link">Beranda</Link></li>
                    <li>
                        <Link href="/about" class="footer-link"
                            >Tentang COLLECTIVA</Link
                        >
                    </li>
                    <li>
                        <Link href="/competitions" class="footer-link"
                            >Cabang Lomba</Link
                        >
                    </li>
                    <li>
                        <Link href="/timeline" class="footer-link"
                            >Jadwal Resmi</Link
                        >
                    </li>
                    <li>
                        <a href="/#partner" class="footer-link"
                            >Sponsor &amp; Partner</a
                        >
                    </li>
                    <li><Link href="/faq" class="footer-link">FAQ</Link></li>
                    <li>
                        <Link href="/privacy-policy" class="footer-link"
                            >Kebijakan Privasi</Link
                        >
                    </li>
                    <li>
                        <Link href="/terms-of-service" class="footer-link"
                            >Ketentuan Layanan</Link
                        >
                    </li>
                </ul>
            </div>
            <div v-if="page.props.competitionNavigation?.items.length">
                <h2
                    class="font-display text-sm tracking-wide text-brand-gold uppercase"
                >
                    Arena perlombaan
                </h2>
                <ul class="mt-4 space-y-3 text-sm text-white/85">
                    <li
                        v-for="item in page.props.competitionNavigation.items"
                        :key="item.slug"
                    >
                        <Link
                            :href="show.url(encodeURIComponent(item.slug))"
                            class="footer-link"
                            >{{ item.name }}</Link
                        >
                    </li>
                </ul>
            </div>
            <div>
                <h2
                    class="font-display text-sm tracking-wide text-brand-gold uppercase"
                >
                    Informasi & Kontak Resmi
                </h2>
                <ul class="mt-4 space-y-3 text-sm">
                    <li>
                        <Link href="/announcements" class="footer-link"
                            >Pengumuman Panitia</Link
                        >
                    </li>
                    <li>
                        <Link href="/contact" class="footer-link"
                            >Halaman Kontak Resmi</Link
                        >
                    </li>
                </ul>
                <p
                    v-if="contactPersons.length"
                    class="mt-4 text-xs leading-6 text-white/75"
                >
                    Hubungi contact person resmi melalui WhatsApp.
                </p>
                <div v-if="contactPersons.length" class="mt-4 grid gap-2">
                    <a
                        v-for="person in contactPersons"
                        :key="person.whatsapp"
                        :href="`https://wa.me/${person.whatsapp}`"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="footer-link inline-flex w-fit items-center gap-2 text-sm text-brand-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                        ><WhatsAppIcon class="h-4 w-4 shrink-0" />
                        {{ person.name }}</a
                    >
                </div>
            </div>
        </div>
        <div class="border-t border-white/20">
            <div
                class="public-container flex flex-col gap-2 py-5 text-xs text-white/75 sm:flex-row sm:items-center sm:justify-between"
            >
                <span>© {{ new Date().getFullYear() }} PLAI COLLECTIVA</span>
                <span>Politeknik Artificial Intelligence Budi Mulia Dua</span>
            </div>
        </div>
    </footer>
</template>
