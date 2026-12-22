/**
 * Preset 3: Celestial Warp Tunnel
 * Flying through 12 rotating octagonal neon portal rings with orbiting crystal prisms,
 * expanding sub-bass shockwave halo, and stereo L/R spark streams.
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

export const warpTunnelPreset = {
  id: 'warp-tunnel',
  name: 'Celestial Warp Tunnel',
  description: 'Rotating octagonal neon portals, central 3D geodesic core beacon with 12 pitch-class spokes, orbiting crystals, and stereo warp streaks.',
  defaultTheme: {
    accent: '#00e5ff',
    accent2: '#c060ff',
    bg: '#050714',
    bloomStrength: 0.48,
    cameraEnergy: 1.0,
  },
  inputs: [
    { id: 'kick', label: 'Portal Surge & Shockwave', kind: 'scalar', roleHint: 'kick' },
    { id: 'snare', label: 'Crystal Flare', kind: 'scalar', roleHint: 'snare' },
    { id: 'bass', label: 'Portal Bass Breath', kind: 'scalar', roleHint: 'low' },
    { id: 'leadNotes', label: 'Core Beacon Pulse', kind: 'notes', roleHint: 'lead' },
    { id: 'chordNotes', label: 'Crystal Shimmer', kind: 'notes', roleHint: 'chords' },
    { id: 'driveL', label: 'Left Warp Streaks', kind: 'scalar', roleHint: 'audioL', defaultWire: { gate: 0.1 } },
    { id: 'driveR', label: 'Right Warp Streaks', kind: 'scalar', roleHint: 'audioR', defaultWire: { gate: 0.1 } },
    { id: 'modCurve', label: 'Tunnel Twist & Roll', kind: 'scalar', roleHint: 'curve' },
  ],
  create({ scene, camera, theme }) {
    const root = new THREE.Group();
    scene.add(root);
    scene.fog = new THREE.FogExp2(theme.bg, 0.012);

    const colA = new THREE.Color(theme.accent);
    const colB = new THREE.Color(theme.accent2);
    const tmpTintA = new THREE.Color();
    const tmpTintB = new THREE.Color();

    const hemi = new THREE.HemisphereLight('#aaddff', '#16092e', 0.45);
    const light = new THREE.PointLight('#cceeff', 14, 90, 1.5);
    light.position.set(0, 0, -26);
    root.add(hemi, light);

    // 1) 12 Rotating Octagonal Portal Rings
    const portalCount = 12;
    const spacing = 8.5;
    const totalSpan = portalCount * spacing;
    const outerGeo = new THREE.TorusGeometry(6.2, 0.19, 8, 8);
    const innerGeo = new THREE.TorusGeometry(5.6, 0.06, 6, 8);
    const portals = [];

    for (let i = 0; i < portalCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? colA.clone() : colB.clone(),
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const innerMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? colB.clone().lerp(colA, 0.5) : colA.clone().lerp(colB, 0.5),
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const g = new THREE.Group();
      g.add(new THREE.Mesh(outerGeo, mat), new THREE.Mesh(innerGeo, innerMat));
      const z0 = -i * spacing;
      g.position.set(0, 0, z0);
      root.add(g);
      portals.push({ group: g, mat, innerMat, z0, idx: i });
    }

    // 2) 28 Orbiting Crystal Prisms
    const crystalGeo = new THREE.OctahedronGeometry(0.62, 0);
    const cMatA = new THREE.MeshStandardMaterial({
      color: colA.clone(),
      emissive: colA.clone(),
      emissiveIntensity: 0.8,
      metalness: 0.5,
      roughness: 0.18,
    });
    const cMatB = new THREE.MeshStandardMaterial({
      color: colB.clone(),
      emissive: colB.clone(),
      emissiveIntensity: 0.8,
      metalness: 0.5,
      roughness: 0.18,
    });
    const crystals = [];
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(crystalGeo, i % 2 === 0 ? cMatA : cMatB);
      const ang = (i / 28) * Math.PI * 2 * 3;
      const rad = 7.4 + (i % 4) * 1.1;
      const z0 = -((i / 28) * totalSpan);
      mesh.scale.set(0.7, 1.8, 0.7);
      root.add(mesh);
      crystals.push({ mesh, ang, rad, z0, idx: i });
    }

    // 3) Central 3D Geodesic Core Beacon + 12-Semitone Harmonic Halo Spokes
    const beaconGroup = new THREE.Group();
    beaconGroup.position.set(0, 0, -11);
    root.add(beaconGroup);

    const coreGeo = new THREE.IcosahedronGeometry(1.12, 1);
    const coreMat = new THREE.MeshStandardMaterial({
      color: colA.clone(),
      emissive: colA.clone(),
      emissiveIntensity: 0.35,
      metalness: 0.35,
      roughness: 0.32,
      flatShading: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    beaconGroup.add(coreMesh);

    const cageGeo = new THREE.IcosahedronGeometry(1.56, 1);
    const cageMat = new THREE.MeshBasicMaterial({
      color: colB.clone(),
      wireframe: true,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cageMesh = new THREE.Mesh(cageGeo, cageMat);
    beaconGroup.add(cageMesh);

    const spokeGeo = new THREE.BoxGeometry(0.18, 0.95, 0.18);
    const spokes = [];
    for (let pc = 0; pc < 12; pc++) {
      const angle = (pc / 12) * Math.PI * 2;
      const baseCol = pc % 2 === 0 ? colA : colB;
      const mat = new THREE.MeshStandardMaterial({
        color: baseCol.clone(),
        emissive: baseCol.clone(),
        emissiveIntensity: 0.36,
        metalness: 0.25,
        roughness: 0.28,
      });
      const mesh = new THREE.Mesh(spokeGeo, mat);
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);
      mesh.position.set(dirX * 2.15, dirY * 2.15, 0);
      mesh.rotation.z = angle - Math.PI / 2;
      beaconGroup.add(mesh);
      spokes.push({ mesh, mat, dirX, dirY, pc });
    }
    const spokeEnvs = new Float32Array(12);
    const spokeHasColor = new Uint8Array(12);
    const spokeRouteColors = Array.from({ length: 12 }, () => new THREE.Color());

    // 4) Expanding Sub-Bass Shockwave Halo
    const shockMat = new THREE.MeshBasicMaterial({
      color: colA.clone(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shock = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.15, 48), shockMat);
    shock.position.set(0, 0, -12);
    root.add(shock);

    // 5) Stereo L/R Starfield Warp Streaks (soft radial glowing orbs)
    const dotCanvas = document.createElement('canvas');
    dotCanvas.width = 64;
    dotCanvas.height = 64;
    const dCtx = dotCanvas.getContext('2d');
    const dGrad = dCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    dGrad.addColorStop(0, 'rgba(255,255,255,1)');
    dGrad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    dGrad.addColorStop(1, 'rgba(255,255,255,0)');
    dCtx.fillStyle = dGrad;
    dCtx.fillRect(0, 0, 64, 64);
    const dotTex = new THREE.CanvasTexture(dotCanvas);

    const streakCount = 120;
    const makeStreakSide = (sideSign, col) => {
      const pos = new Float32Array(streakCount * 3);
      const seeds = [];
      for (let i = 0; i < streakCount; i++) {
        const s1 = Math.sin(i * 19.19 + sideSign) * 43758.5453;
        const s2 = Math.sin(i * 41.73 - sideSign) * 19384.2341;
        const r1 = s1 - Math.floor(s1);
        const r2 = s2 - Math.floor(s2);
        seeds.push({
          x: sideSign * (2.6 + r1 * 5.8),
          y: (r2 - 0.5) * 8.5,
          z0: -((i / streakCount) * totalSpan),
        });
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        color: col.clone(),
        map: dotTex,
        size: 0.52,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pts = new THREE.Points(geo, mat);
      root.add(pts);
      return { pts, geo, pos, mat, seeds };
    };
    const streakL = makeStreakSide(-1, colA);
    const streakR = makeStreakSide(1, colB);

    function setTheme(next) {
      colA.set(next.accent);
      colB.set(next.accent2);
      scene.fog.color.set(next.bg);
      cMatA.color.copy(colA);
      cMatA.emissive.copy(colA);
      cMatB.color.copy(colB);
      cMatB.emissive.copy(colB);
      coreMat.color.copy(colA);
      coreMat.emissive.copy(colA);
      cageMat.color.copy(colB);
      for (let i = 0; i < spokes.length; i++) {
        const sp = spokes[i];
        const baseCol = sp.pc % 2 === 0 ? colA : colB;
        sp.mat.color.copy(baseCol);
        sp.mat.emissive.copy(baseCol);
      }
      shockMat.color.copy(colA);
      streakL.mat.color.copy(colA);
      streakR.mat.color.copy(colB);
      for (const p of portals) p.mat.color.copy(p.idx % 2 === 0 ? colA : colB);
    }

    function update(t, { values, smooth, notes, theme: curTheme }) {
      const kick = values.kick || 0;
      const snare = values.snare || 0;
      const bass = values.bass || 0;
      const sBass = smooth?.bass ?? bass;
      const driveL = values.driveL || 0;
      const driveR = values.driveR || 0;
      const modCurve = smooth?.modCurve ?? values.modCurve ?? 0;
      const leadList = notes.leadNotes || [];
      const chordList = notes.chordNotes || [];
      let leadEnv = 0;
      let leadTopColor = null;
      let chordEnv = 0;
      spokeEnvs.fill(0);
      spokeHasColor.fill(0);
      for (let i = 0; i < leadList.length; i++) {
        const n = leadList[i];
        const env = n.env || 0;
        if (env > leadEnv) {
          leadEnv = env;
          leadTopColor = n.color || null;
        }
        const key = typeof n.key === 'number' ? n.key : 0;
        const pc = ((key % 12) + 12) % 12;
        if (env > spokeEnvs[pc]) {
          spokeEnvs[pc] = env;
          if (n.color) {
            spokeRouteColors[pc].set(n.color);
            spokeHasColor[pc] = 1;
          } else {
            spokeHasColor[pc] = 0;
          }
        }
      }
      for (let i = 0; i < chordList.length; i++) chordEnv = Math.max(chordEnv, chordList[i].env || 0);
      const camEnergy = curTheme?.cameraEnergy ?? 1.0;

      // Calm, strictly monotonic cruise speed -> ZERO teleporting or strobing!
      const scrollZ = t * 9.0;
      const scaleBreath = 1 + bass * 0.08 + kick * 0.06;
      for (let i = 0; i < portals.length; i++) {
        const p = portals[i];
        const z = (((p.z0 + scrollZ) % totalSpan) + totalSpan) % totalSpan - totalSpan + 10;
        p.group.position.z = z;
        p.group.rotation.z =
          (t * 0.16 + modCurve * 0.6) * (p.idx % 2 === 0 ? 1 : -1) + p.idx * 0.25;
        p.group.scale.setScalar(scaleBreath);
        const prox = Math.max(0, 1 - Math.abs(z) / totalSpan);
        p.mat.opacity = 0.25 + prox * 0.45 + kick * 0.12;
        p.innerMat.opacity = Math.min(0.28, 0.08 + prox * 0.14 + leadEnv * 0.12);
      }

      // Gently tint orbiting crystals with active MIDI route colors (zero harsh flashing)
      if (chordList.length > 0 && chordList[0].color) {
        tmpTintA.set(chordList[0].color);
        cMatA.color.copy(colA).lerp(tmpTintA, 0.45);
        cMatA.emissive.copy(cMatA.color);
      } else {
        cMatA.color.copy(colA);
        cMatA.emissive.copy(colA);
      }
      if (leadList.length > 0 && leadList[0].color) {
        tmpTintB.set(leadList[0].color);
        cMatB.color.copy(colB).lerp(tmpTintB, 0.45);
        cMatB.emissive.copy(cMatB.color);
      } else {
        cMatB.color.copy(colB);
        cMatB.emissive.copy(colB);
      }
      cMatA.emissiveIntensity = 0.55 + snare * 0.4 + chordEnv * 0.35;
      cMatB.emissiveIntensity = 0.55 + snare * 0.4 + leadEnv * 0.35;

      for (let i = 0; i < crystals.length; i++) {
        const cr = crystals[i];
        const z = (((cr.z0 + scrollZ * 0.85) % totalSpan) + totalSpan) % totalSpan - totalSpan + 10;
        const a = cr.ang + t * 0.2 + modCurve * 0.5;
        cr.mesh.position.set(Math.cos(a) * cr.rad, Math.sin(a) * cr.rad, z);
        cr.mesh.rotation.set(t * 0.45 + cr.idx, t * 0.65, 0);
      }

      shock.scale.setScalar(1.8 + (1 - kick) * 0.95);
      shockMat.opacity = kick * 0.3;

      // Update Central 3D Core Beacon & 12-Semitone Harmonic Halo Spokes (calm, zero strobing)
      beaconGroup.rotation.y = t * 0.32;
      beaconGroup.rotation.x = t * 0.22;
      cageMesh.rotation.y = -t * 0.55;
      cageMesh.rotation.x = -t * 0.38;

      const coreScale = 0.94 + leadEnv * 0.24 + kick * 0.08;
      coreMesh.scale.setScalar(coreScale);
      if (leadTopColor) {
        tmpTintA.set(leadTopColor);
        coreMat.color.copy(colA).lerp(tmpTintA, Math.min(0.85, 0.3 + leadEnv * 0.55));
        coreMat.emissive.copy(coreMat.color);
      } else {
        coreMat.color.copy(colA);
        coreMat.emissive.copy(colA);
      }
      coreMat.emissiveIntensity = 0.28 + leadEnv * 0.62 + kick * 0.08;
      cageMat.opacity = 0.32 + leadEnv * 0.18 + bass * 0.1;

      for (let i = 0; i < 12; i++) {
        const sp = spokes[i];
        const env = spokeEnvs[i];
        const s = 0.5 + env * 1.45;
        const r = 1.82 + 0.475 * s;
        sp.mesh.position.set(sp.dirX * r, sp.dirY * r, 0);
        sp.mesh.scale.set(1, s, 1);

        const baseCol = sp.pc % 2 === 0 ? colA : colB;
        if (spokeHasColor[i]) {
          sp.mat.color.copy(baseCol).lerp(spokeRouteColors[i], Math.min(1, 0.4 + env * 0.6));
        } else {
          sp.mat.color.copy(baseCol);
        }
        sp.mat.emissive.copy(sp.mat.color);
        sp.mat.emissiveIntensity = 0.3 + env * 0.85;
      }

      const updateStreak = (st, drive) => {
        for (let i = 0; i < st.seeds.length; i++) {
          const sd = st.seeds[i];
          const z = (((sd.z0 + scrollZ * 1.25) % totalSpan) + totalSpan) % totalSpan - totalSpan + 10;
          st.pos[i * 3] = sd.x;
          st.pos[i * 3 + 1] = sd.y;
          st.pos[i * 3 + 2] = z;
        }
        st.geo.attributes.position.needsUpdate = true;
        st.mat.opacity = 0.32 + drive * 0.45;
        st.mat.size = 0.42 + drive * 0.26;
      };
      updateStreak(streakL, driveL);
      updateStreak(streakR, driveR);

      camera.position.set(
        Math.sin(t * 0.28) * 0.9 * camEnergy,
        Math.cos(t * 0.22) * 0.6 * camEnergy,
        12 - sBass * 0.12 * camEnergy
      );
      camera.lookAt(Math.sin(t * 0.2) * 0.45, Math.cos(t * 0.18) * 0.32, -28);
      camera.rotation.z = (Math.sin(t * 0.2) * 0.08 + modCurve * 0.16) * camEnergy;
    }

    function dispose() {
      dotTex.dispose();
      disposeObject(root);
      scene.remove(root);
    }

    return { setTheme, update, dispose };
  },
};
