# HANDOFF — read this first (for any AI or developer continuing this project)

Project: **Model Studio** — a browser-based 3D model studio. Owner works ONLY from a phone, with zero budget.
Current phase: **v0.8.0** (viewer, ZIP/glTF, full screen, effects/materials/particles, smooth 100MB+ mode, outfits/retargeting, GLB/OBJ/turntable export, 16-bone browser Auto-Rig, unified in-app 3D Gen with Instant Browser 3D + Live Kaggle Dual-T4 Hunyuan3D 2.1 API, PWA install, code-splitting, accessibility, and English/Urdu RTL i18n). All old Hugging Face Spaces and Supabase/Railway/R2/Blender cloud integrations were removed per user request. Feature status: `FEATURES.md`.

## Rules for the next AI (do not break these)
1. **Do not rewrite or "clean up" working code.** Extend it. Change only the files your task needs.
2. **Run before and after every change:** `npm test && npm run typecheck && npm run build`. All must pass. Never hand over code that fails them.
3. **No fake code.** No placeholder functions, no mocked results presented as real. If something is untested, say so.
4. **Add a test for every new logic function** in `src/test/` (vitest). UI logic goes in `src/lib/` or `src/store.ts`, not inside components, so it stays testable.
5. **Zero-cost constraint:** only free tiers, no paid services, no multi-account rotation (it violates provider terms). Prefer client-side processing.
6. **Mobile-first:** every screen must work at 360px wide with touch. Keep tap targets >= 38px. Respect `prefers-reduced-motion`.
7. **Keep the design tokens** in `src/styles.css` (`:root` variables). Do not introduce new colours/fonts casually.
8. **Pin dependency versions.** Do not upgrade `three`, `@react-three/fiber` (v8) or `@react-three/drei` (v9) without a migration task.
9. Keep `vite.config.ts` `base: './'` (needed for GitHub Pages under any repo name).
10. Update `FEATURES.md` (status) and append to the Changelog below when you finish.

## Stack
React 18 + TypeScript + Vite 5 · three 0.169 · @react-three/fiber 8 · @react-three/drei 9 · zustand 5 · lucide-react · @fontsource-variable (Inter, Space Grotesk) · vitest + jsdom.
Hosting: GitHub Pages via `.github/workflows/deploy.yml` (runs tests + build on every push to `main`).

