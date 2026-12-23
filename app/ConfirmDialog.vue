<script setup lang="ts">
defineProps<{ title: string; text?: string; action: string; cancel: string }>();
const emit = defineEmits<{ confirm: []; close: [] }>();
const modal = ref<HTMLDialogElement>();
onMounted(() => modal.value?.showModal());
</script>
<template>
  <dialog
    ref="modal"
    class="auth"
    aria-labelledby="confirm-title"
    @close="emit('close')"
    @click.self="modal?.close()"
  >
    <form method="dialog" @submit="emit('confirm')">
      <h2 id="confirm-title">{{ title }}</h2>
      <p v-if="text">{{ text }}</p>
      <button type="submit" class="danger">{{ action }}</button>
      <button type="button" class="switch-mode" @click="modal?.close()">
        {{ cancel }}
      </button>
    </form>
  </dialog>
</template>
