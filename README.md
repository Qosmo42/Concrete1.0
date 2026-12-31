# Crush It All (Press Lab)

**Press It All** is a browser-based hydraulic press simulator with **20 objects and 41 setups**. Hold to press, release to pause, orbit the scene in 360°, and slow the action to ⅛ speed with synthesized spatial audio.

Built with GPT-6.3 Astra in Codex Persistent Mode. A pre-release estimate across both generations of Crush It All put development at about **58 active hours** and **2.6 billion tokens processed**, including cached input.

**[Play Live in Browser](https://pressitall.pages.dev/)** · **[Download Game & Pre-baked Data (~1 GB, Releases)](https://github.com/saturndec/press-it-all/releases/latest)**

[![Press It All — hydraulic press and soda can](orbit/src/game/cover.jpg)](https://pressitall.pages.dev/)


https://github.com/user-attachments/assets/d3edbf70-22d8-4063-9ab7-de0227696082


## How it works

- **Offline simulation.** Custom C++ and Python models compute deformation, contact and force over time. Some scenes use Rapier for rigid debris. Each setup has a precomputed primary deformation path.
- **Browser rendering.** Three.js renders the scene in WebGL 2 as you move the camera. JavaScript and nine C++ WebAssembly modules handle geometry, material effects, heat transfer and audio processing. Fragments and rebound can keep moving when you pause the press.
- **Audio.** All game sounds are synthesized from scratch. Modal analysis shapes the sound of impacts, and Web Audio mixes the material and hydraulic tracks as you rotate the camera.

## Run locally

1. **Play offline.** Download `press-it-all-web.zip` from [Releases](https://github.com/saturndec/press-it-all/releases/latest). Extract it, run `python3 -m http.server 4173 --bind 127.0.0.1` in that folder, then open [the game](http://127.0.0.1:4173/).
2. **Run from source.** With Node.js 22 or later installed, run `npm ci` and `npm run dev` in the repository root. The first soda can is included. The local server downloads other setups and slow-motion audio on demand.
3. **Explore the code.** Read the [engine guide](ENGINE.md), [player guide](orbit/PLAYER.md) or [step-by-step coin simulation](docs/authoring.md).

## Credits & License

- Original code, artwork, simulation data and synthesized audio are covered by the [MIT License](LICENSE).
- See [third-party notices and credits](THIRD_PARTY_NOTICES.txt) for libraries, textures and source datasets.
- This is a visual, interactive game. The simulated forces and material responses have no engineering validation.
