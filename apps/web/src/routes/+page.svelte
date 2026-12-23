<script lang="ts">
  import { api } from "@bakaraoke/backend/api";
  import { usePaginatedQuery, useQuery } from "convex-svelte";
  import Studio from "./Studio.svelte";
  import SongIdeas from "./SongIdeas.svelte";
  import Logo from "./Logo.svelte";

  import { onMount } from "svelte";
  const catalog = usePaginatedQuery(api.studio.editions, () => ({}), {
    initialNumItems: 100,
  });
  // The local picker needs every installed edition, not every full score.
  $effect(() => {
    if (catalog.status === "CanLoadMore" && !catalog.error)
      catalog.loadMore(100);
  });
  let selected = $state("");
  onMount(() => {
    selected = localStorage.getItem("bakaraoke:studio") ?? "";
  });
  const song = $derived(
    catalog.results.find((s) => s.id === selected) ?? catalog.results[0],
  );
  const studio = useQuery(api.studio.current, () =>
    song ? { studio: song.id } : "skip",
  );
  function choose(id: string) {
    selected = id;
    localStorage.setItem("bakaraoke:studio", id);
  }
</script>

<svelte:head>
  <link rel="icon" href="/mic.svg" type="image/svg+xml" />
  <title>Bakaraoke — Good music. Terrible translations.</title>
</svelte:head>

<main>
  {#if catalog.status === "LoadingFirstPage" || (song && studio.isLoading)}
    <p class="empty" role="status">Opening the studio…</p>
  {:else if catalog.error || studio.error}
    <p class="empty" role="alert">
      Could not open the studio. Check the Convex connection and reload.
    </p>
  {:else if studio.data?.guide}
    {#key studio.data.id}
      <Studio song={studio.data} catalog={catalog.results} {choose} />
    {/key}
  {:else}
    <header class="mast">
      <Logo />
    </header>
    <section class="empty">
      <h1>Bring a song to the studio.</h1>
      <p>
        Run <code>pnpm demo:setup</code> to load the chorus collection.
      </p>
    </section>
    <SongIdeas {choose} catalog={catalog.results} />
  {/if}
</main>
