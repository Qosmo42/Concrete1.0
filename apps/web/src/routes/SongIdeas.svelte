<script lang="ts">
  import ideas from "../../../../bakaraoke-500.json";

  import { api } from "@bakaraoke/backend/api";
  import type { FunctionReturnType } from "convex/server";
  import { useQuery } from "convex-svelte";
  import { SvelteMap } from "svelte/reactivity";

  let {
    catalog,
    choose,
    selected,
    busy = false,
  }: {
    catalog: FunctionReturnType<typeof api.studio.editions>["page"];
    choose: (id: string) => void;
    selected?: string;
    busy?: boolean;
  } = $props();
  const index = useQuery(api.batch.index, {});
  const progress = $derived(
    new Map(index.data?.songs.map((row) => [row.rank, row])),
  );
  const installed = $derived(
    new Map(catalog.map((s) => [JSON.stringify([s.title, s.artist]), s.id])),
  );
  const nextFive = [2, 4, 5, 15, 3];
  let catalogue = $state(false);
  let search = $state("");
  let shortlist = $state(false);
  let available = $state(false);

  const normalize = (text: string) =>
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const terms = $derived(normalize(search.trim()).split(/\s+/));
  const tracks = $derived.by(() => {
    const counts = new SvelteMap<string, number>();
    const items = catalog.map((item) => {
      const key = JSON.stringify([item.title, item.artist]);
      const version = (counts.get(key) ?? 0) + 1;
      counts.set(key, version);
      return { item, key, version };
    });
    return items
      .filter(({ item }) => {
        const keywords = normalize(item.title + " " + item.artist);
        return terms.every((term) => keywords.includes(term));
      })
      .map(({ item, key, version }) => ({
        ...item,
        version: counts.get(key)! > 1 ? version : null,
      }));
  });
  // The studio remounts on selection. Scroll only the list, not the whole page.
  function showSelection(list: HTMLDivElement) {
    const row = list.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && row.offsetTop + row.offsetHeight > list.clientHeight)
      list.scrollTop =
        row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
  }

  const songs = ideas.map((song) => ({
    ...song,
    keywords: normalize(
      [
        song.title,
        song.artist,
        song.japanese,
        song.romaji,
        song.idea,
        song.chartYear,
      ].join(" "),
    ),
  }));
  const entries = $derived(
    songs.map((song) => {
      const row = progress.get(song.rank);
      const reserved = song.rank === 2 || row?.review === "reserved";
      const id = reserved
        ? undefined
        : row
          ? row.studio
          : installed.get(JSON.stringify([song.title, song.artist]));
      return { song, row, id, reserved };
    }),
  );
  const results = $derived.by(() => {
    const candidates = shortlist
      ? nextFive.flatMap((rank) => entries.filter((e) => e.song.rank === rank))
      : entries;
    return candidates.filter(
      ({ song, id }) =>
        (!available || id) &&
        terms.every((term) =>
          term.startsWith("#")
            ? song.rank === Number(term.slice(1))
            : song.keywords.includes(term),
        ),
    );
  });
</script>

