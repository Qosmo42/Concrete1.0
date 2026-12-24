// Runs shader effects (type: "shader"). The effect only writes a fragment shader (GLSL ES 1.0, WebGL 1);
// this file adds the inputs below and draws it over the whole screen every frame.
//
//   uniform vec2  resolution;            canvas size in pixels
//   uniform float time;                  seconds since start
//   uniform float bass, mid, treble;     0..1
//   uniform float volume;                0..1
//   uniform float beat;                  1 on a beat, then fades to 0
//   uniform float bpm;                   estimated tempo, 0 if unknown
//   uniform vec3  background, primary, secondary, accent;   theme colors (0..1)
//   uniform sampler2D previous;          the last frame, for trails and feedback
//   float spectrumAt(float x)            spectrum from x = 0 (bass) to 1 (treble), 0..1
//   float waveAt(float x)                waveform at x = 0..1, -1..1
//   hash(), noise(), fbm()               random and noise helpers
//   plus one uniform per effect setting, with the setting's name (range/toggle: float, color: vec3)

import { CLASSIC_HEAD, FS_COMPOSITE, FS_FEEDBACK, ClassicState, hsl, makeBackdrop, rgbToHue } from "./classic.js";

const HEADER = `precision highp float;
varying vec2 uv;
uniform vec2 resolution;
uniform float time, bass, mid, treble, volume, beat, bpm;
uniform vec3 background, primary, secondary, accent;
uniform sampler2D previous, spectrumTex, waveTex;
float spectrumAt(float x){return texture2D(spectrumTex,vec2(clamp(x,0.,1.),.5)).r;}
float waveAt(float x){return texture2D(waveTex,vec2(clamp(x,0.,1.),.5)).r*2.-1.;}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){v+=a*noise(p);p=m*p;a*=.5;}return v;}
`;
const VERTEX = "attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
const COPY = "precision mediump float;varying vec2 uv;uniform sampler2D tex;void main(){gl_FragColor=texture2D(tex,uv);}";
const WAVE_SIZE = 512;

function compile(gl, vs, fs, header = "") {
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s) || "";
      // line numbers in the log count the header; translate them to lines of the effect's own code
      const offset = header.split("\n").length - 1;
      throw new Error("Shader error:\n" + log.replace(/0:(\d+)/g, (_, n) => `line ${Math.max(1, n - offset)}`));
    }
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const name = gl.getActiveUniform(p, i).name;
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