## Architecture
```
src/
  main.tsx            entry, fonts, css
  App.tsx             header, file open/drag-drop, demo loader, toast/loading UI
  store.ts            zustand store: model source, clips, scene settings, signals (resetNonce, captureNonce)
  lib/files.ts        size limits (600 MB model, 1 GB ZIP), GLB magic check, formatters
  lib/zip.ts          ZIP reader (stored + deflate + ZIP64) using native DecompressionStream; reads entries lazily from the File
  lib/gltfRewrite.ts  path helpers, resolver, rewrites .gltf buffer/image URIs to blob: URLs
  lib/bundle.ts       prepareModel(files): .glb / .gltf+files / .zip -> one model URL + image assets + notice
  lib/textureMatch.ts classify image names (basecolor, normal, orm...) and auto-assign to empty material slots
  lib/materialEdit.ts structural (three-free) material snapshot/apply/wireframe helpers; materialKeys
  lib/particles.ts    particle field simulation (pure; Scene.tsx only uploads the arrays)
  lib/look.ts         Look JSON: build / parse (clamps and validates) / serialize
  lib/constants.ts    presets, ranges, texture slots, MaterialEdit type
  lib/fullscreen.ts   native fullscreen + orientation lock + wake lock helpers
  lib/view.ts         zoom-button distance maths
  lib/renderBridge.ts lets screenshots render through the bloom composer
  lib/modelStats.ts   computeStats (tris/verts/materials/bones/animations), computeFit (scale to 2 units, rest on y=0)
  lib/perf.ts         adaptive render profile for 50MB/100MB+ models, software-WebGL detection, GPU disposeObject3D
  lib/outfits.ts      skeleton bone matching/binding, body-part mesh grouping/visibility, animation clip retargeting
  lib/zipWrite.ts     zero-dependency stored ZIP writer (CRC32 + headers) for turntable PNG export
  lib/export.ts       GLB (GLTFExporter), Mixamo OBJ (OBJExporter), and turntable orbit math
  lib/exportBridge.ts connects ExportTab to live Scene export handlers
  lib/urlSafety.ts    HTTPS & private-host validator (`validateHttpsUrl`, `safeExternalHref`)
  lib/imageToMesh.ts  In-browser Image -> inflated 3D silhouette GLB generator (zero server/GPU)
  lib/kaggleClient.ts Direct HTTPS client for the running Kaggle Dual-T4 Hunyuan3D 2.1 API server
  lib/i18n.ts         lightweight English (LTR) & Urdu (RTL) dictionary + safe language persistence
  hooks/usePWAInstall.ts  native beforeinstallprompt + standalone + iOS detection
  hooks/useOnlineStatus.ts reactive navigator.onLine hook
  lib/autorig.ts      browser-side 16-bone humanoid auto-rigging + 4 starter animation clips
  lib/kaggle.ts       Kaggle Free Dual-T4 Hunyuan3D 2.1 URLs, safe clamping, Python SETTINGS + API Server cell builders
  components/Scene.tsx   R3F Canvas: Model + OutfitModel, export bridge, Rig, Capture, baked shadows, Bloom
  components/ExportTab.tsx   Phase 4 Export UI (GLB, OBJ, turntable ZIP)
  components/RigTab.tsx      Browser Auto-Rig UI (joint sliders, add bones, download rigged GLB)
  components/GenerateTab.tsx Unified in-app 3D Gen UI (Instant Browser 3D + Live Kaggle Dual-T4 API)
  components/PWAInstallButton.tsx Phase 7 install button + iOS Safari modal
  components/OfflineBanner.tsx    Phase 7 static offline notice
  components/Panel.tsx   lazy tabs: Animation / Scene / Effects / Materials / Outfits / Export / Rig / 3D Gen / Details
  components/ViewerBar.tsx  floating viewer buttons; full screen mode and its tools
  components/ErrorBoundary.tsx  catches loader errors -> toast
kaggle-hunyuan3d/     MIT-licensed Hunyuan3D 2.1 dual-T4 Kaggle notebooks + weights builder + build_notebook.py + kaggle_api_server.py
public/demo.glb       generated test model (cube, animations "Spin" and "Bob")
src/test/             vitest: lib tests use the real demo.glb; panel tests use jsdom
```
Data flow: files -> `prepareModel` (unzip / rewrite .gltf) -> blob URL + `assets` in store `source` -> `Scene` keyed by url -> `Model` publishes `stats`, `clipNames`, `materials` (and auto-assigns bundled textures) to the store -> `Panel` edits `materialEdits` / `textureAssign` in the store -> `Model` applies them to the real materials in one effect.
Edits are keyed by material name (`materialKeys`), so a saved look re-applies to any model whose materials have the same names. Textures are set with `flipY = false` (glTF convention); colour slots are sRGB, data slots linear.

## Known limits / gotchas
- Verified in CI-like checks (typecheck, unit/jsdom tests, production build). **Not verified in a real browser with WebGL** by the author — first on-device run may reveal visual bugs. Fix those minimally.
- Accepted: `.glb`, `.gltf` (+ `.bin` + images, picked together or inside a ZIP), `.zip`. FBX/OBJ are rejected with a clear message (possible future task).
- Bloom uses three's `EffectComposer` + `UnrealBloomPass` + `OutputPass` (no extra dependency). While it is on, MSAA comes from a 4-sample render target.
- ZIP: the model and every image are read lazily from the File, so a 1 GB ZIP is not loaded into memory at once, but a 600 MB model still needs that much RAM on the phone.
- Full screen needs a tap (browser rule). iPhone Safari has no element fullscreen, so a CSS overlay is used there.
- `<Environment preset>` (drei) and Draco decoders load from public CDNs at runtime → needs internet.
- Skinned-mesh bounding box uses bind pose; fit may be slightly off for some rigs.
- Main JS bundle is ~1.1 MB (three.js). Acceptable now; code-split later if needed.

