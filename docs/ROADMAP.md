# ROADMAP (phased, small steps, all free-tier, phone-friendly)

Status legend: DONE / NEXT / LATER

## Phase 1 — Viewer — DONE
GLB open/drag-drop, orbit, animation clips, lighting, exposure, shadow, grid, backdrop, stats, screenshot, demo, tests, GitHub Pages deploy.

## Phase 1b — Files & full screen — DONE
ZIP / .gltf opening, big files, automatic texture matching, full screen viewer.

## Phase 2 — Effects & look — DONE
Bloom (three's own EffectComposer, no new dependency), material editor, texture swap, particles (4 presets), look save/load, wireframe.

## Phase 3 — Character outfits — DONE
1. Base-body GLB + separate outfit GLBs sharing one skeleton (same bone names). Outfit picker UI.
2. Hide/show body parts to avoid clipping (mesh-name groups + individual mesh toggles).
3. Shared animation retargeting across outfits (exact, normalized, Mixamo, and Blender `.L`/`.R` names).

## Phase 4 — Export — DONE
1. Export current model as GLB (three `GLTFExporter`), including applied material edits, textures, outfits, and optional animations.
2. OBJ export for Mixamo upload; PNG turntable frames bundled into a ZIP.

## Phase 5 — Image to 3D (in-app) — DONE
1. **Instant 3D (Browser)** in `src/lib/imageToMesh.ts`: zero-server silhouette inflation with background removal, Chamfer SDF pillow depth, luminance relief, UV texture baking, and binary GLB export straight to the stage.
2. **Full AI 3D (Kaggle GPU)** via `kaggle-hunyuan3d/kaggle_api_server.py` + `src/lib/kaggleClient.ts`: sends the uploaded photo directly from Model Studio over HTTPS (`trycloudflare.com`) to the user's running Kaggle Dual-T4 Hunyuan3D 2.1 notebook and displays the returned PBR-textured `.glb` on the stage above.

## Phase 6 — External cloud stack — REMOVED
All old Hugging Face Spaces, Supabase, Railway, Cloudflare R2, and Docker Space integrations were removed per user request to keep Model Studio simple, fast, and 100% client-first.

## Phase 7 — Polish — DONE
PWA install (`vite-plugin-pwa`, custom icons, `PWAInstallButton`, iOS guide, static `OfflineBanner`), code-splitting (`React.lazy` tabs + Rollup `manualChunks`), accessibility pass (skip link, RTL-aware keyboard tablist, ARIA wiring, `aria-live`), and i18n (English LTR / Urdu RTL in `src/lib/i18n.ts`).
