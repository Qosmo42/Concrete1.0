<script lang="ts">
  import type { Snippet } from "svelte";
  import SongIdeas from "./SongIdeas.svelte";
  import VoiceStudio from "./VoiceStudio.svelte";
  import type { Knobs } from "./voicePreview";
  import type { FunctionReturnType } from "convex/server";
  import type { api } from "@bakaraoke/backend/api";
  import Cover from "./Cover.svelte";
  import ProfileGrid from "./ProfileGrid.svelte";
  import SingerGrid from "./SingerGrid.svelte";

  type Room = FunctionReturnType<typeof api.workshop.current>;
  type Profile = Room["profiles"][number]["id"];
  type Singer = Room["singers"][number]["id"];
  let {
    room,
    step,
    song,
    catalog,
    choose,
    singer,
    knobs,
    tune,
    profile,
    select,
    busy,
    preview,
    previewing,
    children,
  }: {
    room: Room;
    step: number;
    song: NonNullable<FunctionReturnType<typeof api.studio.current>>;
    catalog: FunctionReturnType<typeof api.studio.editions>["page"];
    choose: (id: string) => void;
    profile: Profile;
    singer: Singer;
    knobs: Knobs | undefined;
    tune: (voice: Singer, values?: Knobs) => void;
    select: (style: Profile, voice: Singer) => void;
    busy: boolean;
    preview: (url: string | null) => void;
    previewing: string;
    children: Snippet;
  } = $props();
  let auditions = $state<HTMLDialogElement>();
  let tuning = $state(false);
</script>

