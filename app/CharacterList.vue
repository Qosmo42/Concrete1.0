<script setup lang="ts">
import { MessageCircle } from "@lucide/vue";
import { community as ui } from "./community";
import type { Lang } from "../shared/stories";
import type { Person } from "../shared/live";
const props = defineProps<{
  people: Person[];
  lang: Lang;
  layout?: "rail" | "rows" | "tiles";
}>();
const emit = defineEmits<{ open: [person: Person] }>();
const count = computed(
  () =>
    new Intl.NumberFormat(props.lang, {
      notation: "compact",
      maximumFractionDigits: 1,
    }),
);
</script>
<template>
  <div class="people" :class="layout">
    <button
      v-for="c in people"
      :key="c.id"
      class="poster person"
      @click="emit('open', c)"
    >
      <img
        :src="c.picture || '/icon.png'"
        alt=""
        referrerpolicy="no-referrer"
        loading="lazy"
      >
      <span class="bio">
        <strong>{{ c.name }}</strong>
        <span class="role">{{ c.description }}</span>
        <span v-if="c.messages" class="traffic" :title="ui.messages[lang]"
          ><MessageCircle />{{ count.format(c.messages) }}</span
        >
      </span>
    </button>
  </div>
</template>
