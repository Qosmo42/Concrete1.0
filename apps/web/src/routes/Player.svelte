<script lang="ts">
  import { onMount } from "svelte";
  type Lyric = {
    start: number;
    end: number;
    ja: string;
    en: string;
    romaji?: string;
  };

  let {
    title,
    lines,
    url,
    credit,
    filename,
    ready = true,
    beforePlay,
    audioId = "mix",
    onPlaying,
  }: {
    title: string;
    lines: Lyric[];
    url?: string | null;
    credit: string;
    filename: string;
    ready?: boolean;
    beforePlay?: () => void;
    audioId?: string;
    onPlaying?: (playing: boolean) => void;
  } = $props();
  let audio: HTMLAudioElement;
  let stage = $state<HTMLElement>();
  let fullscreen = $state(false);

  async function expand() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.fullscreenEnabled) {
      try {
        await stage?.requestFullscreen();
      } catch {
        error = "Full screen is unavailable in this browser.";
      }
    } else fullscreen = !fullscreen;
  }

  let time = $state(0);
  let duration = $state(0);
  let playing = $state(false);
  let error = $state("");
  const active = $derived(
    lines.findIndex((line) => time >= line.start && time < line.end),
  );
  const shown = $derived(
    active >= 0 ? active : lines.findIndex((line) => time < line.start),
  );
  function clock(seconds: number) {
    return (
      Math.floor(seconds / 60) +
      ":" +
      String(Math.floor(seconds % 60)).padStart(2, "0")
    );
  }

  export async function play() {
    beforePlay?.();
    error = "";
    try {
      await audio.play();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      error = "Press play to start the track.";
    }
  }

  function toggle() {
    if (audio.paused) void play();
    else audio.pause();
  }

  let lastBeat = 0;
  export function pause(remember = false) {
    if (remember && !audio.paused) lastBeat = audio.currentTime;
    audio.pause();
  }

  export function playTake(index: number, keepPosition = false) {
    if (!url) return;
    const position =
      keepPosition && lastBeat < duration
        ? lastBeat
        : Math.max(0, lines[index].start - 0.25);
    lastBeat = 0;
    seek(position);
    void play();
  }

  $effect(() => {
    if (url && audio.getAttribute("src") !== url) {
      error = "";
      audio.pause();
      time = 0;
      playing = false;
      audio.src = url;
    }
  });

  onMount(() => {
    const player = audio;
    const onFullscreen = () =>
      (fullscreen = document.fullscreenElement === stage);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      player.pause();
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  });

  function seek(position: number) {
    time = position;
    audio.currentTime = position;
  }

  async function download() {
    if (!url) return;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      error = "Could not download the mix. Try again.";
    }
  }
</script>

<audio
  id={audioId}
  class="mix"
  preload="metadata"
  bind:this={audio}
  ontimeupdate={() => (time = audio.currentTime)}
  onloadedmetadata={() => (duration = audio.duration)}
  onplay={() => {
    playing = true;
    onPlaying?.(true);
  }}
  onpause={() => {
    playing = false;
    onPlaying?.(false);
  }}
  onerror={() => (error = "Could not load this track. Reload to try again.")}
></audio>

{#if ready}
  <section
    class="console"
    class:fullscreen
    bind:this={stage}
    aria-label="Karaoke player"
  >
    <div class="on-air">
      <b>{title}</b>
      <button class="nav-button" onclick={expand}
        >{fullscreen ? "Exit full screen" : "⛶ Full screen"}</button
      >
    </div>
    <div class="stage">
      <p class="eyebrow">
        {shown < 0
          ? "Outro"
          : "Line " + String(shown + 1).padStart(2, "0") + " / " + lines.length}
      </p>
      {#if shown >= 0}
        {@const current = lines[shown]}
        <h2
          lang="ja"
          class:lit={active >= 0}
          style:--sweep={(100 * (time - current.start)) /
            (current.end - current.start) +
            "%"}
        >
          {current.ja}
        </h2>
        {#if current.romaji}<p class="roman">{current.romaji}</p>{/if}
        <p class="gloss">{current.en}</p>
      {:else}
        <h2 lang="ja">おしまい</h2>
        <p class="gloss">That’s a wrap.</p>
      {/if}
    </div>
    <div class="transport">
      <button
        class="play"
        aria-label={playing ? "Pause" : "Play"}
        onclick={toggle}
      >
        <svg
          viewBox="0 0 24 24"
          width="25"
          height="25"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            d={playing ? "M5 4h5v16H5zM14 4h5v16h-5z" : "M6 3l15 9L6 21z"}
          />
        </svg>
      </button>
      <span>{clock(time)}</span>
      <input
        aria-label="Playback position"
        type="range"
        min="0"
        max={duration}
        step="0.01"
        value={time}
        style:--played={duration ? (time / duration) * 100 + "%" : "0%"}
        oninput={(e) => seek(e.currentTarget.valueAsNumber)}
      />
      <span>{clock(duration)}</span>
      <button class="download" onclick={download} aria-label="Download MP3"
        >MP3 ↓</button
      >
    </div>
    {#if error}<p role="alert">{error}</p>{/if}
    <p class="credit">
      {credit}
    </p>
  </section>
  <section class="lyrics" aria-label="Timed lyrics">
    <div class="section-title">
      <h2>Karaoke lyrics</h2>
      <span>Select a line to play</span>
    </div>
    {#each lines as line, i (line.start)}
      <button
        class:current={active === i}
        aria-current={active === i ? "true" : undefined}
        onclick={() => {
          seek(line.start);
          void play();
        }}
      >
        <span class="stamp">{clock(line.start)}</span>
        <span lang="ja">{line.ja}</span>
        <span class="meaning">{line.en}</span>
      </button>
    {/each}
  </section>
{/if}
