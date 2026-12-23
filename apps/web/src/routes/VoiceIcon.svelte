<script module lang="ts">
  export const voices = {
    6000: ["#ff77a5", "Bright & clear"],
    3003: ["#bcf778", "Light & punchy"],
    3002: ["#cd9fff", "Warm vibrato"],
    3013: ["#68dfff", "Deep vibrato"],
    3008: ["#ffab69", "Rounded scoops"],
    3010: ["#83efe0", "Soft & airy"],
    3011: ["#94aaff", "Clear baritone"],
    3012: ["#ffe375", "Glassy robot"],
  };
</script>

<script lang="ts">
  let { id }: { id: keyof typeof voices } = $props();
</script>

<svg
  style:color={voices[id][0]}
  viewBox="0 0 100 83"
  width="84"
  height="68"
  fill="currentColor"
  stroke="#130e2b"
  stroke-width="3.5"
  stroke-linejoin="round"
  stroke-linecap="round"
  aria-hidden="true"
>
  {#if id === 6000}
    <path d="M16 42L19 9Q20 4 25 8L45 24H60L78 7Q82 5 83 11L85 43" />
    <path d="M25 29L26 18L36 26M65 26L76 18V29" fill="#ffe5e6" stroke="none" />
  {:else if id === 3003}
    <path d="M48 30Q12 27 20 5Q44 2 48 30M48 30Q54 4 82 7Q84 31 48 30Z" />
    <path d="M57 21L70 15M40 21L29 13" stroke="#74ae46" />
  {:else if id === 3002}
    {#each [19, 81] as x (x)}<circle cx={x} cy="28" r="15" /><circle
        cx={x}
        cy="28"
        r="7"
        fill="#ff9fcd"
      />{/each}
    <path d="M49 29C12 5 49 -2 50 10C58 -3 87 6 49 29Z" fill="#ff8ac1" />
  {:else if id === 3008}
    <path d="M50 34L18 32Q0 2 29 14L48 23L74 9Q96 6 82 31Z" />
    <circle cx="49" cy="23" r="10" fill="#ff6993" />
  {:else if id === 3010}
    <path d="M21 37Q9 18 28 16Q35 1 48 13Q68 -1 74 17Q94 21 80 38Z" />
    <path d="M38 15L35 21M57 13L54 19" stroke="white" />
  {:else if id === 3011}
    <path d="M23 35L14 8L46 23L72 4L68 24L89 17L77 42Z" />
  {:else if id === 3012}
    <path d="M20 37Q5 5 26 10Q40 16 37 35M60 32Q70 0 85 14Q94 27 78 43Z" />
    <path d="M23 19L26 23M79 20L75 24" stroke="#f58c56" stroke-width="6" />
  {:else}
    <path d="M26 35L18 13L37 19L49 2L60 19L81 11L74 38Z" />
    <path d="M48 18L54 12" stroke="#d3fcff" />
  {/if}
  <rect x="14" y="22" width="72" height="53" rx={id === 3013 ? 15 : 24} />
  <path
    d="M27 32Q33 26 44 27"
    stroke="white"
    stroke-width="3"
    opacity=".64"
    fill="none"
  />
  <rect x="21" y="34" width="58" height="34" rx="15" fill="#201939" />
  <path
    d="M13 43H9Q5 43 5 49V55Q5 61 11 61H14M86 43H91Q95 43 95 49V55Q95 61 89 61H86"
    fill="#ffda57"
  />
  <g stroke="currentColor" fill="none">
    {#if id === 3008 || id === 3012}
      <path d="M30 49Q35 40 40 49M65 43V50" />
    {:else if id === 3010 || id === 3011}
      <path d="M29 46Q35 53 41 46M59 46Q65 53 71 46" />
    {:else if id === 3003}
      <path d="M28 49Q34 39 40 49M60 49Q66 39 72 49" />
    {:else if id === 3002}
      <path d="M29 43L39 48L29 52M71 43L61 48L71 52" />
    {:else if id === 3013}
      <path d="M29 44L41 49M71 44L59 49M36 47V51M64 47V51" />
    {:else}
      <path d="M35 44V50M65 44V50" stroke-width="6" />
    {/if}
    {#if id === 6000}<path
        d="M43 55Q46 63 50 55Q54 63 57 55"
        stroke-width="2.5"
      />
    {:else if id === 3013}<path d="M45 58Q52 60 57 55" />
    {:else}<path
        d="M44 54H56Q50 66 44 54"
        fill="#ff8caa"
        stroke="#ff8caa"
      />{/if}
  </g>
  <path d="M31 56H36M64 56H69" stroke="#ff80a0" opacity=".72" />
</svg>
