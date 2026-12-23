<script setup lang="ts">
import { ChevronLeft, ChevronRight, MessageCircle } from "@lucide/vue";
import { cast, type Lang } from "../shared/stories";
import { labels } from "./labels";
const props = defineProps<{ lang: Lang }>();
defineEmits<{ open: [id: string] }>();
const slides = ["selene", "dante", "zoe"].map((id) =>
  cast.find((c) => c.id === id)!,
);
const index = ref(0);
const star = computed(() => slides[index.value]!);
function step(delta: number) {
  index.value = (index.value + delta + slides.length) % slides.length;
}
const t = (key: keyof typeof labels) => labels[key][props.lang];
</script>
<template>
  <div
    class="daily hero"
    tabindex="0"
    @keydown.left.prevent="step(-1)"
    @keydown.right.prevent="step(1)"
    @click="$emit('open', star.id)"
  >
    <img :key="star.id" class="cover" :src="'/' + star.id + '.jpg'" alt="" >
    <div class="daily-copy" aria-live="polite">
      <span class="sticker">{{ t("spotlight") }}</span>
      <h2>{{ star.name }}</h2>
      <p>{{ star.role[lang] }}</p>
      <button class="primary" @click.stop="$emit('open', star.id)">
        <MessageCircle />{{ t("chat") }}
      </button>
    </div>
    <div class="steps">
      <button :aria-label="t('previous')" @click.stop="step(-1)">
        <ChevronLeft />
      </button>
      <button :aria-label="t('next')" @click.stop="step(1)">
        <ChevronRight />
      </button>
    </div>
  </div>
</template>