<ol class="steps" aria-label="Make a cover">
  {#each ["Song", "Style", "Lyrics", "Singer", "Karaoke"] as label, i (label)}
    <li
      aria-current={step === i + 1 ? "step" : undefined}
      class:passed={step > i + 1}
    >
      <span>{step > i + 1 ? "✓" : i + 1}</span>{label}
    </li>
  {/each}
</ol>
{#snippet voiceGrid(picking: boolean)}
  <SingerGrid
    singers={room.singers}
    {singer}
    samples={song.samples}
    {preview}
    {previewing}
    {picking}
    {busy}
    select={(id) => select(profile, id)}
  />
{/snippet}

<div class="machine" class:choosing={step === 1}>
  <section class="record" aria-label="Selected song">
    {#if step !== 1}<h2>Your song <span lang="ja">選曲</span></h2>{/if}
    <div class="sleeve"><Cover title={song.title} /></div>
    <div class="identity">
      <h1>{song.title}</h1>
      <p>{song.artist}</p>
    </div>
    <div class:auditions={step !== 4}>
      <button
        class="instrumental"
        disabled={!song.preview}
        aria-pressed={previewing === song.preview}
        onclick={() => preview(song.preview)}
      >
        {previewing === song.preview
          ? "■  Stop preview"
          : song.preview
            ? "▶  Preview chorus"
            : "Preview unavailable"}
        <svg
          viewBox="0 0 48 22"
          width="48"
          height="22"
          fill="none"
          stroke="currentColor"
          stroke-width="3"
          stroke-linecap="round"
          aria-hidden="true"
        >
          {#each [3, 7, 4, 9, 6, 3, 7, 5, 2] as h, i (i)}<path
              d={`M${3 + i * 5} ${11 - h}v${2 * h}`}
            />{/each}
        </svg>
      </button>
      {#if step !== 4}
        <button
          class="hear"
          aria-haspopup="dialog"
          onclick={() => {
            preview(null);
            auditions?.showModal();
          }}
        >
          <span aria-hidden="true">♫</span> Hear singers
        </button>
        <dialog
          class="sheet"
          bind:this={auditions}
          aria-labelledby="hear-title"
          onclose={() => {
            tuning = false;
            preview(null);
          }}
        >
          <div class="section-title">
            <h2 id="hear-title">Hear singers</h2>
            <button class="nav-button" onclick={() => auditions?.close()}
              >Close</button
            >
          </div>
          <button
            class="switch nav-button"
            onclick={() => {
              preview(null);
              tuning = !tuning;
            }}
            >{tuning
              ? "← Compare base voices"
              : "Voice studio · Presets & controls →"}</button
          >
          {#if tuning}
            <VoiceStudio
              standalone
              {room}
              {singer}
              {knobs}
              {tune}
              {busy}
              {preview}
              {previewing}
            />
            <p>
              Close to keep these settings for this cover. Save a singer to use
              it on other songs.
            </p>
            <p class="byline" lang="ja">
              VOICEVOX:{room.singers.find((v) => v.id === singer)?.credit}
            </p>
          {:else}
            <p>Hear the same five-second tune in each base voice.</p>
            {@render voiceGrid(false)}
          {/if}
        </dialog>
      {/if}
    </div>
  </section>
  {#if step === 1}
    <SongIdeas {catalog} {choose} selected={room.studio} {busy} />
    <div class="next">{@render children()}</div>
  {:else}
    <div class="controls">
      {#if step === 2}
        <section aria-labelledby="chaos">
          <h2 id="chaos">
            Choose your chaos <span lang="ja">翻訳</span>
          </h2>
          <ProfileGrid
            profiles={room.profiles}
            {profile}
            {busy}
            select={(id) => select(id, singer)}
          />
        </section>
      {:else if step === 4}
        <section aria-labelledby="voice-title">
          <h2 id="voice-title">
            Pick your singer <span lang="ja">歌手</span>
          </h2>
          {@render voiceGrid(true)}
        </section>
        <VoiceStudio
          {room}
          {singer}
          {knobs}
          {tune}
          {busy}
          {preview}
          {previewing}
        />
      {/if}
      {@render children()}
    </div>
  {/if}
</div>

<style>
  .machine {
    display: grid;
    grid-template-columns: minmax(0, 0.52fr) minmax(0, 1fr);
    gap: clamp(22px, 3.3vw, 46px);
    align-items: start;
    padding: 16px 0 24px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 11px;
    font-size: clamp(19px, 2.1vw, 25px);
    line-height: 1.15;
    font-weight: 850;
    letter-spacing: -0.035em;
    margin-bottom: 15px;
  }
  .steps {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: clamp(12px, 4vw, 58px);
    padding: 22px 0 8px;
    color: var(--sub);
  }
  .steps li {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 700;
    font-size: 15px;
  }
  .steps li span {
    border-radius: 50%;
    background: var(--panel);
    border: 1px solid var(--line);
    width: 30px;
    line-height: 28px;
    text-align: center;
  }
  .steps [aria-current] {
    color: var(--lime);
  }
  .steps [aria-current] span {
    background: var(--lime);
    color: var(--base);
  }
  .steps .passed span {
    color: var(--cyan);
    border-color: var(--cyan);
  }
  .choosing {
    margin: 18px auto;
    padding: clamp(16px, 2.6vw, 32px);
    background: linear-gradient(135deg, #252143, #171530);
    border: 1px solid #514568;
    border-radius: 26px;
    grid-template-columns: minmax(0, 1fr) minmax(0, 0.63fr);
    grid-template-rows: 1fr auto;
    gap: 16px clamp(24px, 4vw, 52px);
  }
  .choosing .record {
    grid-area: 1/2;
    padding: 0;
    border: 0;
    box-shadow: none;
    background: none;
  }
  .choosing .sleeve {
    width: 100%;
    max-width: clamp(152px, 29vh, 290px);
    margin: 0 auto;
  }
  .choosing .identity {
    padding: 18px 0 14px;
  }
  .choosing h1 {
    font-size: clamp(24px, 2.6vw, 32px);
  }
  .next {
    grid-area: 2/2;
    display: grid;
    gap: 14px;
    min-width: 0;
  }
  .next :global(.nav-button) {
    white-space: normal;
  }
  @media (min-width: 881px) and (max-height: 780px) {
    .machine.choosing {
      margin-top: 8px;
      padding: 18px 24px;
      gap: 12px 36px;
    }
    .choosing .sleeve {
      max-width: clamp(135px, 25vh, 195px);
    }
    .choosing .identity {
      padding: 12px 0;
    }
  }
  @media (max-width: 880px) {
    .machine.choosing {
      padding: 14px;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto;
      gap: 18px;
      margin-top: 12px;
      border-radius: 18px;
    }
    .choosing .record {
      grid-area: auto;
      align-items: center;
    }
    .choosing .sleeve {
      grid-row: 1/3;
    }
    .choosing .identity {
      padding: 0;
    }
    .next {
      grid-area: auto;
    }
  }
  @media (max-width: 580px) {
    .steps {
      justify-content: space-between;
      gap: 0;
      padding: 12px 0 0;
    }
    .steps li {
      flex-direction: column;
      font-size: 12px;
      gap: 4px;
    }
  }
  h2 span {
    font-size: 14px;
    letter-spacing: 0.15em;
    color: var(--cyan);
  }
  .controls section:first-child h2 span {
    color: var(--pink);
  }
  .record {
    min-width: 0;
    display: flex;
    flex-direction: column;
    padding: 22px;
    background: linear-gradient(145deg, #292246, #16152f);
    border: 1px solid #514568;
    border-radius: 26px;
    box-shadow:
      inset 0 2px #ffffff0a,
      0 5px #09091b;
  }
  .sleeve {
    position: relative;
    min-height: 0;
    margin: auto 0;
  }
  .sleeve :global(.cover) {
    display: block;
    width: 100%;
    aspect-ratio: 1;
    border-radius: 16px;
    box-shadow: 0 5px 22px #08072066;
  }
  .identity {
    padding: 20px 0 17px;
    overflow-wrap: anywhere;
  }
  h1 {
    font-size: clamp(26px, 3.1vw, 36px);
    line-height: 1.08;
    font-weight: 900;
    letter-spacing: -0.05em;
    margin-bottom: 6px;
  }
  .identity p {
    color: var(--sub);
    font-size: 16px;
  }
  .auditions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .auditions .instrumental svg {
    display: none;
  }
  .auditions > button {
    width: 100%;
    margin: 0;
    font-size: clamp(13px, 1.15vw, 15px);
  }
  .hear {
    color: var(--cyan);
  }
  .switch {
    margin: 14px 0;
    width: 100%;
    color: var(--cyan);
    white-space: normal;
  }
  .section-title h2 {
    margin: 0;
  }
  .sheet p:not(.byline) {
    color: var(--sub);
    margin: 10px 0 18px;
    font-size: 14px;
  }
  .instrumental,
  .hear {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    border: 1px solid #655b8b;
    background: #332d53;
    border-radius: 14px;
    height: 50px;
    font-weight: 750;
    font-size: 15px;
    box-shadow: 0 3px #09091b;
  }
  .instrumental {
    width: 100%;
  }
  .instrumental svg,
  .instrumental[aria-pressed="true"] {
    color: var(--cyan);
  }
  .instrumental:hover,
  .hear:hover {
    border-color: var(--cyan);
  }
  .controls {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 22px;
    padding-top: 5px;
  }
  .byline {
    color: var(--sub);
    font-size: 11px;
    text-align: right;
    margin-top: 11px;
  }
  @media (max-width: 880px) {
    .machine {
      grid-template-columns: 1fr;
      gap: 24px;
      padding-top: 18px;
    }
    .record {
      display: grid;
      grid-template-columns: 125px 1fr;
      column-gap: 17px;
      padding: 16px;
    }
    .auditions {
      grid-column: 1/-1;
      margin-top: 12px;
    }
    .record:has(.auditions) .sleeve {
      grid-row: auto;
    }
    .record:has(.auditions) .identity {
      align-self: center;
    }
    .record h2 {
      grid-column: 1/-1;
    }
    .sleeve {
      grid-row: 2/4;
    }
    .identity {
      padding: 0;
    }
    .instrumental {
      width: min(100%, 235px);
      height: 40px;
      margin-top: 4px;
    }
    .controls {
      padding: 0;
    }
  }
  @media (max-width: 580px) {
    .record {
      grid-template-columns: 94px 1fr;
      column-gap: 13px;
      padding: 13px;
      border-radius: 18px;
    }
    .record h2 {
      font-size: 17px;
      margin-bottom: 7px;
    }
    h1 {
      font-size: 23px;
    }
    .identity p {
      font-size: 14px;
    }
    .instrumental,
    .hear {
      height: 38px;
      font-size: 13px;
      width: 100%;
      gap: 8px;
    }
    .instrumental svg {
      width: 30px;
    }
    .byline {
      text-align: center;
      margin-top: 7px;
      font-size: 10px;
    }
    .machine {
      gap: 14px;
      padding: 12px 0 16px;
    }
    .controls {
      gap: 14px;
    }
    h2 {
      margin-bottom: 10px;
    }
  }
</style>
