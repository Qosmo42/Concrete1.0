/**
 * Demoscene Preset 6: Plasma & Lissajous CRT
 * Silky 2D domain-warped fBM liquid plasma backdrop paired with a dual-trace
 * 3D harmonic Lissajous vector laser ribbon etched by live oscilloscope waveforms.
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

const PLASMA_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const PLASMA_FRAG = `
  precision highp float;

  varying vec2 vUv;

  uniform float uTime;
  uniform float uAspect;
  uniform vec3 uColA;
  uniform vec3 uColB;
  uniform vec3 uBg;
  uniform vec3 uChordCol;
  uniform float uBass;
  uniform float uSnare;
  uniform float uWarp;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = (vUv - 0.5) * vec2(uAspect, 1.0);
    vec2 p = uv * 2.15;

    // Double domain warp (Inigo Quilez classic silky fBM plasma)
    vec2 q = vec2(
      fbm(p + vec2(0.0, 0.0) + uTime * 0.42),
      fbm(p + vec2(5.2, 1.3) - uTime * 0.34)
    );
    vec2 r = vec2(
      fbm(p + uWarp * q + vec2(1.7, 9.2) + uTime * 0.25),
      fbm(p + uWarp * q + vec2(8.3, 2.8) - uTime * 0.22)
    );
    float f = fbm(p + uWarp * r);

    // Velvety dark palette kept under bloom threshold so foreground CRT laser pops
    vec3 col = mix(uBg * 1.15, uColA * 0.24, smoothstep(0.18, 0.72, f));
    col = mix(col, uColB * 0.28, smoothstep(0.25, 0.85, length(q)));
    col = mix(col, uChordCol * 0.30, smoothstep(0.35, 0.92, r.x) * 0.65);

    // Soft silk ridge shimmer
    float ridge = smoothstep(0.56, 0.86, abs(f - 0.5) * 2.0);
    col += mix(uColA, uColB, r.y) * ridge * (0.06 + uSnare * 0.14 + uBass * 0.06);

    // Gentle edge vignette for clean HUD and CRT framing
    float vig = smoothstep(1.38, 0.18, length(uv * vec2(0.88, 1.12)));
    col *= (0.28 + 0.72 * vig);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const RIBBON_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAG = `
  precision highp float;

  varying vec2 vUv;
  uniform vec3 uColor;
  uniform float uIntensity;

  void main() {
    float dist = abs(vUv.y - 0.5) * 2.0;
    float edge = 1.0 - smoothstep(0.05, 1.0, dist);
    float core = 1.0 - smoothstep(0.0, 0.38, dist);
    vec3 col = mix(uColor * 1.15, vec3(1.0), core * 0.72);
    float alpha = (edge * 0.72 + core * 0.45) * uIntensity;
    gl_FragColor = vec4(col * uIntensity, clamp(alpha, 0.0, 1.0));
  }
`;

function createLaserRibbon(segments, initialColor) {
  const vertCount = (segments + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(segments * 6);

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    uvs[i * 4] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
    if (i < segments) {
      const base = i * 2;
      const idx = i * 6;
      indices[idx] = base;
      indices[idx + 1] = base + 1;
      indices[idx + 2] = base + 2;
      indices[idx + 3] = base + 1;
      indices[idx + 4] = base + 3;
      indices[idx + 5] = base + 2;
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  const mat = new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: initialColor.clone() },
      uIntensity: { value: 1.0 },
    },
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    posAttr,
    positions,
    mat,
    centers: new Float32Array((segments + 1) * 3),
    segments,
  };
}

export const plasmaLissajousPreset = {
  id: 'plasma-lissajous',
  name: 'Plasma & Lissajous CRT',
  description: 'Silky domain-warped fBM liquid plasma backdrop paired with a 3D harmonic Lissajous laser knot etched by live waveforms.',
  defaultTheme: {
    accent: '#00f5ff',
    accent2: '#ff66c4',
    bg: '#050614',
    bloomStrength: 0.46,
    cameraEnergy: 0.9,
  },
  inputs: [
    { id: 'kick', label: 'Knot Scale & Pulse', kind: 'scalar', roleHint: 'kick' },
    { id: 'snare', label: 'Plasma Silk Shimmer', kind: 'scalar', roleHint: 'snare' },
    { id: 'bass', label: 'Warp Depth Swell', kind: 'scalar', roleHint: 'low' },
    { id: 'leadNotes', label: 'Lissajous Harmonic Ratio', kind: 'notes', roleHint: 'lead' },
    { id: 'chordNotes', label: 'Plasma Color Current', kind: 'notes', roleHint: 'chords' },
    { id: 'driveL', label: 'Left Phase Drift', kind: 'scalar', roleHint: 'audioL', defaultWire: { gate: 0.08 } },
    { id: 'driveR', label: 'Right Phase Drift', kind: 'scalar', roleHint: 'audioR', defaultWire: { gate: 0.08 } },
    { id: 'modCurve', label: 'Knot Twist & Flow', kind: 'scalar', roleHint: 'curve' },
    { id: 'scopeWave', label: 'Laser Waveform Etch', kind: 'waveform', roleHint: 'vocalWave' },
  ],
  create({ scene, camera, theme }) {
    const root = new THREE.Group();
    scene.add(root);

    const colA = new THREE.Color(theme.accent);
    const colB = new THREE.Color(theme.accent2);
    const bgCol = new THREE.Color(theme.bg);
    const chordCol = colB.clone();
    const tmpCol = new THREE.Color();

    // 1) Silky domain-warped fBM plasma backdrop
    const plasmaMat = new THREE.ShaderMaterial({
      vertexShader: PLASMA_VERT,
      fragmentShader: PLASMA_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uAspect: { value: camera.aspect || 16 / 9 },
        uColA: { value: colA.clone() },
        uColB: { value: colB.clone() },
        uBg: { value: bgCol.clone() },
        uChordCol: { value: chordCol.clone() },
        uBass: { value: 0 },
        uSnare: { value: 0 },
        uWarp: { value: 1.45 },
      },
    });
    const plasmaQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), plasmaMat);
    plasmaQuad.frustumCulled = false;
    plasmaQuad.renderOrder = -1;
    root.add(plasmaQuad);

    // 2) Dual-trace 3D Vector CRT Lissajous Ribbons + subtle reticle
    const knotGroup = new THREE.Group();
    root.add(knotGroup);

    const reticleMat = new THREE.MeshBasicMaterial({
      color: colA.clone(),
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const reticle = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.02, 8, 96), reticleMat);
    knotGroup.add(reticle);

    const SEGMENTS = 220;
    const ribbonMain = createLaserRibbon(SEGMENTS, colA);
    const ribbonGhost = createLaserRibbon(SEGMENTS, colB);
    knotGroup.add(ribbonMain.mesh, ribbonGhost.mesh);

    // Pre-allocated scratch arrays for up to 4 active harmonic notes
    const hAmp = new Float32Array(4);
    const hFreq = new Float32Array(4);
    const hPhase = new Float32Array(4);

    function sampleWave(samples, u, t, rms) {
      if (samples && samples.length > 1) {
        const pos = u * (samples.length - 1);
        const i0 = Math.floor(pos);
        const i1 = Math.min(samples.length - 1, i0 + 1);
        const f = pos - i0;
        const s0 = Math.max(-1, Math.min(1, samples[i0] || 0));
        const s1 = Math.max(-1, Math.min(1, samples[i1] || 0));
        return s0 + (s1 - s0) * f;
      }
      return Math.sin(u * Math.PI * 12 + t * 5.2) * (0.12 + rms * 0.35);
    }

    function updateRibbon(rib, halfWidth, fx, fy, fz, px, py, pz, harmonicCount, waveSamples, t, rms, waveScale) {
      const segs = rib.segments;
      const centers = rib.centers;
      const positions = rib.positions;

      for (let i = 0; i <= segs; i++) {
        const uNorm = i / segs;
        const u = uNorm * Math.PI * 2;
        let x = Math.sin(fx * u + px) * 3.7;
        let y = Math.sin(fy * u + py) * 2.45;
        let z = Math.sin(fz * u + pz) * 2.3;

        // Harmonic petals from active leadNotes
        let petal = 0;
        for (let h = 0; h < harmonicCount; h++) {
          petal += Math.sin(hFreq[h] * u + hPhase[h]) * hAmp[h];
        }

        const wVal = sampleWave(waveSamples, uNorm, t, rms) * waveScale;
        const rLen = Math.hypot(x, y, z) || 1;
        const disp = petal + wVal;
        x += (x / rLen) * disp;
        y += (y / rLen) * disp;
        z += (z / rLen) * disp * 0.65;

        centers[i * 3] = x;
        centers[i * 3 + 1] = y;
        centers[i * 3 + 2] = z;
      }

      // Extrude ribbon width perpendicular to tangent & local Z view direction
      for (let i = 0; i <= segs; i++) {
        const iPrev = i === 0 ? segs - 1 : i - 1;
        const iNext = i === segs ? 1 : i + 1;
        const tx = centers[iNext * 3] - centers[iPrev * 3];
        const ty = centers[iNext * 3 + 1] - centers[iPrev * 3 + 1];
        // Cross(tangent, (0, 0, 1)) = (ty, -tx, 0)
        let nx = ty;
        let ny = -tx;
        let nLen = Math.hypot(nx, ny);
        if (nLen < 1e-4) {
          nx = 0;
          ny = 1;
          nLen = 1;
        }
        nx = (nx / nLen) * halfWidth;
        ny = (ny / nLen) * halfWidth;

        const cx = centers[i * 3];
        const cy = centers[i * 3 + 1];
        const cz = centers[i * 3 + 2];

        const v = i * 6;
        positions[v] = cx - nx;
        positions[v + 1] = cy - ny;
        positions[v + 2] = cz;
        positions[v + 3] = cx + nx;
        positions[v + 4] = cy + ny;
        positions[v + 5] = cz;
      }
      rib.posAttr.needsUpdate = true;
    }

    function setTheme(next) {
      colA.set(next.accent);
      colB.set(next.accent2);
      bgCol.set(next.bg);
      plasmaMat.uniforms.uColA.value.copy(colA);
      plasmaMat.uniforms.uColB.value.copy(colB);
      plasmaMat.uniforms.uBg.value.copy(bgCol);
      reticleMat.color.copy(colA);
    }

    function update(t, { values, smooth, notes, wave, master, theme: curTheme }) {
      const sKick = smooth?.kick ?? values.kick ?? 0;
      const snare = smooth?.snare ?? values.snare ?? 0;
      const sBass = smooth?.bass ?? values.bass ?? 0;
      const sL = smooth?.driveL ?? values.driveL ?? 0;
      const sR = smooth?.driveR ?? values.driveR ?? 0;
      const sMod = smooth?.modCurve ?? values.modCurve ?? 0;
      const rms = master?.rms || 0;
      const camEnergy = curTheme?.cameraEnergy ?? 0.9;

      // Chord note color tint for liquid plasma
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
        chordCol.copy(colB).lerp(tmpCol, Math.min(0.85, 0.28 + topChordEnv * 0.58));
      } else {
        chordCol.copy(colB);
      }

      plasmaMat.uniforms.uTime.value = t * 0.24;
      plasmaMat.uniforms.uAspect.value = camera.aspect || 16 / 9;
      plasmaMat.uniforms.uChordCol.value.copy(chordCol);
      plasmaMat.uniforms.uBass.value = sBass;
      plasmaMat.uniforms.uSnare.value = snare;
      plasmaMat.uniforms.uWarp.value = 1.52 + sBass * 0.18 + sMod * 0.14;

      // Extract up to 4 active leadNotes for harmonic petals & trace colors
      const leadList = notes.leadNotes || [];
      let hCount = 0;
      let topLeadEnv = 0;
      let mainColorHex = null;
      let ghostColorHex = null;
      for (let i = 0; i < leadList.length; i++) {
        const n = leadList[i];
        const env = n.env || 0;
        if (env > topLeadEnv) {
          topLeadEnv = env;
          if (n.color) mainColorHex = n.color;
        } else if (!ghostColorHex && n.color && n.color !== mainColorHex) {
          ghostColorHex = n.color;
        }
        if (hCount < 4) {
          const pc = (((n.key || 0) % 12) + 12) % 12;
          hAmp[hCount] = 0.26 * env * Math.min(1.25, n.boost ?? 1.0);
          hFreq[hCount] = 2 + (pc % 6);
          hPhase[hCount] = t * 0.65 + pc * 0.52;
          hCount++;
        }
      }

      const traces = Array.isArray(wave.scopeWave) ? wave.scopeWave : [];
      const wMain = traces[0]?.samples || null;
      const wGhost = traces[1]?.samples || wMain;

      if (mainColorHex) {
        tmpCol.set(mainColorHex);
        ribbonMain.mat.uniforms.uColor.value.copy(colA).lerp(tmpCol, Math.min(0.9, 0.35 + topLeadEnv * 0.55));
      } else {
        ribbonMain.mat.uniforms.uColor.value.copy(colA);
      }
      ribbonMain.mat.uniforms.uIntensity.value = 0.92 + topLeadEnv * 0.38 + snare * 0.16;

      if (ghostColorHex) {
        tmpCol.set(ghostColorHex);
        ribbonGhost.mat.uniforms.uColor.value.copy(colB).lerp(tmpCol, 0.75);
      } else if (traces[1]?.color) {
        ribbonGhost.mat.uniforms.uColor.value.set(traces[1].color);
      } else {
        ribbonGhost.mat.uniforms.uColor.value.copy(colB);
      }
      ribbonGhost.mat.uniforms.uIntensity.value = 0.65 + topChordEnv * 0.35 + snare * 0.12;

      const px = t * 0.48 + sL * 0.12;
      const py = t * 0.36 - sR * 0.12;
      const pz = t * 0.28 + sMod * 0.22;

      updateRibbon(ribbonMain, 0.085, 3, 2, 5, px, py, pz, hCount, wMain, t, rms, 0.38);
      updateRibbon(ribbonGhost, 0.055, 2, 3, 4, px + 0.75, py - 0.55, pz + 1.1, hCount, wGhost, t * 1.05, rms, 0.28);

      knotGroup.scale.setScalar(1 + sKick * 0.05 + sBass * 0.04);
      knotGroup.rotation.y = t * 0.2;
      knotGroup.rotation.x = Math.sin(t * 0.16) * 0.22;
      reticleMat.opacity = 0.12 + sKick * 0.08;

      camera.position.set(
        Math.sin(t * 0.2) * 1.4 * camEnergy,
        0.35 + Math.cos(t * 0.16) * 0.45 * camEnergy,
        13.2
      );
      camera.lookAt(0, -0.1, 0);
    }

    function dispose() {
      disposeObject(root);
      scene.remove(root);
    }

    return { setTheme, update, dispose };
  },
};
