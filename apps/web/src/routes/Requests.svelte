<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { ConvexClient } from "convex/browser";
  import type { FunctionReturnType } from "convex/server";
  import { challenge } from "../turnstile";
  import { api } from "../../../queue/convex/_generated/api";
  import Player from "./Player.svelte";

  const q = api.queue;
  type Row = FunctionReturnType<typeof q.mine>[number];
  type Voice = NonNullable<Row["singer"]>;
  let {
    queue,
    path,
    requested,
    requestStyle,
    profiles,
    voices,
  }: {
    queue: { url: string; siteKey?: string };
    path: string;
    requested?: { title: string; artist: string };
    requestStyle?: Row["style"];
    profiles: { id: Row["style"]; name: string }[];
    voices: { id: Voice; name: string; credit: string }[];
  } = $props();
  let client: ConvexClient;
  let session: string;
  let widget: HTMLDivElement;
  async function access() {
    return {
      session,
      token: queue.siteKey ? await challenge(widget, queue.siteKey) : "",
    };
  }
  let connected = $state(false);
  let error = $state("");
  let pending = $state(false);
  let title = $state(untrack(() => requested?.title ?? ""));
  let artist = $state(untrack(() => requested?.artist ?? ""));
  let idea = $state("");
  let style = $state<Row["style"]>(untrack(() => requestStyle ?? "literal"));
  let singer = $state<Voice>(6000);
  let rows = $state.raw<Row[]>([]);
  const row = $derived(rows.find((r) => path === "/library/" + r.id));
  let editor = $state<{ ja: string; en: string }[]>();
  let playback = $state<{ url: string; job: Row["job"] }>();
  let player = $state<Player>();
  let streaming = $state(false);
  const voice = $derived(voices.find((v) => v.id === row?.singer));
  const captions = $derived(
    row?.lines?.map((l) => ({ ...l, start: l.start!, end: l.end! })) ?? [],
  );
  const exact = $derived(row?.singer === singer && row.phase === "ready");

  onMount(() => {
    try {
      const key = "bakaraoke:library:v1";
      const saved = localStorage.getItem(key);
      session =
        saved && /^[0-9a-f]{64}$/.test(saved)
          ? saved
          : Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
              b.toString(16).padStart(2, "0"),
            ).join("");
      localStorage.setItem(key, session);
    } catch {
      error =
        "Allow browser storage to use requests. The catalogue still works.";
      return;
    }
    const timeout = setTimeout(() => {
      if (!connected)
        error = "Requests unavailable. You can still play the catalogue.";
    }, 8000);
    client = new ConvexClient(queue.url);

    client.onUpdate(
      q.mine,
      { session },
      (value) => {
        rows = value;
        if (!connected) {
          if (row?.singer) singer = row.singer;
          error = "";
        }
        connected = true;
      },
      () => {
        connected = false;
        error = "Could not load your requests. Reload to reconnect.";
      },
    );
    return () => {
      clearTimeout(timeout);
      void client.close();
    };
  });

  function select(id: Row["id"]) {
    if (row?.id !== id) location.assign("/library/" + id);
  }
  async function run(action: () => Promise<void>) {
    if (pending) return;
    error = "";
    pending = true;
    try {
      await action();
    } catch {
      error =
        "Could not confirm that action. Check the lyrics and connection, then retry in a minute.";
    } finally {
      pending = false;
    }
  }
  function write(input: Pick<Row, "title" | "artist" | "idea" | "style">) {
    void run(async () => {
      select(await client.action(q.request, { ...input, ...(await access()) }));
    });
  }
  async function sing(draft: Row) {
    const job =
      exact && draft.job
        ? draft.job
        : await client.action(q.sing, {
            id: draft.id,
            singer,
            ...(await access()),
          });
    if (!exact || job !== draft.job) {
      playback = undefined;
      streaming = false;
      return;
    }
    const url = await client.mutation(q.play, { session, id: draft.id, job });
    if (!url) throw Error("Mix unavailable");
    playback = { job, url };
    await tick();
    player?.playTake(0);
  }
  $effect(() => {
    if (
      !streaming ||
      !playback ||
      playback.job !== row?.job ||
      !row?.job ||
      row.phase !== "ready"
    )
      return;
    const args = { session, id: row.id, job: row.job };
    const renew = setInterval(() => {
      void client.mutation(q.play, args).catch(() => {
        error = "Could not refresh playback. Reopen this mix if it stops.";
      });
    }, 30000);
    return () => clearInterval(renew);
  });
  function status(r: Row) {
    if (r.phase === "queued") return "Queued #" + r.position;
    if (r.phase === "working" && r.lines && !r.arranged)
      return "Checking for an arrangement…";
    if (r.phase === "working")
      return r.singer ? "Generating vocals…" : "Writing lyrics…";
    if (r.phase === "failed")
      return r.singer
        ? "Render failed. Check the syllable count or retry."
        : "Writing failed. Retry your request.";
    if (r.phase === "evicted") return "Lyrics saved · Sing again to rebuild";
    if (!r.arranged)
      return "Lyrics ready · Waiting for a permitted arrangement";
    return r.singer ? "Ready to play" : "Lyrics ready";
  }
</script>

