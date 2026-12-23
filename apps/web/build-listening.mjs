import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { build } from "vite";
import { resolve } from "node:path";

// The private site needs the same player, not the SvelteKit/Convex application.
/** @param {string} site */
export async function bundlePlayer(site, release = false) {
  await build({
    configFile: false,
    publicDir: false,
    root: resolve("apps/web"),
    plugins: [tailwindcss(), svelte({ configFile: false })],
    build: {
      outDir: resolve(site),
      emptyOutDir: false,
      target: "esnext",
      lib: {
        entry: resolve(
          release ? "apps/web/src/release.js" : "scripts/listen.js",
        ),
        formats: ["es"],
        fileName: () => "listen.js",
        cssFileName: "player",
      },
    },
  });
}
