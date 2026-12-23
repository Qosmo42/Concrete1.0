<script setup lang="ts">
import { community as ui } from "./community";
import { ArrowLeft, X } from "@lucide/vue";
import type { Lang } from "../shared/stories";
import type { Profile } from "../shared/live";
import { links, words, request, LiveError } from "./liveClient";
const props = defineProps<{ lang: Lang; guest?: boolean }>();
const emit = defineEmits<{ signed: [profile: Profile] }>();
type Word = keyof typeof words;
const t = (key: Word) => words[key][props.lang];
type Mode =
  "login" | "start" | "verify" | "signup" | "forgot" | "check" | "reset";
// Heading, button and the step that "Back" returns to.
const steps: Record<Mode, [title: Word, action: Word, previous: Mode]> = {
  login: ["signIn", "signIn", "login"],
  start: ["register", "next", "login"],
  verify: ["register", "next", "start"],
  signup: ["register", "register", "start"],
  forgot: ["resetTitle", "next", "login"],
  check: ["resetTitle", "next", "forgot"],
  reset: ["resetTitle", "savePassword", "forgot"],
};
const dialog = ref<HTMLDialogElement>(),
  form = ref<HTMLFormElement>();
const mode = ref<Mode>("login");
const email = ref(""),
  password = ref(""),
  code = ref(""),
  error = ref(""),
  busy = ref(false);
const asksCode = computed(
  () => mode.value === "verify" || mode.value === "check",
);
const asksPassword = computed(() =>
  ["login", "signup", "reset"].includes(mode.value),
);
async function show(next: Mode) {
  mode.value = next;
  password.value = "";
  error.value = "";
  if (next !== "signup" && next !== "reset") code.value = "";
  await nextTick();
  form.value?.querySelector<HTMLInputElement>("input:not([readonly])")?.focus();
}
function reset() {
  email.value = "";
  void show("login");
}
defineExpose({
  show: () => {
    reset();
    dialog.value?.showModal();
  },
});
function explain(e: unknown): Word {
  if (!(e instanceof LiveError)) return "failed";
  if (e.status === 429) return "wait";
  if (e.status === 409) return "taken";
  if (e.status >= 500) return "failed";
  if (mode.value === "login") return "wrongLogin";
  if (asksCode.value) return "wrongCode";
  return asksPassword.value ? "weak" : "failed";
}
async function submit() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  const now = mode.value;
  try {
    const address = email.value.trim();
    if (now === "start" || now === "forgot") {
      await request(now, { email: address });
      await show(now === "start" ? "verify" : "check");
    } else if (now === "verify" || now === "check") {
      await request(now, { email: address, code: code.value });
      await show(now === "verify" ? "signup" : "reset");
    } else {
      const result = await request<{ profile: Profile }>(now, {
        email: address,
        password: password.value,
        ...(now !== "login" && { code: code.value }),
      });
      dialog.value?.close();
      emit("signed", result.profile);
    }
  } catch (e) {
    error.value = t(explain(e));
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <dialog
    ref="dialog"
    class="auth"
    :aria-label="t(steps[mode][0])"
    @close="reset"
    @cancel="busy && $event.preventDefault()"
    @click.self="!busy && !email && dialog?.close()"
  >
    <form ref="form" @submit.prevent="submit">
      <div class="dialog-head">
        <button
          v-if="mode !== 'login'"
          type="button"
          class="icon"
          :aria-label="ui.back[lang]"
          :disabled="busy"
          @click="show(steps[mode][2])"
        >
          <ArrowLeft />
        </button>
        <h2>{{ t(steps[mode][0]) }}</h2>
        <button
          type="button"
          class="icon"
          :disabled="busy"
          :aria-label="t('close')"
          @click="dialog?.close()"
        >
          <X />
        </button>
      </div>
      <p v-if="mode === 'login'">
        {{ t("notice") }}
        <template v-if="guest">{{ t("guestStays") }}</template>
      </p>
      <p v-if="asksCode">
        {{ t("sentTo") }} <b>{{ email }}</b>
      </p>
      <label v-if="!asksCode"
        >Email<input
          v-model="email"
          required
          type="email"
          autocomplete="username"
          placeholder="name@example.com"
          maxlength="254"
          :readonly="mode === 'signup' || mode === 'reset'"
      ></label>
      <label v-if="asksCode"
        >{{ t("code")
        }}<input
          v-model="code"
          class="code"
          required
          inputmode="numeric"
          pattern="[0-9]{6}"
          maxlength="6"
          placeholder="000000"
          autocomplete="one-time-code"
      ></label>
      <label v-if="asksPassword"
        >{{ t(mode === "reset" ? "newPassword" : "password")
        }}<input
          v-model="password"
          type="password"
          required
          :minlength="mode === 'login' ? 1 : 8"
          :placeholder="mode === 'login' ? undefined : t('atLeast')"
          maxlength="128"
          :autocomplete="
            mode === 'login' ? 'current-password' : 'new-password'
          "
      ></label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="busy">{{ t(steps[mode][1]) }}</button>
      <template v-if="mode === 'login'">
        <button
          type="button"
          class="switch-mode"
          :disabled="busy"
          @click="show('start')"
        >
          {{ t("register") }}
        </button>
        <button
          type="button"
          class="forgot"
          :disabled="busy"
          @click="show('forgot')"
        >
          {{ t("forgot") }}
        </button>
      </template>
      <p v-if="mode === 'signup'" class="terms">
        <a :href="links.terms" target="_blank" rel="noopener">{{
          t("terms")
        }}</a>
        ·
        <a :href="links.privacy" target="_blank" rel="noopener">{{
          t("privacy")
        }}</a>
      </p>
    </form>
  </dialog>
</template>
