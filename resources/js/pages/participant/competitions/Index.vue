<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3';
import ParticipantLayout from '@/layouts/ParticipantLayout.vue';

defineOptions({ layout: ParticipantLayout });

defineProps<{
    event: { name: string; year: number } | null;
    competitions: {
        name: string;
        slug: string;
        description: string | null;
        registrationStatus: string;
        registrationReason: string | null;
        registrationAvailable: boolean;
        startUrl: string;
    }[];
}>();
</script>

<template>
    <Head title="Perlombaan Peserta" />
    <main class="mx-auto max-w-6xl space-y-7">
        <header class="border-l-4 border-brand-gold pl-5">
            <p
                class="text-sm font-bold tracking-wide text-brand-purple uppercase"
            >
                {{
                    event ? `${event.name} · ${event.year}` : 'PLAI COLLECTIVA'
                }}
            </p>
            <h1 class="mt-2 font-display text-3xl text-brand-deep-purple">
                Perlombaan
            </h1>
            <p class="mt-2 text-brand-ink/75">
                Lihat perlombaan resmi dan status pendaftarannya dari area
                peserta.
            </p>
        </header>

        <ul v-if="competitions.length" class="grid gap-5 md:grid-cols-2">
            <li v-for="item in competitions" :key="item.slug">
                <article
                    class="flex h-full flex-col border-2 border-brand-ink bg-white p-6 shadow-brutal"
                >
                    <p
                        class="text-xs font-extrabold tracking-widest text-brand-purple uppercase"
                    >
                        {{ item.registrationStatus }}
                    </p>
                    <h2
                        class="mt-3 font-display text-2xl text-brand-deep-purple"
                    >
                        {{ item.name }}
                    </h2>
                    <p
                        v-if="item.description"
                        class="mt-3 flex-1 text-sm leading-6"
                    >
                        {{ item.description }}
                    </p>
                    <p
                        v-if="
                            item.registrationReason &&
                            !item.registrationAvailable
                        "
                        class="mt-4 text-sm text-brand-ink/75"
                    >
                        {{ item.registrationReason }}
                    </p>
                    <div
                        class="mt-6 flex flex-wrap items-center justify-between gap-3"
                    >
                        <Link
                            :href="`/participant/competitions/${encodeURIComponent(item.slug)}`"
                            class="inline-flex min-h-11 items-center font-bold text-brand-purple underline underline-offset-4"
                        >
                            Lihat detail lomba
                        </Link>
                        <a
                            :href="item.startUrl"
                            class="public-button public-button--gold inline-flex min-h-11 items-center justify-center"
                            :aria-label="`Daftar ${item.name}`"
                        >
                            Daftar
                        </a>
                    </div>
                </article>
            </li>
        </ul>
        <div
            v-else
            class="border-2 border-dashed border-brand-ink/40 bg-white p-8"
        >
            <h2 class="font-display text-xl text-brand-deep-purple">
                Belum ada perlombaan resmi
            </h2>
            <p class="mt-2 text-brand-ink/75">
                Informasi perlombaan akan tampil setelah dipublikasikan panitia.
            </p>
        </div>
    </main>
</template>
