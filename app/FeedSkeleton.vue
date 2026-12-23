<script setup lang="ts">
defineProps<{ grid?: boolean }>();
</script>
<template>
  <div class="skeleton" role="status" aria-label="…">
    <template v-if="!grid">
      <i class="daily" />
      <i class="line" />
    </template>
    <div class="people" :class="{ rail: !grid }">
      <span v-for="n in grid ? 12 : 8" :key="n" class="person">
        <i class="card" /><i class="line" /><i class="line short" />
      </span>
    </div>
  </div>
</template>
