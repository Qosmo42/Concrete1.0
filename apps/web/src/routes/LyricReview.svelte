<script lang="ts">
  import { untrack } from "svelte";
  import type { FunctionReturnType } from "convex/server";
  import type { api } from "@bakaraoke/backend/api";

  type Group = NonNullable<
    FunctionReturnType<typeof api.workshop.current>["take"]
  >["groups"][number];
  type Line = { ja: string; reading: string; en: string };
  let {
    groups,
    busy,
    save,
  }: { groups: Group[]; busy: boolean; save: (edits?: Line[]) => void } =
    $props();
  function chosen(group: Group) {
    const { ja, reading, en } = group.choices[group.pick];
    return { ja, reading, en };
  }
  let lines = $state(untrack(() => groups.map(chosen)));
  const dirty = $derived(
    lines.some((line, i) => {
      const old = chosen(groups[i]);
      return (
        line.ja !== old.ja || line.reading !== old.reading || line.en !== old.en
      );
    }),
  );
</script>

<section aria-labelledby="review">
  <h2 id="review">Review your lyrics <span lang="ja">歌詞</span></h2>
  <p>
    Open a line to edit it. The singer follows the kana reading. Repeated lines
    share one edit.
  </p>
  <form
    onsubmit={(e) => {
      e.preventDefault();
      save(dirty ? $state.snapshot(lines) : undefined);
    }}
  >
    {#each groups as group, i (group.indices[0])}
      {@const number = group.indices[0] + 1}
      <details>
        <summary>
          <span class="index"
            >{number}{group.indices.length > 1
              ? ` ×${group.indices.length}`
              : ""}</span
          >
          <span><b lang="ja">{lines[i].ja}</b><small>{lines[i].en}</small></span
          >
          <span class="edit">{group.locked ? "Locked" : "Edit"}</span>
        </summary>
        <fieldset disabled={busy || group.locked}>
          <p>
            {group.source} · {group.target} notes · {group.indices.length > 1
              ? "Lines"
              : "Line"}
            {group.indices.map((n) => n + 1).join(", ")}
          </p>
          <label
            >Japanese lyric<input
              lang="ja"
              aria-label={`Japanese line ${number}`}
              maxlength="160"
              bind:value={lines[i].ja}
              oninput={(e) => {
                const value = e.currentTarget.value;
                if (/^[ぁ-ゖァ-ヴー\s]+$/.test(value)) lines[i].reading = value;
              }}
            /></label
          >
          <label
            >Sing this · kana only<input
              lang="ja"
              aria-label={`Reading line ${number}`}
              maxlength="160"
              bind:value={lines[i].reading}
            /></label
          >
          <label
            >English meaning<input
              aria-label={`Meaning line ${number}`}
              maxlength="160"
              bind:value={lines[i].en}
            /></label
          >
          <button type="button" onclick={() => (lines[i] = chosen(group))}
            >Undo line edits</button
          >
        </fieldset>
      </details>
    {/each}
    <button class="primary" disabled={busy} type="submit"
      >{busy
        ? "Checking the fit…"
        : dirty
          ? "Save lyrics & choose singer →"
          : "Choose singer →"}</button
    >
  </form>
</section>

<style>
  h2 {
    font-size: 26px;
    font-weight: 850;
    letter-spacing: -0.03em;
  }
  h2 span,
  .edit,
  fieldset button {
    color: var(--cyan);
    font-size: 14px;
    font-weight: 700;
  }
  p,
  small {
    color: var(--sub);
    font-size: 14px;
    display: block;
  }
  p {
    margin: 6px 0 16px;
  }
  details {
    border-top: 1px solid var(--line);
  }
  summary {
    display: grid;
    grid-template-columns: 48px 1fr auto;
    align-items: center;
    gap: 12px;
    padding: 12px 6px;
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover,
  details[open] {
    background: var(--panel);
    border-radius: 14px;
  }
  .index {
    color: var(--pink);
    font:
      bold 13px ui-monospace,
      monospace;
    text-align: center;
  }
  b {
    font-size: 18px;
  }
  fieldset {
    padding: 0 15px 15px;
    min-width: 0;
  }
  input {
    background: var(--base);
    border: 1px solid #5e537b;
    border-radius: 10px;
    font-size: 16px;
    color: white;
    width: 100%;
    padding: 10px;
    margin: 4px 0 10px;
    cursor: text;
  }
  label {
    display: block;
    font-size: 13px;
    color: var(--sub);
  }
  .primary {
    margin: 20px 0 10px;
  }
  @media (max-width: 580px) {
    summary {
      grid-template-columns: 27px 1fr auto;
      gap: 8px;
    }
    b {
      font-size: 16px;
    }
  }
</style>
