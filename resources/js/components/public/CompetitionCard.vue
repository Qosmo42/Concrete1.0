<script setup lang="ts">
import { computed } from 'vue';
import { Link } from '@inertiajs/vue3';
import { show } from '@/routes/competitions';
import { competitionIdentity } from '@/lib/competitionIdentity';
import RegistrationStatus from '@/components/public/RegistrationStatus.vue';
import type { CategoryPreview, PublicCompetition } from '@/types/public';

const props = defineProps<{
    competition: PublicCompetition | CategoryPreview;
    preview?: boolean;
}>();

const category = computed(() => props.competition);
const identity = computed(() => competitionIdentity(category.value));
const formatDate = (value: string | null): string | null =>
    value
        ? new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'long',
              timeZone: 'Asia/Jakarta',
          }).format(new Date(value))
        : null;
</script>

<template>
    <article
        class="competition-card"
        :class="`competition-card--${'tone' in category ? category.tone : 'purple'}`"
    >
        <img
            v-if="identity"
            :src="`/images/collectiva/competitions/${identity.artwork}.svg`"
            alt=""
            width="320"
            height="176"
            loading="lazy"
            class="h-auto w-full"
        />
        <div class="flex min-h-64 flex-col p-5 sm:p-6">
            <p class="public-eyebrow">
                {{ identity?.category ?? 'PLAI COLLECTIVA' }}
            </p>
            <h3
                class="mt-3 font-display text-2xl leading-tight text-brand-deep-purple"
            >
                {{ category.name }}
            </h3>
            <p class="mt-3 flex-1 leading-7 text-brand-ink/80">
                {{
                    ('description' in category
                        ? category.description
                        : category.shortDescription) ||
                    'Informasi perlombaan akan diumumkan kemudian.'
                }}
            </p>
            <p
                v-if="'startsAt' in category && formatDate(category.startsAt)"
                class="mt-3 text-sm font-bold text-brand-ink/75"
            >
                Kompetisi: {{ formatDate(category.startsAt) }}
            </p>
            <p
                v-if="
                    'registrationFeeIdr' in category &&
                    category.registrationFeeIdr === 0
                "
                class="mt-2 text-sm font-bold text-brand-deep-purple"
            >
                Biaya pendaftaran: Gratis (Rp0)
            </p>
            <div class="mt-5 flex flex-wrap items-center justify-between gap-3">
                <RegistrationStatus
                    :status="
                        'registrationStatus' in category
                            ? category.registrationStatus
                            : 'Informasi pendaftaran menyusul'
                    "
                />
                <Link
                    :href="show.url(encodeURIComponent(category.slug))"
                    class="font-extrabold text-brand-deep-purple underline decoration-2 underline-offset-4 hover:text-brand-bright-purple focus-visible:outline-2 focus-visible:outline-offset-4"
                >
                    {{ preview ? 'Lihat pratinjau' : 'Lihat lomba'
                    }}<span class="sr-only"> {{ category.name }}</span> <span
                        aria-hidden="true"
                        >↗</span
                    >
                </Link>
            </div>
        </div>
    </article>
</template>
