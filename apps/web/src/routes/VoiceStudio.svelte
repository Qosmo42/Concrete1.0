<script lang="ts">
  import { onDestroy } from "svelte";
  import { useAction, useMutation } from "convex-svelte";
  import { ConvexError } from "convex/values";
  import { api } from "@bakaraoke/backend/api";
  import {
    playSample,
    type VoiceRoom,
    type Singer,
    type Knobs,
  } from "./voicePreview";

  let {
    room,
    singer,
    knobs,
    tune,
    busy,
    preview,
    previewing,
    standalone = false,
  }: {
    room: VoiceRoom;
    singer: Singer;
    knobs: Knobs | undefined;
    tune: (id: Singer, values?: Knobs) => void;
    busy: boolean;
    preview: (url: string | null) => void;
    previewing: string;
    standalone?: boolean;
  } = $props();
  const audition = useAction(api.singer.audition);
  const saveSinger = useMutation(api.workshop.saveSinger);
  const voice = $derived(room.singers.find((v) => v.id === singer)!);
  const values = $derived(knobs ?? voice.defaults);
  const presets = $derived([...room.presets, ...room.customSingers]);
  const controls = [
    "brightness",
    "body",
    "reverb",
    "expression",
    "vibrato",
    "tuning",
  ] as const;
  const selected = $derived(
    presets.find(
      (p) =>
        p.singer === singer && controls.every((k) => p.knobs[k] === values[k]),
    ),
  );
  let name = $state("");
  let saving = $state(false);
  let naming = $state(false);
  let notice = $state("");
  let error = $state("");
  let loading = $state(false);
  let playing = $state(false);
  let context: AudioContext | undefined;
  let clip: ReturnType<typeof playSample> | undefined;
  let cached: { key: string; buffer: AudioBuffer } | undefined;
  let request = 0;
  let requestedVoice = "";

  function stop() {
    request++;
    clip?.stop();
    clip = undefined;
    playing = loading = false;
  }
  onDestroy(() => {
    stop();
    void context?.close();
  });
  const performanceKey = $derived(
    [singer, values.expression, values.vibrato, values.tuning].join(":"),
  );
  $effect(() => {
    const settings = values;
    if (previewing || busy || performanceKey !== requestedVoice) stop();
    else clip?.update(settings);
  });

  async function hear() {
    if (playing || loading) return stop();
    preview(null);
    error = "";
    loading = true;
    const token = ++request;
    const key = performanceKey;
    requestedVoice = key;
    try {
      context ??= new AudioContext();
      await context.resume();
      if (token !== request) return;
      if (cached?.key !== key) {
        const bytes = await audition({
          studio: room.studio,
          singer,
          knobs: values,
        });
        if (token !== request) return;
        const buffer = await context.decodeAudioData(bytes);
        if (token !== request) return;
        cached = { key, buffer };
      }
      clip = playSample(context, cached.buffer, values, stop);
      playing = true;
    } catch {
      if (token === request)
        error =
          "Could not preview this voice. Check the local singer and try again.";
    } finally {
      if (token === request) loading = false;
    }
  }

  function change(id: Singer, next?: Knobs) {
    notice = error = "";
    tune(id, next);
  }
  async function save() {
    saving = true;
    error = "";
    try {
      await saveSinger({ name, singer, knobs: values });
      notice = `Saved ${name.trim()} for all songs.`;
      name = "";
      naming = false;
    } catch (e) {
      error =
        e instanceof ConvexError
          ? String(e.data)
          : "Could not save this singer. Try again.";
    } finally {
      saving = false;
    }
  }
</script>

<fieldset
  class="voice-studio"
  disabled={busy || saving}
  aria-label="Voice studio"
