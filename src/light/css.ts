import type { Light } from './rim-light';
import { shapePath } from './shapes';

/** One blur() cannot vary across a shape, so the CSS version stacks the outline at five softnesses and masks each to its stretch. */
const STOPS = [-0.1, 0.3, 0.6, 0.85, 1];

/** The same curve the shader uses, from the crisp side (0) to the soft side (1). */
const softness = (s: number) => {
  const t = Math.min(1, Math.max(0, (s + 0.1) / 1.1));
  return (t * t * (3 - 2 * t)) ** 1.3;
};

/** Lengths are kept in cqmin: a share of the frame's short side, so the light scales with its box. */
const share = (v: number) => `${+(v / 10).toFixed(2)}cqmin`;

/** Where the middle of the shape is, across and down the frame. */
const across = (g: Light) => `${+(50 + g.x).toFixed(1)}%`;
const down = (g: Light) => `${+(50 + g.y).toFixed(1)}%`;

export type Layer = { line: number; blur: number; halo: number; haloBlur: number; tint: number; mask: string };

export function layers(g: Light): Layer[] {
  const tilt = (g.tilt * Math.PI) / 180;
  const soft = (g.soft * Math.PI) / 180;
  const vx = Math.sin(soft);
  const vy = -Math.cos(soft);
  const x = Math.cos(tilt) * vx + Math.sin(tilt) * vy;
  const y = -Math.sin(tilt) * vx + Math.cos(tilt) * vy;
  const start = Math.atan2(g.height * y, g.width * x);

  // The angle on screen of the point of the outline that is `s` of the way to the soft side, on one side of it or the other.
  const angle = (s: number, side: number) => {
    const o = start + side * Math.acos(s);
    const px = g.width * Math.cos(o);
    const py = g.height * Math.sin(o);
    return (
      (Math.atan2(Math.cos(tilt) * px - Math.sin(tilt) * py, -Math.sin(tilt) * px - Math.cos(tilt) * py) * 180) /
      Math.PI
    );
  };
  const from = angle(1, 1) - 180;
  const at = (s: number, side: number) =>
    `${(s === 1 ? 180 : (((angle(s, side) - from) % 360) + 360) % 360).toFixed(1)}deg`;

  return STOPS.map((s, i) => {
    const t = i ? softness(s) : 0;
    const blur = 3.5 + (Math.max(g.blur, 3.5) - 3.5) * t;
    const line = g.line + (Math.max(g.line, g.blur * 2.4) - g.line) * t;
    const half = (side: number) => [
      ...(i ? [`#0000 ${at(STOPS[i - 1], side)}`] : []),
      `#000 ${at(s, side)}`,
      ...(i < STOPS.length - 1 ? [`#0000 ${at(STOPS[i + 1], side)}`] : []),
    ];
    return {
      line,
      blur,
      halo: g.line * 2.2 + line * 0.6,
      haloBlur: 17 + blur * 1.25,
      tint: t * g.tint,
      mask: `conic-gradient(from ${from.toFixed(1)}deg at ${across(g)} ${down(g)}, ${[...half(-1), ...half(1).reverse()].join(', ')})`,
    };
  });
}

/** `matrix` turns the noise into what is drawn: four rows, for red, green, blue and cover. */
const noise = (matrix: string) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='256' height='256'%3E%3Cfilter id='n' x='0' y='0' width='1' height='1' color-interpolation-filters='sRGB'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' stitchTiles='stitch'/%3E%3CfeColorMatrix values='${matrix}'/%3E%3C/filter%3E%3Crect width='256' height='256' filter='url(%23n)'/%3E%3C/svg%3E")`;

const film = (g: Light) => {
  if (!g.grain) return '';
  // Laid over nothing, a film of noise would show as a grey sheet. So here it thins the light itself.
  if (g.transparent) {
    const deep = g.grain / 40;
    return `

/* Film grain, cut out of the light itself, so nothing shows where there is no light. */
.rim-light > div {
  mask-image: ${noise(`${'0 0 0 0 0 '.repeat(3)}${+(-2 * deep).toFixed(3)} 0 0 0 ${+(1 + deep * 0.8).toFixed(3)}`)};
}`;
  }
  return `

/* Film grain. It also hides the bands dark fades get. */
.rim-light::after {
  content: "";
  position: absolute;
  inset: 0;
  opacity: ${+(g.grain / 25).toFixed(2)};
  mix-blend-mode: overlay;
  background: ${noise(`${'2 0 0 0 -.5 '.repeat(3)}0 0 0 0 1`)};
}`;
};

export function cssCode(g: Light): string {
  const list = layers(g);
  const rows = list
    .map(
      (l, i) => `.rim-light i:nth-child(${i + 1}) {
  --line: ${+l.line.toFixed(1)}; --blur: ${share(l.blur)}; --halo: ${+l.halo.toFixed(1)}; --halo-blur: ${share(l.haloBlur)}; --tint: ${+l.tint.toFixed(1)}%;
  mask-image: ${l.mask};
}`,
    )
    .join('\n');
  const layer = '<i><svg><use href="#rim-light"/></svg><svg><use href="#rim-light"/></svg></i>'.replaceAll(
    '<svg>',
    '<svg viewBox="-500 -500 1000 1000">',
  );

  return `<!-- Give .rim-light a width and a height. A second one on the page needs its own id for the path. -->
<div class="rim-light" aria-hidden="true">
  <svg width="0" height="0"><path id="rim-light" d="${shapePath(g.shape, g.width, g.height)}"/></svg>
  <div>
${list.map(() => `    ${layer}`).join('\n')}
  </div>
</div>

<style>
.rim-light {
  position: relative;
  overflow: hidden;
  container-type: size;${g.transparent ? '' : `\n  background: linear-gradient(${g.top}, ${g.bottom});`}
}
.rim-light > svg { position: absolute; }
.rim-light > div { position: absolute; inset: 0; isolation: isolate; }

/* The outline five times, from crisp to soft. Each layer shows only its own stretch. */
.rim-light i { position: absolute; inset: 0; mix-blend-mode: plus-lighter; }
.rim-light i svg {
  position: absolute;
  top: ${down(g)};
  left: ${across(g)};
  width: 100cqmin;
  height: 100cqmin;
  overflow: visible;
  fill: none;
  transform: translate(-50%, -50%) rotate(${g.tilt}deg);
}
.rim-light i svg:first-child {
  stroke: ${g.glow};
  stroke-width: var(--halo);
  filter: blur(var(--halo-blur));
  opacity: ${+(g.halo / 100).toFixed(2)};
}
.rim-light i svg:last-child {
  stroke: color-mix(in srgb, ${g.glow} var(--tint), ${g.rim});
  stroke-width: var(--line);
  filter: blur(var(--blur));
}
${rows}${film(g)}
</style>`;
}
