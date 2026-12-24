// "Classic" shader effects: the styles ported from the Playlist Mixer visualizer (effects with `classic: true`).
// They keep their original inputs and the original finishing (trail feedback, glow, color fringes, flashes),
// but everything now comes from the live audio analysis instead of Spotify data.
// See docs/classic-shaders.md for the inputs.

export const CLASSIC_HEAD = `precision highp float;varying vec2 uv;
uniform vec2 res;uniform float time,low,mid,high,voc,pulse,shock,energy,rainAmt;uniform vec3 c1,c2,c3,cbg;
uniform sampler2D hist;uniform sampler2D spec;uniform sampler2D cover;uniform sampler2D coverBlur;uniform vec4 blobs[10];uniform vec4 shape;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec2 hash2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){v+=a*noise(p);p=m*p;a*=.5;}return v;}
`;

// 1) the last frame, zoomed/turned/warped and slightly darker (trails)
export const FS_FEEDBACK = `precision mediump float;varying vec2 uv;uniform sampler2D tex;uniform vec2 aspect;
uniform float zoom,rot,decay,warp,time,hueShift;
vec3 hueRot(vec3 c,float a){const vec3 k=vec3(.57735);float ca=cos(a);return c*ca+cross(k,c)*sin(a)+k*dot(k,c)*(1.-ca);}
void main(){vec2 c=(uv-.5)*aspect;float cr=cos(rot),sr=sin(rot);c=mat2(cr,-sr,sr,cr)*c;c/=zoom;
  c+=warp*.012*vec2(sin(c.y*7.+time*1.3),cos(c.x*7.-time*1.1));vec2 u=c/aspect+.5;
  vec3 col=texture2D(tex,u).rgb*decay;col=hueRot(col,hueShift);
  float edge=step(0.,u.x)*step(u.x,1.)*step(0.,u.y)*step(u.y,1.);gl_FragColor=vec4(col*edge,1.);}`;

// 3) to the screen: glow, color fringes, soft tone curve, beat flash, vignette
export const FS_COMPOSITE = `precision mediump float;varying vec2 uv;uniform sampler2D tex;uniform vec2 aspect;uniform float chroma,flash,glowAmt;uniform vec3 tint;
void main(){vec2 u=uv;vec2 dd=(u-.5)*chroma;vec3 col=vec3(texture2D(tex,u+dd).r,texture2D(tex,u).g,texture2D(tex,u-dd).b);
  vec3 g=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*.785398;g+=texture2D(tex,u+vec2(cos(a),sin(a))*.007).rgb;}col+=g/8.*.5*glowAmt;
  col=1.-exp(-col*1.15);col+=flash*tint*.22;
  float v=smoothstep(1.25,.25,length((uv-.5)*aspect));col*=mix(.72,1.,v);gl_FragColor=vec4(col,1.);}`;

