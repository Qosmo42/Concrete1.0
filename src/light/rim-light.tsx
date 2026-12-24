'use client';

import { useEffect, useRef, type CSSProperties } from 'react';

/**
 * RimLight: a dark shape with light along its edge, crisp on one side and melting into a soft blur on the other.
 * One file, no packages beyond React. It fills its parent, so give the parent a size.
 *
 * Lengths are for a frame whose short side is 1000, so a light looks the same at any size.
 */
export const SHAPES = ['ring', 'squircle', 'pill', 'triangle', 'diamond', 'hexagon', 'flower', 'blob'] as const;
export type Shape = (typeof SHAPES)[number];

export type Light = {
  shape: Shape;
  /** Measured along the middle of the line. */
  width: number;
  height: number;
  /** Where the shape's middle sits, in percent of the frame from the frame's middle: 50 is on the right or bottom border, -50 on the left or top. */
  x: number;
  y: number;
  /** Degrees, clockwise. */
  tilt: number;
  /** Thickness of the line on its crisp side. */
  line: number;
  /** Blur at the softest point (a Gaussian's standard deviation, the number CSS blur() takes). */
  blur: number;
  /** Where the soft side is, in CSS degrees: 0 is up, 90 is right, 180 is down. */
  soft: number;
  /** Strength of the coloured light round the line, 0 to 100. */
  halo: number;
  /** How much of the halo's colour the soft side takes on, 0 to 100. */
  tint: number;
  /** Film grain, strongest on the light, 0 to 12. A little of it hides the bands dark fades get. */
  grain: number;
  /** The background fades from top to bottom. */
  top: string;
  bottom: string;
  /** Leaves the background out, so the light lies on whatever is behind it. */
  transparent: boolean;
  /** The halo's colour, and the line's. */
  glow: string;
  rim: string;
  /** Seconds the soft side takes to travel once round the shape. 0 stands still. */
  turn: number;
};

export const DEFAULT_LIGHT: Light = {
  shape: 'ring',
  width: 700,
  height: 584,
  x: 0,
  y: 0,
  tilt: 2,
  line: 20,
  blur: 49,
  soft: 180,
  halo: 70,
  tint: 16,
  grain: 7,
  top: '#1a0508',
  bottom: '#5a1534',
  transparent: false,
  glow: '#d9418c',
  rim: '#fff4f9',
  turn: 0,
};

/** The shapes with straight edges: their corners in a box from -1 to 1, clockwise, and how round each corner is. */
const POLYGONS: Partial<Record<Shape, { corners: [number, number][]; round: number }>> = {
  triangle: {
    corners: [
      [0, -1],
      [1, 1],
      [-1, 1],
    ],
    round: 0.1,
  },
  diamond: {
    corners: [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ],
    round: 0.11,
  },
  hexagon: {
    corners: [
      [-0.5, -1],
      [0.5, -1],
      [1, 0],
      [0.5, 1],
      [-0.5, 1],
      [-1, 0],
    ],
    round: 0.16,
  },
};

/** The middles of a polygon's round corners, and their radius. The shape is every point within that radius of the polygon they make. */
export function polygonOf(shape: Shape, width: number, height: number) {
  const polygon = POLYGONS[shape];
  if (!polygon) return null;
  const radius = polygon.round * Math.min(width, height);
  return { radius, corners: polygon.corners.map(([x, y]) => [x * (width / 2 - radius), y * (height / 2 - radius)]) };
}

const VERTEX = `attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `precision highp float;
uniform vec2 res, size, place, origin;
uniform float shape, last, morph, tilt, line, blur, soft, halo, tint, grain, back;
uniform vec3 top, bottom, glow, rim;
// Two polygons at most, the shape's and the last one's: up to six sides each (a corner, and the way to the next one),
// how many, and how round.
uniform vec4 side[12];
uniform vec2 polygon[2];

