import type { Light, Shape } from '@/light/rim-light';
import { CLEAR, COLOURS, RANGES } from '@/light/share';

import { AUTHOR, REPO, SITE_BLURB, SITE_NAME, SITE_URL } from './site';
import { source } from './source';

const RAW = REPO.replace('github.com', 'raw.githubusercontent.com');

/** The component is a browser file, so its values cannot be imported here. They are read from its text instead. */
function valueOf<T>(name: string): T {
  const found = source.match(new RegExp(`export const ${name}[^=]*= ([[{][^;]*?)(?: as const)?;`));
  if (!found) throw new Error(`rim-light.tsx no longer exports ${name}`);
  return new Function(`return ${found[1]}`)() as T;
}
const SHAPES = valueOf<Shape[]>('SHAPES');
const DEFAULT_LIGHT = valueOf<Light>('DEFAULT_LIGHT');

/** One line for every setting. The map is typed, so a new setting without a line fails typecheck. */
const SETTINGS: Record<keyof Light, string> = {
  shape: SHAPES.map((shape) => `"${shape}"`).join(', '),
  width: 'width of the shape',
  height: 'height of the shape',
  x: "where the shape's middle sits across the frame, in percent of its width from the middle: -50 left border, 50 right border",
  y: "where the shape's middle sits down the frame, in percent of its height from the middle: -50 top border, 50 bottom border",
  tilt: 'degrees, clockwise',
  line: 'thickness of the line on its crisp side',
  blur: 'blur at the softest point, the number CSS blur() takes',
  soft: 'where the soft side is, in CSS degrees: 0 up, 90 right, 180 down',
  halo: 'strength of the coloured light round the line, in percent',
  tint: "how much of the halo's colour the soft side takes on, in percent",
  grain: 'film grain, strongest on the light, in percent',
  top: 'background colour at the top',
  bottom: 'background colour at the bottom',
  transparent: 'leaves the background out, so the light lies on whatever is behind it',
  glow: "the halo's colour",
  rim: "the line's colour",
  turn: 'seconds the soft side takes to go once round the shape; 0 stands still',
};

const settings = (Object.keys(SETTINGS) as (keyof Light)[]).map((key) => {
  const range = key in RANGES ? RANGES[key as keyof typeof RANGES] : null;
  return `- \`${key}\`: ${SETTINGS[key]}. ${range ? `${range[0]} to ${range[1]}. ` : ''}Default ${JSON.stringify(DEFAULT_LIGHT[key])}.`;
});

const order = ['shape', ...COLOURS, ...Object.keys(RANGES)];

/** For AI tools: what the site is, and enough to build a light or a link to one without opening the page. */
export const llms = `# ${SITE_NAME}

> ${SITE_BLURB} Free, MIT licence.

A rim light is a dark shape with light along its edge, crisp on one side and melting into a soft blur on the other. It suits a hero or a card on a dark page. One CSS blur() cannot draw it, because the blur has to change along the outline.

## Use it in React

Save ${RAW}/main/src/light/rim-light.tsx in the project. It is one file with no packages beyond React, and it fills its parent, so give the parent a size:

\`\`\`tsx
<div style={{ position: 'relative', height: 640 }}>
  <RimLight shape="hexagon" height={620} soft={160} glow="#6ee7a0" top="#121212" bottom="#1b1b1b" />
</div>
\`\`\`

It draws with WebGL, stops while it is off screen and stands still under prefers-reduced-motion.

## Settings

Lengths are for a frame whose short side is 1000, so a light looks the same at any size.

${settings.join('\n')}

## Link to a light

${SITE_URL}/?r=SETTINGS&f=FRAME opens the generator on a light. SETTINGS is these values joined with underscores, colours without the #:

${order.join(', ')}

One more value at the end, ${CLEAR}, leaves the background out. FRAME is 4:3, 1:1, 16:9 or 9:16. The person can then copy that light as a prompt, React or plain CSS, or save it as a 4K picture or a 4K MP4 video. Without a background the picture is a transparent PNG and the video a transparent WebM in Full HD. A light with \`turn\` saves as one seamless loop, a still one as ten seconds.

## Pages

- [Generator](${SITE_URL}/): eight shapes, ready-made lights, a randomizer and every setting above
- [Bento grids](${SITE_URL}/bento): ready-made grids of lights, each one copied as a single React file
- [About](${SITE_URL}/about): who made it and why
- [Source](${REPO}): the site and the component
- [Everything in one file](${SITE_URL}/llms-full.txt): this text and the component's code

Made by ${AUTHOR.name}, product designer and design engineer: ${AUTHOR.url}
`;

export const llmsFull = `${llms}
## The component: rim-light.tsx

\`\`\`tsx
${source.trimEnd()}
\`\`\`
`;
