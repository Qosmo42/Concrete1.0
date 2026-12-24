<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import SectionHeading from '@/components/public/SectionHeading.vue';
import WhatsAppIcon from '@/components/public/WhatsAppIcon.vue';
import type { PublicEvent, PublicMeta } from '@/types/public';

const props = defineProps<{
    event: PublicEvent | null;
    meta: PublicMeta;
    contactPersons: { name: string; phone: string; whatsapp: string }[];
}>();
</script>

<template>
    <Head :title="meta.title">
        <meta
            head-key="description"
            name="description"
            :content="meta.description"
        />
        <link head-key="canonical" rel="canonical" :href="meta.canonical" />
        <meta head-key="robots" name="robots" :content="meta.robots" />
    </Head>
    <section class="public-page-hero public-page-hero--gold">
        <div class="public-container relative z-10">
            <p class="public-eyebrow">HUBUNGI PENYELENGGARA</p>
            <h1
                class="mt-4 font-display text-5xl text-brand-deep-purple sm:text-7xl"
            >
                Ada yang ingin ditanyakan?
            </h1>
            <p class="mt-5 max-w-2xl text-lg leading-8 text-brand-ink/80">
                {{
                    contactPersons.length
                        ? 'Kamu bisa bertanya langsung kepada panitia melalui WhatsApp.'
                        : 'Temukan informasi dari penyelenggara COLLECTIVA di sini.'
                }}
            </p>
        </div>
    </section>
    <section
        class="public-section public-container grid gap-8 lg:grid-cols-[1fr_.8fr]"
    >
        <div class="min-w-0 py-2">
            <SectionHeading
                eyebrow="Penyelenggara"
                title="Panitia COLLECTIVA"
            />
            <h2 class="mt-6 font-display text-2xl text-brand-deep-purple">
                Politeknik Artificial Intelligence Budi Mulia Dua
            </h2>
            <p
                v-if="contactPersons.length"
                class="mt-4 leading-7 text-brand-ink/75"
            >
                Pilih salah satu kontak untuk bertanya tentang lomba atau
                kegiatan festival.
            </p>
            <div
                class="mt-7 border-2 border-brand-deep-purple bg-brand-lavender/40 p-5"
            >
                <h3 class="font-display text-lg text-brand-deep-purple">
                    Kontak resmi panitia
                </h3>
                <p class="mt-2 text-sm leading-6 text-brand-ink/75">
                    Untuk pertanyaan kegiatan, bantuan akun, atau permintaan
                    terkait data pribadi.
                </p>
                <a
                    href="mailto:collectiva@plai.ac.id"
                    class="mt-3 inline-block font-bold break-all text-brand-deep-purple underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                    >collectiva@plai.ac.id</a
                >
            </div>
            <div class="mt-7 grid gap-3 sm:grid-cols-2">
                <a
                    v-for="person in props.contactPersons"
                    :key="person.whatsapp"
                    :href="`https://wa.me/${person.whatsapp}`"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="public-button public-button--gold justify-between text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-purple"
                >
                    <span
                        ><span class="block text-xs tracking-wider uppercase"
                            >Chat WhatsApp</span
                        >{{ person.name
                        }}<span class="block text-sm font-normal">{{
                            person.phone
                        }}</span></span
                    ><WhatsAppIcon class="h-7 w-7 shrink-0" />
                </a>
            </div>
            <p
                v-if="event?.venue"
                class="mt-4 border-l-4 border-brand-gold pl-4 leading-7"
            >
                <strong>Lokasi acara:</strong> {{ event.venue }}
            </p>
        </div>
        <aside class="bg-brand-deep-purple p-6 text-white sm:p-8">
            <p class="public-eyebrow text-brand-gold">BUTUH INFORMASI?</p>
            <h2 class="mt-4 font-display text-2xl">Ikuti informasi resmi.</h2>
            <p class="mt-4 leading-7 text-white/80">
                Baca jawaban yang tersedia atau pantau pengumuman untuk kabar
                terbaru.
            </p>
            <div class="mt-7 flex flex-col items-start gap-4">
                <Link href="/faq" class="public-button public-button--gold"
                    >Lihat FAQ <span aria-hidden="true">↗</span></Link
                >
                <Link
                    href="/announcements"
                    class="text-sm font-bold underline decoration-brand-gold underline-offset-4"
                    >Buka pengumuman</Link
                >
            </div>
        </aside>
    </section>
</template>
