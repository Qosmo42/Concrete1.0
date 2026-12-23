<script module lang="ts">
  export const styles = {
    prepared: {
      color: "#e6ddff",
      icon: "M5 3H19V21H5ZM9 8H15M9 12H15M9 16H12",
      example:
        "The Japanese parody written for this arrangement, before the six rewrites.",
    },
    literal: {
      color: "#5df1e5",
      icon: "M3 6H13V16H3ZM8 6V16M13 8L21 4V14L13 18M5 20H19",
      example: "You stole my heart. I filed a police report.",
    },
    keigo: {
      color: "#ffca62",
      icon: "M3 8H21V20H3ZM8 8V4H16V8M3 12L12 15L21 12M12 13V16",
      example: "Please approve my request to fall in love.",
    },
    phonetic: {
      color: "#ff87c0",
      icon: "M3 10V14M7 6V18M12 3V21M17 7V17M21 10V14",
      example: "I love you? I love yuzu.",
    },
    anime: {
      color: "#ff8974",
      icon: "M14 2L4 14H11L10 22L21 9H13Z",
      example: "This is my final form… a delivery driver!",
    },
    samurai: {
      color: "#b7a1ff",
      icon: "M3 21L9 15M5 12L12 19M8 14L19 3H22L21 7L11 17M3 4L7 8M17 17L21 21M15 18L19 14",
      example: "My blade is yours. My fries are not.",
    },
    unhinged: {
      color: "#b5ef70",
      icon: "M12 2L15 8L22 7L18 13L21 20L14 18L9 22L8 16L2 13L8 9ZM11 12L12 14L14 11",
      example: "My fridge just proposed. I said yes.",
    },
  };
</script>

<script lang="ts" generics="Id extends keyof typeof styles">
  import "./machine-cards.css";
  let {
    profiles,
    profile,
    select,
    busy = false,
  }: {
    profiles: readonly { id: Id; name: string; direction: string }[];
    profile: Id;
    select: (id: Id) => void;
    busy?: boolean;
  } = $props();
</script>

<div class="profiles" id="profile">
  {#each profiles as p (p.id)}
    {@const style = styles[p.id]}
    <button
      data-profile={p.id}
      disabled={busy}
      aria-pressed={profile === p.id}
      style:--tint={style.color}
      title={p.direction}
      onclick={() => select(p.id)}
    >
      <svg
        width="26"
        height="26"
        viewBox="0 0 24 24"
        aria-hidden="true"
        stroke="currentColor"
        stroke-width="2"
        stroke-linejoin="round"
        stroke-linecap="round"
        fill="none"><path d={style.icon} /></svg
      >
      {p.name}
    </button>
  {/each}
</div>
<p class="example" aria-live="polite">
  {#if profile === "prepared"}{styles.prepared.example}{:else}<b>EXAMPLE</b>
    “{styles[profile].example}”{/if}
</p>