>
  <div class="bar">
    <h3>Voice studio</h3>
    <button class="reset" onclick={() => change(singer)}>Reset</button>
  </div>
  <div class="bar">
    <select
      aria-label="Singer preset"
      value={selected?.name ?? ""}
      onchange={(e) => {
        const preset = presets.find((p) => p.name === e.currentTarget.value);
        if (preset) change(preset.singer, preset.knobs);
      }}
    >
      <option value="" disabled
        >{knobs ? "Custom settings" : "Choose a preset"}</option
      >
      <optgroup label="Presets">
        {#each room.presets as p (p.name)}<option value={p.name}
            >{p.name}</option
          >{/each}
      </optgroup>
      {#if room.customSingers.length}
        <optgroup label="Saved singers">
          {#each room.customSingers as p (p.name)}<option value={p.name}
              >{p.name}</option
            >{/each}
        </optgroup>
      {/if}
    </select>
    {#if standalone}
      <select
        aria-label="Base voice"
        value={singer}
        onchange={(e) => change(Number(e.currentTarget.value) as Singer)}
      >
        {#each room.singers as v (v.id)}<option value={v.id}>{v.name}</option
          >{/each}
      </select>
    {:else}<strong>{voice.name}</strong>{/if}
  </div>
  <div class="knobs">
    {#each controls as k, i (k)}
      {@const title = k[0].toUpperCase() + k.slice(1)}
      <label style:--tint={i < 3 ? "var(--cyan)" : "var(--pink)"}>
        <span>{title} <b>{values[k]}</b></span>
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          aria-label={title}
          value={values[k]}
          style:--played={values[k] + "%"}
          oninput={(e) =>
            change(singer, { ...values, [k]: e.currentTarget.valueAsNumber })}
        />
      </label>
    {/each}
  </div>
  <p>
    <b>Live:</b> brightness, body and reverb. For the other controls, press Hear settings
    again.
  </p>
  <div class="bar">
    <button class="audition nav-button" aria-pressed={playing} onclick={hear}
      >{loading
        ? "Cancel preview…"
        : playing
          ? "■ Stop"
          : "▶ Hear settings"}</button
    >
    <button
      class="nav-button"
      aria-expanded={naming}
      onclick={() => {
        naming = !naming;
        notice = error = "";
      }}>{naming ? "Cancel" : "Save singer"}</button
    >
  </div>
  {#if naming}
    <form
      class="bar"
      onsubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <input
        type="text"
        aria-label="Singer name"
        placeholder="Name your singer"
        bind:value={name}
        maxlength="40"
        required
      />
      <button class="nav-button" type="submit" disabled={!name.trim()}
        >Save</button
      >
    </form>
  {/if}
  {#if notice}<p role="status">{notice}</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
</fieldset>

<style>
  .voice-studio {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    min-width: 0;
    padding: 16px;
    margin: 0;
    border: 1px solid #554a78;
    border-radius: 18px;
    background: linear-gradient(140deg, #282147, #17152e);
  }
  .bar,
  label span {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  h3 {
    font-size: 19px;
    font-weight: 850;
    letter-spacing: -0.03em;
  }
  .reset {
    font-size: 14px;
    color: var(--cyan);
    font-weight: bold;
    min-height: 32px;
    padding: 0 5px;
  }
  select,
  input[type="text"] {
    background: #100e25;
    color: inherit;
    font: inherit;
    font-size: 15px;
    padding: 9px;
    border: 1px solid #645683;
    border-radius: 10px;
    min-width: 0;
    flex: 1;
  }
  strong {
    font-size: 14px;
    text-align: right;
  }
  .knobs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px 18px;
  }
  label {
    display: grid;
    gap: 3px;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
  }
  label b {
    color: var(--tint);
    font-variant-numeric: tabular-nums;
  }
  input[type="range"] {
    width: 100%;
    --lime: var(--tint);
    cursor: pointer;
  }
  p {
    color: var(--sub);
    font-size: 13px;
    line-height: 1.4;
  }
  p b,
  p[role="status"] {
    color: var(--cyan);
  }
  p[role="alert"] {
    color: var(--pink);
  }
  .audition {
    flex: 1;
    color: var(--cyan);
    border-color: #537583;
  }
  .audition[aria-pressed="true"] {
    background: var(--cyan);
    color: var(--base);
  }
  @media (max-width: 580px) {
    .voice-studio {
      padding: 12px;
      gap: 10px;
    }
    .knobs {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px 15px;
    }
    .nav-button {
      font-size: 13px;
      padding: 0 9px;
      white-space: normal;
    }
    select,
    input[type="text"] {
      font-size: 16px;
      padding: 8px 4px;
    }
    label {
      font-size: 13px;
    }
  }
</style>