// Exact outside and along the edges. Inside, the edges blend, or every corner would show a crease.
float straight(vec2 q, int which) {
  vec2 many = which == 0 ? polygon[0] : polygon[1];
  float near = 1e9, deep = 0.;
  bool inside = true;
  for (int i = 0; i < 6; i++) {
    if (float(i) >= many.x) break;
    vec4 one = which == 0 ? side[i] : side[i + 6];
    vec2 edge = one.zw, p = q - one.xy;
    near = min(near, length(p - edge * clamp(dot(p, edge) / dot(edge, edge), 0., 1.)));
    float depth = (edge.x * p.y - edge.y * p.x) / length(edge);
    if (depth <= 0.) inside = false;
    else deep += pow(.01 / max(depth, 1e-4), 4.);
  }
  return (inside ? -.01 * pow(deep, -.25) : near) - many.y;
}
// The curved shapes: zero on the outline, below zero inside, above it outside.
float curve(float kind, vec2 q) {
  vec2 p = q / size;
  if (kind < .5) return length(p) - 1.;
  if (kind < 1.5) { vec2 s = p * p; return pow(dot(s, s), .25) - 1.; }
  float a = atan(p.y, p.x);
  if (kind < 6.5) return length(p) / (.93 + .07 * cos(5. * (a + 1.5707963))) - 1.;
  return length(p) / (.92 + .05 * cos(2. * a - .6) + .06 * cos(3. * a + 1.1) + .02 * cos(5. * a + .4)) - 1.;
}
// Distance to a shape's outline, minus inside it. Shapes are numbered in the order of SHAPES.
float outline(float kind, vec2 q, int which) {
  if (kind > 1.5 && kind < 2.5) {
    float m = min(size.x, size.y);
    return length(max(abs(q) - size + m, 0.)) - m;
  }
  if (kind > 2.5 && kind < 5.5) return straight(q, which);
  // No formula for these, so walk down the slope until the outline is reached.
  vec2 at = q;
  float start = curve(kind, q), f = start;
  for (int i = 0; i < 3; i++) {
    vec2 slope = vec2(curve(kind, at + vec2(.001, 0.)) - f, curve(kind, at + vec2(0., .001)) - f) / .001;
    at -= f * slope / max(dot(slope, slope), 1e-4);
    f = curve(kind, at);
  }
  return sign(start) * distance(q, at);
}
float erf(float x) {
  float a = abs(x), q = 1. + a * (.278393 + a * (.230389 + a * (.000972 + a * .078108)));
  q *= q;
  return sign(x) * (1. - 1. / (q * q));
}
// How much of a line w thick is seen at distance d once a Gaussian blur of s has spread it.
float stroke(float d, float w, float s) {
  float k = 1. / (1.41421 * s);
  return .5 * (erf((d + w * .5) * k) - erf((d - w * .5) * k));
}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  float unit = min(res.x, res.y);
  vec2 px = vec2(gl_FragCoord.x - origin.x, origin.y - gl_FragCoord.y);
  vec2 p = (px - res * (.5 + place)) / unit;
  float c = cos(tilt), s = sin(tilt);
  vec2 q = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);

  float d = outline(shape, q, 0);
  if (morph < 1.) d = mix(outline(last, q, 1), d, morph);

  // How soft it is here, by direction from the middle, so the blur follows the outline and never jumps at a corner.
  // In the very middle every direction meets, so there it lets go.
  vec2 way = q / size;
  vec2 v = vec2(sin(soft), -cos(soft)), to = vec2(c * v.x + s * v.y, -s * v.x + c * v.y) * size;
  float facing = dot(way, to) / max(length(way) * length(to), 1e-4) * smoothstep(0., .45, length(way));
  float t = pow(smoothstep(-.1, 1., facing), 1.3);

  // The line thickens with its blur, or the soft side would go dim.
  float spread = mix(.0035, max(blur, .0035), t);
  float wide = mix(line, max(line, blur * 2.4), t);

  // Each colour is times its own cover here, so without a background the layers still blend as they should.
  vec4 col = vec4(mix(top, bottom, px.y / res.y), 1.) * back;
  col = mix(col, vec4(glow, 1.), halo * stroke(d, line * 2.2 + wide * .6, .017 + spread * 1.25));
  col = mix(col, vec4(mix(rim, glow, t * tint), 1.), stroke(d, wide, spread));
  // Grain shows most on the light and least in the dark. The last bit is too fine to see and hides bands.
  float light = dot(col.rgb, vec3(.3, .59, .11));
  vec2 cell = floor(px / max(1., floor(unit / 800. + .5)));
  float speck = hash(cell) + hash(cell + 57.) - 1.;
  col += speck * grain * (.3 * col.a + 3.2 * light * (1. - light));
  col.a = clamp(col.a, back, 1.);
  // Out it goes as plain colour and cover: multiplied, the faint parts would keep too few steps of colour to save well.
  vec3 plain = col.a > 1e-4 ? min(col.rgb / col.a, 1.) : glow;
  gl_FragColor = vec4(plain, col.a) + (hash(px + 7.) - .5) / 255. * vec4(1., 1., 1., 1. - back);
}`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/**
 * Draws on a canvas you own and size. Returns null where WebGL is off. `from` and `morph` (0 to 1) draw a shape turning into
 * another. `x` and `y` leave room to its left and under it, for more than one light on a canvas. Ask `ready` before the
 * first drawing: until the graphics chip has the shader, a drawing holds the whole page up.
 */
export function createLight(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  const beside = gl.getExtension('KHR_parallel_shader_compile');

  let at: Record<string, WebGLUniformLocation | null> | undefined;
  const begin = () => {
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const names =
      'res size place origin shape last morph tilt line blur soft halo tint grain back top bottom glow rim side polygon'.split(
        ' ',
      );
    return Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
  };

  /** Returns false where the chip could not make the shader, and nothing is drawn. */
  const draw = (g: Light, width: number, height: number, from: Shape = g.shape, morph = 1, x = 0, y = 0) => {
    if (!at && !gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    at ??= begin();
    gl.viewport(x, y, width, height);
    gl.uniform2f(at.res, width, height);
    // Its top left corner. WebGL counts from the bottom.
    gl.uniform2f(at.origin, x, y + height);
    gl.uniform2f(at.size, g.width / 2000, g.height / 2000);
    gl.uniform1f(at.shape, SHAPES.indexOf(g.shape));
    gl.uniform1f(at.last, SHAPES.indexOf(from));
    gl.uniform1f(at.morph, morph);
    const sides = new Float32Array(48);
    const polygons = new Float32Array(4);
    [g.shape, from].forEach((shape, which) => {
      const polygon = polygonOf(shape, g.width / 1000, g.height / 1000);
      if (!polygon) return;
      const { corners, radius } = polygon;
      corners.forEach(([fromX, fromY], i) => {
        const [toX, toY] = corners[(i + 1) % corners.length];
        sides.set([fromX, fromY, toX - fromX, toY - fromY], (which * 6 + i) * 4);
      });
      polygons.set([corners.length, radius], which * 2);
    });
    gl.uniform4fv(at.side, sides);
    gl.uniform2fv(at.polygon, polygons);
    gl.uniform2f(at.place, g.x / 100, g.y / 100);
    gl.uniform1f(at.tilt, (g.tilt * Math.PI) / 180);
    gl.uniform1f(at.soft, (g.soft * Math.PI) / 180);
    gl.uniform1f(at.line, g.line / 1000);
    gl.uniform1f(at.blur, g.blur / 1000);
    gl.uniform1f(at.halo, g.halo / 100);
    gl.uniform1f(at.tint, g.tint / 100);
    gl.uniform1f(at.grain, g.grain / 100);
    gl.uniform1f(at.back, g.transparent ? 0 : 1);
    for (const key of ['top', 'bottom', 'glow', 'rim'] as const) gl.uniform3fv(at[key], rgb(g[key]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };
  /** A browser that cannot tell says yes, and its first drawing waits for the shader. */
  draw.ready = (): boolean =>
    Boolean(at) || !beside || gl.getProgramParameter(program, beside.COMPLETION_STATUS_KHR) || gl.isContextLost();
  return draw;
}

/** Fast off the mark, a long soft landing. */
export const settle = (t: number) => 1 - (1 - t) ** 4;

export function RimLight({
  className,
  style,
  morph = 700,
  onTurn,
  ...settings
}: Partial<Light> & {
  className?: string;
  style?: CSSProperties;
  /** Milliseconds a new shape takes to grow out of the last one. */
  morph?: number;
  /** Hears where the soft side is, in CSS degrees, each time the light is drawn. */
  onTurn?: (soft: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const light = { ...DEFAULT_LIGHT, ...settings };
  const latest = useRef({ light, morph, onTurn });
  const redraw = useRef<() => void>(() => {});

  useEffect(() => {
    latest.current = { light, morph, onTurn };
    redraw.current();
  });

  useEffect(() => {
    const canvas = ref.current!;
    let draw = createLight(canvas);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = 0;
    let travelled = 0;
    let seen = true;
    let shape = latest.current.light.shape;
    let from = shape;
    let began = -Infinity;
    let drawn: typeof latest.current | null = null;

    const paint = (now: number) => {
      frame = 0;
      // Until the chip has the shader, the background stands in for the light.
      if (draw && !draw.ready()) {
        frame = requestAnimationFrame(paint);
        return;
      }
      const { light: g, morph: time, onTurn: tell } = latest.current;
      if (g.shape !== shape) {
        from = shape;
        shape = g.shape;
        began = now;
      }
      const grown = calm.matches || time <= 0 ? 1 : Math.min(1, (now - began) / time);
      const moving = g.turn > 0 && !calm.matches;
      // At 20 seconds a turn or more, 120 drawings a second look the same as 60. A change is still drawn at once.
      if (moving && g.turn >= 20 && grown === 1 && drawn === latest.current && now - last < 9.5) {
        frame = requestAnimationFrame(paint);
        return;
      }
      drawn = latest.current;
      // A long gap (a hidden tab, a pause) is not made up for.
      if (moving && last) travelled += (Math.min(now - last, 100) / 1000 / g.turn) * 360;
      if (!moving) travelled = 0;
      last = moving ? now : 0;
      // Four million pixels at most, so a weak graphics chip keeps up on a big screen.
      const most = Math.sqrt(4e6 / Math.max(1, canvas.clientWidth * canvas.clientHeight));
      const ratio = Math.min(window.devicePixelRatio || 1, 2, most);
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);
      const soft = g.soft + travelled;
      if (width && height) {
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        draw?.({ ...g, soft }, width, height, from, settle(grown));
      }
      tell?.(soft);
      if ((moving || grown < 1) && seen) frame = requestAnimationFrame(paint);
    };
    // Off screen it waits: coming back into view asks again.
    const ask = () => {
      if (!frame && seen) frame = requestAnimationFrame(paint);
    };
    redraw.current = ask;

    const size = new ResizeObserver(ask);
    size.observe(canvas);
    // A strip of it at the screen's edge does not count, or a light just scrolled past would go on for nobody.
    const strip = Math.min(24, canvas.clientHeight / 2);
    const view = new IntersectionObserver(
      ([entry]) => {
        seen = entry.isIntersecting;
        if (seen) ask();
      },
      { rootMargin: `${-strip}px 0px` },
    );
    view.observe(canvas);
    const lost = (event: Event) => event.preventDefault();
    const back = () => {
      draw = createLight(canvas);
      ask();
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', back);
    calm.addEventListener('change', ask);
    ask();

    return () => {
      cancelAnimationFrame(frame);
      redraw.current = () => {};
      size.disconnect();
      view.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', back);
      calm.removeEventListener('change', ask);
      // A browser allows only a handful of these at once, so a canvas that has left the page gives its place back.
      window.setTimeout(() => {
        if (!canvas.isConnected) canvas.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext();
      });
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={className}
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        background: light.transparent ? undefined : `linear-gradient(${light.top}, ${light.bottom})`,
        ...style,
      }}
    />
  );
}
