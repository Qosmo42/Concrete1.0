/**
 * Preset 1: Neon Synthwave Stage
 * Scrolling perspective grid, glowing horizon sun, 25-key 3D MIDI laser keyboard,
 * curved live oscilloscope screen, stereo energy towers, and GPU starfield.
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

function makeKeyBeamMat(phase) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#00f5ff') },
      uOpacity: { value: 0 },
      uPhase: { value: phase },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uPhase;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float wave = 0.65 + 0.35 * sin(vUv.y * 14.0 - uTime * 20.0 + uPhase);
        float fade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
        float hot = exp(-vUv.y * 4.5) * 0.65;
        float fres = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.1);
        vec3 col = mix(uColor, vec3(1.0), clamp(hot, 0.0, 0.8));
        gl_FragColor = vec4(col, (fade * wave + hot * 0.4) * fres * uOpacity);
      }
    `,
  });
}

export const neonStagePreset = {
  id: 'neon-stage',
  name: 'Neon Synthwave Stage',
  description: 'Retro horizon grid, glowing sun, 25-key MIDI laser keyboard, live oscilloscope backdrop, and stereo towers.',
  defaultTheme: {
    accent: '#00f5ff',
    accent2: '#ff2a5f',
    bg: '#070a19',
    bloomStrength: 0.44,
    cameraEnergy: 1.0,
  },
  inputs: [
    { id: 'kick', label: 'Grid & Camera Kick', kind: 'scalar', roleHint: 'kick' },
    { id: 'snare', label: 'Sun & Rim Flash', kind: 'scalar', roleHint: 'snare' },
    { id: 'bass', label: 'Horizon Bass Swell', kind: 'scalar', roleHint: 'low' },
    { id: 'leadNotes', label: 'MIDI Keyboard', kind: 'notes', roleHint: 'lead' },
    { id: 'chordNotes', label: 'Tower Pad Glow', kind: 'notes', roleHint: 'chords' },
    { id: 'driveL', label: 'Left Stereo Tower', kind: 'scalar', roleHint: 'audioL', defaultWire: { gate: 0.1 } },
    { id: 'driveR', label: 'Right Stereo Tower', kind: 'scalar', roleHint: 'audioR', defaultWire: { gate: 0.1 } },
    { id: 'modCurve', label: 'Sun / Grid Sweep', kind: 'scalar', roleHint: 'curve' },
    { id: 'scopeWave', label: 'Oscilloscope Screen', kind: 'waveform', roleHint: 'vocalWave' },
  ],
  create({ scene, camera, theme }) {
    const root = new THREE.Group();
    scene.add(root);
    scene.fog = new THREE.FogExp2(theme.bg, 0.015);

    const colA = new THREE.Color(theme.accent);
    const colB = new THREE.Color(theme.accent2);
    const tmpNoteColor = new THREE.Color();

    const hemi = new THREE.HemisphereLight('#99ccff', '#1a0b2e', 0.55);
    const dir = new THREE.DirectionalLight('#ffffff', 0.9);
    dir.position.set(8, 16, 12);
    root.add(hemi, dir);

    // 1) Scrolling neon grid floor (GLSL)
    const gridMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: colA.clone() },
        uColorB: { value: colB.clone() },
        uPulse: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uPulse;
        varying vec2 vUv;
        void main() {
          vec2 p = vec2((vUv.x - 0.5) * 32.0, vUv.y * 32.0 - uTime * 2.8);
          vec2 g = abs(fract(p - 0.5) - 0.5) / max(fwidth(p), vec2(0.015));
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          float fade = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
          float center = 1.0 - clamp(abs(vUv.x - 0.5) * 2.2, 0.0, 1.0);
          vec3 col = mix(uColorB, uColorA, center * 0.8 + uPulse * 0.35);
          float alpha = line * fade * (0.55 + uPulse * 0.55);
          vec3 fill = mix(vec3(0.02, 0.03, 0.09), col * 0.14, fade * center);
          gl_FragColor = vec4(fill + col * alpha * 1.4, 0.96);
        }
      `,
    });
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(120, 120, 1, 1), gridMat);
    grid.rotation.x = -Math.PI / 2;
    grid.position.set(0, -1.8, -28);
    root.add(grid);

    // 2) Synthwave horizon sun with scanline stripes
    const sunMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uColorA: { value: colA.clone() },
        uColorB: { value: colB.clone() },
        uGlow: { value: 0.4 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uGlow;
        varying vec2 vUv;
        void main() {
          float y = vUv.y;
          vec3 col = mix(uColorB, vec3(1.0, 0.86, 0.35), smoothstep(0.15, 0.85, y));
          col = mix(col, uColorA, smoothstep(0.8, 1.0, y) * 0.35);
          float stripe = smoothstep(0.45, 0.52, sin(y * 38.0)) + step(0.55, y);
          float alpha = clamp(stripe, 0.0, 1.0) * (0.78 + uGlow * 0.22);
          gl_FragColor = vec4(col * (1.0 + uGlow * 0.35), alpha);
        }
      `,
    });
    const sun = new THREE.Mesh(new THREE.CircleGeometry(10.5, 48), sunMat);
    sun.position.set(0, 7.5, -48);
    root.add(sun);

    // 3) Curved live oscilloscope screen behind keyboard
    const scopeCanvas = document.createElement('canvas');
    scopeCanvas.width = 384;
    scopeCanvas.height = 128;
    const scopeCtx = scopeCanvas.getContext('2d');
    const scopeTex = new THREE.CanvasTexture(scopeCanvas);
    scopeTex.colorSpace = THREE.SRGBColorSpace;
    const scopeMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(12.5, 12.5, 4.2, 48, 1, true, Math.PI * 0.72, Math.PI * 0.56),
      new THREE.MeshBasicMaterial({
        map: scopeTex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      })
    );
    scopeMesh.position.set(0, 4.4, -3.5);
    root.add(scopeMesh);

    // 4) Starfield
    const starCount = 900;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 24634.6345;
      const s3 = Math.sin(i * 39.425) * 19283.4712;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);
      starPos[i * 3] = (r1 - 0.5) * 140;
      starPos[i * 3 + 1] = 2 + r2 * 45;
      starPos[i * 3 + 2] = -15 - r3 * 85;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: '#dbeafe', size: 0.42, transparent: true, opacity: 0.78 })
    );
    root.add(stars);

    // 5) 25-key 3D MIDI Laser Keyboard
    const kbGroup = new THREE.Group();
    kbGroup.position.set(0, 0.0, 2.2);
    root.add(kbGroup);

    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(10.6, 0.55, 2.3),
      new THREE.MeshStandardMaterial({ color: '#111624', metalness: 0.65, roughness: 0.3 })
    );
    chassis.position.y = -0.22;
    kbGroup.add(chassis);

    const numWhite = 15;
    const keySpan = 9.8;
    const kw = keySpan / numWhite;
    const semitonesWhite = [0, 2, 4, 5, 7, 9, 11];
    const whiteGeo = new THREE.BoxGeometry(kw * 0.88, 0.24, 1.8);
    const blackGeo = new THREE.BoxGeometry(kw * 0.58, 0.32, 1.1);
    const beamGeo = new THREE.CylinderGeometry(0.11, 0.28, 7.5, 10, 4, true);

    const byPC = Array.from({ length: 12 }, () => []);
    const allKeys = [];
    let kIdx = 0;

    function addKey(x, y, z, pc, isBlack) {
      const mat = new THREE.MeshStandardMaterial({
        color: isBlack ? '#101420' : '#edf2ff',
        emissive: '#000000',
        emissiveIntensity: 0,
        roughness: 0.22,
      });
      const mesh = new THREE.Mesh(isBlack ? blackGeo : whiteGeo, mat);
      mesh.position.set(x, y, z);
      kbGroup.add(mesh);

      const beamMat = makeKeyBeamMat(kIdx * 0.91);
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(x, 3.8, z);
      beam.visible = false;
      kbGroup.add(beam);

      const entry = { mesh, baseY: y, mat, beam, beamMat, idx: kIdx++ };
      byPC[pc].push(entry);
      allKeys.push(entry);
    }

    for (let i = 0; i < numWhite; i++) {
      const x = -keySpan / 2 + kw * (i + 0.5);
      const pc = semitonesWhite[i % 7];
      addKey(x, 0.14, 0.1, pc, false);
      if (i < numWhite - 1 && [0, 1, 3, 4, 5].includes(i % 7)) {
        addKey(-keySpan / 2 + kw * (i + 1.0), 0.3, -0.25, (pc + 1) % 12, true);
      }
    }

    // 6) Stereo L/R Energy Towers (12 stacked bars per side)
    const towerBarGeo = new THREE.BoxGeometry(1.4, 0.36, 1.4);
    const leftBars = [];
    const rightBars = [];
    for (let i = 0; i < 12; i++) {
      const lMat = new THREE.MeshStandardMaterial({
        color: colA.clone(),
        emissive: colA.clone(),
        emissiveIntensity: 0.4,
        roughness: 0.2,
      });
      const rMat = new THREE.MeshStandardMaterial({
        color: colB.clone(),
        emissive: colB.clone(),
        emissiveIntensity: 0.4,
        roughness: 0.2,
      });
      const lb = new THREE.Mesh(towerBarGeo, lMat);
      lb.position.set(-8.6, -1.2 + i * 0.55, -5.5);
      const rb = new THREE.Mesh(towerBarGeo, rMat);
      rb.position.set(8.6, -1.2 + i * 0.55, -5.5);
      root.add(lb, rb);
      leftBars.push({ mesh: lb, mat: lMat });
      rightBars.push({ mesh: rb, mat: rMat });
    }

    function setTheme(next) {
      colA.set(next.accent);
      colB.set(next.accent2);
      scene.fog.color.set(next.bg);
      gridMat.uniforms.uColorA.value.copy(colA);
      gridMat.uniforms.uColorB.value.copy(colB);
      sunMat.uniforms.uColorA.value.copy(colA);
      sunMat.uniforms.uColorB.value.copy(colB);
    }

    function update(t, { values, smooth, notes, wave, master, theme: curTheme }) {
      const kick = values.kick || 0;
      const snare = values.snare || 0;
      const bass = values.bass || 0;
      const sBass = smooth?.bass ?? bass;
      const driveL = values.driveL || 0;
      const driveR = values.driveR || 0;
      const modCurve = smooth?.modCurve ?? values.modCurve ?? 0;
      const chordCount = (notes.chordNotes || []).length;
      const camEnergy = curTheme?.cameraEnergy ?? 1.0;

      // Strictly monotonic grid scroll & gentle breathing (zero strobing!)
      gridMat.uniforms.uTime.value = t * 0.85;
      gridMat.uniforms.uPulse.value = kick * 0.35 + snare * 0.2 + modCurve * 0.25;
      sunMat.uniforms.uGlow.value = 0.22 + bass * 0.25 + snare * 0.22 + modCurve * 0.25;
      sun.scale.setScalar(1 + kick * 0.045 + bass * 0.04);
      sun.position.y = 7.2 + modCurve * 1.8;

      // Camera smooth orbital sway + calm bass breath (no sharp kick jolts)
      camera.position.set(
        Math.sin(t * 0.28) * 2.0 * camEnergy,
        3.6 + Math.cos(t * 0.22) * 0.4 * camEnergy,
        13.2 - sBass * 0.12 * camEnergy
      );
      camera.lookAt(0, 1.8, -5.0);

      // Update oscilloscope screen canvas with multi-trace colored waveforms
      scopeCtx.clearRect(0, 0, 384, 128);
      scopeCtx.fillStyle = 'rgba(4, 8, 22, 0.55)';
      scopeCtx.fillRect(0, 0, 384, 128);
      const traces = Array.isArray(wave.scopeWave) ? wave.scopeWave : [];
      if (traces.length > 0) {
        for (let ti = 0; ti < traces.length; ti++) {
          const tr = traces[ti];
          const wArr = tr.samples;
          if (!wArr || wArr.length < 2) continue;
          scopeCtx.beginPath();
          for (let i = 0; i < wArr.length; i++) {
            const u = i / (wArr.length - 1);
            const x = 16 + u * 352;
            const y = 64 + Math.max(-1, Math.min(1, wArr[i])) * 48;
            if (i === 0) scopeCtx.moveTo(x, y);
            else scopeCtx.lineTo(x, y);
          }
          scopeCtx.strokeStyle = tr.color || curTheme.accent;
          scopeCtx.lineWidth = 6;
          scopeCtx.globalAlpha = 0.32;
          scopeCtx.stroke();
          scopeCtx.globalAlpha = 0.95;
          scopeCtx.lineWidth = 2.6;
          scopeCtx.strokeStyle = ti === 0 ? '#ffffff' : (tr.color || curTheme.accent);
          scopeCtx.stroke();
        }
        scopeCtx.globalAlpha = 1;
      } else {
        scopeCtx.beginPath();
        const nPts = 32;
        for (let i = 0; i < nPts; i++) {
          const u = i / (nPts - 1);
          const x = 16 + u * 352;
          const amp = Math.sin(u * 14 + t * 6) * (0.14 + (master?.rms || 0) * 0.42) * Math.sin(u * Math.PI);
          const y = 64 + amp * 48;
          if (i === 0) scopeCtx.moveTo(x, y);
          else scopeCtx.lineTo(x, y);
        }
        scopeCtx.strokeStyle = curTheme.accent;
        scopeCtx.lineWidth = 6;
        scopeCtx.globalAlpha = 0.32;
        scopeCtx.stroke();
        scopeCtx.globalAlpha = 1;
        scopeCtx.lineWidth = 2.6;
        scopeCtx.strokeStyle = '#ffffff';
        scopeCtx.stroke();
      }
      scopeTex.needsUpdate = true;

      // Reset & light 25-key MIDI laser keyboard with per-route colors & boosts!
      for (let i = 0; i < allKeys.length; i++) {
        const k = allKeys[i];
        k.mesh.position.y = k.baseY;
        k.mat.emissive.setHex(0x000000);
        k.mat.emissiveIntensity = 0;
        k.beam.visible = false;
        k.beamMat.uniforms.uOpacity.value = 0;
      }

      const activeNotes = notes.leadNotes || [];
      for (let i = 0; i < activeNotes.length; i++) {
        const n = activeNotes[i];
        const pc = ((n.key % 12) + 12) % 12;
        const targets = byPC[pc];
        const boost = n.boost ?? 1.0;
        if (n.color) tmpNoteColor.set(n.color);
        else tmpNoteColor.copy(i % 2 === 0 ? colA : colB);

        for (let j = 0; j < targets.length; j++) {
          const k = targets[j];
          const op = (0.48 * n.env + modCurve * 0.14) * boost;
          if (op > k.beamMat.uniforms.uOpacity.value) {
            k.mesh.position.y = k.baseY - 0.12 * n.env;
            k.mat.emissive.copy(tmpNoteColor);
            k.mat.emissiveIntensity = Math.min(2.2, 1.55 * n.env * boost);
            k.beam.visible = true;
            k.beamMat.uniforms.uTime.value = t;
            k.beamMat.uniforms.uColor.value.copy(tmpNoteColor);
            k.beamMat.uniforms.uOpacity.value = Math.min(0.82, op);
            const h = 0.38 + n.env * 0.82 * Math.min(1.3, boost) + modCurve * 0.22;
            k.beam.scale.set(0.68 + n.env * 0.36, h, 0.68 + n.env * 0.36);
            k.beam.position.y = h * 3.7;
          }
        }
      }

      // Stereo L/R Energy Towers
      const padBoost = chordCount > 0 ? 0.25 : 0;
      for (let i = 0; i < 12; i++) {
        const threshold = i / 12;
        const litL = Math.max(0, Math.min(1, (driveL + padBoost * 0.4 - threshold) * 4));
        const litR = Math.max(0, Math.min(1, (driveR + padBoost * 0.4 - threshold) * 4));
        leftBars[i].mat.color.copy(colA).multiplyScalar(0.18 + litL * 0.9);
        leftBars[i].mat.emissive.copy(colA);
        leftBars[i].mat.emissiveIntensity = litL * 1.65;
        leftBars[i].mesh.scale.setScalar(0.92 + litL * 0.22);

        rightBars[i].mat.color.copy(colB).multiplyScalar(0.18 + litR * 0.9);
        rightBars[i].mat.emissive.copy(colB);
        rightBars[i].mat.emissiveIntensity = litR * 1.65;
        rightBars[i].mesh.scale.setScalar(0.92 + litR * 0.22);
      }
    }

    function dispose() {
      scopeTex.dispose();
      disposeObject(root);
      scene.remove(root);
    }

    return { setTheme, update, dispose };
  },
};
