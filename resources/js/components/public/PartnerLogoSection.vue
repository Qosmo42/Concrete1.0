<script setup lang="ts">
import { ref } from 'vue';
import type { PartnerTile } from '@/types/public';

defineProps<{
    title: string;
    partners: PartnerTile[];
}>();

const failedLogos = ref<Record<string, boolean>>({});
</script>

<template>
    <section class="text-center" :aria-label="title">
        <h3
            class="font-display text-2xl text-brand-deep-purple uppercase sm:text-3xl"
        >
            {{ title }}
        </h3>
        <p
            v-if="partners.length === 0"
            class="font-body mt-8 text-brand-ink/70"
        >
            No Image
        </p>
        <ul v-else class="mt-8 flex flex-wrap justify-center gap-6 sm:gap-y-8">
            <li
                v-for="partner in partners"
                :key="partner.logo"
                class="flex h-28 w-[calc((100%_-_1.5rem)_/_2)] items-center justify-center sm:h-32 sm:w-[calc((100%_-_3rem)_/_3)] lg:w-[calc((100%_-_6rem)_/_5)]"
            >
                <component
                    :is="partner.website ? 'a' : 'span'"
                    :href="partner.website || undefined"
                    :aria-label="
                        partner.website ? `Situs ${partner.name}` : undefined
                    "
                    :rel="
                        partner.website
                            ? 'external noopener noreferrer'
                            : undefined
                    "
                    class="flex h-full w-full items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-deep-purple"
                >
                    <span
                        v-if="failedLogos[partner.logo]"
                        class="font-body text-sm text-brand-ink/70"
                        >No Image</span
                    >
                    <img
                        v-else
                        :src="partner.logo"
                        :alt="`Logo ${partner.name}`"
                        loading="lazy"
                        class="h-full w-full object-contain"
                        @error="failedLogos[partner.logo] = true"
                    />
                </component>
            </li>
        </ul>
    </section>
</template>