export class ShaderRunner {
  constructor(canvas) {
    const gl = (this.gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false }));
    if (!gl) throw new Error("WebGL is not available");
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.copy = compile(gl, VERTEX, COPY);
    this.spectrumTex = this.dataTexture();
    this.waveTex = this.dataTexture();
    this.specBytes = new Uint8Array(64);
    this.waveBytes = new Uint8Array(WAVE_SIZE);
    this.targets = [];
    this.program = null;
  }

  dataTexture(filter = this.gl.LINEAR) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** Compiles an effect's shader. Throws with a readable message on mistakes. */
  setEffect(effect) {
    const decl = Object.entries(effect.settings || {})
      .map(([k, s]) => (s.type === "color" ? `uniform vec3 ${k};` : s.type === "select" ? "" : `uniform float ${k};`))
      .join("\n");
    if (this.program) this.gl.deleteProgram(this.program.p);
    this.program = null;
    const head = effect.classic ? CLASSIC_HEAD : HEADER + decl + "\n";
    this.program = compile(this.gl, VERTEX, head + effect.fragment, head);
    this.effect = effect;
    this.clearTargets = true;
    if (effect.classic) {
      const gl = this.gl;
      if (!this.feedback) {
        this.feedback = compile(gl, VERTEX, FS_FEEDBACK);
        this.composite = compile(gl, VERTEX, FS_COMPOSITE);
        this.histTex = this.dataTexture();
        this.specTex = this.dataTexture(gl.NEAREST);
        this.coverTex = this.dataTexture();
        this.coverBlurTex = this.dataTexture();
      }
      this.classic = new ClassicState();
      this.paletteKey = null;
    }
  }

  /** Colors of a classic effect: its own palette recipe, turned by the theme's accent color and the color shift setting. */
  classicColors(theme, values) {
    const hue = rgbToHue(theme.gl.accent) + (Number(values.colorShift) || 0);
    const key = `${this.effect.name}|${hue}|${theme.colors.background}`;
    if (key === this.paletteKey) return this.palette;
    const out = this.effect.palette ? this.effect.palette(hue, hsl) : [hsl(hue, 100, 56), hsl(hue + 150, 100, 57), hsl(hue + 60, 100, 58)];
    const colors = Array.isArray(out) ? out : out.colors;
    const background = (!Array.isArray(out) && out.background) || hsl(hue, 40, 10);
    this.palette = { colors, background, tint: hsl(rgbToHue(colors[2]), 80, 70) };
    this.paletteKey = key;
    // the stand-in for the album cover, in the same colors
    const gl = this.gl;
    makeBackdrop(colors, background).forEach((canvas, i) => {
      gl.bindTexture(gl.TEXTURE_2D, i ? this.coverBlurTex : this.coverTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    });
    return this.palette;
  }

  drawClassic(frame, values, theme) {
    const gl = this.gl, P = this.program, S = this.classic, post = this.effect.post || {};
    const { colors, background, tint } = this.classicColors(theme, values);
    const A = this.w / this.h;
    S.update(frame, frame.dt, A);
    if (this.clearTargets) {
      for (const t of this.targets) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
      this.clearTargets = false;
    }
    const upload = (unit, tex, w, bytes) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (bytes) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    };
    const [src, dst] = this.targets;

    // 1) trail: the last frame, zoomed, turned and warped
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, this.w, this.h);
    const F = this.feedback;
    gl.useProgram(F.p);
    upload(0, src.tex);
    gl.uniform1i(F.u.tex, 0);
    gl.uniform2f(F.u.aspect, A, 1);
    gl.uniform1f(F.u.zoom, 1 + ((post.zoom ?? 1) - 1) * 0.6 + S.pulse * 0.004 + S.lowA * 0.002);
    gl.uniform1f(F.u.rot, (post.rot || 0) * 0.6 * (1 + S.midA));
    gl.uniform1f(F.u.decay, 0.985);
    gl.uniform1f(F.u.warp, (post.warp || 0) * (0.3 + S.mid + S.voc * 0.6));
    gl.uniform1f(F.u.time, frame.time);
    gl.uniform1f(F.u.hueShift, (post.hue || 0) * (1 + S.high));
    this.drawQuad(F.p);

    // 2) the effect itself, mixed over the trail
    upload(1, this.histTex, 128, S.histBytes);
    upload(2, this.specTex, 32, S.specBytes);
    upload(3, this.coverTex);
    upload(4, this.coverBlurTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    gl.blendColor(0, 0, 0, 1 - Math.min(0.9, post.trail || 0));
    gl.useProgram(P.p);
    const u = P.u, f1 = (n, v) => u[n] && gl.uniform1f(u[n], v), v3 = (n, c) => u[n] && gl.uniform3f(u[n], c[0], c[1], c[2]);
    if (u.res) gl.uniform2f(u.res, this.w, this.h);
    f1("time", frame.time);
    f1("low", S.lowA * 0.65 + S.low * 0.35);
    f1("mid", S.midA * 0.65 + S.mid * 0.35);
    f1("high", S.highA * 0.6 + S.high * 0.4);
    f1("voc", S.voc); f1("pulse", S.pulse); f1("shock", S.shock); f1("energy", S.energy); f1("rainAmt", S.rainAmt);
    v3("c1", colors[0]); v3("c2", colors[1]); v3("c3", colors[2]); v3("cbg", background);
    if (u.hist) gl.uniform1i(u.hist, 1);
    if (u.spec) gl.uniform1i(u.spec, 2);
    if (u.cover) gl.uniform1i(u.cover, 3);
    if (u.coverBlur) gl.uniform1i(u.coverBlur, 4);
    if (u["blobs[0]"]) gl.uniform4fv(u["blobs[0]"], S.blobArr);
    if (u.shape) gl.uniform4f(u.shape, ...S.shape);
    this.drawQuad(P.p);
    gl.disable(gl.BLEND);

    // 3) to the screen with glow, color fringes and the beat flash
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    const C = this.composite;
    gl.useProgram(C.p);
    upload(0, dst.tex);
    gl.uniform1i(C.u.tex, 0);
    gl.uniform2f(C.u.aspect, A, 1);
    gl.uniform1f(C.u.chroma, post.chroma ? 0.0015 + S.pulse * 0.005 + S.voc * 0.002 : 0);
    gl.uniform1f(C.u.flash, S.flash);
    gl.uniform1f(C.u.glowAmt, post.glow ?? 1);
    gl.uniform3f(C.u.tint, ...tint);
    this.drawQuad(C.p);
    this.targets.reverse();
  }

  resize(w, h) {
    const gl = this.gl;
    for (const t of this.targets) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    this.targets = [0, 1].map(() => {
      const tex = this.dataTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.w = w;
    this.h = h;
    this.clearTargets = true;
  }

  draw(frame, values, theme) {
    const gl = this.gl, P = this.program;
    if (!P || !this.targets.length) return;
    if (this.effect.classic) return this.drawClassic(frame, values, theme);
    if (this.clearTargets) {
      for (const t of this.targets) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.clearColor(...theme.gl.background, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
      this.clearTargets = false;
    }
    // spectrum and waveform as 1-pixel-high textures
    for (let i = 0; i < 64; i++) this.specBytes[i] = frame.spectrum[Math.floor((i / 64) * frame.spectrum.length)] * 255;
    const wv = frame.waveform, step = wv.length / WAVE_SIZE;
    for (let i = 0; i < WAVE_SIZE; i++) this.waveBytes[i] = Math.max(0, Math.min(255, (wv[Math.floor(i * step)] * 0.5 + 0.5) * 255));
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.spectrumTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 64, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, this.specBytes);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.waveTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, WAVE_SIZE, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, this.waveBytes);

    const [src, dst] = this.targets;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    const u = P.u, f1 = (n, v) => u[n] && gl.uniform1f(u[n], v);
    if (u.previous) gl.uniform1i(u.previous, 0);
    if (u.spectrumTex) gl.uniform1i(u.spectrumTex, 1);
    if (u.waveTex) gl.uniform1i(u.waveTex, 2);
    if (u.resolution) gl.uniform2f(u.resolution, this.w, this.h);
    f1("time", frame.time); f1("bass", frame.bass); f1("mid", frame.mid); f1("treble", frame.treble);
    f1("volume", frame.volume); f1("beat", frame.beatPulse); f1("bpm", frame.bpm);
    for (const k of ["background", "primary", "secondary", "accent"]) if (u[k]) gl.uniform3f(u[k], ...theme.gl[k]);
    for (const [k, s] of Object.entries(this.effect.settings || {})) {
      if (!u[k]) continue;
      if (s.type === "color") { const n = parseInt(values[k].slice(1), 16); gl.uniform3f(u[k], ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); }
      else gl.uniform1f(u[k], Number(values[k]));
    }
    this.drawQuad(P.p);

    // show the result
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.copy.p);
    gl.bindTexture(gl.TEXTURE_2D, dst.tex);
    gl.uniform1i(this.copy.u.tex, 0);
    this.drawQuad(this.copy.p);
    this.targets.reverse();
  }

  drawQuad(program) {
    const gl = this.gl, loc = gl.getAttribLocation(program, "p");
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
