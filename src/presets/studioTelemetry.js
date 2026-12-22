/**
 * Preset 2: Studio Telemetry
 * Crisp dark producer showcase: 3D circular 16-band spectrum ring, glowing multi-octave
 * MIDI note ring/waterfall, central oscilloscope ribbon, drum shockwaves, and stereo arcs.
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

export const studioTelemetryPreset = {
  id: 'studio-telemetry',
  name: 'Studio Telemetry',
  description: 'Circular 16-band spectrum ring, live oscilloscope ribbon, multi-track MIDI waterfall, and concentric drum shockwaves.',
  defaultTheme: {
    accent: '#38f9d7',
    accent2: '#9b7dff',
    bg: '#060912',
    bloomStrength: 0.36,
    cameraEnergy: 0.85,
  },
  inputs: [
    { id: 'kick', label: 'Inner Shockwave Ring', kind: 'scalar', roleHint: 'kick' },
    { id: 'snare', label: 'Outer Snare Halo', kind: 'scalar', roleHint: 'snare' },
    { id: 'bass', label: 'Core Energy Pulse', kind: 'scalar', roleHint: 'low' },
    { id: 'leadNotes', label: 'Lead Note Pillars', kind: 'notes', roleHint: 'lead' },
    { id: 'chordNotes', label: 'Chord Pad Pillars', kind: 'notes', roleHint: 'chords' },
    { id: 'driveL', label: 'Left Arc Meter', kind: 'scalar', roleHint: 'audioL', defaultWire: { gate: 0.08 } },
    { id: 'driveR', label: 'Right Arc Meter', kind: 'scalar', roleHint: 'audioR', defaultWire: { gate: 0.08 } },
    { id: 'modCurve', label: 'Ring Tilt / Hue', kind: 'scalar', roleHint: 'curve' },
    { id: 'scopeWave', label: 'Center Oscilloscope', kind: 'waveform', roleHint: 'vocalWave' },
  ],
  create({ scene, camera, theme }) {
    const root = new THREE.Group();
    scene.add(root);

    const colA = new THREE.Color(theme.accent);
    const colB = new THREE.Color(theme.accent2);
    const tmpNoteColor = new THREE.Color();

    const hemi = new THREE.HemisphereLight('#b0e0ff', '#0a0e1a', 0.55);
    const key = new THREE.DirectionalLight('#ffffff', 0.85);
    key.position.set(6, 12, 10);
    root.add(hemi, key);

    // 1) Circular 3D 16-band spectrum ring (mirrored to 32 bars)
    const ringGroup = new THREE.Group();
    root.add(ringGroup);

    const barCount = 32;
    const barGeo = new THREE.BoxGeometry(0.28, 1.0, 0.28);
    const specBars = [];
    for (let i = 0; i < barCount; i++) {
      const ang = (i / barCount) * Math.PI * 2;
      const mat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? colA.clone() : colB.clone(),
        emissive: i % 2 === 0 ? colA.clone() : colB.clone(),
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
      const mesh = new THREE.Mesh(barGeo, mat);
      const r = 4.5;
      mesh.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      mesh.rotation.y = -ang;
      ringGroup.add(mesh);
      specBars.push({ mesh, mat, bandIdx: i % 16, ang });
    }

    // 2) Inner kick & outer snare shockwave rings
    const kickRingMat = new THREE.MeshBasicMaterial({
      color: colA.clone(),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const kickRing = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.09, 10, 64), kickRingMat);
    kickRing.rotation.x = Math.PI / 2;
    root.add(kickRing);

    const snareRingMat = new THREE.MeshBasicMaterial({
      color: colB.clone(),
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const snareRing = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.08, 10, 72), snareRingMat);
    snareRing.rotation.x = Math.PI / 2;
    root.add(snareRing);

    // 3) Glowing Central Oscilloscope Ribbon (Line + subtle glow clone)
    const scopePts = 32;
    const scopePos = new Float32Array(scopePts * 3);
    const scopeGeo = new THREE.BufferGeometry();
    scopeGeo.setAttribute('position', new THREE.BufferAttribute(scopePos, 3));
    const scopeMat = new THREE.LineBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.95,
    });
    const scopeLine = new THREE.Line(scopeGeo, scopeMat);
    root.add(scopeLine);

    // 4) Stereo L/R Arc Meters flanking the ring
    const arcLMat = new THREE.MeshBasicMaterial({
      color: colA.clone(),
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
    });
    const arcRMat = new THREE.MeshBasicMaterial({
      color: colB.clone(),
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
    });
    const arcGeo = new THREE.TorusGeometry(7.2, 0.14, 10, 48, Math.PI * 0.45);
    const arcL = new THREE.Mesh(arcGeo, arcLMat);
    arcL.rotation.z = Math.PI * 0.77;
    const arcR = new THREE.Mesh(arcGeo, arcRMat);
    arcR.rotation.z = -Math.PI * 0.22;
    root.add(arcL, arcR);

    // 5) 24-slot MIDI note pillar arc centered behind the spectrum ring
    const midiGroup = new THREE.Group();
    midiGroup.position.set(0, -0.35, -4.6);
    root.add(midiGroup);
    const pillarGeo = new THREE.BoxGeometry(0.36, 1.0, 0.36);
    const midiPillars = [];
    const arcRadius = 7.2;
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#1b2438',
        emissive: '#1b2438',
        emissiveIntensity: 0.08,
        roughness: 0.25,
      });
      const m = new THREE.Mesh(pillarGeo, mat);
      const u = i / 23 - 0.5;
      const arcAngle = u * Math.PI * 0.58;
      const x = Math.sin(arcAngle) * arcRadius;
      const z = (arcRadius - Math.cos(arcAngle) * arcRadius) * 0.65;
      m.position.set(x, 0.21, z);
      m.rotation.y = -arcAngle;
      m.scale.set(1, 0.42, 1);
      midiGroup.add(m);
      midiPillars.push({ mesh: m, mat });
    }

    function setTheme(next) {
      colA.set(next.accent);
      colB.set(next.accent2);
      kickRingMat.color.copy(colA);
      snareRingMat.color.copy(colB);
      arcLMat.color.copy(colA);
      arcRMat.color.copy(colB);
    }

    function update(t, { values, smooth, notes, wave, master, theme: curTheme }) {
      const kick = values.kick || 0;
      const snare = values.snare || 0;
      const bass = values.bass || 0;
      const sBass = smooth?.bass ?? bass;
      const driveL = values.driveL || 0;
      const driveR = values.driveR || 0;
      const modCurve = smooth?.modCurve ?? values.modCurve ?? 0;
      const camEnergy = curTheme?.cameraEnergy ?? 0.85;

      ringGroup.rotation.y = t * 0.22;
      ringGroup.rotation.x = 0.25 + modCurve * 0.35;

      const bands = master?.bands;
      for (let i = 0; i < specBars.length; i++) {
        const sb = specBars[i];
        const bVal = bands ? bands[sb.bandIdx] || 0.08 : 0.12 + bass * 0.5;
        const h = 0.45 + bVal * 4.4;
        sb.mesh.scale.set(1, h, 1);
        sb.mesh.position.y = h * 0.5 - 1.5;
        const c = i % 2 === 0 ? colA : colB;
        sb.mat.color.copy(c);
        sb.mat.emissive.copy(c);
        sb.mat.emissiveIntensity = 0.45 + bVal * 1.45;
      }

      kickRing.scale.setScalar(0.95 + kick * 0.42 + bass * 0.14);
      kickRingMat.opacity = 0.22 + kick * 0.42;
      snareRing.scale.setScalar(0.94 + snare * 0.28);
      snareRingMat.opacity = 0.18 + snare * 0.38;

      arcL.scale.setScalar(0.94 + driveL * 0.22);
      arcLMat.opacity = 0.25 + driveL * 0.62;
      arcR.scale.setScalar(0.94 + driveR * 0.22);
      arcRMat.opacity = 0.25 + driveR * 0.62;

      const traces = Array.isArray(wave.scopeWave) ? wave.scopeWave : [];
      const primaryTrace = traces[0];
      const wArr = primaryTrace?.samples;
      const hasWave = wArr && wArr.length > 1;
      scopeMat.color.set(primaryTrace?.color || '#ffffff');
      for (let i = 0; i < scopePts; i++) {
        const u = i / (scopePts - 1);
        const yVal = hasWave
          ? Math.max(-1, Math.min(1, wArr[i]))
          : Math.sin(u * 12 + t * 6.5) * (0.16 + (master?.rms || 0) * 0.45) * Math.sin(u * Math.PI);
        scopePos[i * 3] = (u - 0.5) * 6.4;
        scopePos[i * 3 + 1] = yVal * 1.75;
        scopePos[i * 3 + 2] = 0;
      }
      scopeGeo.attributes.position.needsUpdate = true;

      // Update MIDI note pillars from multi-color leadNotes + chordNotes
      for (let i = 0; i < midiPillars.length; i++) {
        const p = midiPillars[i];
        p.mesh.scale.set(1, 0.42, 1);
        p.mesh.position.y = 0.21;
        p.mat.color.setHex(0x1b2438);
        p.mat.emissive.setHex(0x1b2438);
        p.mat.emissiveIntensity = 0.08;
      }
      const applyNotes = (list, fallbackColor, defaultBoost) => {
        if (!list) return;
        for (let i = 0; i < list.length; i++) {
          const n = list[i];
          const slot = (((n.key - 48) % 24) + 24) % 24;
          const p = midiPillars[slot];
          const b = n.boost ?? 1.0;
          const h = 0.55 + n.env * defaultBoost * Math.min(1.4, b);
          if (h > p.mesh.scale.y) {
            if (n.color) tmpNoteColor.set(n.color);
            else tmpNoteColor.copy(fallbackColor);
            const w = 1 + n.env * 0.18;
            p.mesh.scale.set(w, h, w);
            p.mesh.position.y = h * 0.5;
            p.mat.color.copy(tmpNoteColor);
            p.mat.emissive.copy(tmpNoteColor);
            p.mat.emissiveIntensity = Math.min(1.75, 0.35 + n.env * 1.25 * b);
          }
        }
      };
      applyNotes(notes.chordNotes, colB, 2.6);
      applyNotes(notes.leadNotes, colA, 4.2);

      camera.position.set(
        Math.sin(t * 0.22) * 1.55 * camEnergy,
        3.2 + Math.cos(t * 0.18) * 0.6 * camEnergy,
        13.5 - sBass * 0.12 * camEnergy
      );
      camera.lookAt(0, 0.3, 0);
    }

    function dispose() {
      disposeObject(root);
      scene.remove(root);
    }

    return { setTheme, update, dispose };
  },
};
