<script setup lang="ts">
import { ArrowDown, ArrowUp, Pause, Flag } from "@lucide/vue";
import { RichText } from "./markup";
import { community as ui, starters } from "./community";
import { links, words, request, post, LiveError } from "./liveClient";
import { labels } from "./labels";
import { useChatScroll } from "./useChatScroll";
import {
  lines,
  type Conversation,
  type LiveMessage,
  type HistoryPage,
  type EventText,
  type Quota,
  type Report,
  type Person,
} from "../shared/live";
import type { Lang } from "../shared/stories";

const props = defineProps<{
  conversation: Conversation;
  limited: boolean;
  draft: string;
  allowance: string;
  resets: string;
  lang: Lang;
}>();
const emit = defineEmits<{
  draft: [id: string, value: string];
  report: [value: Report];
  expired: [];
  refresh: [];
  sent: [chat: Conversation];
  quota: [value: Quota];
}>();
const { id, person } = props.conversation;
const t = (key: keyof typeof labels) => labels[key][props.lang];
const w = (key: keyof typeof words) => words[key][props.lang];

// A new turn has a stable DOM identity even before Ktor returns the message IDs.
type Row = LiveMessage & { localKey?: string };
const messages = ref<Row[]>([]),
  cursor = ref<string | null>();
const last = computed(() => messages.value.at(-1));
const reading = ref(false),
  sending = ref(false),
  watching = ref(false),
  paused = ref(false),
  error = ref(""),
  ready = ref(false);
const busy = computed(() => reading.value || sending.value || watching.value);
const unsent = ref("");
const opening = ref(person.intro || person.description);
const showOpening = computed(
  () =>
    ready.value &&
    !cursor.value &&
    !!opening.value &&
    (!messages.value.length || messages.value[0]?.isFromUser),
);
const pane = ref<HTMLElement>(),
  box = ref<HTMLTextAreaElement>();
const controller = new AbortController();
let watchingController: AbortController | undefined;
let active = true,
  readAt = 0,
  localSequence = 0;
