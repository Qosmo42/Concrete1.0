# Pixel folk

A maker for animated pixel-art characters for 2D web games, and the engine that draws them. There are no image files: every frame is drawn from a small recipe (a plain object) by `pixelfolk.js`.

The owner is Norwegian, works mostly on a vertical iPad with touch, and is hard of hearing. Santa's Bad Day, a platform game in its own project, uses this engine.

## Files

| File | What it is |
|---|---|
| `pixelfolk.js` | The engine. One file, no dependencies. In a browser it sets `window.PixelFolk`; in Node it works with `require()`. |
| `index.html` | The maker page: pick or design a character, watch its poses, play with it in a small level and download a game kit. It uses vanilla JS, with everything in the one file. |
| `fonts/` | Figtree and Pixelify Sans, both under the SIL Open Font License. They are local so the page works offline. |
| `tests/frames.cjs` | Checks every character's frames against `tests/golden.json`, and that nothing is cut off. Plain Node. |
| `tests/page.mjs` | Opens the page in a real browser and goes through every kind, character and pose at iPad and phone size. Needs Playwright. |
| `tools/snap.cjs` | Draws characters to a PNG so you can look at them. Plain Node. |

## Commands

```sh
npm test                 # frame check + edge check, about 20 s, offline, no install needed
npm run test:quick       # frame check only
npm run test:page        # browser check; first `npm install && npx playwright install chromium`
npm run test:safari      # the same in WebKit, the engine behind Safari on the iPad (`npx playwright install webkit`)
npm run golden           # accept the current pictures as the new reference, only after looking at them
node tools/snap.cjs krag,yeti idle,walk --giant 2 --out look.png
python3 -m http.server   # then open http://localhost:8000 (opening index.html as a file works too, see below)
```

## Rules the owner has set

- **Do what was asked, nothing else.** If you see something else worth changing, suggest it, and don't do it.
- **Write like a human.** No filler, no cute marketing words, no "slop". Text in the page is short and plain.
- **Everything is pixelated, with the same pixel size for every character.** Never smooth, never scale a picture by a fraction. Giants get *more* pixels, not bigger ones (see Giants).
- **Measure, don't guess.** Check pictures with `tools/snap.cjs` and actually look at them. Check sizes and volumes with numbers.
- **Be honest about what wasn't tested.** It is never "fixed" until it has been checked. It has not been tested on a real iPad unless the owner says so. Say so.
- **The iPad comes first.** Vertical, touch, Safari. Nothing may make the page wider than the screen.
- **Licences:** only fonts and code that may be shipped. The "pixelitta" demo font must never be used.

## How the engine is built

`pixelfolk.js` is one function that returns the public API. Search for these section markers:

- `// --- colour`: palettes (`COLORS`), `ramp()` (four shades from one colour) and `cloth()`.
- `// --- rasteriser`: `class Raster`, which draws filled shapes into an n×n RGBA buffer. It has
  - `begin(x, y, turn, lift)`, which sets where the feet are and how the character is turned,
  - `fill(shape, colour, options)`, which adds shading, a shine and an inner line,
  - `dot()` and `stamp()` for small marks drawn pixel by pixel (eyes, mouths, buttons),
  - `outline()`, which runs at the end,
  - `scale(k)`: shapes get k times bigger, and marks get `K = floor(k + .25)` times bigger through `grow()`, which uses Scale2x/Scale3x so that diagonals come out rounded instead of blocky.
- `// --- shapes`: `ell`, `tube`, `poly`, `curve`, `any`, `where`, `zig`. A shape is `{ box, hit(x, y) }` in character units (one unit is one pixel at normal size).
- `// --- options`: `OPTIONS` (choices), `RANGE` (sliders), `BASE` (defaults) and `normalize()`. People and aliens share these.
- `// --- random people`: `random()`, `randomKid()`, `aliens`, `randomAlien()`. Each uses its own seeded dice (`rng('kid' + seed)` and so on). **A new random feature gets its own dice stream**, like `anyMood`, so existing seeds keep their looks.
- `// --- body measures` (`measure()`), `// --- speed`, `// --- poses` (`pose()` per animation and frame).
- `// --- drawing one character`: `paint(g, c, p)` draws people and aliens: legs, arms (also four), torso, back (wings, cape, bat wings, tail), head, face, hat, antennae. Moods are handled in the eye, brow and mouth code (`feel`).
- `// --- public rendering`: `frameOf()`, `renderPixels()`, `renderFrame()`, `anchor()`, `bake()` (sprite sheet), `class Actor` (the live character in a game).
- `// === critters`, `// === animals`, `// === flyers`: their own options, presets, random, pose, paint, pixels, bake and live class (`Critter`, `Animal`, `Bird`).
- `create(config)` picks the right live class from the recipe: `kin: 'animal' | 'bird'`, `plan` for critters, and anything else, aliens included, is an `Actor`.

### Frames and the feet

There is no fixed box any more. The only fixed thing is where the feet are.

| Kind | Frame | Feet at |
|---|---|---|
| People and aliens of ordinary size | 96 × 96 | (48, 88) |
| People and aliens that are giant or have very big heads | `frameOf(c).n`, grows as needed | `(n/2, n − 8K)` |
| Critters | 96 | (48, 72) |
| Animals | 96 or 160 (`animalCell`) | (n/2, ¾n) |
| Flyers | 96 | (48, 72), or hanging from (48, 22) |

**Ordinary-sized frames must stay pixel-identical** unless a change is meant to alter them. The game relies on them, and `npm test` guards them. If the reference changes, look at the before and after with `tools/snap.cjs` before you run `npm run golden`, and tell the owner what changed.

### Giants

`giant: 1–4` in a person or alien recipe. Shapes are scaled, so curves stay smooth at the same pixel size. Marks grow by whole pixels through `grow()`, and outlines stay one pixel thick. Speeds grow with `giant ** .6` and strides with `giant`, so giants lumber. The collision box (`width`, `height`) grows too.

## How the page is built

Sections are marked `// ---` inside the `<script>`:

- **state:** `K` is the kind (0 people, 1 critters, 2 animals, 3 flyers). Aliens are `K = 0` with `alien = true`, because they use the people's engine. `SL()` gives the slot 0–4 used for tabs, kept characters and texts. `FAM()`, `cast()`, `fresh()`, `opts()` and `range()` read the right parts of the engine for the kind.
- **cast and moves:** one large preview plus nine pose buttons (`MOVES`, `layout()`, `drawMoves()`). The zoom is the same for all poses of a character, so nothing jumps.
- **options:** `TABS[slot]` lists the controls per tab. `kind` decides how the little option pictures are framed (`head`, `body`, `col` …).
- **playground:** the small level where you can play with the character (keys and touch buttons).
- **export:** code samples (`CODE`, `BUGCODE` …) and the game kit (`makeKit()`: sprite sheet, atlas, engine, demo).

### Two browser traps

- **Safari draws late.** Never use one scratch canvas as the source for several `drawImage` calls in one go: Safari may copy it after it has already been redrawn, so pictures get swapped. Paint each canvas's own `ImageData` instead (see `sized()` and `stamp()` in the page).
- **A page opened as a file can't read its own files.** The kit then goes without a copy of `pixelfolk.js` and says so. Over `http://` it includes it.

## The game

Santa's Bad Day has its own older copy of `pixelfolk.js` and draws all characters live, not from sprite sheets. To update it, copy `pixelfolk.js` across, run that project's tests and play it. Ordinary-sized characters look the same. In the game: **never invent new enemies without the owner's approval**, no music during play, only sound effects, and cats walk on four legs.
