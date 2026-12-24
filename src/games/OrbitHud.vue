<script setup lang="ts">
import '@fontsource/press-start-2p/latin-400.css'

defineProps<{ score: number; lives: number }>()
</script>

<template>
  <div class="hud">
    <div>SCORE <span>{{ String(score).padStart(5, '0') }}</span></div>
    <div class="lives" :aria-label="`${lives} lives`">
      <svg v-for="i in 3" :key="i" viewBox="0 0 13 11" :class="{ lost: i > lives }" aria-hidden="true">
        <path fill="currentColor" d="M1 0h4v1h1v1h1V1h1V0h4v1h1v4h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v-1H5V9H4V8H3V7H2V6H1V5H0V1h1z"/>
        <path fill="#ffc2ce" d="M2 1h2v1H2v1H1V2h1z"/>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.hud {
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: absolute;
  inset: 5.2% 3.2% auto;
  font: 1.65cqw 'Press Start 2P', monospace;
  color: #c0b9f4;
  text-shadow: 0 2px 3px #100f17;
  pointer-events: none;
}
.hud span { color: white }
.lives { display: flex; gap: .85cqw; color: #ff668b }
.lives svg { width: 2.45cqw; shape-rendering: crispEdges }
.lost { opacity: .2 }
@media (max-width: 660px) {
  .hud { font-size: 2.1cqw }
  .lives svg { width: 3cqw }
}
</style>
