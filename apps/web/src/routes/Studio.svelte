<script lang="ts">
  import { onMount } from "svelte";
  import Player from "./Player.svelte";
  import { useQuery } from "convex-svelte";
  import type { FunctionReturnType } from "convex/server";
  import { api } from "@bakaraoke/backend/api";
  import Workshop from "./Workshop.svelte";

  type Song = NonNullable<FunctionReturnType<typeof api.studio.current>>;
  let {
    song,
    catalog,
    choose,
  }: {
    song: Song;
    catalog: FunctionReturnType<typeof api.studio.editions>["page"];
    choose: (id: string) => void;
  } = $props();
  const room = useQuery(api.workshop.current, () => ({ studio: song.id }));
  const take = $derived(room.data?.take);
  const voice = $derived(room.data?.singers.find((s) => s.id === take?.singer));
  const takeName = $derived(
    room.data?.profiles.find((p) => p.id === take?.profile)?.name ??
      (take?.route.model === "prepared" ? "Handwritten" : "Japanese cover"),
  );
  let player: Player;
  let sample: HTMLAudioElement;
  let previewing = $state("");
  let previewError = $state("");

  onMount(() => {
    const clip = sample;
    return () => clip.pause();
  });

  async function preview(url: string | null) {
    const stop = !url || previewing === url;
    sample.pause();
    previewing = "";
    previewError = "";
    if (stop || !url) return;
    player.pause();
    previewing = url;
    sample.src = url;
    try {
      await sample.play();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      if (previewing === url) {
        previewing = "";
        previewError = "Could not play the sample. Try again.";
      }
    }
  }

  const lines = $derived(
    song.lines.map((line, i) => {
      const group = take?.groups.find((g) => g.indices.includes(i));
      return { ...line, ...(group && group.choices[group.pick]) };
    }),
  );

  function pauseForProfile() {
    player.pause(true);
    void preview(null);
  }
</script>

{#snippet deck(ready: boolean, status: string)}
  {#if previewError}<p role="alert">{previewError}</p>{/if}
  {#if status}<p class="empty-state" role="status">{status}</p>{/if}
  <Player
    bind:this={player}
    {ready}
    title={song.title}
    {lines}
    url={take?.url}
    beforePlay={() => void preview(null)}
    credit={takeName +
      (take?.route.model === "scripted" ? " · Scripted" : "") +
      " · VOICEVOX:" +
      voice?.credit}
    filename={song.title +
      "-" +
      (take?.profile ?? "ja") +
      "-" +
      voice?.name +
      ".mp3"}
  />
{/snippet}

{#if room.data}
  <Workshop
    room={room.data}
    {song}
    {preview}
    {previewing}
    defaults={song.lines.map((l) => l.source ?? l.en)}
    backTranslations={song.lines.some((l) => !l.source)}
    playTake={(index, keep) => player.playTake(index, keep)}
    {pauseForProfile}
    {catalog}
    {choose}
    {deck}
  />
{:else if room.error}
  <p role="alert">
    Could not load your songs. Check the connection and reload.
  </p>
{:else}
  <p class="empty" role="status">Loading your songs…</p>
{/if}

<audio class="sample" bind:this={sample} onended={() => (previewing = "")}
></audio>
