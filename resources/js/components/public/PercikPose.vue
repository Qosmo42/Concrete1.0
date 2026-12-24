<script setup lang="ts">
type Pose = 'welcome' | 'cheerful' | 'helpful' | 'thinking';

defineProps<{
    pose: Pose;
}>();

const labels: Record<Pose, string> = {
    welcome: 'Percik menyambut pengunjung',
    cheerful: 'Percik bersorak gembira',
    helpful: 'Percik membantu peserta',
    thinking: 'Percik sedang berpikir',
};

const assets: Record<Pose, { src: string; width: number; height: number }> = {
    welcome: {
        src: '/images/collectiva/mascot/welcome.png',
        width: 1199,
        height: 1312,
    },
    cheerful: {
        src: '/images/collectiva/mascot/cheerful.png',
        width: 1254,
        height: 1254,
    },
    helpful: {
        src: '/images/collectiva/mascot/helpful.png',
        width: 1199,
        height: 1312,
    },
    thinking: {
        src: '/images/collectiva/mascot/thinking.png',
        width: 1199,
        height: 1312,
    },
};
</script>

<template>
    <img
        class="percik-pose block h-auto"
        :src="assets[pose].src"
        :alt="labels[pose]"
        :width="assets[pose].width"
        :height="assets[pose].height"
        :loading="pose === 'welcome' || pose === 'thinking' ? 'eager' : 'lazy'"
        decoding="async"
    />
</template>
