/* Pearl mist — a single full-screen WebGL pass (one triangle, one fragment shader).
   The cloud is anchored at the atomiser: it leaves the nozzle as a narrow jet, keeps
   swelling from that point with a ragged, noise-driven edge until it swallows the whole
   screen, then thins in patches so the page shows through.
   Everything is a pure function of time `t`, so a slow or throttled frame never
   changes the choreography, it only drops frames. */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform vec2 res; uniform vec2 org; uniform float t;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int k = 0; k < 5; k++){ v += a*n(p); p = p*2.03 + 17.0; a *= 0.5; } return v; }
void main(){
  float s = max(res.x, res.y);
  vec2 uv = gl_FragCoord.xy / s;
  vec2 d = uv - org / s;
  // the nozzle points right and a little up
  vec2 dir = normalize(vec2(1.0, 0.28));
  float along = dot(d, dir), across = dot(d, vec2(-dir.y, dir.x));
  float jet = 1.0 - smoothstep(0.0, 1.1, t);                       // 1 → 0: jet relaxes into a billow
  float fwd = max(along, 0.0) * 0.55 + min(along, 0.0) * 1.6;      // grows forward first, back last
  float dist = length(vec2(mix(along, fwd, jet * 0.9), across * mix(1.0, 2.6, jet)));
  // drifting, domain-warped smoke
  vec2 q = uv*3.0 + vec2(-t*0.18, -t*0.08);
  vec2 w = vec2(fbm(q + t*0.12), fbm(q + 5.2 - t*0.1));
  float smoke = fbm(q*1.5 + w*2.4 - dir*t*0.5);
  // front grows slowly from the mouth, then accelerates to engulf the screen
  float r = 2.0 * pow(smoothstep(0.0, 1.9, t), 1.4);
  float edge = smoothstep(r, r - 0.2, dist + (smoke - 0.5) * 0.5);
  float dens = edge * clamp(0.4 + smoke, 0.0, 1.0);
  dens = max(dens, edge * smoothstep(1.3, 1.7, t));                 // fully veiled at the peak
  // dissolve: thin patches open first
  float k = clamp((t - 1.85) / 1.05, 0.0, 1.0);
  float hole = fbm(uv*2.6 + w*1.5 + 9.0);
  dens *= 1.0 - smoothstep(hole - 0.08, hole + 0.08, k*1.25 - 0.1);
  vec3 col = mix(vec3(0.945, 0.937, 0.918), vec3(1.0, 0.996, 0.985), smoke);
  col = mix(col, vec3(0.90, 0.93, 0.91), 0.18 * (1.0 - smoke));
  gl_FragColor = vec4(col * dens, dens); // premultiplied: thin mist turns transparent, never grey
}`;

export const MIST_REVEAL_AT = 1.75; // s — screen fully veiled, swap loader for the page
export const MIST_END_AT = 2.95;    // s — mist gone

/** Runs the mist once on `cv`, from viewport point (ox, oy). Returns a cleanup. */
export function startMist(cv: HTMLCanvasElement, ox: number, oy: number, onReveal: () => void, onDone: () => void) {
  const gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) { onReveal(); onDone(); return () => {}; }
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const H = window.innerHeight;
  cv.width = Math.round(window.innerWidth * dpr);
  cv.height = Math.round(H * dpr);

  const shader = (type: number, src: string) => { const x = gl.createShader(type)!; gl.shaderSource(x, src); gl.compileShader(x); return x; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { onReveal(); onDone(); return () => {}; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.uniform2f(gl.getUniformLocation(prog, "res"), cv.width, cv.height);
  gl.uniform2f(gl.getUniformLocation(prog, "org"), ox * dpr, (H - oy) * dpr);
  const uT = gl.getUniformLocation(prog, "t");
  gl.viewport(0, 0, cv.width, cv.height);

  const t0 = performance.now();
  let raf = 0, revealed = false, finished = false;
  const reveal = () => { if (!revealed) { revealed = true; onReveal(); } };
  const finish = () => { if (!finished) { finished = true; onDone(); } };
  const frame = (now: number) => {
    const t = (now - t0) / 1000;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(uT, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (t > MIST_REVEAL_AT) reveal();
    if (t < MIST_END_AT) raf = requestAnimationFrame(frame);
    else finish();
  };
  raf = requestAnimationFrame(frame);
  // timers keep the sequence moving even if frames are throttled (background tab)
  const a = setTimeout(reveal, MIST_REVEAL_AT * 1000 + 250);
  const b = setTimeout(finish, MIST_END_AT * 1000 + 500);
  return () => {
    cancelAnimationFrame(raf); clearTimeout(a); clearTimeout(b);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
