<script lang="ts">
  import { flushSync, type ComponentProps } from "svelte";
  import { slug, songPages } from "../songPaths";
  import Cover from "./Cover.svelte";
  import Logo from "./Logo.svelte";
  import Player from "./Player.svelte";
  import { styles } from "./ProfileGrid.svelte";
  import Requests from "./Requests.svelte";
  import VoiceIcon, { voices as voiceArt } from "./VoiceIcon.svelte";
  import "../app.css";

  type RequestProps = ComponentProps<typeof Requests>;
  type Song = { rank: number; title: string; artist: string };
  type Track = Song & {
    variants: {
      id: RequestProps["profiles"][number]["id"];
      name: string;
      direction: string;
      mixes: Record<number, string>;
      lines: ComponentProps<typeof Player>["lines"];
    }[];
  };
  type Data = {
    catalogue: Song[];
    tracks: Track[];
    voices: (RequestProps["voices"][number] & { sample: string })[];
    profiles: RequestProps["profiles"];
    queue?: RequestProps["queue"];
  };
  let { data, path }: { data: Data; path: string } = $props();
  const pages = $derived(songPages(data.tracks, data.voices));
  const page = $derived(pages.get(path));
  const demoPath = "/songs/apt/keigo/zundamon";
  const demo = $derived(pages.get(demoPath));
  const song = $derived(page?.song);
  const version = $derived(page?.version);
  const voice = $derived(page?.voice);
  const step = $derived(voice ? 4 : version ? 3 : song ? 2 : 1);
  const songUrl = $derived(song ? "/songs/" + slug(song.title) : "");
  const styleUrl = $derived(version ? songUrl + "/" + version.id : "");
  const library = $derived(/^\/library(?:\/[a-z0-9]+)?$/.test(path));
  const params = new URLSearchParams(location.search);
  const requested = $derived(
    data.catalogue.find((s) => String(s.rank) === params.get("song")),
  );
  const requestStyle = $derived(
    data.profiles.find((p) => p.id === params.get("style"))?.id,
  );
  const title = $derived(
    song
      ? [song.title, version?.name, voice?.name].filter(Boolean).join(" · ")
      : path === "/songs"
        ? "Choose a song"
        : path === "/request"
          ? "Request a song"
          : library
            ? "My library"
            : "Not found",
  );
  const playable = $derived(new Map(data.tracks.map((t) => [t.rank, t])));
  const normalize = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  let query = $state(params.get("q") ?? "");
  const terms = $derived(normalize(query.trim()).split(/\s+/));
  const matches = $derived(
    data.catalogue.filter((s) =>
      terms.every((term) =>
        term.startsWith("#")
          ? String(s.rank) === term.slice(1)
          : normalize(s.title + " " + s.artist).includes(term),
      ),
    ),
  );
  const ready = $derived(matches.filter((s) => playable.has(s.rank)));
  const waiting = $derived(matches.filter((s) => !playable.has(s.rank)));
  function search(value: string) {
    query = value;
    history.replaceState(
      null,
      "",
      value ? "/songs?q=" + encodeURIComponent(value) : "/songs",
    );
  }

  let sample: HTMLAudioElement;
  let previewing = $state("");
  let error = $state("");
  let player = $state<Player>();
  let playing = $state(false);
  let copied = $state(false);
  function stop() {
    sample.pause();
    previewing = "";
  }
  async function hear(file: string) {
    const same = previewing === file;
    stop();
    error = "";
    if (same) return;
    previewing = file;
    sample.src = "/" + file;
    try {
      await sample.play();
    } catch {
      if (previewing === file) {
        stop();
        error = "Cannot play that preview.";
      }
    }
  }
  function playDemo(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    stop();
    error = "";
    // Mount the player in this click so mobile browsers allow audio playback.
    history.pushState(null, "", demoPath);
    flushSync(() => (path = demoPath));
    void player?.play();
    window.scrollTo(0, 0);
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(location.origin + path);
      copied = true;
    } catch {
      error = "Copy the link from your address bar.";
    }
  }
</script>

<svelte:head><title>{title} · Bakaraoke</title></svelte:head>
<svelte:window
  onpopstate={() => {
    stop();
    playing = false;
    copied = false;
    error = "";
    path = location.pathname;
  }}
  onpagehide={() => {
    stop();
    player?.pause();
  }}
