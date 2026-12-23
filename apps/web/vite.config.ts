import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  // The Convex CLI writes VITE_CONVEX_URL at the workspace root.
  envDir: "../..",
  // Serve only the apps and their dependencies, never the private demo pack.
  server: {
    port: 9120,
    strictPort: true,
    fs: { allow: ["..", "../../node_modules", "../../bakaraoke-500.json"] },
  },
  preview: { port: 9124, strictPort: true },
  plugins: [tailwindcss(), sveltekit({ adapter: adapter() })],
});
