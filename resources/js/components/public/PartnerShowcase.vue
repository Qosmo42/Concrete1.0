<script setup lang="ts">
import type { PartnerGroup } from '@/types/public';
defineProps<{ groups: PartnerGroup[] }>();
</script>

<template>
    <div class="space-y-9">
        <section
            v-for="group in groups"
            :key="group.name"
            class="border-t border-brand-purple/30 pt-4"
        >
            <h3 class="mb-4 font-bold text-brand-deep-purple">
                {{ group.name }}
            </h3>
            <ul
                class="grid gap-3"
                :class="
                    group.priority === 3
                        ? 'sm:grid-cols-2'
                        : group.priority === 2
                          ? 'sm:grid-cols-2 lg:grid-cols-3'
                          : 'grid-cols-2 md:grid-cols-4'
                "
            >
                <li
                    v-for="partner in group.partners"
                    :key="partner.logo"
                    class="min-w-0 bg-white px-4 py-5 text-center"
                >
                    <component
                        :is="partner.website ? 'a' : 'div'"
                        :href="partner.website || undefined"
                        class="block"
                        :class="{ 'hover:underline': partner.website }"
                        rel="external noopener noreferrer"
                    >
                        <img
                            :src="partner.logo"
                            alt=""
                            width="240"
                            height="100"
                            loading="lazy"
                            class="mx-auto w-full object-contain"
                            :class="
                                group.priority === 3
                                    ? 'h-24'
                                    : group.priority === 2
                                      ? 'h-20'
                                      : 'h-16'
                            "
                        />
                        <span
                            class="mt-3 block text-sm font-bold break-words"
                            >{{ partner.name }}</span
                        >
                    </component>
                    <p
                        v-if="partner.description"
                        class="mt-1 text-sm break-words text-brand-ink/80"
                    >
                        {{ partner.description }}
                    </p>
                </li>
            </ul>
        </section>
    </div>
</template>
