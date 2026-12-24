<script setup lang="ts">
import { ref } from 'vue'
import { X } from '@lucide/vue'
import cpp from '../../examples/orbit-breaker/main.cpp?raw'
import gameHeader from '../../examples/orbit-breaker/game.hpp?raw'
import game from '../../examples/orbit-breaker/game.cpp?raw'
import render from '../../examples/orbit-breaker/render.hpp?raw'
import landscape from '../../examples/orbit-breaker/landscape.hpp?raw'
import cmake from '../../CMakeLists.txt?raw'

const emit = defineEmits<{ close: [] }>()
const sources = {
  'main.cpp': cpp,
  'game.hpp': gameHeader,
  'game.cpp': game,
  'render.hpp': render,
  'landscape.hpp': landscape,
  'CMakeLists.txt': cmake,
}
const source = ref<keyof typeof sources>('main.cpp')
const dialog = ref<HTMLDialogElement>()

defineExpose({ open: () => dialog.value?.showModal() })
</script>

<template>
  <dialog ref="dialog" aria-labelledby="source-title" @close="emit('close')">
    <div class="title-row">
      <h2 id="source-title">Orbit Breaker source</h2>
      <button aria-label="Close source" @click="dialog?.close()"><X /></button>
    </div>
    <nav aria-label="Source files">
      <button v-for="(_, file) in sources" :key="file" :aria-pressed="file === source"
        @click="source = file">{{ file }}</button>
    </nav>
    <pre :key="source" tabindex="0"><code>{{ sources[source] }}</code></pre>
  </dialog>
</template>