<section id="song" aria-labelledby="picker-title">
  <h2 id="picker-title">Choose a song <span lang="ja">選曲</span></h2>
  <div class="tabs">
    {#if catalog.length}
      <button
        data-playable
        aria-pressed={!catalogue}
        onclick={() => (catalogue = false)}>Playable · {catalog.length}</button
      >
    {/if}
    <button
      data-catalogue
      aria-pressed={catalogue || !catalog.length}
      onclick={() => (catalogue = true)}>Catalogue · {ideas.length}</button
    >
  </div>
  <label class="search">
    <svg viewBox="0 0 24 24" aria-hidden="true"
      ><circle cx="10" cy="10" r="7" /><path d="M15 15L21 21" /></svg
    >
    <input
      type="search"
      aria-label="Search songs"
      placeholder={catalogue || !catalog.length
        ? "Song, artist, hook, year or #rank"
        : "Search by song or artist"}
      bind:value={search}
    />
  </label>
  {#if catalogue || !catalog.length}
    <div class="row">
      <label
        ><input type="checkbox" bind:checked={shortlist} /> Next five prototypes</label
      >
      <label><input type="checkbox" bind:checked={available} /> Available</label
      >
      <small role="status">{results.length} of {ideas.length}</small>
    </div>
    <ol>
      {#each results as { song, row, id, reserved } (song.rank)}
        <li>
          <small>#{song.rank}</small>
          <div>
            <b>{song.title}</b> · {song.artist}
            <p class="status">
              {#if reserved}Reserved
              {:else if id}
                {row
                  ? row.completed + "/" + index.data?.total + " mixes"
                  : "Available"}
                {#if row?.phase === "queued"}
                  · Queued{/if}
                {#if row?.failed}
                  · {row.failed} failed or skipped{/if}
                {#if row?.review === "needs_listen"}
                  · Needs listening review{/if}
              {:else if row?.review === "missing_midi"}Missing MIDI
              {:else if row}
                {row.review.replaceAll("_", " ")}
              {:else}Not installed{/if}
            </p>
            <p>{song.idea}</p>
            {#if row?.draft}
              <details>
                <summary>Chorus draft · untimed</summary>
                <div class="draft" lang="ja">{row.draft}</div>
              </details>
            {/if}
            {#if song.japanese}<p lang="ja">{song.japanese}</p>
              <p>{song.romaji}</p>{/if}
            <a href={song.source} target="_blank" rel="external noreferrer"
              >{song.chartYear} year-end chart · #{song.yearEndRank}</a
            >
          </div>
          {#if id}
            <button
              class="open"
              aria-label={"Select " + song.title}
              disabled={busy}
              onclick={() => {
                catalogue = false;
                search = "";
                choose(id);
              }}>Select</button
            >
          {/if}
        </li>
      {:else}
        <li>No matching songs.</li>
      {/each}
    </ol>
  {:else}
    <div class="tracks" use:showSelection>
      {#each tracks as item (item.id)}
        <button
          data-song
          aria-label={item.title +
            " — " +
            item.artist +
            (item.version ? " · Version " + item.version : "")}
          disabled={busy}
          aria-pressed={item.id === selected}
          onclick={() => choose(item.id)}
        >
          <span
            ><strong>{item.title}</strong><small
              >{item.artist}{item.version
                ? " · Version " + item.version
                : ""}</small
            ></span
          >
          {#if item.id === selected}<span class="check" aria-hidden="true"
              >✓</span
            >{/if}
        </button>
      {:else}
        <p role="status">No playable songs match. Try the catalogue.</p>
      {/each}
    </div>
  {/if}
</section>

<style>
  #song {
    grid-area: 1/1/3/2;
    min-width: 0;
    align-self: stretch;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  h2 {
    display: flex;
    gap: 12px;
    align-items: center;
    line-height: 1.1;
    font-weight: 850;
    font-size: clamp(23px, 2.6vw, 32px);
    letter-spacing: -0.04em;
  }
  h2 span {
    font-size: 14px;
    letter-spacing: 0.12em;
    color: var(--cyan);
  }
  .tabs {
    display: flex;
    gap: 5px;
    padding: 4px;
    border-radius: 14px;
    background: #100e25;
  }
  button {
    font-weight: 700;
    font-size: 14px;
    border-radius: 11px;
    padding: 10px 14px;
  }
  .tabs button {
    flex: 1;
    color: var(--sub);
    white-space: nowrap;
  }
  .tabs button[aria-pressed="true"] {
    background: #3b335c;
    color: var(--cyan);
  }
  .search {
    position: relative;
  }
  .search svg {
    position: absolute;
    left: 14px;
    width: 20px;
    height: 20px;
    stroke: var(--sub);
    fill: none;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .tracks,
  ol {
    contain: size;
    min-height: clamp(225px, 36vh, 325px);
    flex: 1;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-color: #685d8b transparent;
    scrollbar-width: thin;
  }
  .tracks {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-right: 4px;
  }
  .tracks button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    text-align: left;
    border: 1px solid var(--line);
    background: #292442;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .tracks button:focus-visible {
    outline-offset: -3px;
  }
  .tracks strong {
    font-size: 16px;
  }
  .tracks small {
    display: block;
    font-size: 13px;
  }
  .tracks button:hover {
    border-color: var(--cyan);
  }
  .tracks [aria-pressed="true"] {
    background: #462440;
    border-color: var(--pink);
    box-shadow: inset 0 0 0 1px var(--pink);
  }
  .check {
    color: var(--pink);
    font-size: 19px;
  }
  @media (max-width: 880px) {
    #song {
      grid-area: auto;
      gap: 10px;
    }
    .tracks,
    ol {
      flex: none;
      height: clamp(190px, 29vh, 350px);
      min-height: 0;
    }
    .tabs button {
      font-size: 13px;
      padding: 9px 5px;
    }
    .tracks button {
      padding: 8px 11px;
    }
    .tracks strong {
      font-size: 15px;
    }
  }
  .open {
    margin-left: auto;
    flex: none;
    padding: 8px 10px;
    background: var(--lime);
    color: #101114;
  }
  .open:hover {
    background: #e1ffa0;
  }
  summary {
    cursor: pointer;
    color: var(--cyan);
    font-size: 14px;
  }
  .draft {
    white-space: pre-line;
    margin-block: 6px;
    color: #fff;
  }
  .status {
    color: #fbfaf6;
    font-size: 13px;
  }
  button:hover {
    background: #42434b;
  }
  .row,
  label,
  li {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .row {
    flex-wrap: wrap;
    justify-content: space-between;
    font-size: 14px;
  }
  label,
  input[type="checkbox"] {
    cursor: pointer;
    accent-color: var(--lime);
  }
  input[type="search"] {
    width: 100%;
    font-size: 16px;
    padding: 11px 12px 11px 44px;
    border-radius: 10px;
    background: #101115;
    border: 1px solid #43444e;
    cursor: text;
  }
  li {
    align-items: baseline;
    padding: 12px 4px;
    color: var(--sub);
    border-bottom: 1px solid var(--line);
    overflow-wrap: anywhere;
  }
  small {
    color: var(--sub);
    font-variant-numeric: tabular-nums;
    min-width: 30px;
  }
  b {
    color: #fbfaf6;
  }
  p {
    font-size: 14px;
    color: var(--sub);
  }
  a {
    font-size: 12px;
    color: var(--sub);
    text-decoration: underline;
  }
  p[lang="ja"] {
    margin: 4px 0;
    font-size: 18px;
    color: var(--lime);
  }
</style>
