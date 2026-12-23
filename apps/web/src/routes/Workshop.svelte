<script lang="ts">
  import { tick, untrack, type Snippet } from "svelte";
  import Logo from "./Logo.svelte";
  import Machine from "./Machine.svelte";
  import type { Knobs } from "./voicePreview";
  import LyricReview from "./LyricReview.svelte";
  import VoiceIcon from "./VoiceIcon.svelte";
  import { useMutation, usePaginatedQuery } from "convex-svelte";
  import type { FunctionReturnType } from "convex/server";
  import { ConvexError } from "convex/values";
  import { api } from "@bakaraoke/backend/api";

  type Room = NonNullable<FunctionReturnType<typeof api.workshop.current>>;
  let {
    room,
    song,
    preview,
    previewing,
    defaults,
    playTake,
    pauseForProfile,
    backTranslations,
    catalog,
    choose,
    deck,
  }: {
    room: Room;
    song: NonNullable<FunctionReturnType<typeof api.studio.current>>;
    preview: (url: string | null) => void;
    previewing: string;
    defaults: string[];
    playTake: (index: number, keepPosition?: boolean) => void;
    pauseForProfile: () => void;
    backTranslations: boolean;
    catalog: FunctionReturnType<typeof api.studio.editions>["page"];
    choose: (id: string) => void;
    deck: Snippet<[boolean, string]>;
  } = $props();
  let settings: HTMLDialogElement;
  let historyDialog: HTMLDialogElement;
  let remix = $state<HTMLDialogElement>();

  function select(style: Style, voice: Singer) {
    if (style === profile && voice === singer) return;
    pauseForProfile();
    profile = style;
    if (singer !== voice) knobs = undefined;
    singer = voice;
    error = "";
  }
  const start = useMutation(api.workshop.start);
  const fromScore = useMutation(api.workshop.fromScore);
  const perform = useMutation(api.workshop.perform);
  const open = useMutation(api.workshop.open);
  const history = usePaginatedQuery(
    api.workshop.history,
    () => ({ studio: room.studio }),
    { initialNumItems: 5 },
  );
  type BuildId = NonNullable<Room["take"]>["id"];
  type Style = Room["profiles"][number]["id"];
  type Singer = Room["singers"][number]["id"];
  let singer = $state<Singer>(
    untrack(() => room.latest?.singer ?? room.singers[0].id),
  );
  let knobs = $state.raw<Knobs | undefined>(untrack(() => room.latest?.knobs));
  function tune(id: Singer, values?: Knobs) {
    if (previewing) preview(null);
    singer = id;
    knobs = values;
  }
  const singerName = (id: Singer) =>
    room.singers.find((s) => s.id === id)!.name;
  let profile = $state<Style>(untrack(() => room.latest?.profile ?? "literal"));
  const profileName = (id?: Style) =>
    room.profiles.find((p) => p.id === id)?.name ?? "Original cover";
  const lock = useMutation(api.workshop.lock);
  const names: Record<string, string> = {
    manual: "Hand edit",
    producer: "Producer",
    literal: "Literal Disaster",
    keigo: "Corporate Keigo",
    phonetic: "Phonetic Chaos",
    director: "Vocal Director",
    editor: "Comedy Editor",
    singer: "VOICEVOX",
  };
  const label = (r: Room["routes"][number]) =>
    r.provider === "fixture"
      ? r.model === "prepared"
        ? "Handwritten"
        : "Offline fixture · scripted"
      : (r.provider === "gateway" ? "Gateway · " : "Local · ") + r.model;
  const latest = $derived(room.latest);
  const take = $derived(room.take);
  let text = $state(
    untrack(() => (room.latest?.sources ?? defaults).join("\n")),
  );
  let provider = $state(
    untrack(
      () =>
        room.routes.find(
          (r) =>
            r.provider === room.latest?.route.provider &&
            r.provider !== "gateway",
        )?.provider ??
        room.routes.find((r) => r.provider === "local-model")?.provider ??
        "fixture",
    ),
  );
  const route = $derived(room.routes.find((r) => r.provider === provider));
  let selected = $state(0);
  const group = $derived(
    take?.groups.find((g) => g.indices.includes(selected)) ?? take?.groups[0],
  );
  const focus = $derived(group?.indices[0] ?? 0);
  type Lyrics = Pick<NonNullable<Room["take"]>, "id" | "groups">;
  type Edit = { ja: string; reading: string; en: string };
  type Page = 1 | 2 | 3 | 4 | 5;
  let review = $state.raw<Lyrics | undefined>(
    untrack(() =>
      latest?.groups ? { id: latest.id, groups: latest.groups } : undefined,
    ),
  );
  let step = $state<Page>(1);
  let keepBeat = false;
  let waiting = $state<{ id: BuildId; page: 3 | 4 | 5 } | undefined>(
    untrack(() =>
      latest && (latest.status === "queued" || latest.status === "running")
        ? {
            id: latest.id,
            page: latest.kind === "lyrics" || latest.kind === "edit" ? 3 : 5,
          }
        : undefined,
    ),
  );
  let pending = $state(false);
  let error = $state("");
  const running = $derived(
    latest?.status === "running" || latest?.status === "queued",
  );
  const busy = $derived(running || pending);
  const sources = $derived(
    text
      .trim()
      .split("\n")
      .map((s) => s.trim()),
  );
  const valid = $derived(
    sources.length === defaults.length &&
      sources.every((s) => s && s.length <= 240),
  );
  const changed = $derived(
    take && take.sources.join("\n") !== sources.join("\n"),
  );

  const selection = $derived({
    studio: room.studio,
    expected: latest?.id ?? null,
    lockVersion: room.lockVersion,
  });
  const ready = $derived(step === 5 && !!take?.url);
  const progress = $derived(
    latest?.role === "singer"
      ? "Singing your cover…"
      : latest?.role === "director"
        ? "Fitting lyrics to the melody…"
        : "Writing Japanese lyrics…",
  );
  function go(page: Page) {
    pauseForProfile();
    step = page;
    error = "";
    window.scrollTo({ top: 0 });
  }
  function useTake(page: 3 | 4 | 5) {
    if (!take) return;
    profile = take.profile ?? "literal";
    singer = take.singer;
    knobs = take.knobs;
    text = take.sources.join("\n");
    review = { id: take.id, groups: take.groups };
    go(page);
  }

  async function run(action: () => Promise<BuildId>, page: 3 | 4 | 5) {
    if (busy) return;
    pending = true;
    error = "";
    keepBeat =
      page === 5 && (step === 5 || (step === 4 && review?.id === take?.id));
    pauseForProfile();
    try {
      const id = await action();
      waiting = { id, page };
      historyDialog.close();
      remix?.close();
    } catch (e) {
      historyDialog.close();
      remix?.close();
      error =
        e instanceof ConvexError
          ? String(e.data)
          : "Could not start. Check the connection and retry.";
    } finally {
      pending = false;
    }
  }
  function replay(id: BuildId, draft = false) {
    return run(() => open({ ...selection, id }), draft ? 3 : 5);
  }
  function write(force = false, rewrite = false) {
    const team = route;
    if (!team || !valid || busy) return;
    if (
      team.provider === "gateway" &&
      !confirm(
        "Send English lines, the brief and draft lyrics to the paid Convex AI Gateway? Only use material you can share.",
      )
    )
      return;
    return run(
      () =>
        start({
          ...selection,
          route: team,
          sources,
          profile,
          force,
          lyricsOnly: true,
          focus: rewrite ? focus : undefined,
        }),
      3,
    );
  }
  async function toggleLock() {
    if (!group || busy) return;
    pending = true;
    try {
      await lock({ ...selection, focus, locked: !group.locked });
    } catch {
      error = "Could not change the lock. Reload and try again.";
      remix?.close();
    } finally {
      pending = false;
    }
  }
  function save(edits?: Edit[]) {
    if (!edits) return go(4);
    const base = review?.id;
    if (base) return run(() => perform({ ...selection, base, edits }), 4);
  }
  function chooseLine(choice: number) {
    if (!take) return;
    useTake(3);
    save(
      take.groups.map((g) => {
        const { ja, reading, en } =
          g.choices[g.indices[0] === focus ? choice : g.pick];
        return { ja, reading, en };
      }),
    );
  }
  function sing() {
    const base = review?.id;
    if (base)
      return run(() => perform({ ...selection, base, singer, knobs }), 5);
  }

  $effect(() => {
    if (!waiting || latest?.id !== waiting.id || running) return;
    const page = waiting.page;
    const current = latest;
    untrack(() => {
      waiting = undefined;
      if (current.status === "failed") {
        error = current.trace.at(-1)?.detail || "This step failed. Try again.";
        return;
      }
      selected = current.focus ?? 0;
      profile = current.profile ?? "literal";
      text = current.sources.join("\n");
      if (
        current.route.model !== "prepared" &&
        current.route.provider !== "gateway" &&
        room.routes.some((r) => r.provider === current.route.provider)
      )
        provider = current.route.provider;
      if (current.groups) {
        review = { id: current.id, groups: current.groups };
        go(page === 4 ? 4 : 3);
      } else if (take?.id === current.id) {
        useTake(page);
        if (page === 5) void tick().then(() => playTake(0, keepBeat));
      }
    });
  });
