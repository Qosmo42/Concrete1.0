/**
 * Demoscene Preset 4: Morphing Vectorballs
 * Amiga-inspired GPU InstancedMesh chrome spheres morphing smoothly across
 * 5 parametric 3D sculptures on DAW arrangement markers, with MIDI pitch-class ripples.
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

function smoothstep(edge0, edge1, x) {
  const k = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return k * k * (3 - 2 * k);
}

function buildShapes(count) {
  // 0) Torus (20 x 32 grid = 640)
  const torus = new Float32Array(count * 3);
  const rings = 20;
  const segs = Math.ceil(count / rings);
  for (let i = 0; i < count; i++) {
    const rIdx = Math.floor(i / segs);
    const sIdx = i % segs;
    const u = (sIdx / segs) * Math.PI * 2;
    const v = (rIdx / rings) * Math.PI * 2;
    const R = 3.6;
    const r = 1.45;
    torus[i * 3] = (R + r * Math.cos(v)) * Math.cos(u);
    torus[i * 3 + 1] = r * Math.sin(v) * 1.15;
    torus[i * 3 + 2] = (R + r * Math.cos(v)) * Math.sin(u);
  }

  // 1) Double Helix (2 intertwined strands + periodic cross-rungs)
  const helix = new Float32Array(count * 3);
  const rungCount = 16;
  const rungBalls = 8;
  const totalRungBalls = rungCount * rungBalls;
  const strandCount = count - totalRungBalls;
  for (let i = 0; i < count; i++) {
    if (i < strandCount) {
      const strand = i % 2;
      const frac = Math.floor(i / 2) / (strandCount * 0.5);
      const y = (frac - 0.5) * 7.4;
      const ang = frac * Math.PI * 5.2 + strand * Math.PI;
      const R = 2.35;
      helix[i * 3] = Math.cos(ang) * R;
      helix[i * 3 + 1] = y;
      helix[i * 3 + 2] = Math.sin(ang) * R;
    } else {
      const j = i - strandCount;
      const rIdx = Math.floor(j / rungBalls);
      const bIdx = j % rungBalls;
      const frac = (rIdx + 0.5) / rungCount;
      const y = (frac - 0.5) * 7.4;
      const ang = frac * Math.PI * 5.2;
      const span = ((bIdx + 0.5) / rungBalls - 0.5) * 2.0 * 2.2;
      helix[i * 3] = Math.cos(ang) * span;
      helix[i * 3 + 1] = y;
      helix[i * 3 + 2] = Math.sin(ang) * span;
    }
  }

  // 2) Fibonacci Geodesic Sphere
  const sphere = new Float32Array(count * 3);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const yNorm = 1 - (i / (count - 1)) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    const theta = goldenAngle * i;
    const R = 3.85;
    sphere[i * 3] = Math.cos(theta) * rad * R;
    sphere[i * 3 + 1] = yNorm * R;
    sphere[i * 3 + 2] = Math.sin(theta) * rad * R;
  }

  // 3) Twisted Mobius Ribbon
  const mobius = new Float32Array(count * 3);
  const strips = 8;
  const perStrip = Math.ceil(count / strips);
  for (let i = 0; i < count; i++) {
    const s = Math.floor(i / perStrip);
    const p = i % perStrip;
    const u = (p / perStrip) * Math.PI * 2;
    const v = ((s / (strips - 1)) - 0.5) * 2.0 * 1.55;
    const half = u * 0.5;
    const R = 3.7;
    const rad = R + v * Math.cos(half);
    mobius[i * 3] = rad * Math.cos(u);
    mobius[i * 3 + 1] = v * Math.sin(half) * 1.45;
    mobius[i * 3 + 2] = rad * Math.sin(u);
  }

  // 4) 4-Arm Spiral Galaxy
  const galaxy = new Float32Array(count * 3);
  const arms = 4;
  for (let i = 0; i < count; i++) {
    const arm = i % arms;
    const tNorm = Math.floor(i / arms) / (count / arms);
    const r = 0.25 + Math.pow(tNorm, 0.78) * 4.65;
    const spin = r * 0.92 + (arm / arms) * Math.PI * 2;
    const jitterS = Math.sin(i * 19.37) * 43758.5453;
    const j1 = (jitterS - Math.floor(jitterS)) - 0.5;
    const spread = j1 * (0.28 + tNorm * 0.42);
    const bulge = Math.exp(-r * r * 0.26) * 1.25;
    const vertWave = Math.sin(i * 7.13) * (0.18 + bulge * 0.55);
    galaxy[i * 3] = Math.cos(spin + spread * 0.3) * r;
    galaxy[i * 3 + 1] = vertWave;
    galaxy[i * 3 + 2] = Math.sin(spin + spread * 0.3) * r;
  }

  return [torus, helix, sphere, mobius, galaxy];
}

export const vectorballsPreset = {
  id: 'vectorballs',
  name: 'Morphing Vectorballs',
  description: 'Amiga-inspired 3D chrome vectorballs morphing across song sections (Torus, Helix, Sphere, Mobius, Galaxy) with MIDI pitch ripples.',
  defaultTheme: {
    accent: '#00f5ff',
    accent2: '#ff4d94',
    bg: '#050816',
    bloomStrength: 0.44,
    cameraEnergy: 1.0,
  },
  inputs: [
    { id: 'kick', label: 'Radial Spring Bounce', kind: 'scalar', roleHint: 'kick' },
    { id: 'snare', label: 'Rim Sparkle Flare', kind: 'scalar', roleHint: 'snare' },
    { id: 'bass', label: 'Sculpture Breath', kind: 'scalar', roleHint: 'low' },
    { id: 'leadNotes', label: 'MIDI Pitch Ripples', kind: 'notes', roleHint: 'lead' },
    { id: 'chordNotes', label: 'Harmonic Core Tint', kind: 'notes', roleHint: 'chords' },
    { id: 'driveL', label: 'Left Orbit Twist', kind: 'scalar', roleHint: 'audioL', defaultWire: { gate: 0.08 } },
    { id: 'driveR', label: 'Right Orbit Twist', kind: 'scalar', roleHint: 'audioR', defaultWire: { gate: 0.08 } },
    { id: 'modCurve', label: 'Morph & Axis Twist', kind: 'scalar', roleHint: 'curve' },
  ],
  create({ scene, camera, theme }) {
    const root = new THREE.Group();
    scene.add(root);
    scene.fog = new THREE.FogExp2(theme.bg, 0.022);

    const colA = new THREE.Color(theme.accent);
    const colB = new THREE.Color(theme.accent2);

    // Lighting for metallic chrome spheres
    const hemi = new THREE.HemisphereLight('#b8e4ff', '#160a2c', 0.75);
    const keyLight = new THREE.DirectionalLight('#ffffff', 1.15);
    keyLight.position.set(7, 10, 11);
    const ptA = new THREE.PointLight(colA, 18, 45, 1.3);
    ptA.position.set(-9, 4, 6);
    const ptB = new THREE.PointLight(colB, 18, 45, 1.3);
    ptB.position.set(9, -3, 6);
    root.add(hemi, keyLight, ptA, ptB);

    // Subtle counter-rotating wireframe geodesic cage for spatial depth
    const cageMat = new THREE.MeshBasicMaterial({
      color: colA.clone(),
      wireframe: true,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(7.2, 1), cageMat);
    root.add(cage);

    // 280 soft radial-dot depth stars
    const dotCanvas = document.createElement('canvas');
    dotCanvas.width = 64;
    dotCanvas.height = 64;
    const dCtx = dotCanvas.getContext('2d');
    const dGrad = dCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    dGrad.addColorStop(0, 'rgba(255,255,255,1)');
    dGrad.addColorStop(0.35, 'rgba(255,255,255,0.6)');
    dGrad.addColorStop(1, 'rgba(255,255,255,0)');
    dCtx.fillStyle = dGrad;
    dCtx.fillRect(0, 0, 64, 64);
    const dotTex = new THREE.CanvasTexture(dotCanvas);

    const starCount = 280;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 24634.6345;
      const s3 = Math.sin(i * 39.425) * 19283.4712;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const r3 = s3 - Math.floor(s3);
      starPos[i * 3] = (r1 - 0.5) * 48;
      starPos[i * 3 + 1] = (r2 - 0.5) * 28;
      starPos[i * 3 + 2] = -8 - r3 * 28;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#d8e8ff',
      map: dotTex,
      size: 0.45,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    root.add(stars);

    // 640 Chrome Vectorballs (single InstancedMesh draw call!)
    const COUNT = 640;
    const shapes = buildShapes(COUNT);
    const ballGeo = new THREE.SphereGeometry(0.165, 12, 10);
    const ballMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      metalness: 0.65,
      roughness: 0.18,
      emissive: '#0c1324',
      emissiveIntensity: 0.35,
    });
    const instMesh = new THREE.InstancedMesh(ballGeo, ballMat, COUNT);
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const baseColorA = new THREE.Color();
    const baseColorB = new THREE.Color();

    // Initialize instance matrices and color buffer upfront
    for (let i = 0; i < COUNT; i++) {
      dummy.position.set(shapes[0][i * 3], shapes[0][i * 3 + 1], shapes[0][i * 3 + 2]);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      instMesh.setMatrixAt(i, dummy.matrix);
      tmpColor.copy(colA).lerp(colB, i / (COUNT - 1));
      instMesh.setColorAt(i, tmpColor);
    }
    instMesh.instanceMatrix.needsUpdate = true;
    instMesh.instanceColor.needsUpdate = true;
    root.add(instMesh);

    // Pre-allocated per-pitch-class scratch arrays (zero per-frame allocations)
    const pcLeadEnv = new Float32Array(12);
    const pcLeadHasCol = new Uint8Array(12);
    const pcLeadCols = Array.from({ length: 12 }, () => new THREE.Color());
    const pcChordEnv = new Float32Array(12);
    const pcChordHasCol = new Uint8Array(12);
    const pcChordCols = Array.from({ length: 12 }, () => new THREE.Color());

    function setTheme(next) {
      colA.set(next.accent);
      colB.set(next.accent2);
      scene.fog.color.set(next.bg);
      ptA.color.copy(colA);
      ptB.color.copy(colB);
      cageMat.color.copy(colA);
    }

    function update(t, { engine, values, smooth, notes, timeInfo, theme: curTheme }) {
      const sKick = smooth?.kick ?? values.kick ?? 0;
      const snare = smooth?.snare ?? values.snare ?? 0;
      const sBass = smooth?.bass ?? values.bass ?? 0;
      const sL = smooth?.driveL ?? values.driveL ?? 0;
      const sR = smooth?.driveR ?? values.driveR ?? 0;
      const sMod = smooth?.modCurve ?? values.modCurve ?? 0;
      const camEnergy = curTheme?.cameraEnergy ?? 1.0;

      // Deterministic shape morph driven by DAW arrangement markers (or 8-bar phrases)
      const markerCount = engine?.markers?.length || 0;
      let prevIdx = 0;
      let curIdx = 0;
      let blend = 1;
      if (markerCount > 1) {
        const secIdx = Math.max(0, timeInfo?.sectionIndex ?? 0);
        curIdx = secIdx % shapes.length;
        prevIdx = Math.max(0, secIdx - 1) % shapes.length;
        blend = secIdx === 0 ? 1 : smoothstep(0, 1.0, timeInfo?.sectionBarOffset ?? 1);
      } else {
        const phrase = Math.max(0, ((timeInfo?.barFloat ?? 1) - 1) / 8);
        const rawIdx = Math.floor(phrase);
        curIdx = rawIdx % shapes.length;
        prevIdx = Math.max(0, rawIdx - 1) % shapes.length;
        blend = rawIdx === 0 ? 1 : smoothstep(0, 0.14, phrase - rawIdx);
      }

      // Collect per-pitch-class MIDI envelopes & colors
      pcLeadEnv.fill(0);
      pcLeadHasCol.fill(0);
      pcChordEnv.fill(0);
      pcChordHasCol.fill(0);

      const leadList = notes.leadNotes || [];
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
      }

      const chordList = notes.chordNotes || [];
      for (let i = 0; i < chordList.length; i++) {
        const n = chordList[i];
        const env = n.env || 0;
        const pc = (((n.key || 0) % 12) + 12) % 12;
        if (env > pcChordEnv[pc]) {
          pcChordEnv[pc] = env;
          if (n.color) {
            pcChordCols[pc].set(n.color);
            pcChordHasCol[pc] = 1;
          } else {
            pcChordHasCol[pc] = 0;
          }
        }
      }

      const sPrev = shapes[prevIdx];
      const sCur = shapes[curIdx];
      const rotY = t * 0.28;
      const rotX = t * 0.17;
      const cy = Math.cos(rotY);
      const sy = Math.sin(rotY);
      const cx = Math.cos(rotX);
      const sx = Math.sin(rotX);
      const breath = 1 + sBass * 0.06 + sKick * 0.06;

      baseColorA.copy(colA);
      baseColorB.copy(colB);

      for (let i = 0; i < COUNT; i++) {
        const i3 = i * 3;
        const bx = sPrev[i3] + (sCur[i3] - sPrev[i3]) * blend;
        const by = sPrev[i3 + 1] + (sCur[i3 + 1] - sPrev[i3 + 1]) * blend;
        const bz = sPrev[i3 + 2] + (sCur[i3 + 2] - sPrev[i3 + 2]) * blend;

        // Gentle helical Y-twist modulated by smoothed stereo envelopes & modCurve
        const twist = (sMod * 0.32 + (bx < 0 ? -sL : sR) * 0.18) * (by * 0.14);
        const ct = Math.cos(twist);
        const st = Math.sin(twist);
        let x = bx * ct - bz * st;
        let y = by;
        let z = bx * st + bz * ct;

        // Monotonic sculpture rotation (Y then X)
        const rx = x * cy - z * sy;
        const rz = x * sy + z * cy;
        x = rx;
        const ry = y * cx - rz * sx;
        z = y * sx + rz * cx;
        y = ry;

        const pc = i % 12;
        const leadEnv = pcLeadEnv[pc];
        const chordEnv = pcChordEnv[pc];
        const radScale = breath + leadEnv * 0.07;

        const len = Math.hypot(x, y, z) || 1;
        const push = leadEnv * 0.28;
        x = x * radScale + (x / len) * push;
        y = y * radScale + (y / len) * push;
        z = z * radScale + (z / len) * push;

        const wave = 0.5 + 0.5 * Math.sin(t * 2.1 + i * 0.11);
        const sc = 0.85 + 0.15 * wave + leadEnv * 0.55 + snare * 0.12;

        dummy.position.set(x, y, z);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        instMesh.setMatrixAt(i, dummy.matrix);

        // Base gradient tinted gently by chordNotes, popped brightly on active leadNotes
        const gradMix = 0.5 + 0.5 * Math.sin(i * 0.045 + t * 0.2);
        tmpColor.copy(baseColorA).lerp(baseColorB, gradMix);
        if (chordEnv > 0.02 && pcChordHasCol[pc]) {
          tmpColor.lerp(pcChordCols[pc], Math.min(0.65, chordEnv * 0.65));
        }
        if (leadEnv > 0.02) {
          if (pcLeadHasCol[pc]) {
            tmpColor.lerp(pcLeadCols[pc], Math.min(0.95, 0.35 + leadEnv * 0.65));
          }
          tmpColor.multiplyScalar(1.0 + leadEnv * 1.15);
        }
        instMesh.setColorAt(i, tmpColor);
      }
      instMesh.instanceMatrix.needsUpdate = true;
      instMesh.instanceColor.needsUpdate = true;

      cage.rotation.y = -t * 0.1;
      cage.rotation.x = t * 0.07;
      cageMat.opacity = 0.08 + sBass * 0.05;
      stars.rotation.z = t * 0.015;

      ptA.intensity = 16 + sL * 12 + snare * 6;
      ptB.intensity = 16 + sR * 12 + snare * 6;

      camera.position.set(
        Math.sin(t * 0.24) * 2.1 * camEnergy,
        0.8 + Math.cos(t * 0.19) * 0.65 * camEnergy,
        13.6
      );
      camera.lookAt(0, -0.25, 0);
    }

    function dispose() {
      dotTex.dispose();
      disposeObject(root);
      scene.remove(root);
    }

    return { setTheme, update, dispose };
  },
};
