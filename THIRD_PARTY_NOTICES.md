# Dependencies and provenance

The Core package has no runtime dependencies. The React component depends on Core and uses React 19 as a peer. No React runtime is bundled into the library tarballs. The playground uses React and React DOM (MIT), installed separately. Their license files are included with the playground build. Tooling dependencies, exact versions and declared licenses are recorded in package-lock.json.

The browser editing model, public types, feature switches and selected chord conversion helpers were adapted from the host project. The template generator, mark boundary, interface and toolbar icons were created for this workspace. The internal provenance register must be reviewed before public distribution. No host font, sample collection, demo score or third-party notation artwork is included.

The compatibility probes, lyric layout helpers, SVG text fitting, measured row spacing and mark placement logic also derive from the host project. They are tracked separately from its proprietary asset inventory.

Studio adapts the host editor, renderers and file adapters. Its package includes VoxScoreSymbols.woff2, an OFL-1.1 subset of Bravura 1.38 from @coderline/alphatab (see the modification log in packages/studio/licenses), and chord shape data with an MIT notice. See packages/studio/licenses. The Studio dependencies include fflate, Tone.js and jsPDF (MIT), and alphaTab for Guitar Pro import (MPL-2.0, https://github.com/CoderLine/alphaTab). The playground build collects license texts in NOTICES.txt. Keep accompanying notices and review all transitive and bundled dependencies before distribution.