<section id="queue" aria-label="Requests">
  {#if path === "/request"}
    <h1>Request a song <span lang="ja">リクエスト</span></h1>
    <p>
      Requests stay linked to this browser. Singing needs an approved
      arrangement.
    </p>
    <form
      onsubmit={(e) => {
        e.preventDefault();
        write({ title, artist, idea, style });
      }}
    >
      <label>Title<input required maxlength="120" bind:value={title} /></label>
      <label>Artist<input required maxlength="120" bind:value={artist} /></label
      >
      <label
        >Style<select bind:value={style}
          >{#each profiles as p (p.id)}<option value={p.id}>{p.name}</option
            >{/each}</select
        ></label
      >
      <label
        >Joke idea (optional)<input maxlength="280" bind:value={idea} /></label
      >
      <button class="primary" disabled={pending || !connected}
        >Write lyrics</button
      >
    </form>
  {:else if path === "/library"}
    <h1>My library <span lang="ja">履歴</span></h1>
    {#if connected && !rows.length}
      <p>No requests yet. <a href="/request">Write your first lyrics →</a></p>
    {:else if connected}
      <p>
        Your 20 most recent requests and edits. Clearing browser data removes
        access.
      </p>
      {#each rows as item (item.id)}
        <a class="entry" href={"/library/" + item.id}>
          <strong>{item.title} · {item.artist}</strong>
          <span>{item.style} · {status(item)} →</span>
          {#if item.lines}<small lang="ja">{item.lines[0].ja}</small>{/if}
        </a>
      {/each}
    {/if}
  {:else if connected}
    <a href="/library">← My library</a>
    {#if row}
      <h1>{row.title}</h1>
      <p>{row.artist} · {profiles.find((p) => p.id === row.style)?.name}</p>
      <p role="status">{status(row)}</p>
      {#if editor}
        <p>
          {row.arranged
            ? "Use short katakana readings. Keep the melody and line count."
            : "Edit the Japanese and English text. Keep the same number of lines."}
        </p>
        {#each editor as line, i (i)}
          <div class="line">
            <input
              aria-label={"Japanese line " + (i + 1)}
              maxlength="80"
              bind:value={line.ja}
            /><input
              aria-label={"Meaning " + (i + 1)}
              maxlength="240"
              bind:value={line.en}
            />
          </div>
        {/each}
        <button
          class="nav-button"
          disabled={pending}
          onclick={() =>
            run(async () =>
              select(
                await client.action(q.save, {
                  id: row.id,
                  lines: editor!,
                  ...(await access()),
                }),
              ),
            )}>Save new draft</button
        >
        <button class="nav-button" onclick={() => (editor = undefined)}
          >Cancel</button
        >
      {:else if row.lines}
        {#each row.lines as l, i (i)}<div class="line">
            <b lang="ja">{l.ja}</b><span>{l.en}</span>
          </div>{/each}
        <button
          class="nav-button"
          onclick={() =>
            (editor = row.lines?.map(({ ja, en }) => ({ ja, en })))}
          >Edit lyrics</button
        >
        {#if row.arranged}
          <label
            >Singer<select bind:value={singer}
              >{#each voices as v (v.id)}<option value={v.id}>{v.name}</option
                >{/each}</select
            ></label
          >
          <button
            class="primary"
            disabled={pending ||
              (row.singer === singer &&
                ["working", "queued"].includes(row.phase))}
            onclick={() => run(() => sing(row))}
            >{exact ? "▶ Play mix" : "Sing karaoke"}</button
          >
        {:else}
          <button
            class="nav-button"
            disabled={pending ||
              row.phase === "queued" ||
              row.phase === "working"}
            onclick={() =>
              run(async () =>
                select(
                  await client.action(q.refit, {
                    id: row.id,
                    ...(await access()),
                  }),
                ),
              )}>Check for an arrangement</button
          >
        {/if}
      {:else if row.phase === "failed"}
        <button
          class="nav-button"
          disabled={pending}
          onclick={() =>
            write({
              title: row.title,
              artist: row.artist,
              idea: row.idea,
              style: row.style,
            })}>Retry</button
        >
      {/if}
      {#if playback && playback.job === row.job && row.phase === "ready" && voice}
        <Player
          audioId="request-mix"
          bind:this={player}
          title={row.title}
          lines={captions}
          url={playback.url}
          filename={row.title + ".mp3"}
          credit={row.style + " · VOICEVOX:" + voice.credit}
          onPlaying={(value) => (streaming = value)}
        />
      {/if}
    {:else}<p>This draft is not in your recent library.</p>{/if}
  {/if}
  <div bind:this={widget}></div>
  {#if !connected && !error}<p>Connecting to requests…</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
</section>

<style>
  #queue {
    margin-top: 2rem;
    border-top: 1px solid var(--line);
    padding: 1.5rem 0;
    overflow-wrap: anywhere;
  }
  a {
    color: var(--cyan);
  }
  .entry {
    display: grid;
    padding: 16px 0;
    border-bottom: 1px solid var(--line);
    gap: 5px;
  }
  .entry strong {
    color: inherit;
    font-size: 18px;
  }
  .entry small {
    color: var(--sub);
  }
  h1 {
    font-weight: 900;
    font-size: 1.6rem;
  }
  h1 span,
  b,
  [role="status"] {
    color: var(--cyan);
  }
  p,
  .nav-button,
  .primary {
    margin: 0.75rem 0;
  }
  .nav-button {
    margin-right: 0.5rem;
  }
  form,
  .line {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.75rem;
  }
  label,
  input,
  select {
    display: block;
    min-width: 0;
    width: 100%;
  }
  input,
  select {
    background: var(--panel);
    color: inherit;
    border: 1px solid var(--line);
    border-radius: 0.65rem;
    padding: 0.7rem;
    margin-top: 0.3rem;
  }
  input {
    cursor: text;
  }
  .line {
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--line);
  }
  @media (max-width: 600px) {
    form,
    .line {
      grid-template-columns: 1fr;
    }
  }
</style>
