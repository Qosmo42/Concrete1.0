<script lang="ts">
  import { setupConvex } from "convex-svelte";
  import "../app.css";

  let { children } = $props();
  setupConvex(import.meta.env.VITE_CONVEX_URL);
</script>

{@render children()}
