/**
 * Demoscene Preset 5: Liquid Chrome Metaballs
 * Optimized GLSL SDF raymarching with polynomial smooth-min (smin) blending,
 * bounding-sphere early-out, Fresnel iridescent reflections, and orbiting MIDI droplets.
 */

import * as THREE from 'three';

function disposeObject(obj) {
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material.dispose();
    }
  });
}

const VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision highp float;

  varying vec2 vUv;

  uniform float uTime;
  uniform float uAspect;
  uniform vec3 uColA;
  uniform vec3 uColB;
  uniform vec3 uBg;
  uniform vec3 uChordTint;
  uniform float uSmoothK;
  uniform float uSnare;
  uniform float uCamEnergy;
  uniform vec4 uBalls[10];
  uniform vec3 uBallColors[10];

  // Polynomial smooth min returning blended distance + blend factor h in [0,1]
  vec2 sminColor(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / max(k, 0.001), 0.0, 1.0);
    float d = mix(b, a, h) - k * h * (1.0 - h);
    return vec2(d, h);
  }

  float mapDist(vec3 p) {
    float d = length(p - uBalls[0].xyz) - uBalls[0].w;
    for (int i = 1; i < 10; i++) {
      float di = length(p - uBalls[i].xyz) - uBalls[i].w;
      vec2 res = sminColor(d, di, uSmoothK);
      d = res.x;
    }
    return d;
  }

  float mapScene(vec3 p, out vec3 outCol) {
    float d = length(p - uBalls[0].xyz) - uBalls[0].w;
    outCol = uBallColors[0];
    for (int i = 1; i < 10; i++) {
      float di = length(p - uBalls[i].xyz) - uBalls[i].w;
      vec2 res = sminColor(d, di, uSmoothK);
      d = res.x;
      outCol = mix(uBallColors[i], outCol, res.y);
    }
    return d;
  }

  vec3 calcNormal(vec3 p) {
    vec2 e = vec2(1.0, -1.0) * 0.002;
    return normalize(
      e.xyy * mapDist(p + e.xyy) +
      e.yyx * mapDist(p + e.yyx) +
      e.yxy * mapDist(p + e.yxy) +
      e.xxx * mapDist(p + e.xxx)
    );
  }

  vec3 studioEnv(vec3 r) {
    float up = smoothstep(-0.25, 0.9, r.y);
    float sideA = pow(max(0.0, dot(r, normalize(vec3(-0.75, 0.45, 0.48)))), 10.0);
    float sideB = pow(max(0.0, dot(r, normalize(vec3(0.78, -0.15, 0.6)))), 10.0);
    float keyBox = smoothstep(0.62, 0.94, dot(r, normalize(vec3(0.25, 0.85, 0.45))));
    float horizon = exp(-abs(r.y) * 5.2);

    vec3 base = mix(uBg * 1.6, mix(uColA, uChordTint, 0.45) * 0.35, up * 0.8);
    base += uColA * sideA * 1.05;
    base += uColB * sideB * 1.05;
    base += vec3(0.85, 0.92, 1.0) * keyBox * 0.92;
    base += mix(uColA, uColB, 0.5 + 0.5 * r.x) * horizon * 0.32;
    return base;
  }

  void main() {
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0;

    // Studio vignette backdrop with gentle central aura
    float vig = smoothstep(1.65, 0.15, length(p * vec2(0.72, 0.95)));
    vec3 backdrop = uBg * (0.65 + 0.55 * vig);
    vec3 auraCol = mix(uColA, uColB, 0.5 + 0.5 * sin(uTime * 0.35 + p.x * 0.8));
    backdrop += mix(auraCol, uChordTint, 0.35) * exp(-dot(p, p) * 2.4) * 0.11;

    // Orbiting camera ray
    float camAng = uTime * 0.24 * max(0.25, uCamEnergy);
    float camY = 0.28 + sin(uTime * 0.18) * 0.52 * uCamEnergy;
    vec3 ro = vec3(sin(camAng) * 7.8, camY, cos(camAng) * 7.8);
    vec3 ta = vec3(0.0, 0.05, 0.0);
    vec3 ww = normalize(ta - ro);
    vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
    vec3 vv = cross(uu, ww);
    vec3 rd = normalize(p.x * uu + p.y * vv + 1.85 * ww);

    // Bounding-sphere early-out (skips raymarch loop on empty border pixels)
    float Rbound = 4.65;
    float b = dot(ro, rd);
    float c = dot(ro, ro) - Rbound * Rbound;
    float disc = b * b - c;
    if (disc < 0.0) {
      gl_FragColor = vec4(backdrop, 1.0);
      return;
    }
    float sqrtDisc = sqrt(disc);
    float tNear = max(0.0, -b - sqrtDisc);
    float tFar = -b + sqrtDisc;
    if (tFar < 0.0) {
      gl_FragColor = vec4(backdrop, 1.0);
      return;
    }

    // Raymarch loop (34 steps max — ~45% faster for locked 60fps)
    float t = tNear;
    float hit = 0.0;
    float minDist = 10.0;
    int steps = 0;
    vec3 hitCol = uColA;

    for (int i = 0; i < 34; i++) {
      steps = i;
      vec3 pos = ro + rd * t;
      vec3 colSample;
      float d = mapScene(pos, colSample);
      minDist = min(minDist, d);
      if (d < 0.0035) {
        hit = 1.0;
        hitCol = colSample;
        break;
      }
      t += d;
      if (t > tFar) break;
    }

    vec3 color = backdrop;
    if (hit > 0.5) {
      vec3 pos = ro + rd * t;
      vec3 n = calcNormal(pos);
      vec3 v = -rd;
      vec3 refl = reflect(rd, n);

      float ndv = max(dot(n, v), 0.0);
      float fresnel = pow(1.0 - ndv, 3.0);
      float ao = clamp(1.0 - float(steps) / 34.0, 0.3, 1.0);

      vec3 env = studioEnv(refl);
      vec3 specDir = normalize(vec3(0.45, 0.72, 0.55));
      float spec = pow(max(dot(refl, specDir), 0.0), 28.0) * (0.45 + uSnare * 0.42);

      // Liquid mercury tinted with smooth MIDI droplet colors
      vec3 baseTint = mix(vec3(0.75, 0.82, 0.92), hitCol, 0.58);
      vec3 irid = 0.5 + 0.5 * cos(6.28318 * (ndv * 0.65 + uTime * 0.08 + vec3(0.0, 0.33, 0.67)));
      vec3 rimCol = mix(hitCol, mix(uColA, uColB, irid.x), 0.45);

      color = env * baseTint * (0.55 + 0.45 * ao);
      color += rimCol * fresnel * (0.62 + uSnare * 0.25);
      color += vec3(0.95, 0.98, 1.0) * spec;

      // Restrain peak highlight so bloom catches crisp chrome glints without white washout
      color = min(color, vec3(1.38));
    } else {
      // Soft ambient halo glow on near misses
      float halo = exp(-max(0.0, minDist) * 4.5);
      color += mix(uColA, uChordTint, 0.5) * halo * 0.18;
    }

    gl_FragColor = vec4(color, 1.0);
  }
