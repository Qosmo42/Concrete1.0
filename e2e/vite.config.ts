import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const path = process.env["CALLY_E2E_STATE"];
if (!path) throw new Error("CALLY_E2E_STATE is not set. Start this through `npm run e2e`.");

// The app's own config, with a throwaway database instead of the developer's.
export default defineConfig({
  plugins: [react(), cloudflare({ persistState: { path }, inspectorPort: false })],
});
