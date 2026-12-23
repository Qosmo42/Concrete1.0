<script lang="ts">
  import type { ComponentProps } from "svelte";
  import Logo from "./Logo.svelte";
  import Cover from "./Cover.svelte";
  import Player from "./Player.svelte";
  import ProfileGrid from "./ProfileGrid.svelte";
  import SingerGrid from "./SingerGrid.svelte";
  import type { voices as voiceInfo } from "./VoiceIcon.svelte";
  import type { Profile } from "../../../backend/convex/profiles";
  import "../app.css";

  type Singer = keyof typeof voiceInfo;
  type Style = Profile | "prepared";
  type Song = { rank: number; title: string; artist: string; idea: string };
  type Variant = {
    id: Style;
    name: string;
    direction: string;
    mixes?: Record<number, string>;
    lines: ComponentProps<typeof Player>["lines"];
  };
  let {
    tracks,
    voices,
    catalogue,
    suggest,
    review = true,
  }: {
    tracks: {
      rank: number;
      title: string;
      artist: string;
      variants: Variant[];
    }[];
    voices: { id: Singer; name: string; credit: string; sample?: string }[];
    catalogue: Song[];
    review?: boolean;
    suggest?: (song: Song, style: Style, voice: Singer) => void;
  } = $props();

  let rank = $state<number>();
  let style = $state<Style>("prepared");
  let singer = $state<Singer>();
  const song = $derived(tracks.find((t) => t.rank === rank) ?? tracks[0]);
  const version = $derived(
    song?.variants.find((v) => v.id === style) ?? song?.variants[0],
  );
  const voice = $derived(voices.find((v) => v.id === singer) ?? voices[0]);
  const samples = $derived(
    Object.fromEntries(
      voices.map((v) => [v.id, v.sample ?? `preview-${v.id}.mp3`]),
    ),
  );
  const playable = $derived(new Set(tracks.map((t) => t.rank)));
  let picker: HTMLDialogElement;
  let search: HTMLInputElement;
  let query = $state("");
  let player = $state<Player>();
  let deck = $state<HTMLDivElement>();
  let sample: HTMLAudioElement;
  let previewing = $state("");
  let error = $state("");
  const normalize = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const terms = $derived(normalize(query.trim()).split(/\s+/));
  const results = $derived(
    catalogue
      .filter((item) => {
        const keywords = normalize(`${item.title} ${item.artist} ${item.idea}`);
        return terms.every((term) =>
          term.startsWith("#")
            ? item.rank === Number(term.slice(1))
            : keywords.includes(term),
        );
      })
      .sort(
        (a, b) => Number(playable.has(b.rank)) - Number(playable.has(a.rank)),
      ),
  );

  function stopPreview() {
    sample.pause();
    previewing = "";
    error = "";
  }
  async function preview(url: string | null) {
    const stop = previewing === url;
    stopPreview();
    if (!url || stop) return;
    player?.pause();
    previewing = url;
    sample.src = url;
    try {
      await sample.play();
    } catch {
      if (previewing === url) {
        previewing = "";
        error = "Could not play the voice preview.";
      }
    }
  }
  function pick(item: Song) {
    picker.close();
    query = "";
    stopPreview();
    if (playable.has(item.rank)) rank = item.rank;
    else suggest?.(item, version?.id ?? "prepared", voice.id);
  }
</script>