/>
<header class="mast">
  <a href="/songs" aria-label="Bakaraoke songs"><Logo /></a>
  <span class="kana" lang="ja">バカラオケ</span>
  {#if data.queue}
    <nav aria-label="Requests">
      <a
        class="nav-button"
        href="/request"
        aria-current={path === "/request" ? "page" : undefined}>Request</a
      >
      <a
        class="nav-button"
        href="/library"
        aria-current={library ? "page" : undefined}>Library</a
      >
    </nav>
  {/if}
</header>
<audio
  class="sample"
  bind:this={sample}
  onended={stop}
  ontimeupdate={() => {
    if (sample.currentTime >= 8) stop();
  }}
></audio>

{#if path === "/songs" && demo?.voice && demo.version?.mixes[demo.voice.id]}
  {@const opening = demo.version.lines[0]}
  <section class="demo" aria-label="Featured mix">
    <VoiceIcon id={demo.voice.id} />
    <div>
      <strong>“{opening.en}”</strong>
      <p>{demo.song.title} · {demo.version.name} · {demo.voice.name}</p>
    </div>
    <a class="primary" data-demo href={demoPath} onclick={playDemo}
      ><span aria-hidden="true">▶</span> Play the 15-second demo</a
    >
    <details>
      <summary>How we made this mix</summary>
      <p>
        <b>Rewrite:</b> “Rent! Rent!” becomes an office order:
        <span lang="ja">{opening.ja}</span> (“{opening.en}”). We stretched five
        sounds across six notes.
      </p>
      <p>
        <b>Pre-rendered:</b>
        {demo.voice.name} starts singing at {opening.start.toFixed(2)} seconds. The
        player follows the timed lyrics. Pressing play never runs a model.
      </p>
      {#if data.queue}
        <p>
          <b>On request:</b> Convex queues the song. Qwen writes new lyrics in a
          private Daytona sandbox. With an approved arrangement, you can choose
          <b>Sing karaoke</b> to hear a VOICEVOX vocal. We reuse matching recordings.
        </p>
      {/if}
    </details>
  </section>
{/if}

{#if song || path === "/songs"}
  <nav class="steps" aria-label="Karaoke steps">
    {#each ["Song", "Style", "Singer", "Sing"] as name, i (name)}
      {@const url = ["/songs", songUrl, styleUrl, path][i]}
      {#if step > i + 1}
        <a href={url}><b>✓</b>{name}</a>
      {:else}
        <span aria-current={step === i + 1 ? "step" : undefined}
          ><b>{i + 1}</b>{name}</span
        >
      {/if}
    {/each}
  </nav>
{/if}

{#if path === "/songs"}
  <div class="heading">
    <h1>Choose a song <span lang="ja">選曲</span></h1>
    <input
      type="search"
      value={query}
      oninput={(e) => search(e.currentTarget.value)}
      placeholder="Title, artist or #rank"
      aria-label="Search songs"
    />
  </div>
  <p class="sub" role="status">
    {ready.length} playable{waiting.length && data.queue
      ? " · " + waiting.length + " available to request"
      : ""}
  </p>
  <div class="albums">
    {#each ready as item (item.rank)}
      {@const track = playable.get(item.rank)!}
      {@const file = track.variants[0].mixes[data.voices[0].id]}
      <article>
        <a data-rank={item.rank} href={"/songs/" + slug(item.title)}>
          <div class="sleeve">
            <Cover title={item.title} />
          </div>
          <strong>{item.title}</strong><small>{item.artist}</small>
        </a>
        <button
          class="preview"
          aria-label={"Preview " + item.title}
          aria-pressed={previewing === file}
          onclick={() => hear(file)}
          >{previewing === file ? "■ Stop" : "▶ Preview"}</button
        >
      </article>
    {/each}
  </div>
  {#if !matches.length}<p class="none">
      No matches. <button onclick={() => search("")}>Clear search</button>
    </p>{/if}
  {#if waiting.length && data.queue}
    <h2>Request a song <span lang="ja">リクエスト</span></h2>
    <p class="sub">These songs don't have a recording yet.</p>
    <div class="waiting">
      {#each waiting as item (item.rank)}
        <a data-rank={item.rank} href={"/request?song=" + item.rank}
          ><span>{item.title}<small>{item.artist}</small></span><b>Request →</b
          ></a
        >
      {/each}
    </div>
  {/if}
{:else if song}
  <section class="selection">
    <div class="thumb"><Cover title={song.title} /></div>
    <div>
      <strong>{song.title}</strong><small>{song.artist}</small>
      {#if version}<p>
          {version.name}{voice ? " · " + voice.name : ""}
        </p>{/if}
    </div>
    <a
      class="nav-button"
      href={version ? (voice ? styleUrl : songUrl) : "/songs"}
      >← {voice ? "Singer" : version ? "Style" : "Songs"}</a
    >
  </section>
  {#if !version}
    <h1>Choose your chaos <span lang="ja">翻訳</span></h1>
    <div class="options">
      {#each song.variants as v (v.id)}
        {@const design = styles[v.id]}
        <a
          data-profile={v.id}
          href={songUrl + "/" + v.id}
          style:--tint={design.color}
        >
          <svg
            width="36"
            height="36"
            viewBox="0 0 24 24"
            aria-hidden="true"
            stroke="currentColor"
            stroke-width="2"
            fill="none"
            stroke-linejoin="round"
            stroke-linecap="round"><path d={design.icon} /></svg
          >
          <strong>{v.name}</strong>
          <p>{v.direction}</p>
          <blockquote>
            <b lang="ja">{v.lines[0].ja}</b>“{v.lines[0].en}”
          </blockquote>
          <span class="go">Choose singer →</span>
        </a>
      {/each}
    </div>
  {:else if !voice}
    <h1>Pick your singer <span lang="ja">歌手</span></h1>
    <div class="options">
      {#each data.voices as v (v.id)}
        {@const color = voiceArt[v.id]}
        <article style:--tint={color[0]}>
          <a data-singer={v.id} href={styleUrl + "/" + slug(v.name)}>
            <VoiceIcon id={v.id} />
            <strong>{v.name}</strong><small>{color[1]}</small>
            <span class="go">Open karaoke →</span>
          </a>
          <button
            class="preview"
            data-preview={v.id}
            aria-label={"Hear " + v.name}
            aria-pressed={previewing === v.sample}
            onclick={() => hear(v.sample)}
            >{previewing === v.sample ? "■ Stop" : "▶ Hear · 5s"}</button
          >
        </article>
      {/each}
    </div>
    <p class="byline" lang="ja">
      VOICEVOX:{data.voices.map((v) => v.credit).join(" / ")}
    </p>
  {:else}
    <h1 class="sr-only">{title}</h1>
    <div class="actions">
      <button
        class="primary"
        onclick={() => (playing ? player?.pause() : player?.playTake(0))}
        >{playing ? "Ⅱ Pause" : "▶ Sing karaoke"}
        <span lang="ja">{playing ? "一時停止" : "歌う"}</span></button
      >
      <button class="nav-button" onclick={share} aria-live="polite"
        >{copied ? "Copied!" : "Copy link"}</button
      >
    </div>
    <Player
      bind:this={player}
      onPlaying={(value) => (playing = value)}
      title={song.title}
      lines={version.lines}
      url={"/" + version.mixes[voice.id]}
      filename={`${song.title}-${version.id}-${voice.name}.mp3`}
      credit={version.name + " · VOICEVOX:" + voice.credit}
    />
  {/if}
{:else if data.queue && (path === "/request" || library)}
  <a class="return" href="/songs">← Back to songs</a>
  <Requests
    queue={data.queue}
    voices={data.voices}
    profiles={data.profiles}
    {path}
    {requested}
    {requestStyle}
  />
{:else}
  <h1>That page is unavailable.</h1>
  <a class="return" href="/songs">← Choose a song</a>
{/if}
{#if error}<p role="alert">{error}</p>{/if}

<style>
  .mast .nav-button {
    width: auto;
    padding: 0 12px;
  }
  .demo {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 18px;
    margin-top: 24px;
    padding: 20px 24px;
    border: 1px solid #9463c5;
    border-radius: 22px;
    background: linear-gradient(115deg, #48257e, #281b48 75%);
  }
  .demo strong {
    display: block;
    font-size: clamp(24px, 3vw, 36px);
    font-weight: 900;
    line-height: 1.1;
    letter-spacing: -0.04em;
  }
  .demo > div p {
    margin-top: 6px;
    color: var(--cyan);
    font-size: 15px;
    font-weight: 700;
  }
  .demo .primary {
    padding: 0 22px;
    font-size: 20px;
    gap: 10px;
  }
  .demo details {
    grid-column: 1 / -1;
    font-size: 15px;
    line-height: 1.5;
  }
  .demo summary {
    cursor: pointer;
    color: var(--cyan);
    font-weight: 700;
  }
  .demo details p {
    margin-top: 10px;
    max-width: 74ch;
  }
  .steps {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin: 24px 0 32px;
  }
  .steps :is(a, span) {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    font-size: 15px;
    font-weight: 800;
    border-bottom: 3px solid var(--line);
    padding: 0 0 13px;
    color: var(--sub);
  }
  .steps b {
    border-radius: 50%;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    color: var(--base);
    background: var(--sub);
  }
  .steps a,
  .return,
  .none button,
  .selection p,
  h1 span,
  h2 span,
  .nav-button[aria-current] {
    color: var(--cyan);
  }
  .steps a {
    border-color: var(--cyan);
  }
  .steps a b {
    background: var(--cyan);
  }
  .steps [aria-current] {
    border-color: var(--lime);
    color: var(--lime);
  }
  .steps [aria-current] b {
    background: var(--lime);
  }
  .heading,
  .selection,
  .actions,
  .waiting a {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .heading,
  .waiting a {
    justify-content: space-between;
  }
  h1,
  h2 {
    font-weight: 900;
    font-size: clamp(26px, 3.4vw, 42px);
    letter-spacing: -0.045em;
    line-height: 1.18;
  }
  h1 span,
  h2 span {
    font-size: 0.55em;
    letter-spacing: 0.07em;
    white-space: nowrap;
  }
  h2 {
    font-size: 25px;
    margin-top: 40px;
  }
  input {
    cursor: text;
    min-width: 0;
    width: min(100%, 355px);
    font-size: 16px;
    padding: 13px 18px;
    background: var(--panel);
    border: 1px solid #544a79;
    border-radius: 14px;
  }
  .sub,
  small,
  .options p,
  .byline {
    color: var(--sub);
    display: block;
    font-size: 14px;
    line-height: 1.45;
    margin-top: 5px;
  }
  .albums,
  .options,
  .waiting {
    display: grid;
    gap: 20px;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin-top: 22px;
  }
  article,
  .options > a {
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-radius: 22px;
    background: var(--panel);
    border: 1px solid var(--line);
    box-shadow: 0 6px #09081d;
    overflow-wrap: anywhere;
    --tint: var(--cyan);
  }
  article > a {
    flex: 1;
    display: block;
    padding: 14px;
  }
  article:hover,
  .options > a:hover,
  article:focus-within,
  .options > a:focus-visible {
    border-color: var(--tint);
  }
  .sleeve,
  .thumb {
    overflow: hidden;
    border-radius: 14px;
    aspect-ratio: 1;
  }
  .sleeve {
    margin-bottom: 15px;
  }
  .thumb {
    width: 74px;
    flex-shrink: 0;
  }
  strong {
    font-weight: 850;
    font-size: clamp(18px, 1.75vw, 24px);
    line-height: 1.1;
    display: block;
    letter-spacing: -0.025em;
  }
  .preview {
    padding: 11px;
    background: var(--base);
    color: var(--tint);
    font-weight: 800;
    font-size: 14px;
    border-radius: 11px;
    margin: 0 14px 14px;
  }
  .preview:hover,
  .preview[aria-pressed="true"] {
    background: var(--tint);
    color: var(--base);
  }
  .waiting {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 30px;
    margin-top: 12px;
  }
  .waiting a {
    border-bottom: 1px solid var(--line);
    padding: 14px 0;
    font-weight: 750;
  }
  .waiting small {
    font-weight: 400;
    margin: 0;
  }
  .waiting b {
    color: var(--pink);
    font-size: 13px;
    flex: none;
  }
  .waiting a:hover,
  .steps a:hover,
  .return:hover {
    text-decoration: underline;
  }
  .selection {
    margin-bottom: 30px;
    overflow-wrap: anywhere;
  }
  .selection .nav-button {
    margin-left: auto;
    flex: none;
  }
  .selection p {
    font-size: 14px;
    font-weight: 700;
    margin-top: 3px;
  }
  .options {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
  .options > a,
  .options article > a {
    padding: clamp(18px, 2.3vw, 32px);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 14px;
  }
  .options svg,
  .options strong,
  .go {
    color: var(--tint);
  }
  .options p {
    margin: 0;
  }
  blockquote {
    margin: 8px 0 12px;
    line-height: 1.4;
  }
  blockquote b {
    display: block;
    font-size: 17px;
    margin-bottom: 6px;
  }
  .go {
    font-weight: 800;
    margin-top: auto;
    font-size: 14px;
  }
  .options article > a {
    align-items: center;
    text-align: center;
    gap: 8px;
  }
  .options article :global(svg) {
    width: 140px;
    height: auto;
    max-width: 80%;
  }
  .options article .go {
    padding-top: 12px;
  }
  .byline {
    font-size: 12px;
    text-align: right;
    margin-top: 20px;
  }
  .actions {
    margin-bottom: 22px;
  }
  .actions .nav-button {
    align-self: stretch;
  }
  .none,
  .return {
    display: inline-block;
    margin-top: 24px;
    font-weight: 700;
  }
  @media (max-width: 850px) {
    .demo {
      grid-template-columns: auto 1fr;
      gap: 14px 10px;
      padding: 16px 14px 20px;
      margin-top: 16px;
    }
    .demo :global(svg) {
      width: 58px;
      height: auto;
    }
    .demo > div p {
      font-size: 13px;
    }
    .demo .primary {
      grid-column: 1 / -1;
      font-size: 18px;
      padding: 0 8px;
    }
    .albums {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .heading {
      align-items: stretch;
      flex-direction: column;
    }
    input {
      width: 100%;
    }
  }
  @media (max-width: 700px) {
    .mast .nav-button {
      font-size: 12px;
      padding: 0 8px;
    }
    .steps {
      gap: 4px;
      margin: 18px 0 24px;
    }
    .steps :is(a, span) {
      font-size: 12px;
      gap: 4px;
      padding-bottom: 10px;
    }
    .steps b {
      width: 18px;
      height: 18px;
      font-size: 11px;
    }
    .albums {
      gap: 14px 10px;
      margin-top: 14px;
    }
    .albums article > a {
      padding: 9px;
    }
    .sleeve {
      margin-bottom: 10px;
      border-radius: 10px;
    }
    article {
      border-radius: 15px;
    }
    small,
    .sub {
      font-size: 13px;
    }
    strong {
      font-size: 17px;
    }
    .preview {
      margin: 0 8px 9px;
      font-size: 13px;
    }
    .waiting,
    .options {
      grid-template-columns: 1fr;
    }
    .selection,
    .actions {
      gap: 10px;
    }
    .selection {
      margin-bottom: 20px;
    }
    .thumb {
      width: 52px;
    }
    .selection .nav-button {
      padding: 0 10px;
      font-size: 12px;
    }
    .options > a {
      display: grid;
      grid-template-columns: 28px 1fr;
      align-items: center;
      gap: 7px 12px;
      padding: 15px;
    }
    .options > a svg {
      width: 26px;
      height: 26px;
    }
    .options p,
    .options blockquote,
    .options .go {
      grid-column: 1/-1;
    }
    .options blockquote {
      font-size: 14px;
      margin: 4px 0;
    }
    .options blockquote b {
      font-size: 15px;
      margin-bottom: 3px;
    }
    .options article > a {
      display: grid;
      grid-template-columns: 84px 1fr;
      text-align: left;
      align-items: center;
      padding: 12px;
      gap: 2px 12px;
    }
    .options article :global(svg) {
      grid-row: 1/4;
      max-width: 100%;
    }
    .options article .go {
      grid-column: 2;
      padding-top: 3px;
      font-size: 13px;
    }
    .options article small {
      margin: 0;
    }
    .primary {
      font-size: 18px;
      gap: 6px;
    }
    .actions .nav-button {
      font-size: 13px;
      padding: 0 12px;
    }
  }
  @media (max-width: 380px) {
    .actions .primary span {
      display: none;
    }
  }
</style>
