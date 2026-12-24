<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import CompetitionCard from '@/components/public/CompetitionCard.vue';
import SectionHeading from '@/components/public/SectionHeading.vue';
import type {
    CategoryPreview,
    PublicCompetition,
    PublicEvent,
    PublicMeta,
} from '@/types/public';

defineProps<{
    event: PublicEvent | null;
    competitions: PublicCompetition[];
    categoryPreviews: CategoryPreview[];
    meta: PublicMeta;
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
            <p class="public-eyebrow">
                TENTANG COLLECTIVA <span v-if="event">· {{ event.year }}</span>
            </p>
            <h1
                class="mt-4 max-w-4xl font-display text-5xl leading-tight text-brand-deep-purple sm:text-7xl"
            >
                Ide besar. Aksi nyata.
            </h1>
            <p class="mt-6 max-w-2xl text-lg leading-8 text-brand-ink/80">
                Saatnya menunjukkan kemampuan, mencoba hal baru, dan berkarya
                bersama. PLAI COLLECTIVA membuka ruang kompetisi dan kolaborasi
                bagi pelajar SMA, SMK, MA, dan sederajat.
            </p>
        </div>
        <span class="hero-spark" aria-hidden="true">✳</span>
    </section>
    <section
        class="public-section public-container grid gap-10 lg:grid-cols-[1.2fr_.8fr]"
    >
        <article>
            <SectionHeading
                eyebrow="KREATIVITAS · KOMPETISI · KOLABORASI"
                title="Belajar sambil berkarya."
            />
            <p class="mt-6 max-w-3xl text-lg leading-8 text-brand-ink/80">
                Melalui beragam arena, peserta dapat mengeksplorasi minat,
                bekerja bersama, dan memperoleh pengalaman berkompetisi. PLAI
                COLLECTIVA {{ event?.year }} diselenggarakan oleh Politeknik
                Artificial Intelligence Budi Mulia Dua.
            </p>
            <p
                v-if="event?.description"
                class="mt-4 max-w-3xl leading-7 whitespace-pre-line text-brand-ink/75"
            >
                {{ event.description }}
            </p>
            <p v-else class="mt-4 max-w-3xl leading-7 text-brand-ink/75">
                Informasi edisi dan kegiatan resmi akan diperbarui setelah
                diumumkan penyelenggara.
            </p>
        </article>
        <aside
            class="border-2 border-brand-ink bg-brand-lavender p-6 shadow-[6px_6px_0_#22353B] sm:p-8"
        >
            <p class="public-eyebrow">PENYELENGGARA</p>
            <h2 class="mt-4 font-display text-2xl text-brand-deep-purple">
                Politeknik Artificial Intelligence Budi Mulia Dua
            </h2>
            <p class="mt-4 leading-7 text-brand-ink/80">
                Punya pertanyaan tentang kegiatan atau pendaftaran?
                <Link href="/contact" class="festival-link"
                    >Hubungi panitia COLLECTIVA.</Link
                >
            </p>
        </aside>
    </section>
    <section class="public-section bg-brand-lavender/55">
        <div class="public-container">
            <SectionHeading
                eyebrow="ARENA PERLOMBAAN"
                title="Pilih tempatmu berkarya."
                description="Nama dan kategori berikut telah dikonfirmasi. Ketentuan rinci hanya ditampilkan setelah dipublikasikan."
            />
            <div class="mt-9 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                <CompetitionCard
                    v-for="category in competitions.length
                        ? competitions
                        : categoryPreviews"
                    :key="category.slug"
                    :competition="category"
                    :preview="!competitions.length"
                />
            </div>
            <div class="mt-9 flex flex-wrap gap-4">
                <Link
                    href="/competitions"
                    class="public-button public-button--gold"
                    >Eksplorasi perlombaan
                    <span aria-hidden="true">↗</span></Link
                >
                <Link href="/faq" class="public-inline-link"
                    >Pertanyaan umum</Link
                >
            </div>
        </div>
    </section>
</template>
