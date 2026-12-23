<script lang="ts">
  import VoiceIcon, { voices } from "./VoiceIcon.svelte";
  import "./machine-cards.css";
  type Singer = keyof typeof voices;
  let {
    singers,
    singer,
    samples,
    preview,
    previewing,
    select,
    picking = true,
    busy = false,
  }: {
    singers: { id: Singer; name: string; credit: string }[];
    singer: Singer;
    samples: Record<number, string | null>;
    preview: (url: string | null) => void;
    previewing: string;
    select: (id: Singer) => void;
    picking?: boolean;
    busy?: boolean;
  } = $props();
</script>

<div
  class="voices"
  class:trio={singers.length === 3}
  id={picking ? "singer" : undefined}
>
  {#each singers as voice (voice.id)}
    {@const url = samples[voice.id]}
    {@const active = previewing === url}
    <div
      class="voice"
      class:picked={picking && voice.id === singer}
      style:--tint={voices[voice.id][0]}
    >
      {#snippet identity()}
        <VoiceIcon id={voice.id} />
        <strong>{voice.name}</strong>
        <small>{voices[voice.id][1]}</small>
      {/snippet}
      {#if picking}
        <button
          class="pick"
          data-singer={voice.id}
          aria-pressed={voice.id === singer}
          disabled={busy}
          onclick={() => select(voice.id)}
        >
          {@render identity()}
        </button>
      {/if}
      <button
        class:pick={!picking}
        data-preview={voice.id}
        disabled={!url}
        aria-pressed={active}
        aria-label={`${active ? "Stop" : "Hear"} ${voice.name}`}
        onclick={() => preview(url)}
      >
        {#if !picking}{@render identity()}{/if}
        <span class="listen"
          >{active ? "■ Stop" : url ? "▶ Hear · 5s" : "No sample"}</span
        >
      </button>
    </div>
  {/each}
</div>
<p class="byline" lang="ja">
  VOICEVOX:{singers.map((v) => v.credit).join(" / ")}
</p>

<style>
  .byline {
    color: var(--sub);
    font-size: 11px;
    text-align: right;
    margin-top: 11px;
  }
  .voices.trio {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  @media (max-width: 580px) {
    .byline {
      text-align: center;
      margin-top: 7px;
      font-size: 10px;
    }
    .trio .pick {
      display: flex;
      text-align: center;
      font-size: 12px;
      padding-inline: 2px;
    }
    .trio .pick :global(svg) {
      width: 52px;
    }
    .trio .pick small {
      display: none;
    }
    .trio .listen {
      margin-inline: 3px;
      font-size: 11px;
    }
  }
</style>
