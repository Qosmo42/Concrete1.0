// Builds the Remotion root from the project's promo.config.ts and its scene components.
// The CLI generates an entry that calls makeRoot(config, [Scene0, Scene1, ...]).
import React, { useMemo } from "react";
import { AbsoluteFill, Audio, Composition, continueRender, delayRender, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ease, ramp } from "./lib/anim";
import { Background } from "./lib/backgrounds";
import { buildTheme, ThemeProvider } from "./lib/theme";
import { enterStyle, exitStyle, TransitionOverlay } from "./lib/transitions";
import type { PromoConfig, SceneComponent, SceneProps, Theme, TransitionName } from "./lib/types";
// @ts-expect-error plain JS module shared with the Node CLI
import { buildTimeline } from "./timeline.mjs";

type TLScene = {
  id: string;
  index: number;
  from: number;
  durationInFrames: number;
  overlap: number;
  transitionOut: TransitionName;
  transitionIn: TransitionName;
  inFrames: number;
  cues: SceneProps["cues"];
};
type TL = { fps: number; totalFrames: number; scenes: TLScene[] };

const loadFonts = (config: PromoConfig) => {
  const files = config.brand.fontFiles ?? [];
  if (files.length === 0 || typeof document === "undefined") return;
  const handle = delayRender("promo-kit: loading brand fonts");
  Promise.all(
    files.map((f) => {
      const src = f.src.replace(/^\.?\/?/, "");
      const face = new FontFace(f.family, `url(${staticFile(src)})`, { weight: String(f.weight ?? "100 900"), style: f.style ?? "normal" });
      return face.load().then((loaded) => document.fonts.add(loaded));
    }),
  )
    .catch((e) => console.error("promo-kit: font failed to load", e))
    .finally(() => continueRender(handle));
};

const SceneShell: React.FC<{ s: TLScene; C: SceneComponent; theme: Theme }> = ({ s, C, theme }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const pIn = s.inFrames > 0 ? ramp(frame, 0, s.inFrames, 0, 1, ease.inOut) : 1;
  const pOut = s.overlap > 0 ? ramp(frame, s.durationInFrames, s.durationInFrames + s.overlap, 0, 1, ease.inOut) : 0;
  const style: React.CSSProperties = {
    ...(pIn < 1 ? enterStyle(s.transitionIn, pIn, width, height) : {}),
    ...(pOut > 0 ? exitStyle(s.transitionOut, pOut, width) : {}),
  };
  const cue = useMemo(
    () => (k: string | number) => {
      const c = typeof k === "number" ? s.cues[k] : s.cues.find((x) => x.id === k);
      return c ? c.frame : -1;
    },
    [s.cues],
  );
  const covers = pIn < 1 && (s.transitionIn === "wipe" || s.transitionIn === "iris");
  return (
    <AbsoluteFill style={style}>
      {covers ? <Background /> : null}
      <C theme={theme} durationInFrames={s.durationInFrames} cues={s.cues} cue={cue} sceneIndex={s.index} />
      {pIn < 1 ? <TransitionOverlay name={s.transitionIn} p={pIn} /> : null}
    </AbsoluteFill>
  );
};

export const makeRoot = (config: PromoConfig, components: SceneComponent[], opts: { hasAudio?: boolean } = {}) => {
  loadFonts(config);
  const tl = buildTimeline(config) as TL;
  const theme = buildTheme(config.brand);
  const Promo: React.FC = () => (
    <ThemeProvider theme={theme}>
      <AbsoluteFill style={{ background: theme.colors.bg, fontFamily: theme.fonts.body, color: theme.colors.text }}>
        <Background />
        {opts.hasAudio !== false ? <Audio src={staticFile("audio/mix.wav")} /> : null}
        {tl.scenes.map((s, i) => (
          <Sequence key={s.id} from={s.from} durationInFrames={s.durationInFrames + s.overlap} name={`${i + 1} ${s.id}`}>
            <SceneShell s={s} C={components[i]} theme={theme} />
          </Sequence>
        ))}
      </AbsoluteFill>
    </ThemeProvider>
  );
  const Root: React.FC = () => (
    <>
      <Composition id="Square" component={Promo} durationInFrames={tl.totalFrames} fps={tl.fps} width={1080} height={1080} />
      <Composition id="Vertical" component={Promo} durationInFrames={tl.totalFrames} fps={tl.fps} width={1080} height={1920} />
    </>
  );
  return Root;
};