</script>

<header class="mast">
  <Logo />
  <span class="kana" lang="ja">バカラオケ</span>
  <nav aria-label="Karaoke controls">
    <button
      class="nav-button"
      aria-label="My covers"
      aria-haspopup="dialog"
      onclick={() => historyDialog.showModal()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"
        ><path d="M4 5V19M8 4V19M13 7L19 19M16 5L22 17" /></svg
      >
      <span>My covers</span>
    </button>
    <button
      class="nav-button gear"
      aria-label="Advanced settings"
      title="Advanced settings"
      aria-haspopup="dialog"
      onclick={() => settings.showModal()}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"
        ><path
          d="M10 2H14L15 5L17 6L20 5L22 9L20 11V13L22 15L20 19L17 18L15 19L14 22H10L9 19L7 18L4 19L2 15L4 13V11L2 9L4 5L7 6L9 5Z"
        /><circle cx="12" cy="12" r="3.5" /></svg
      >
    </button>
  </nav>
</header>
<section class="workshop" aria-label="Create a karaoke song">
  {#if step !== 5}
    <Machine
      {room}
      {song}
      {catalog}
      {choose}
      {step}
      {profile}
      {singer}
      {knobs}
      {tune}
      {busy}
      {preview}
      {previewing}
      {select}
    >
      {#if step === 1}
        <button class="primary" disabled={busy} onclick={() => go(2)}
          >Choose style →</button
        >
        {#if latest?.groups}<button
            class="nav-button"
            disabled={busy}
            onclick={() => replay(latest!.id, true)}
            >Resume lyrics · {profileName(latest.profile)}</button
          >{/if}
        {#if take}<button
            class="nav-button"
            disabled={busy}
            onclick={() => useTake(5)}
            >Open current cover · {singerName(take.singer)}</button
          >{/if}
      {:else if step === 2}
        <p class="direction">
          {room.profiles.find((p) => p.id === profile)?.direction}
        </p>
        <button class="team" onclick={() => settings.showModal()}
          >Writing team · {route ? label(route) : "Choose a model"} ⚙</button
        >
        <button
          class="primary"
          disabled={busy || !valid || !route}
          onclick={() => write()}>{busy ? progress : "Prepare lyrics →"}</button
        >
        {#if !valid}<button class="restore" onclick={() => settings.showModal()}
            >Check the English lines in Advanced settings.</button
          >{/if}
        <button
          class="nav-button"
          disabled={busy}
          onclick={() => run(() => fromScore(selection), 3)}
          >Edit by hand · use song lyrics</button
        >
        <p class="hint">
          Review and edit the words before you choose a singer. Hand editing
          skips the writing team.
        </p>
      {:else if step === 3 && review}
        {#key review.id}
          <LyricReview groups={review.groups} {busy} {save} />
        {/key}
        <button
          class="restore"
          disabled={busy || !route || !valid}
          onclick={() => write(true)}>Write another version</button
        >
      {:else if step === 4}
        <p class="hint">
          Your approved lyrics stay the same. Only the voice changes.
        </p>
        <button class="primary" disabled={busy} onclick={sing}
          >{busy
            ? "Singing your cover…"
            : "Sing with " + singerName(singer) + " →"}</button
        >
      {/if}
      {#if error}<p role="alert">{error}</p>{/if}
      {#if step > 1}<button
          class="back"
          disabled={busy}
          onclick={() => go(step === 4 ? 3 : step === 3 ? 2 : 1)}
          >← Back to {step === 4
            ? "lyrics"
            : step === 3
              ? "style"
              : "songs"}</button
        >{/if}
    </Machine>
  {:else if ready && take}
    <div class="actions">
      <button class="nav-button" disabled={busy} onclick={() => go(1)}
        >＋ New cover</button
      >
      <button class="nav-button" disabled={busy} onclick={() => useTake(3)}
        >Edit lyrics</button
      >
      <button class="nav-button" disabled={busy} onclick={() => useTake(4)}
        >Change singer</button
      >
      {#if group}<button
          class="nav-button"
          disabled={busy}
          onclick={() => remix?.showModal()}>✦ Remix</button
        >{/if}
    </div>
    {#if error}<p role="alert">{error}</p>{/if}
  {/if}
  {@render deck(ready, running && (step === 1 || step === 5) ? progress : "")}

  <dialog
    bind:this={settings}
    class="sheet"
    id="settings"
    aria-label="Advanced settings"
  >
    <div class="section-title">
      <h2>Advanced settings</h2>
      <button class="nav-button" onclick={() => settings.close()}>Done</button>
    </div>
    <div class="panel">
      <div class="setup">
        <label for="model" class="eyebrow">Writing team</label>
        <select id="model" bind:value={provider} disabled={busy}>
          {#each room.routes as r (r.provider)}<option value={r.provider}
              >{label(r)}</option
            >{/each}
        </select>
        <p class="hint">
          {provider === "fixture"
            ? "Rehearse with scripted jokes. No model or translation."
            : provider === "gateway"
              ? "Paid remote model. Only use lyrics you can share."
              : "Three local writers. One comedy editor. No cloud calls."}
        </p>
        <p class="hint">
          {backTranslations
            ? "Defaults are English back-translations, not the original lyrics."
            : "English lines follow the prepared chorus."} Edit the source to use
          your own words.
        </p>
        <details open={!valid}>
          <summary
            >English source · {sources.length} / {defaults.length} lines</summary
          >
          <p class="hint">
            Paste one line per phrase. Matching repeats share a hook.
          </p>
          <textarea
            aria-label="English source"
            rows="8"
            bind:value={text}
            oninput={pauseForProfile}
            disabled={busy}
          ></textarea>
          {#if !valid}<p role="alert">
              Supply {defaults.length} non-empty lines, up to 240 characters each.
            </p>{/if}
        </details>
        {#if changed && take}<button
            class="restore"
            disabled={busy}
            onclick={() => (text = take!.sources.join("\n"))}
            >Restore source from current take</button
          >{/if}
      </div>
      <div class="log">
        <p class="eyebrow" role="status">
          {running && latest
            ? names[latest.role] + " · " + latest.status
            : latest?.status === "failed"
              ? "Take failed"
              : latest
                ? latest.status === "draft"
                  ? "Lyrics ready"
                  : "Take ready"
                : "Session notes"}
        </p>
        {#if latest}
          <p class="hint">
            {profileName(latest.profile)} · {#if latest.kind !== "edit" && latest.kind !== "lyrics"}{singerName(
                latest.singer,
              )} ·
            {/if}{label(latest.route)}
          </p>
          {#if latest.brief}<p class="brief">{latest.brief}</p>{/if}
          <ol>
            {#each latest.trace as step, i (i)}
              <li class:failed={step.failed}>
                <b>{names[step.role]}</b><span>{step.detail}</span><time
                  >{step.ms < 1000
                    ? step.ms + " ms"
                    : (step.ms / 1000).toFixed(1) + " s"}</time
                >
              </li>
            {/each}
          </ol>
          {#if latest.status === "failed"}<p role="alert">
              {take ? "Your previous take is still available. " : ""}Check the
              session notes and try again.
            </p>{/if}
        {:else}
          <p class="brief">
            Literal idioms, office etiquette or a phonetic accident?
          </p>
          <p class="hint">
            The team pitches three versions of each phrase. The Vocal Director
            checks them against the notes before the editor chooses a take.
          </p>
        {/if}
      </div>
    </div>
  </dialog>
  {#if ready && group && take}
    <dialog class="sheet picks" bind:this={remix} aria-label="Remix">
      <div class="section-title">
        <h2>Remix a line</h2>
        <button class="nav-button" onclick={() => remix?.close()}>Done</button>
      </div>
      <div class="tools">
        <select
          aria-label="Choose phrase"
          value={focus}
          onchange={(e) => (selected = Number(e.currentTarget.value))}
        >
          {#each take.groups as g (g.indices[0])}<option value={g.indices[0]}
              >{g.locked ? "Locked · " : ""}{g.indices.length > 1
                ? "Hook"
                : "Line"}
              {g.indices.map((i) => i + 1).join(", ")} · {g.source}</option
            >{/each}
        </select>
        <button disabled={busy} onclick={toggleLock}
          >{group.locked ? "Unlock" : "Lock"}</button
        >
        <button
          disabled={busy || group.locked || changed || !route}
          onclick={() => write(false, true)}>Rewrite</button
        >
      </div>
      <p class="hint">
        {profileName(take.profile)} · {label(group.origin ?? take.route)} · {group.target}
        notes. {changed
          ? "Write the edited source before rewriting a phrase."
          : group.locked
            ? "Locked for the next take."
            : "Choose an alternative, then pick a singer."}
      </p>
      <div class="options">
        {#each group.choices as c, i (i)}
          <button
            class:chosen={group.pick === i}
            disabled={group.pick !== i && (busy || group.locked || !route)}
            onclick={() => (group.pick === i ? playTake(focus) : chooseLine(i))}
          >
            <span class="eyebrow">{names[c.writer]}</span>
            <b lang="ja">{c.ja}</b><span lang="ja">{c.reading}</span><span
              >{c.romaji}</span
            >
            <p>{c.en}</p>
            <strong>{i === group.pick ? "▶ Play take" : "Use this line"}</strong
            >
          </button>
        {/each}
      </div>
    </dialog>
  {/if}
  <dialog
    class="sheet history"
    id="builds"
    bind:this={historyDialog}
    aria-label="My covers"
  >
    <div class="section-title">
      <h2>My covers</h2>
      <button class="nav-button" onclick={() => historyDialog.close()}
        >Done</button
      >
    </div>
    <p class="album">{song.title} · {song.artist}</p>
    {#if history.error}<p role="alert">Could not load build history.</p>
    {:else if !history.results.length}<p class="hint">
        Your first cover of this song will appear here.
      </p>
    {:else}
      {#each history.results as run (run.id)}
        <article class:current={run.id === take?.id}>
          {#if run.kind !== "lyrics" && run.kind !== "edit"}<div class="avatar">
              <VoiceIcon id={run.singer} />
            </div>{/if}
          <div class="run">
            <b>{profileName(run.profile)}</b> · {run.kind === "lyrics" ||
            run.kind === "edit"
              ? "Lyrics only"
              : singerName(run.singer)}
            <p>
              {new Date(run.created).toLocaleString()} · {run.status === "ready"
                ? "Saved"
                : run.status}
            </p>
            <details>
              <summary>Details</summary>
              <p>
                {run.kind ?? "legacy"}
                {run.focus === undefined ? "" : "· Line " + (run.focus + 1)}
              </p>
              <p>
                #{run.id.slice(-6)}{run.parent
                  ? " ← #" + run.parent.slice(-6)
                  : ""} · {new Date(run.created).toLocaleString()} · {label(
                  run.route,
                )}
              </p>
              <p>
                {run.status} · {(run.ms / 1000).toFixed(1)} s · {run.tokens ===
                null
                  ? "Tokens unavailable"
                  : run.tokens + " tokens"} · {run.usd === null
                  ? "Cost unavailable"
                  : "$" + run.usd.toFixed(4)}{#if run.fit !== null}
                  · Fit {run.fit}{/if} · Repairs {run.repair}
              </p>
            </details>
            {#if run.sample.length}<details>
                <summary>Selected lyrics</summary>
                <p lang="ja">{run.sample.join(" / ")}</p>
              </details>{/if}
          </div>
          {#if run.status === "draft"}<button
              disabled={busy}
              onclick={() => replay(run.id, true)}>Review</button
            >
          {:else if run.playable}<button
              data-saved={run.profile ?? "literal"}
              disabled={busy}
              onclick={() => replay(run.id)}
              >{run.id === take?.id ? "▶ Replay" : "▶ Open"}</button
            >
          {:else if run.status === "ready"}<span>Audio expired</span>{/if}
        </article>
      {/each}
      {#if history.status === "CanLoadMore"}<button
          class="restore"
          onclick={() => history.loadMore(5)}>Older builds ↓</button
        >{/if}
    {/if}
  </dialog>
</section>

<style>
  .workshop {
    margin: 0 0 48px;
    overflow-wrap: anywhere;
  }
  .panel,
  .options {
    display: grid;
    gap: 14px;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
  }
  .setup,
  .log,
  .options button {
    background: var(--panel);
    border: 1px solid var(--line);
    padding: 22px;
    border-radius: 18px;
    min-width: 0;
  }
  .setup,
  .options button {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin: 20px 0;
  }
  .actions button:first-child {
    margin-right: auto;
    color: var(--cyan);
  }
  .team,
  .back {
    text-align: left;
    color: var(--cyan);
    font-weight: 700;
    min-height: 40px;
  }
  .direction {
    font-size: 21px;
    line-height: 1.35;
    color: #fff8ec;
    padding: 18px;
    background: var(--panel);
    border-radius: 14px;
  }
  @media (max-width: 600px) {
    .actions {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
    }
    .actions button:first-child {
      margin: 0;
    }
    .actions button {
      padding: 0 6px;
      font-size: 13px;
    }
  }
  .avatar :global(svg) {
    width: 54px;
    height: auto;
  }
  .run {
    flex: 1;
    min-width: 0;
  }
  .album {
    color: var(--cyan);
    font-weight: bold;
    font-size: 17px;
    margin-bottom: 14px;
  }
  .history article.current {
    border-left: 3px solid var(--cyan);
    padding-left: 14px;
  }
  .history article {
    display: flex;
    gap: 16px;
    align-items: center;
    justify-content: space-between;
    border-top: 1px solid var(--line);
    padding: 16px 0;
  }
  .history article button {
    white-space: nowrap;
    color: var(--lime);
    padding: 10px 14px;
    border-radius: 10px;
    background: #27282f;
    font-weight: 600;
  }
  .history b {
    font-size: 16px;
  }
  .history article p {
    margin: 4px 0;
  }
  .history summary {
    font-size: 13px;
    font-weight: 500;
  }
  .log .eyebrow,
  .chosen strong {
    color: var(--lime);
  }
  .hint,
  .log li,
  .options span,
  .history {
    font-size: 14px;
    color: var(--sub);
  }
  .log .hint,
  details .hint,
  .picks > .hint {
    margin: 8px 0 12px;
  }
  .brief {
    margin: 12px 0;
    line-height: 1.45;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    border-top: 1px solid var(--line);
    padding: 6px 0;
  }
  li b,
  summary,
  .history b {
    color: #fbfaf6;
  }
  li span {
    flex: 1;
    min-width: 100px;
  }
  li.failed span {
    color: #ffb2a0;
  }
  time {
    font-variant-numeric: tabular-nums;
  }
  summary,
  select {
    cursor: pointer;
    font-weight: 600;
    font-size: 15px;
  }
  select,
  textarea,
  .tools button {
    border-radius: 10px;
    background: #101115;
    padding: 12px;
    border: 1px solid #43444e;
    min-width: 0;
    width: 100%;
  }
  textarea {
    font-size: 16px;
    line-height: 1.7;
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 22px;
  }
  .restore {
    text-align: left;
    text-decoration: underline;
    color: var(--lime);
  }
  .tools button {
    flex-shrink: 0;
    white-space: nowrap;
    width: auto;
    font-weight: 600;
    background: #35363d;
    min-height: 46px;
  }
  .options {
    grid-template-columns: repeat(auto-fit, minmax(min(245px, 100%), 1fr));
  }
  .options button {
    text-align: left;
    gap: 5px;
    padding: 18px;
  }
  .options button.chosen,
  .options button:enabled:hover {
    border-color: var(--lime);
  }
  .options button.chosen {
    background: #20251b;
  }
  .options b {
    font-size: 20px;
    margin-top: 8px;
  }
  .options p {
    margin: 6px 0 14px;
  }
  .options strong {
    margin-top: auto;
    font-size: 14px;
  }
  @media (max-width: 760px) {
    .history article {
      align-items: start;
      flex-direction: column;
      gap: 8px;
    }
    .avatar {
      display: none;
    }
    .panel,
    .options {
      grid-template-columns: minmax(0, 1fr);
    }
    .setup,
    .log {
      padding: 16px;
    }
    .tools {
      flex-wrap: wrap;
    }
    .tools button {
      flex: 1;
    }
  }
</style>