/** hsl(h 0..360, s 0..100, l 0..100) → [r, g, b] 0..1 */
export function hsl(h, s, l) {
  h = (((h % 360) + 360) % 360) / 360;
  s = Math.max(0, Math.min(1, s / 100));
  l = Math.max(0, Math.min(1, l / 100));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => {
    t = (t + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}

export function rgbToHue([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** The music values of the original visualizer, now computed from the live analysis. */
export class ClassicState {
  constructor() {
    this.low = this.mid = this.high = this.voc = 0;
    this.lowA = this.midA = this.highA = 0;
    this.pulse = this.shock = this.flash = 0;
    this.energy = 0.5;
    this.beats = 0;
    this.hist = { low: new Float32Array(150), mid: new Float32Array(150), high: new Float32Array(150) };
    this.specBytes = new Uint8Array(32 * 4);
    this.peaks = new Float32Array(32);
    this.histBytes = new Uint8Array(128 * 4);
    this.blobState = Array.from({ length: 10 }, (_, i) => ({ ph: Math.random() * 100, sp: 0.15 + Math.random() * 0.3, r: 0.07 + Math.random() * 0.1, c: i / 9 }));
    this.blobArr = new Float32Array(40);
    // a random "shape" per start, like the per-song shape of the original
    const r = Math.random;
    this.shape = [0.75 + r() * 0.6, r(), (r() < 0.5 ? 1 : -1) * (0.6 + r() * 0.8), 0];
  }

  update(frame, dt, aspect) {
    const follow = (cur, tgt, up, down) => cur + (tgt - cur) * Math.min(1, dt * (tgt > cur ? up : down));
    this.low = follow(this.low, frame.bass, 14, 4);
    this.mid = follow(this.mid, frame.mid, 12, 3.5);
    this.high = follow(this.high, frame.treble, 16, 5);
    // "voice": the middle of the spectrum (roughly 300–3000 Hz), where singing sits
    let v = 0;
    for (let i = 22; i < 44; i++) v += frame.spectrum[i];
    this.voc = follow(this.voc, Math.max(0, v / 22 - 0.25) * 1.3, 5, 2);
    this.lowA = follow(this.lowA, this.low, 1.6, 0.8);
    this.midA = follow(this.midA, this.mid, 1.6, 0.8);
    this.highA = follow(this.highA, this.high, 2, 1);
    for (const b of ["low", "mid", "high"]) {
      const h = this.hist[b];
      h.copyWithin(1, 0);
      h[0] = this[b];
    }
    // song energy: a slow average of the loudness
    this.energy = follow(this.energy, 0.25 + frame.volume * 0.6 + frame.bass * 0.15, 0.15, 0.15);

    // beats: every 4th beat counts as a downbeat, like the bar starts in the original
    this.pulse *= Math.exp(-dt * 4);
    this.shock *= Math.exp(-dt * 1.8);
    this.flash *= Math.exp(-dt * 4);
    if (frame.beat) {
      const down = this.beats++ % 4 === 0;
      this.pulse = Math.max(this.pulse, down ? 0.6 : 0.28);
      if (down) {
        this.shock = 1;
        this.flash = Math.max(this.flash, 0.3 + this.energy * 0.4);
      }
    }

    // spectrum texture: 20 bars with slowly falling peaks
    for (let i = 0; i < 20; i++) {
      const a = Math.floor((i / 20) * 60), b = Math.floor(((i + 1) / 20) * 60);
      let s = 0;
      for (let k = a; k < b; k++) s += frame.spectrum[k];
      const val = Math.min(1, Math.pow(s / (b - a), 1.2) * 0.95 + this.pulse * 0.1 * (1 - i / 19));
      this.peaks[i] = Math.max(val, this.peaks[i] - dt * 0.35);
      this.specBytes[i * 4] = val * 255;
      this.specBytes[i * 4 + 1] = this.peaks[i] * 255;
      this.specBytes[i * 4 + 3] = 255;
    }
    for (let k = 0; k < 128; k++) {
      this.histBytes[k * 4] = Math.min(255, this.hist.low[k] * 255);
      this.histBytes[k * 4 + 1] = Math.min(255, this.hist.mid[k] * 255);
      this.histBytes[k * 4 + 2] = Math.min(255, this.hist.high[k] * 255);
      this.histBytes[k * 4 + 3] = 255;
    }
    // lava blobs
    this.blobState.forEach((bl, i) => {
      const band = i % 3 === 0 ? this.lowA : i % 3 === 1 ? this.midA : this.highA;
      const t = frame.time * bl.sp + bl.ph;
      this.blobArr[i * 4] = Math.sin(t * 0.9) * aspect * 0.42 + Math.sin(t * 2.1) * 0.08;
      this.blobArr[i * 4 + 1] = Math.cos(t * 0.7) * 0.32 + Math.sin(t * 1.7) * 0.06;
      this.blobArr[i * 4 + 2] = bl.r * (0.75 + band * 0.7 + this.pulse * 0.1);
      this.blobArr[i * 4 + 3] = bl.c;
    });
    this.rainAmt = Math.min(1, 0.3 + this.energy * 0.4 + this.lowA * 0.35);
  }
}

/**
 * Stands in for the album cover of the original: a soft abstract picture in the effect's colors.
 * Returns [sharp, blurred] canvases.
 */
export function makeBackdrop(colors, background) {
  const size = 512;
  const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v * 255)).join(",")},${a})`;
  const sharp = document.createElement("canvas");
  sharp.width = sharp.height = size;
  const g = sharp.getContext("2d");
  g.fillStyle = css(background);
  g.fillRect(0, 0, size, size);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14; i++) {
    const x = rnd() * size, y = rnd() * size, r = size * (0.15 + rnd() * 0.4);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, css(colors[i % 3], 0.85));
    grad.addColorStop(1, css(colors[i % 3], 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  const blurred = document.createElement("canvas");
  blurred.width = blurred.height = size;
  const b = blurred.getContext("2d");
  b.filter = "blur(24px)";
  b.drawImage(sharp, 0, 0);
  return [sharp, blurred];
}
