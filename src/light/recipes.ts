import { cssCode } from './css';
import { DEFAULT_LIGHT, type Light, type Shape } from './rim-light';

const SIDES = ['top', 'top right', 'right', 'bottom right', 'bottom', 'bottom left', 'left', 'top left'];
const sideOf = (soft: number) => SIDES[Math.round(soft / 45) % 8];
const across = (v: number) => `${+(v / 10).toFixed(1)}%`;

/** Where the shape's middle is, and what that does to it when that is on a border or past it. */
const placed = (g: Light) => {
  if (!g.x && !g.y) return 'in the middle of the frame';
  const side = [
    Math.abs(g.y) >= 50 ? (g.y < 0 ? 'top' : 'bottom') : '',
    Math.abs(g.x) >= 50 ? (g.x < 0 ? 'left' : 'right') : '',
  ].filter(Boolean);
  const cut = side.length ? `, on the ${side.join(' and ')} border, so the frame cuts it off there` : '';
  return `its middle ${+(50 + g.x).toFixed(1)}% across and ${+(50 + g.y).toFixed(1)}% down the frame${cut}`;
};

const SAID: Record<Shape, string> = {
  ring: 'an ellipse',
  squircle: 'a squircle (a superellipse with power 4)',
  pill: 'a pill, its short ends fully round',
  triangle: 'a triangle pointing up, with softly rounded corners',
  diamond: 'a diamond standing on its point, with softly rounded corners',
  hexagon: 'a hexagon with a flat top, with softly rounded corners',
  flower: 'a five-petal flower with shallow, smooth petals',
  blob: 'a smooth, uneven blob',
};

export function promptText(g: Light): string {
  const crisp = sideOf((g.soft + 180) % 360);
  const soft = sideOf(g.soft);
  const wide = Math.max(g.line, g.blur * 2.4);
  return `Build a "rim light" background: a dark shape with light along its edge, crisp at the ${crisp} and melting into a soft blur at the ${soft}, like the sun coming round a planet. The shape is ${SAID[g.shape]}.

Build it in the stack this project already uses, as one reusable component that fills its parent and sits behind the content. All lengths are a share of the frame's short side, so it looks the same at any size.

Layers, from back to front:
1. Background: ${
    g.transparent
      ? 'none. The component is transparent, and whatever is behind it shows through the shape and round it. The halo and the soft side fade out to nothing, not to black'
      : `a straight vertical fade from ${g.top} at the top to ${g.bottom} at the bottom`
  }.
2. Halo: a copy of the outline in ${g.glow} at ${g.halo}% opacity, behind it, thicker and more blurred than the line at every point. It makes the white line look lit rather than grey.
3. Line: the shape's outline with no fill, ${placed(g)}, about ${across(g.width)} wide and ${across(g.height)} high${g.tilt ? `, turned ${Math.abs(g.tilt)}° ${g.tilt > 0 ? 'clockwise' : 'anticlockwise'}` : ''}, in ${g.rim}${g.tint ? `, taking on ${g.tint}% of ${g.glow} by its softest point` : ''}. The path is in the reference below.
4. Grain: ${
    g.grain
      ? `fine monochrome film grain at about ${g.grain}%, ${g.transparent ? 'on the light only. Where there is no light there is no grain' : 'most visible on the light and faint in the dark. It also hides the bands dark fades get'}`
      : 'none'
  }.

The part that makes it work, uneven blur:
- At the ${crisp} the line is ${across(g.line)} thick and nearly sharp (blur 0.35%).
- It gets softer along the outline and is softest at the ${soft} (${g.soft}° in CSS degrees): blur ${across(g.blur)}, the number CSS blur() takes.
- The line thickens along with the blur, to ${across(wide)} at the softest point. Without this the soft side goes dim.
- The change follows the outline, not a straight line down the frame, and has no visible steps.

${
  g.turn
    ? `Motion: the soft side travels once round the shape every ${g.turn} seconds at an even speed, for ever. The shape itself does not turn. With prefers-reduced-motion it stands still. Use a WebGL fragment shader for this: animating large CSS blurs is too slow. Stop drawing while it is off screen.`
    : 'It stands still.'
}

Rules:
- It is decoration: hide it from screen readers and let clicks pass through it.
- Text inside the shape must reach 4.5 to 1 against what is behind it. Keep it out of the bright soft side.
- One blur() over the whole outline is wrong: it makes an even glow. So does a box-shadow or a radial gradient.

Reference: this HTML and CSS draws the light described above${g.turn ? ', standing still' : ''}. Match it, or use it as it is if it suits the project.

${cssCode(g)}
`;
}

/** Only what differs from the component's own defaults, so it stays short. */
export function reactUse(g: Light): string {
  const props = (Object.keys(DEFAULT_LIGHT) as (keyof Light)[])
    .filter((key) => g[key] !== DEFAULT_LIGHT[key] && !(g.transparent && (key === 'top' || key === 'bottom')))
    .map((key) => {
      if (key === 'transparent') return `    ${key}`;
      return typeof g[key] === 'number' ? `    ${key}={${g[key]}}` : `    ${key}="${g[key]}"`;
    });
  const tag = props.length ? `<RimLight\n${props.join('\n')}\n  />` : '<RimLight />';
  return `import { RimLight } from './rim-light';

<div style={{ position: 'relative', height: 640 }}>
  ${tag}
</div>`;
}
