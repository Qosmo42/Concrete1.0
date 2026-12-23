// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    server: {
      allowedHosts: [
        "3000-i6fnnydg4pzzon724e1jb-e6511b48.us5.manus.computer",
        "3000-i73d2cqjm794k85ffoofr-cbb0d54d.us5.manus.computer",
        "5173-i2ul3mmpj9qqnt9czmbgb-c8eb77c1.us5.manus.computer",
        "5173-io376eo6bf2s2gn7c2e73-a4cead96.us5.manus.computer",
        "5173-iqza0s83l1i7o2j61bip8-ffc082ce.us3.manus.computer",
        "8080-izefknh67osd0i36z6yld-deefc6a8.us5.manus.computer",
        "5173-iut5qh45qdtjvjpbpbgtj-5c00fe61.us5.manus.computer",
        "8080-i8e792zxr6im4loziszq4-1814a05e.us5.manus.computer",
        "8080-i8p9iu6ebmrw8i1lv2z45-78bbeede.us5.manus.computer",
        "5173-itbf2x6eenfrt7i60emq0-0e46b92d.us5.manus.computer",
        "5173-iorqxjkf2kcfw8h7a20gn-6ac71b90.us5.manus.computer",
      ],
    },
  },
});
