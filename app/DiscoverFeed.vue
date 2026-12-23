<script setup lang="ts">
import { ChevronRight, ChevronLeft, MessageCircle } from "@lucide/vue";
import {
  categories,
  type Person,
  type Tab,
  type Shelf,
  type Directory,
} from "../shared/live";
import type { Lang } from "../shared/stories";
import { community as ui } from "./community";
import { labels } from "./labels";
import { words, request, LiveError } from "./liveClient";
import People from "./CharacterList.vue";
import FeedSkeleton from "./FeedSkeleton.vue";
const props = defineProps<{ lang: Lang; busy: boolean; preview?: boolean }>();
const filter = defineModel<string>("filter", { required: true });
const emit = defineEmits<{
  open: [person: Person];
  detail: [person: Person];
  all: [];
  expired: [];
  top: [];
}>();
const tabs: Tab[] = ["all", "trending", "most_popular", ...categories];
const tab = ref<Tab>("all"),
  index = ref(0),
  shelves = ref<Shelf[]>([]),
  data = ref<Directory>({ items: [] }),
  loading = ref(true),
  error = ref("");
const query = computed(() => filter.value.trim());
const home = computed(() => tab.value === "all" && !query.value);
const cache = new Map<string, { time: number; data: Directory }>();
const key = computed(() => (query.value ? "search:" + query.value : tab.value));
const section = (name: string) =>
  shelves.value.find((s) => s.key === name)?.items ?? [];
