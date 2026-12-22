# Scenes

Each scene is one `.tsx` file here that **default-exports a React component**. List it in
`../promo.config.ts` (`file: "./scenes/<name>.tsx"`). Write each scene for this project: compose
primitives freely, don't reuse another project's scenes.

```tsx
import { SafeArea, Headline, Terminal, Chip, type SceneProps } from "promo-kit";

export default function Install({ theme, durationInFrames, cue }: SceneProps) {
  return (
    <SafeArea gap={40}>
      <Headline text="One command. **Done.**" delay={4} />
      <Terminal delay={14} lines={[{ cmd: "npx tool init" }, { out: "✓ ready", tone: "success" }]} />
      <Chip tone="success" icon="check" delay={cue("ready")}>Ready</Chip>
    </SafeArea>
  );
}
```

## Props

| prop | what |
|---|---|
| `theme` | resolved brand: `colors` (bg, bg2, surface, surface2, text, muted, line, primary, onPrimary, accent, onAccent, success, warn, danger), `fonts` (display, body, mono), `mode`, `radius`, `shadow`, `shadowLg`, `name`, `url`, `tagline`, `attribution`, `logo` |
| `durationInFrames` | this scene's own length (the kit adds the transition overlap after it) |
| `cues` | this scene's cues from config, each with a local `frame` |
| `cue(idOrIndex)` | local frame of a cue: `delay={cue("deploy")}` keeps animation and sound in sync |
| `sceneIndex` | 0-based position |

Frames are **local** to the scene (0 = scene start). 30 fps by default: 1 s = 30 frames.
The brand background is drawn behind every scene; transitions between scenes come from
`transitionOut` in config. Don't call `useVideoConfig().durationInFrames` for scene length: use the
prop.

## Rules of thumb

- Headlines ≥ 64 px (default 84), ≤ 2 lines at 1080 wide; keep 72 px clear of the edges (`SafeArea`).
- One idea per scene. Let the final state hold ≥ 1 s so it can be read.
- Put the cue frame on the moment the sound should land (a click on the press, a chime on the
  result), then use `cue("id")` for the animation delay.
- Images: put files in `../assets/` and use `asset("shot.png")` (or `<Screenshot src="shot.png" />`).
- Show the required attribution with `<Attribution />` on every scene that shows that data.

## Primitives (all from `"promo-kit"`)

- **Backgrounds:** `Background`, `SolidBg`, `GradientBg`, `MeshBg`, `GridBg`, `DotsBg`, `NoiseGrain`, `Spotlight`, `Vignette`
- **Typography:** `Headline`, `WordRise`, `Eyebrow`, `Body`, `Typewriter` (+ `typingFrames`), `Scramble`, `HighlightSweep`, `BigNumber`, `KineticLines`, `Marquee`; `**word**` = emphasis colour
- **UI:** `Card`, `BrowserWindow`, `PhoneFrame`, `Terminal` (+ `terminalSchedule`), `CodeBlock`, `List`, `Table`, `Chip`, `Badge`, `Button` (`pressAt`), `Toast`, `InputField`, `Cursor` (path + click ripples), `Icon`
- **Data viz:** `Counter`, `BigNumber`, `BarChart` (vertical/horizontal), `LineChart`, `Sparkline`, `Donut`, `ProgressRing`, `ProgressBar`, `StatGrid`
- **Media:** `asset()`, `KenBurns`, `Screenshot`, `DeviceMockup`, `Camera` (zoom/pan keys), `MaskReveal`, `SpotlightMask`
- **Motion:** `Enter` (rise, fade, scale, pop, blur, slide-*, flip, drop), `Stagger`, `Shake`, `ramp`, `useSpringAt`, `springAt`, `SPRINGS`, `ease`, `rand`
- **Layout:** `SafeArea`, `Center`, `Stack`, `Row`, `Grid`, `Place`, `Spacer`
- **Brand:** `Logo`, `Wordmark`, `UrlPill`, `Attribution`, `EndCard`
- **Helpers:** `useTheme`, `useLayout`, `alpha`, `mix`, and Remotion's `AbsoluteFill`, `Sequence`, `Series`, `Img`, `interpolate`, `spring`, `useCurrentFrame`
