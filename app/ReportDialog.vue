<script setup lang="ts">
import { X } from "@lucide/vue";
import { reasons, type Report } from "../shared/live";
import type { Lang } from "../shared/stories";
import { community as ui } from "./community";
import { LiveError, request, words } from "./liveClient";
const props = defineProps<{ lang: Lang; target: Report }>();
const emit = defineEmits<{ close: []; expired: [] }>();
const modal = ref<HTMLDialogElement>(),
  reason = ref(""),
  text = ref(""),
  busy = ref(false),
  sent = ref(false),
  error = ref("");
onMounted(() => modal.value?.showModal());
async function submit() {
  if (!reason.value || busy.value || sent.value) return;
  busy.value = true;
  error.value = "";
  try {
    await request("report", {
      ...props.target,
      reason: reason.value,
      text: text.value.trim(),
    });
    sent.value = true;
  } catch (e) {
    if (e instanceof LiveError && e.status === 401) emit("expired");
    else
      error.value =
        words[e instanceof LiveError && e.status === 429 ? "limit" : "failed"][
          props.lang
        ];
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <dialog
    ref="modal"
    class="auth"
    aria-labelledby="report-title"
    @close="emit('close')"
    @cancel="busy && $event.preventDefault()"
    @click.self="!busy && !text && modal?.close()"
  >
    <form @submit.prevent="submit">
      <div class="dialog-head">
        <h2 id="report-title">
          {{
            sent
              ? ui.sent[lang]
              : ui[target.kind === "message" ? "message" : "report"][lang]
          }}
        </h2>
        <button
          type="button"
          class="icon"
          :disabled="busy"
          :aria-label="words.close[lang]"
          @click="modal?.close()"
        >
          <X />
        </button>
      </div>
      <template v-if="!sent">
        <fieldset>
          <label v-for="r in reasons[target.kind]" :key="r" class="option"
            ><input v-model="reason" type="radio" name="reason" :value="r" >{{
              ui[r][lang]
            }}</label
          >
        </fieldset>
        <label v-if="reason === 'other'"
          >{{ ui.details[lang]
          }}<textarea v-model="text" rows="3" maxlength="1000" required />
        </label>
        <p v-if="error" role="alert">{{ error }}</p>
        <button
          type="submit"
          :disabled="busy || !reason || (reason === 'other' && !text.trim())"
        >
          {{ ui.report[lang] }}
        </button>
      </template>
    </form>
  </dialog>
</template>
