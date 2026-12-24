# Classic shaders

Most effects in loopscope came from an earlier visualizer that was built into a Spotify extension. They were ported one to one: same shader code, same trail feedback, same glow and the same beat flashes. Only the inputs changed. They used to come from Spotify's track analysis and now come from loopscope's live audio analysis, so they work with any sound source.

These effects set `classic: true`. You can write new effects this way too. For a brand-new effect, the normal `shader` type (see [CONTRIBUTING.md](../CONTRIBUTING.md)) is a little simpler.

## Inputs

| Uniform | What it is |
| --- | --- |
| `uv` | Position on screen, 0..1 |
| `res` | Canvas size in pixels |
| `time` | Seconds since start |
| `low`, `mid`, `high` | Bass, mids and treble, 0..1 (mostly slow, a third fast) |
| `voc` | Energy where voices sit (about 300–3000 Hz), 0..1 |
| `pulse` | Jumps on every beat (0.6 on a downbeat, 0.28 on other beats), then fades quickly |
| `shock` | 1 on a downbeat, fades slowly |
| `energy` | Slow average loudness, about 0.25..1 |
| `rainAmt` | Rain amount for "Rain on Glass" |
| `c1`, `c2`, `c3`, `cbg` | The effect's colors and background |
| `hist` | Texture 128×1: the last ~2 seconds of low (r), mid (g) and high (b). x = 0 is now |
| `spec` | Texture 32×1: 20 spectrum bars in r and their peaks in g |
| `cover`, `coverBlur` | An abstract picture in the effect's colors, sharp and blurred. This stands in for the album cover of the original |
| `blobs[10]` | Moving blobs for "Lava": xy position, z radius, w color mix |
| `shape` | Random numbers that are fixed for each start |

Every 4th detected beat counts as a downbeat.

## Effect fields

```js
export default {
  name: "Lava",
  type: "shader",
  classic: true,
  post: { trail: 0, zoom: 1, rot: 0, warp: 0, hue: 0, glow: 1, chroma: false },
  palette: (h, hsl) => [hsl(h, 100, 56), hsl(h + 150, 100, 57), hsl(h + 60, 100, 58)],
  fragment: `void main(){ ... }`,
};
```

- **`post`** controls the finishing. `trail` (0..0.9) keeps old frames, and `zoom`, `rot`, `warp` and `hue` move and color that trail. `glow` sets the soft glow. `chroma` adds colored edges on beats.
- **`palette(h, hsl)`** returns the three colors `[c1, c2, c3]`, or `{ colors, background }`. `h` is the hue of the chosen theme's accent color plus the "Color shift" setting. `hsl(hue, saturation, lightness)` takes 0–360 and 0–100.