const slides = computed(() => {
  const pool = section("original").length
    ? section("original")
    : (shelves.value[0]?.items ?? []);
  const offset = Math.floor(Date.now() / 86400000) % Math.max(1, pool.length);
  return [...pool.slice(offset), ...pool.slice(0, offset)].slice(0, 5);
});
const star = computed(() => slides.value[index.value]);
const order = [
  "for_you",
  "most_popular",
  "trending",
  "anime_manga",
  "movies_tv_shows",
  "original",
  "games",
  "books_comics",
  "fantasy",
  "historical",
  "modern",
] as const;
const groups = computed(() => order.filter((k) => section(k).length));
function step(n: number) {
  index.value = (index.value + n + slides.value.length) % slides.value.length;
}
function select(next: Tab) {
  filter.value = "";
  tab.value = next;
  emit("top");
  nextTick(() =>
    nav.value
      ?.querySelector("[aria-pressed=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
  );
}
const nav = ref<HTMLElement>();
let ctl: AbortController | undefined;
let loaded = 0;
async function load(more = false) {
  ctl?.abort();
  const controller = new AbortController();
  ctl = controller;
  const id = key.value;
  loading.value = true;
  error.value = "";
  try {
    if ((home.value || props.preview) && Date.now() - loaded > 300000) {
      const response = props.preview
        ? await $fetch<Shelf[]>("/api/showcase", { signal: controller.signal })
        : await request<Shelf[]>("sections", {}, controller.signal);
      if (controller.signal.aborted) return;
      shelves.value = response.filter((s) => s.items.length);
      index.value = 0;
      if (!groups.value.length) throw Error();
      loaded = Date.now();
    }
    if (home.value) return;
    if (props.preview) {
      const pool = query.value
        ? shelves.value.flatMap((s) => s.items)
        : section(tab.value);
      const term = query.value.toLocaleLowerCase();
      data.value = {
        items: [
          ...new Map(
            pool
              .filter((p) =>
                (p.name + " " + p.description + " " + p.category)
                  .toLocaleLowerCase()
                  .includes(term),
              )
              .map((p) => [p.id, p]),
          ).values(),
        ],
      };
      return;
    }
    const old = cache.get(id);
    if (!more && old && Date.now() - old.time < 300000) {
      data.value = old.data;
      return;
    }
    const result = await request<Directory>(
      "directory",
      {
        query: query.value,
        category: query.value ? undefined : tab.value,
        cursor: more ? data.value.nextCursor : undefined,
      },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    data.value = {
      ...result,
      items: more
        ? [
            ...new Map(
              [...data.value.items, ...result.items].map((p) => [p.id, p]),
            ).values(),
          ]
        : result.items,
    };
    if (cache.size >= 30) cache.delete(cache.keys().next().value!);
    cache.set(id, { time: Date.now(), data: data.value });
  } catch (e) {
    if (controller.signal.aborted) return;
    if (e instanceof LiveError && e.status === 401) emit("expired");
    else
      error.value =
        words[e instanceof LiveError && e.status === 429 ? "limit" : "failed"][
          props.lang
        ];
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}
watch(key, (_, __, clean) => {
  ctl?.abort();
  data.value = { items: [] };
  error.value = "";
  if (!query.value || props.preview || cache.has(key.value)) {
    void load();
    return;
  }
  loading.value = true;
  const timer = setTimeout(() => void load(), 250);
  clean(() => clearTimeout(timer));
});
onMounted(() => void load());
onBeforeUnmount(() => ctl?.abort());
const start = ref(0);
function swipe(e: TouchEvent) {
  const distance = start.value - (e.changedTouches[0]?.clientX ?? start.value);
  if (Math.abs(distance) > 50) step(Math.sign(distance));
}
</script>
<template>
  <div class="feed">
    <nav v-if="!query" ref="nav" class="tabs" :aria-label="ui.categories[lang]">
      <button
        v-for="k in tabs"
        :key="k"
        :aria-pressed="tab === k"
        @click="select(k)"
      >
        {{ ui[k][lang] }}
      </button>
    </nav>
    <div v-if="home && star" class="front">
      <div
        class="daily"
        @touchstart.passive="start = $event.touches[0]?.clientX ?? 0"
        @touchend.passive="swipe"
        @keydown.left.prevent="step(-1)"
        @keydown.right.prevent="step(1)"
        @click="emit('detail', star)"
      >
        <img
          :key="star.id"
          class="cover"
          :src="star.full || star.picture || '/icon.png'"
          referrerpolicy="no-referrer"
          alt=""
        >
        <div class="daily-copy">
          <span class="sticker">{{ labels.spotlight[lang] }}</span>
          <h2>{{ star.name }}</h2>
          <p>{{ star.description }}</p>
          <button
            class="primary"
            :disabled="busy"
            @click.stop="emit('open', star)"
          >
            <MessageCircle />{{ labels.chat[lang] }}
          </button>
        </div>
        <div v-if="slides.length > 1" class="steps">
          <button :aria-label="labels.previous[lang]" @click.stop="step(-1)">
            <ChevronLeft />
          </button>
          <button :aria-label="labels.next[lang]" @click.stop="step(1)">
            <ChevronRight />
          </button>
        </div>
      </div>
      <template v-for="(k, i) in groups" :key="k">
        <template v-if="i === 2">
          <h2>{{ ui.worlds[lang] }}</h2>
          <div class="worlds">
            <button v-for="c in categories" :key="c" @click="select(c)">
              <img
                loading="lazy"
                alt=""
                :src="'/worlds/' + c + '.webp'"
              ><span>{{ ui[c][lang] }}</span>
            </button>
          </div>
        </template>
        <h2>
          <button v-if="k !== 'for_you'" @click="select(k)">
            {{ ui[k][lang] }}<ChevronRight /></button
          ><template v-else>{{ ui[k][lang] }}</template>
        </h2>
        <People
          :people="section(k).slice(0, i % 3 === 1 ? 6 : 12)"
          :lang="lang"
          :layout="i % 3 === 1 ? 'rows' : i % 3 === 2 ? 'tiles' : 'rail'"
          @open="emit('detail', $event)"
        />
      </template>
    </div>
    <template v-else-if="!home">
      <People
        :key="key"
        :people="data.items"
        :lang="lang"
        @open="emit('detail', $event)"
      />
      <div v-if="!loading && !error && !data.items.length" class="none">
        <p>{{ labels.none[lang] }}</p>
        <button v-if="query && !preview" @click="filter = ''">
          {{ labels.reset[lang] }}
        </button>
      </div>
      <div v-if="preview && query && !loading && !error" class="none">
        <small>{{ words.previewOnly[lang] }}</small>
        <button class="primary" @click="emit('all')">
          {{ words.searchAll[lang] }}
        </button>
      </div>
      <button
        v-if="!loading && data.nextCursor"
        class="more"
        @click="load(true)"
      >
        {{ words.more[lang] }}
      </button>
    </template>
    <template v-if="loading">
      <p v-if="data.items.length" class="more" role="status">
        <i class="dots" />
      </p>
      <FeedSkeleton v-else :grid="!home" />
    </template>
    <p v-if="error" role="alert">
      {{ error }}
      <button @click="load(!!data.nextCursor)">
        {{ labels.retry[lang] }}
      </button>
    </p>
  </div>
</template>