const top = ref<number | null>(null);
const align = useChatScroll(pane, () => active && top.value === null);
function bottom() {
  top.value = null;
  align();
}
let seen = 0;
function position() {
  const el = pane.value;
  if (!active || !el?.isConnected || !el.clientHeight) return;
  // A picture can load between our own scroll and this event. Growth alone
  // doesn't mean the reader left the newest message, moving up does.
  if (el.scrollHeight - el.scrollTop - el.clientHeight < 30) top.value = null;
  else if (top.value !== null || el.scrollTop < seen - 1)
    top.value = el.scrollTop;
  seen = el.scrollTop;
}
function failed(e: unknown) {
  if (controller.signal.aborted) return;
  if (e instanceof LiveError && e.status === 401) emit("expired");
  else
    error.value = w(
      e instanceof LiveError && e.status === 429 ? "limit" : "failed",
    );
}
function historyPage(before?: string | null) {
  return request<HistoryPage>(
    "history",
    { chat: id, cursor: before ?? undefined },
    controller.signal,
  );
}
// Ktor streams snapshots. A lost connection can leave the browser holding
// only the first few words even though the full reply was saved.
async function reconcile(message: LiveMessage) {
  const page = await historyPage();
  if (controller.signal.aborted) return false;
  const saved = page.messages.find(
    (m) => m.id === message.id && m.chatId === id && !m.isFromUser,
  );
  if (!saved) return false;
  if (saved.isCompleted || saved.text.length >= message.text.length)
    message.text = saved.text;
  message.isCompleted = saved.isCompleted;
  message.isFailedCompleting = saved.isFailedCompleting;
  return saved.isCompleted || saved.isFailedCompleting;
}
async function watchReply(message: LiveMessage) {
  if (watching.value || controller.signal.aborted) return;
  const stream = new AbortController();
  watchingController = stream;
  watching.value = true;
  paused.value = false;
  error.value = "";
  try {
    const res = await post(
      { action: "stream", chat: id, message: message.id },
      stream.signal,
    );
    if (!res.body) throw Error();
    for await (const line of lines(res.body)) {
      if (stream.signal.aborted) return;
      const update: EventText = JSON.parse(line);
      if (update.chunk || update.isComplete) message.text = update.chunk;
      message.isCompleted = update.isComplete;
      message.isFailedCompleting = update.isFailed;
      if (update.isComplete || update.isFailed) return;
    }
    throw Error();
  } catch (e) {
    if (stream.signal.aborted) return;
    if (e instanceof LiveError && e.status === 401) {
      failed(e);
      return;
    }
    try {
      if (await reconcile(message)) return;
    } catch (recoveryError) {
      if (recoveryError instanceof LiveError && recoveryError.status === 401) {
        failed(recoveryError);
        return;
      }
    }
    paused.value = true;
  } finally {
    watching.value = false;
    if (
      stream.signal.aborted &&
      !message.isCompleted &&
      !message.isFailedCompleting
    )
      paused.value = true;
    watchingController = undefined;
  }
}
async function read(older = false) {
  if (busy.value) return;
  reading.value = true;
  error.value = "";
  try {
    const page = await historyPage(older ? cursor.value : undefined);
    if (controller.signal.aborted) return;
    // The sync list omits the authored opening. Retrieve it only at the
    // beginning of the history and never when the first server row is a greeting.
    if (
      !page.nextCursor &&
      person.intro === undefined &&
      (!page.messages.length || page.messages[0]?.isFromUser)
    ) {
      try {
        const full = await request<Person>(
          "character",
          { id: person.id },
          controller.signal,
        );
        opening.value = full.intro || person.description;
      } catch (e) {
        if (e instanceof LiveError && e.status === 401) throw e;
      }
    }
    if (controller.signal.aborted) return;
    const prev = pane.value?.scrollHeight || 0;
    const prevTop = pane.value?.scrollTop || 0;
    const known = new Set(messages.value.map((m) => m.id));
    messages.value = older
      ? [...page.messages.filter((m) => !known.has(m.id)), ...messages.value]
      : page.messages;
    cursor.value = page.nextCursor;
    if (!older) readAt = Date.now();
    ready.value = true;
    reading.value = false;
    await nextTick();
    if (older && active && pane.value) {
      pane.value.scrollTop = prevTop + pane.value.scrollHeight - prev;
      position();
    } else if (active && top.value === null) bottom();
    const tail = last.value;
    if (
      !older &&
      tail &&
      !tail.isFromUser &&
      !tail.isCompleted &&
      !tail.isFailedCompleting &&
      !tail.isImage
    )
      void watchReply(tail);
  } catch (e) {
    failed(e);
  } finally {
    reading.value = false;
  }
}
onMounted(() => void read());
onActivated(async () => {
  active = true;
  await nextTick();
  if (
    ready.value &&
    Date.now() - readAt > 120000 &&
    !busy.value &&
    !paused.value &&
    top.value === null
  )
    void read();
  if (top.value === null) align();
  else if (pane.value) pane.value.scrollTop = top.value;
});
onDeactivated(() => {
  active = false;
});
onBeforeUnmount(() => {
  active = false;
  controller.abort();
  watchingController?.abort();
});
async function send(prompt?: string) {
  const text = prompt ?? props.draft.trim();
  if (busy.value || !ready.value || props.limited || !text) return;
  sending.value = true;
  error.value = "";
  paused.value = false;
  const key = "local:" + ++localSequence;
  const base = { chatId: id, isFailedCompleting: false, isCompleted: false };
  const mine = reactive<Row>({
    ...base,
    id: key,
    localKey: key,
    text,
    isFromUser: true,
  });
  const reply = reactive<Row>({
    ...base,
    id: key + "-answer",
    localKey: key + "-answer",
    text: "",
    isFromUser: false,
  });
  messages.value.push(mine, reply);
  if (!prompt) emit("draft", id, "");
  top.value = null;
  nextTick(() => {
    if (!active) return;
    bottom();
    box.value?.focus({ preventScroll: true });
  });
  try {
    const result = await request<{
      message: string;
      mine: string;
      quota?: Quota;
    }>("send", { chat: id, text }, controller.signal);
    if (controller.signal.aborted) return;
    if (result.quota) emit("quota", result.quota);
    mine.id = result.mine;
    mine.isCompleted = true;
    reply.id = result.message;
    readAt = Date.now();
    emit("sent", props.conversation);
    void watchReply(reply);
  } catch (e) {
    if (controller.signal.aborted) return;
    messages.value.splice(-2);
    if (!props.draft) emit("draft", id, text);
    else if (props.draft !== text) {
      // Preserve a second draft typed while delivery was pending.
      unsent.value = text;
    }
    if (e instanceof LiveError && e.status === 429) emit("refresh");
    failed(e);
  } finally {
    sending.value = false;
  }
}
function key(e: KeyboardEvent) {
  if (!e.shiftKey && !e.isComposing) {
    e.preventDefault();
    if (!e.repeat) void send();
  }
}
</script>
<template>
  <div class="chat">
    <div ref="pane" class="log" tabindex="0" @scroll="position">
      <div class="messages">
        <button
          v-if="cursor"
          class="retry"
          :disabled="busy"
          @click="read(true)"
        >
          {{ w("older") }}
        </button>
        <p v-if="showOpening" class="bubble opening">
          <RichText :text="opening" />
        </p>
        <template v-for="msg in messages" :key="msg.localKey ?? msg.id">
          <p v-if="msg.isFromUser" class="bubble mine">{{ msg.text }}</p>
          <div v-else class="reply">
            <a
              v-if="msg.image"
              class="picture"
              :href="msg.image"
              target="_blank"
              rel="noopener noreferrer"
              ><img
                :src="msg.image"
                :alt="w('image')"
                referrerpolicy="no-referrer"
            ></a>
            <p
              v-else
              class="bubble response"
              :aria-busy="!msg.isCompleted && !msg.isFailedCompleting"
            >
              <template v-if="msg.isImage">{{ w("image") }}</template>
              <RichText v-else-if="msg.text" :text="msg.text" />
              <template v-else-if="msg.isFailedCompleting">{{
                t("error")
              }}</template>
              <i v-else class="dots" />
            </p>
            <button
              v-if="msg.isCompleted || msg.isFailedCompleting"
              class="flag"
              :aria-label="ui.message[lang]"
              :title="ui.message[lang]"
              @click="
                emit('report', {
                  kind: 'message',
                  id: msg.id,
                  chat: id,
                  cursor: msg.cursor,
                })
              "
            >
              <Flag />
            </button>
          </div>
        </template>
        <p v-if="reading && !ready" class="history-state" role="status">
          <i class="dots" />
        </p>
        <small v-if="paused && last && !last.isCompleted">{{
          w("paused")
        }}</small>
        <p v-if="error" role="alert">{{ error }}</p>
        <button
          v-if="unsent"
          class="retry"
          :disabled="busy || !!draft"
          @click="
            emit('draft', id, unsent);
            unsent = '';
          "
        >
          {{ t("retry") }} · {{ unsent }}
        </button>

        <button v-if="!busy && !ready && error" class="retry" @click="read()">
          {{ t("retry") }}
        </button>
        <button
          v-if="
            paused &&
            last &&
            !last.isFromUser &&
            !last.isImage &&
            !last.isCompleted &&
            !last.isFailedCompleting &&
            !watching
          "
          class="retry"
          @click="watchReply(last)"
        >
          {{ w("resume") }}
        </button>
      </div>
    </div>
    <div class="compose">
      <div
        v-if="
          ready &&
          !limited &&
          !draft.trim() &&
          !busy &&
          (!messages.length || (messages.length === 1 && !last?.isFromUser))
        "
        class="suggestions"
      >
        <button
          v-for="suggestion in starters"
          :key="suggestion.en"
          @click="send(suggestion[lang])"
        >
          {{ suggestion[lang] }}
        </button>
      </div>
      <button
        v-if="top !== null"
        class="down"
        :aria-label="t('latest')"
        @click="bottom"
      >
        <ArrowDown />
      </button>
      <div v-if="limited" class="spent">
        <p>{{ w("spent") }} {{ resets }}.</p>
        <a :href="links.android" target="_blank" rel="noopener">{{
          w("inApp")
        }}</a>
      </div>
      <form @submit.prevent="send()">
        <textarea
          ref="box"
          :value="draft"
          :aria-label="t('input')"
          :placeholder="t('input')"
          rows="1"
          maxlength="1000"
          @input="
            emit('draft', id, ($event.target as HTMLTextAreaElement).value)
          "
          @keydown.enter="key"
        />
        <button
          v-if="watching"
          type="button"
          :aria-label="w('pause')"
          @click="watchingController?.abort()"
        >
          <Pause />
        </button>
        <button
          v-else
          type="submit"
          :aria-label="t('send')"
          :disabled="limited || !ready || busy || !draft.trim()"
        >
          <ArrowUp />
        </button>
      </form>
      <small>{{ allowance || w("ai") }}</small>
    </div>
  </div>
</template>
