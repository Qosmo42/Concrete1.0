<script setup lang="ts">
import type { Lang } from "../shared/stories";
import { links, words } from "./liveClient";
defineProps<{ lang: Lang }>();
</script>
<template>
  <footer>
    <a :href="links.android" target="_blank" rel="noopener">{{
      words.android[lang]
    }}</a>
    <a :href="links.privacy" target="_blank" rel="noopener">{{
      words.privacy[lang]
    }}</a>
    <a :href="links.terms" target="_blank" rel="noopener">{{
      words.terms[lang]
    }}</a>
  </footer>
</template>
