<script setup lang="ts">
import type { GalleryPhoto } from '@/types/public';
defineProps<{ photos: GalleryPhoto[] }>();
</script>
<template>
    <section v-if="photos.length" class="public-container public-section">
        <h2 class="font-display text-4xl text-brand-deep-purple">
            Galeri COLLECTIVA
        </h2>
        <div class="mt-8 grid gap-5 md:grid-cols-2">
            <figure v-for="photo in photos" :key="photo.src">
                <img
                    :src="photo.src"
                    :alt="photo.alt"
                    :width="photo.width"
                    :height="photo.height"
                    loading="lazy"
                    class="h-auto w-full"
                />
                <figcaption v-if="photo.caption" class="mt-2 text-sm">
                    {{ photo.caption }}
                </figcaption>
            </figure>
        </div>
    </section>
</template>