<header class="mast">
  <a href="#player" aria-label="Bakaraoke player"><Logo /></a>
  <span class="kana" lang="ja">バカラオケ</span>
  <nav aria-label="Karaoke controls">
    {#if review}<a class="nav-button" href="#drafts">Drafts</a>{/if}
    {#if suggest}<a class="nav-button" href="#queue">Request</a>{/if}
  </nav>
</header>

<dialog bind:this={picker} class="sheet" aria-label="Song catalogue">
  <div class="section-title">
    <h2>Choose a song <span lang="ja">選曲</span></h2>
    <button class="nav-button" onclick={() => picker.close()}>Close</button>
  </div>
  <input
    type="search"
    bind:this={search}
    bind:value={query}
    aria-label="Search songs"
    placeholder="Title, artist, joke or #rank"
  />
  <p class="sub" role="status">
    {results.length} of {catalogue.length} songs · {tracks.length} playable
  </p>
  <div class="results">
    {#each results as item (item.rank)}
      {@const ready = playable.has(item.rank)}
      <button
        data-rank={item.rank}
        aria-current={song?.rank === item.rank ? "true" : undefined}
        onclick={() => pick(item)}
      >
        <span><strong>{item.title}</strong><small>{item.artist}</small></span>
        <b class:ready>{ready ? "Select" : "Request"}</b>
      </button>
    {:else}
      <p>No matches. Try a different title or artist.</p>
    {/each}
  </div>
</dialog>

<audio class="sample" bind:this={sample} onended={stopPreview}></audio>
<div class="machine">
  <section class="record" aria-label="Selected song">
    <h2>Your song <span lang="ja">選曲</span></h2>
    {#if song}
      <Cover title={song.title} />
      <div class="identity">
        <h1>{song.title}</h1>
        <p>{song.artist}</p>
      </div>
    {/if}
    <div class="browse">
      <button
        class="nav-button"
        data-picker
        onclick={() => {
          query = "";
          picker.showModal();
          search.focus();
        }}>♫ {song ? "Change song" : "Browse songs"}</button
      >
      <small>{tracks.length} playable · {catalogue.length} shortlisted</small>
    </div>
  </section>
  {#if song}
    <div class="settings">
      <section aria-labelledby="chaos">
        <h2 id="chaos">Choose your chaos <span lang="ja">翻訳</span></h2>
        <ProfileGrid
          profiles={song.variants}
          profile={version.id}
          select={(id) => {
            stopPreview();
            style = id;
          }}
        />
      </section>
      <section aria-labelledby="voices">
        <h2 id="voices">Pick your singer <span lang="ja">歌手</span></h2>
        <SingerGrid
          singers={voices}
          singer={voice.id}
          {samples}
          {preview}
          {previewing}
          select={(id) => {
            stopPreview();
            singer = id;
          }}
        />
        {#if error}<p role="alert">{error}</p>{/if}
      </section>
      <button
        class="primary"
        onclick={() => {
          player?.playTake(0);
          deck?.scrollIntoView();
        }}>▶ Sing karaoke <span lang="ja">歌う</span></button
      >
    </div>
  {:else}<p>
      No music arranged yet. Browse the shortlist to request a song.
    </p>{/if}
</div>
{#if song}
  <div bind:this={deck} class="deck">
    <Player
      bind:this={player}
      beforePlay={stopPreview}
      title={song.title}
      lines={version.lines}
      url={version.mixes?.[voice.id] ??
        song.rank + "-" + version.id + "-" + voice.id + ".mp3"}
      filename={song.title + "-" + version.id + "-" + voice.name + ".mp3"}
      credit={version.name + " · VOICEVOX:" + voice.credit}
    />
  </div>
{/if}
{#if review}
  <p class="sub">
    Private listening review · Drafts below are not timed to the music.
  </p>
{/if}

<style>
  .mast nav {
    margin-block: 0;
    flex-wrap: nowrap;
  }
  .mast .nav-button {
    width: auto;
    padding: 0 13px;
  }
  .machine {
    display: grid;
    grid-template-columns: minmax(0, 0.52fr) minmax(0, 1fr);
    gap: clamp(20px, 3.5vw, 46px);
    align-items: start;
    padding: 26px 0 32px;
  }
  .machine h2 {
    display: flex;
    align-items: center;
    gap: 11px;
    font-size: clamp(19px, 2vw, 25px);
    font-weight: 850;
    line-height: 1.2;
    letter-spacing: -0.035em;
    margin-bottom: 15px;
    color: inherit;
  }
  .machine h2 span {
    color: var(--cyan);
    font-size: 15px;
    letter-spacing: 0.1em;
  }
  .record {
    padding: 20px;
    background: linear-gradient(160deg, #312950, #1a1633);
    border: 1px solid var(--line);
    border-radius: 24px;
  }
  .record :global(.cover) {
    width: 100%;
    border-radius: 16px;
  }
  .identity {
    padding: 16px 0;
  }
  .identity h1 {
    font-size: clamp(1.4rem, 3vw, 2rem);
    line-height: 1.1;
    font-weight: 900;
  }
  .identity p,
  .sub,
  .browse small,
  .results small {
    color: var(--sub);
    font-size: 14px;
    display: block;
    margin-top: 6px;
  }
  .browse {
    text-align: center;
  }
  .browse button {
    width: 100%;
    color: var(--cyan);
  }
  .settings {
    display: grid;
    gap: 22px;
    min-width: 0;
  }
  .primary span {
    font-size: 16px;
  }
  .deck {
    scroll-margin-top: 16px;
  }
  dialog {
    max-width: 640px;
    overflow: hidden;
  }
  input {
    width: 100%;
    padding: 12px;
    background: var(--base);
    border: 1px solid var(--line);
    border-radius: 10px;
    cursor: text;
  }
  .results {
    overflow: auto;
    max-height: min(52dvh, 480px);
    margin-top: 8px;
  }
  .results button {
    display: flex;
    width: 100%;
    justify-content: space-between;
    text-align: left;
    align-items: center;
    gap: 12px;
    padding: 12px;
    border-top: 1px solid var(--line);
  }
  .results button:hover,
  .results button[aria-current] {
    background: var(--panel);
  }
  .results b {
    font-size: 14px;
    color: var(--pink);
  }
  .results .ready {
    color: var(--cyan);
  }
  @media (max-width: 880px) {
    .machine {
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
      padding: 16px 0 22px;
    }
    .record {
      display: grid;
      grid-template-columns: 90px minmax(0, 1fr) auto;
      align-items: center;
      gap: 12px;
      padding: 12px;
    }
    .record h2 {
      grid-column: 1/-1;
      margin: 0;
    }
    .identity {
      padding: 0;
    }
  }
  @media (max-width: 580px) {
    .mast {
      flex-wrap: wrap;
    }
    .mast nav {
      gap: 6px;
    }
    .mast .nav-button {
      padding: 0 8px;
      font-size: 12px;
      min-height: 38px;
    }
    .settings {
      gap: 15px;
    }
    .machine h2 {
      margin-bottom: 9px;
    }
    .record {
      grid-template-columns: 84px minmax(0, 1fr);
      gap: 8px 12px;
    }
    .record h2 {
      display: none;
    }
    .browse {
      grid-column: 1/-1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .browse button {
      width: auto;
      padding: 0 10px;
    }
    .browse small {
      font-size: 12px;
      margin: 0;
    }
    .identity p {
      font-size: 13px;
    }
  }
</style>