`;

export const metaballsPreset = {
  id: 'metaballs',
  name: 'Liquid Chrome Metaballs',
  description: 'Raymarched SDF liquid-mercury blobs melting together on chords and orbiting on arps with iridescent Fresnel chrome.',
  defaultTheme: {
    accent: '#00f5ff',
    accent2: '#ff2a85',
    bg: '#050712',
    bloomStrength: 0.38,
    cameraEnergy: 1.0,
  },
  inputs: [
    { id: 'kick', label: 'Surface Tension Pulse', kind: 'scalar', roleHint: 'kick' },
    { id: 'snare', label: 'Chrome Rim Flash', kind: 'scalar', roleHint: 'snare' },
    { id: 'bass', label: 'Core Melt Swell', kind: 'scalar', roleHint: 'low' },
    { id: 'leadNotes', label: 'Orbiting MIDI Droplets', kind: 'notes', roleHint: 'lead' },
    { id: 'chordNotes', label: 'Iridescent Tint Shift', kind: 'notes', roleHint: 'chords' },
    { id: 'driveL', label: 'Left Orbit Energy', kind: 'scalar', roleHint: 'audioL', defaultWire: { gate: 0.08 } },
    { id: 'driveR', label: 'Right Orbit Energy', kind: 'scalar', roleHint: 'audioR', defaultWire: { gate: 0.08 } },
    { id: 'modCurve', label: 'Liquid Viscosity / Twist', kind: 'scalar', roleHint: 'curve' },
  ],
  create({ scene, camera, theme }) {
    const root = new THREE.Group();
    scene.add(root);

    const colA = new THREE.Color(theme.accent);
    const colB = new THREE.Color(theme.accent2);
    const bgCol = new THREE.Color(theme.bg);
    const chordTint = colB.clone();

    const uBalls = Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 0, 0.5));
    const uBallColors = Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? colA.clone() : colB.clone()));

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uAspect: { value: camera.aspect || 16 / 9 },
        uColA: { value: colA.clone() },
        uColB: { value: colB.clone() },
        uBg: { value: bgCol.clone() },
        uChordTint: { value: chordTint.clone() },
        uSmoothK: { value: 0.72 },
        uSnare: { value: 0 },
        uCamEnergy: { value: theme.cameraEnergy ?? 1.0 },
        uBalls: { value: uBalls },
        uBallColors: { value: uBallColors },
      },
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    root.add(quad);

    // Pre-allocated scratch buffers
    const pcLeadEnv = new Float32Array(12);
    const pcLeadHasCol = new Uint8Array(12);
    const pcLeadCols = Array.from({ length: 12 }, () => new THREE.Color());
    const tmpCol = new THREE.Color();

    function setTheme(next) {
      colA.set(next.accent);
      colB.set(next.accent2);
      bgCol.set(next.bg);
      mat.uniforms.uColA.value.copy(colA);
      mat.uniforms.uColB.value.copy(colB);
      mat.uniforms.uBg.value.copy(bgCol);
    }

    function update(t, { values, smooth, notes, theme: curTheme }) {
      const sKick = smooth?.kick ?? values.kick ?? 0;
      const snare = smooth?.snare ?? values.snare ?? 0;
      const sBass = smooth?.bass ?? values.bass ?? 0;
      const sL = smooth?.driveL ?? values.driveL ?? 0;
      const sR = smooth?.driveR ?? values.driveR ?? 0;
      const sMod = smooth?.modCurve ?? values.modCurve ?? 0;
      const camEnergy = curTheme?.cameraEnergy ?? 1.0;

      // Per-pitch-class MIDI droplet tracking
      pcLeadEnv.fill(0);
      pcLeadHasCol.fill(0);
      const leadList = notes.leadNotes || [];
      let topLeadEnv = 0;
      let topLeadCol = null;
      for (let i = 0; i < leadList.length; i++) {
        const n = leadList[i];
        const env = n.env || 0;
        const pc = (((n.key || 0) % 12) + 12) % 12;
        if (env > pcLeadEnv[pc]) {
          pcLeadEnv[pc] = env;
          if (n.color) {
            pcLeadCols[pc].set(n.color);
            pcLeadHasCol[pc] = 1;
          } else {
            pcLeadHasCol[pc] = 0;
          }
        }
        if (env > topLeadEnv && n.color) {
          topLeadEnv = env;
          topLeadCol = n.color;
        }
      }

      // Dominant chord tint for iridescent environment reflections
      const chordList = notes.chordNotes || [];
      let topChordEnv = 0;
      let topChordCol = null;
      for (let i = 0; i < chordList.length; i++) {
        const n = chordList[i];
        const env = n.env || 0;
        if (env > topChordEnv && n.color) {
          topChordEnv = env;
          topChordCol = n.color;
        }
      }
      if (topChordCol) {
        tmpCol.set(topChordCol);
        chordTint.copy(colB).lerp(tmpCol, Math.min(0.85, 0.25 + topChordEnv * 0.6));
      } else {
        chordTint.copy(colB);
      }

      mat.uniforms.uTime.value = t;
      mat.uniforms.uAspect.value = camera.aspect || 16 / 9;
      mat.uniforms.uChordTint.value.copy(chordTint);
      mat.uniforms.uSmoothK.value = 0.72 + sKick * 0.18 + sMod * 0.14;
      mat.uniforms.uSnare.value = snare;
      mat.uniforms.uCamEnergy.value = camEnergy;

      // Ball 0: central liquid core (energized by pc=0 and smoothed bass/kick)
      const coreEnv = pcLeadEnv[0];
      uBalls[0].set(
        Math.sin(t * 0.6) * 0.12,
        0.1 + Math.sin(t * 0.85) * 0.14,
        Math.cos(t * 0.52) * 0.12,
        0.96 + sBass * 0.2 + sKick * 0.1 + coreEnv * 0.14
      );
      uBallColors[0].copy(colA).lerp(chordTint, 0.35);
      if (topLeadCol) {
        tmpCol.set(topLeadCol);
        uBallColors[0].lerp(tmpCol, Math.min(0.75, coreEnv * 0.7 + topLeadEnv * 0.25));
      }

      // Balls 1..9: 9 smoothly orbiting droplets mapping all 12 pitch classes (slot = 1 + pc % 9)
      for (let i = 1; i < 10; i++) {
        let env = pcLeadEnv[i - 1];
        let hasCol = pcLeadHasCol[i - 1];
        let noteCol = pcLeadCols[i - 1];
        const wrapPc = i + 8;
        if (wrapPc < 12 && pcLeadEnv[wrapPc] > env) {
          env = pcLeadEnv[wrapPc];
          hasCol = pcLeadHasCol[wrapPc];
          noteCol = pcLeadCols[wrapPc];
        }
        const phase = i * 0.6981;
        const speedA = 0.36 + (i % 3) * 0.1;
        const speedB = 0.28 + (i % 4) * 0.07;
        const sideDrive = i <= 5 ? sL : sR;
        const rad = 1.42 + (i % 3) * 0.3 + Math.sin(t * 0.45 + phase) * 0.2 + sideDrive * 0.12;

        const x = Math.sin(t * speedA + phase) * rad * 1.15;
        const y = Math.cos(t * speedB + phase * 1.7) * (rad * 0.6);
        const z = Math.sin(t * (speedA * 0.8) + phase * 2.3) * (rad * 0.85);
        const r = 0.4 + env * 0.26 + (i % 2 === 0 ? sBass * 0.06 : sKick * 0.05);
        uBalls[i].set(x, y, z, r);

        const baseCol = i % 2 === 0 ? colA : colB;
        uBallColors[i].copy(baseCol);
        if (env > 0.01 && hasCol) {
          uBallColors[i].lerp(noteCol, Math.min(0.95, 0.35 + env * 0.65));
        } else if (topChordCol) {
          tmpCol.set(topChordCol);
          uBallColors[i].lerp(tmpCol, 0.22 * topChordEnv);
        }
      }
    }

    function dispose() {
      disposeObject(root);
      scene.remove(root);
    }

    return { setTheme, update, dispose };
  },
};
