# Asset & Source Provenance

Every source file and visual asset in **Open Sky** is either newly authored original code/artwork under the Apache-2.0 license or installed directly from the public npm registry (documented in `THIRD_PARTY_NOTICES.md`).

No third-party application binaries, icons, audio files, or copied UI assets are included in this repository.

## Original Visual Assets Inventory

| File | Origin | License | SHA-256 |
| --- | --- | --- | --- |
| `docs/assets/open-sky-banner.svg` | Original SVG authored for Open Sky | Apache-2.0 | `895474983eefca3e4225e6dfc743f9532eb8fb28040774415c27199e859dfae1` |
| `docs/icons/agent.svg` | Original geometric SVG authored for Open Sky | Apache-2.0 | `61149f41a0b615ebb2ee2ce0782096ceaeec375bb30bb98a81d6ecb9e640d58f` |
| `docs/icons/architecture.svg` | Original geometric SVG authored for Open Sky | Apache-2.0 | `7d6e13754ce9c09a8d4306f06cdd8e1e29c9afffae239a220e8ecad4d981e589` |
| `docs/icons/cloud.svg` | Original geometric SVG authored for Open Sky | Apache-2.0 | `ee4a42e8bc0b1a5ec84f9307da1ac37a8b2d90724942d843eaa061383c676dcb` |
| `docs/icons/keyboard.svg` | Original geometric SVG authored for Open Sky | Apache-2.0 | `ff11c79e88298028f5b9354f77f37aa1a530b1051b49b288c46fdbae9ee14696` |
| `docs/icons/privacy.svg` | Original geometric SVG authored for Open Sky | Apache-2.0 | `0f17817cfbf9e4dbcb9f117733934f1293e1b222e02c66d06481f67d00c700e8` |
| `docs/icons/rocket.svg` | Original geometric SVG authored for Open Sky | Apache-2.0 | `5020af33969d76c9b0ec9b6b47bd641003c179f074b14a0ebabf3ddc300329a7` |
| `docs/icons/shield.svg` | Original geometric SVG authored for Open Sky | Apache-2.0 | `52e6cfe2f0a88fcd3c15571ba198bb534b21899548b41fb123bbafaa01f61693` |
| `docs/icons/vision.svg` | Original geometric SVG authored for Open Sky | Apache-2.0 | `e75e7fc5d899de3f544e00f3e4f337645fc3a285c8e289aaf1af54578cf1ec7c` |
| `docs/icons/voice.svg` | Original geometric SVG authored for Open Sky | Apache-2.0 | `8fb69d23c944246b1507a7f6c0e5a1f1e3494663fcc79015cf0e74f12efe760e` |
| `public/open-sky-icon.png` | Rasterized 512×512 PNG from `public/open-sky-icon.svg` | Apache-2.0 | `71c6458cc1a621f23f3e205c9233e66f24e038d2be8fa1839381b67c20cddb93` |
| `public/open-sky-icon.svg` | Original geometric SVG emblem authored for Open Sky | Apache-2.0 | `f07091742b750dbb8b7e340ac079fac9657d6db8508a489b0acdedf1e94686ee` |

## Audio Feedback

Voice connection cues (`src/lib/chimes.ts`) are synthesized at runtime via the Web Audio API (`OscillatorNode` sine chords). Zero binary audio assets are shipped.

## Verification

Run `npm run check:release` to verify that every visual asset matches its SHA-256 entry above and that no banned strings, personal paths, or secret-shaped tokens exist anywhere in the repository.
