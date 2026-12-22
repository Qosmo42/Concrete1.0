# FEATURE LIST (source of truth for status; update when you ship)

| Feature | Status | Where |
|---|---|---|
| Open .glb (button, drag-drop) | DONE | App.tsx, lib/bundle.ts |
| Open .zip (auto-find model, unzip in browser, textures matched by name) | DONE | lib/zip.ts, lib/bundle.ts, lib/textureMatch.ts |
| Open .gltf with .bin and images (ZIP or multi-select) | DONE | lib/gltfRewrite.ts, lib/bundle.ts |
| Big files (model up to 600 MB, ZIP up to 1 GB, streamed) | DONE | lib/files.ts, lib/zip.ts |
| File validation (ext, GLB magic, size, empty, damaged ZIP, missing .bin) | DONE | lib/files.ts, lib/bundle.ts |
| Demo model | DONE | public/demo.glb |
| Orbit / pinch / pan camera, damping | DONE | Scene.tsx Rig |
| True full screen viewer (hides browser bars) + CSS fallback for iPhone | DONE | lib/fullscreen.ts, ViewerBar.tsx |
| Full screen tools: zoom +/-, reset, auto-rotate, screenshot, landscape lock, keep screen awake | DONE | ViewerBar.tsx |
| Auto-fit and ground placement | DONE | lib/modelStats.ts computeFit |
| Animation clip select, play/pause, speed, crossfade | DONE | Scene.tsx Model, Panel.tsx |
| Lighting presets (6), exposure | DONE | store.ts, Scene.tsx |
| Contact shadow, grid, auto-rotate, 4 backdrops | DONE | Scene.tsx, Panel.tsx |
| Wireframe toggle | DONE | Panel.tsx Effects, lib/materialEdit.ts |
| Bloom / glow (strength, radius, threshold) | DONE | Scene.tsx Bloom (three EffectComposer) |
| Material editor: colour, emissive colour + power, roughness, metalness, opacity | DONE | Panel.tsx Materials, lib/materialEdit.ts |
| Texture swap per slot (base, normal, roughness, metalness, emissive, occlusion) from ZIP images or picked images | DONE | Panel.tsx Materials, Scene.tsx Model |
| Particles: sparkles, aura, embers, snow (amount, size, speed, colour) | DONE | lib/particles.ts, Scene.tsx |
| Save / load a "look" as JSON | DONE | lib/look.ts, Panel.tsx Effects |
| Details: size, tris, verts, meshes, materials, textures, bones | DONE | lib/modelStats.ts, Panel.tsx |
| PNG screenshot (includes bloom) | DONE | Scene.tsx Capture |
| Error handling (bad file / damaged ZIP / load failure) | DONE | ErrorBoundary.tsx, App.tsx toast |
| GitHub Pages auto-deploy | DONE | .github/workflows/deploy.yml |
| Outfit system (skeleton bind, outfit picker, show/hide, remove) | DONE | lib/outfits.ts, Scene.tsx, Panel.tsx |
| Body-part hide/show groups + individual mesh toggles (anti-clipping) | DONE | lib/outfits.ts, Scene.tsx, Panel.tsx |
| Shared animation retargeting across outfits (exact + normalized + Blender `.L/.R`) | DONE | lib/outfits.ts, Scene.tsx |
| Large-file & full screen smooth performance mode (auto/smooth/high, baked shadows, GPU disposal) | DONE | lib/perf.ts, Scene.tsx, styles.css |
| GLB export (material edits, outfits, optional animations) | DONE | lib/export.ts, lib/exportBridge.ts, ExportTab.tsx |
| OBJ export for Mixamo + PNG turntable frames (ZIP) | DONE | lib/export.ts, lib/zipWrite.ts, ExportTab.tsx |
| Image-to-3D: Instant 3D (Browser) silhouette-inflated textured GLB | DONE | lib/imageToMesh.ts, GenerateTab.tsx |
| Image-to-3D: Live Kaggle Dual-T4 Hunyuan3D 2.1 API (direct HTTPS upload -> GLB on stage) | DONE | kaggle-hunyuan3d/kaggle_api_server.py, lib/kaggle.ts, lib/kaggleClient.ts, GenerateTab.tsx |
| PWA install (Android/Desktop native prompt + iOS Safari guide + offline banner) | DONE | vite.config.ts, public/pwa-*.png, usePWAInstall.ts, PWAInstallButton.tsx, OfflineBanner.tsx |
| Code-splitting (lazy tabs + manual vendor chunks) | DONE | Panel.tsx, vite.config.ts |
| Accessibility pass (skip link, keyboard tablist, ARIA wiring, aria-live) | DONE | App.tsx, Panel.tsx, styles.css |
| Browser auto-rigging (16 humanoid bones + 4 animations, GLB download) | DONE | lib/autorig.ts, RigTab.tsx |
| i18n English (LTR) & Urdu (RTL) toggle | DONE | lib/i18n.ts, store.ts, App.tsx, Panel.tsx |
| FBX / OBJ import | TODO (idea) | |