## Changelog
- 0.8.0 Clean in-app 3D Gen: Removed ALL Hugging Face Spaces/providers and ALL Supabase/Railway/R2/Blender cloud files, tabs, and env vars (`backend/`, `supabase/`, `blender-space/`, `src/lib/providers/`, `src/config/`, `CloudTab.tsx`, `cloud.ts`). Added `src/lib/urlSafety.ts`, `src/lib/imageToMesh.ts` (real in-browser silhouette-inflated textured 3D GLB generator), `kaggle-hunyuan3d/kaggle_api_server.py` (FastAPI wrapper over dual-T4 Hunyuan3D 2.1 workers), and `src/lib/kaggleClient.ts` (direct HTTPS image upload -> GLB straight onto the stage). Rebuilt `GenerateTab.tsx` with both modes inside Model Studio and fixed `imageToMesh.ts` vertical UV orientation for `flipY = false`.
- 0.7.2 Kaggle Hunyuan3D 2.1 integration: Imported MIT-licensed `Gaurav-Kumar98/hunyuan3d-2.1-kaggle` notebooks into `kaggle-hunyuan3d/`. Added `src/lib/kaggle.ts` (verified deep links, dual-T4 safe clamping, Python `SETTINGS` cell generator), preserved HTTPS query strings in `safeExternalHref`, added the Kaggle Free GPU workflow card + 1-tap GLB/ZIP loader inside `GenerateTab.tsx`, full English/Urdu i18n, and `src/test/kaggle.test.ts`.
- 0.7.1 Auto-Rig merge: Merged `model-studio-rig.zip` browser auto-rigging (`src/lib/autorig.ts`, `src/components/RigTab.tsx`, `src/test/autorig.test.ts`) with full Phases 1–7 (`3D Gen`, `Cloud`, `backend/`, `blender-space/`, `supabase/` all preserved). Added zero-height and NaN-weight safety guards, design-system styling, and full English/Urdu i18n keys.
- 0.7.0 Phase 6 & 7: Added optional Phase 6 cloud stack (`backend/` FastAPI for Railway, `supabase/schema.sql` with RLS, `blender-space/` headless Blender Docker Space, `src/config/services.ts`, `src/lib/cloud.ts`, `src/components/CloudTab.tsx`). Added Phase 7 polish (`vite-plugin-pwa` with custom `any`/`maskable`/`apple-touch-icon` icons, `PWAInstallButton`, static `OfflineBanner`, `src/lib/i18n.ts` English/Urdu RTL toggle, `React.lazy` tabs + Rollup `manualChunks` code-splitting, skip link, keyboard RTL-aware tablist, ARIA wiring, `aria-live`). Added `docs/PHASE6_7_GUIDE.md`.
- 0.5.0 Phase 4 & 5: Added Phase 4 exports (`src/lib/export.ts`, `src/lib/exportBridge.ts`, `src/lib/zipWrite.ts`, `ExportTab.tsx`): binary GLB export with live material edits/outfits/animations, Mixamo-ready OBJ export, and 360° PNG turntable ZIP capture. Added Phase 5 Image-to-3D (`src/lib/providers/*`, `GenerateTab.tsx`): zero-dependency Gradio 4/5 REST+SSE client with HTTPS URL safety, fallback chain across free Hugging Face Spaces (`Hunyuan3D-2`, `TRELLIS`, `TripoSR`, `InstantMesh`), optional custom Space URL, optional user-owned HTTPS CORS proxy, and memory-only HF token support (no multi-account rotation). Added `docs/PHASE4_5_GUIDE.md` with Cloudflare Worker CORS proxy template.
- 0.3.0 Phase 3: Large-file (100 MB+) & full screen smoothness fixes (`src/lib/perf.ts`: baked `ContactShadows`, adaptive DPR & bloom resolution/MSAA, removed `backdrop-filter` readback over WebGL, proper GPU `disposeObject3D`, stable Canvas context, atomic zustand selectors, Quality selector in Scene tab). Character outfit system (`src/lib/outfits.ts`, Outfits tab): multi-outfit GLB/glTF/ZIP loading, shared skeleton rebinding with exact/normalized/Mixamo/Blender bone matching, body-part group + individual mesh hide/show toggles to avoid clipping, and shared animation retargeting across outfits.
- 0.2.0 Phase 2: ZIP / .gltf opening with automatic texture matching, limits raised (600 MB / 1 GB), true full screen viewer, bloom, material editor, texture swap, particles, wireframe, look save/load, 42 + new tests. Built in an environment without npm access: pure-logic tests were run, but `npm test`, `typecheck` and `build` of the three.js/React parts were NOT run before hand-over. First thing to do: run all three and fix anything they report.
- 0.1.0 Phase 1: GLB viewer, animations, lighting/exposure/shadow/grid/auto-rotate/backdrop, details panel, PNG screenshot, demo model, tests, Pages workflow.
