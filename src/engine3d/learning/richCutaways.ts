/**
 * CircuitLoft — Phase 17 Rich Internal 3D Silicon & Physical X-Ray Cutaways
 *
 * Renders authentic, high-craft internal engineering anatomy inside EVERY translucent X-Ray component
 * shell in the 32-lesson 3D Learning Studio:
 * - Logic & MSI DIP-14/DIP-16 ICs (74HC08, 74HC74, 74HC90, CD4511, CD4026): reflective iridescent
 *   dark-blue silicon die + etched glowing CMOS circuit CanvasTexture + 14/16 arched 24k gold bond
 *   wires + converging silver-copper leadframe fingers!
 * - 7-Segment (5161AS/BCD-4) & RGB LED: internal parabolic reflector cups, individual glowing R/G/B
 *   semiconductor dies + gold wirebonds, and COB CMOS decoder die!
 * - Sensors, Power, Switches, Motors, Displays & MCUs: 6 stacked AAAA alkaline cells inside 9V battery,
 *   3-pole copper armature + curved N/S magnets + brass commutator + carbon brushes inside FA-130 motor,
 *   piezo discs + acoustic horns inside HC-SR04, 13.56 MHz gold spiral RF antenna + MFRC522 die inside
 *   RC522, capacitive gold comb + ASIC inside DHT22, copper thermal slug + pass die inside LM7805,
 *   serpentine CdS track inside LDR, sintered oxide pellet inside NTC, brass wiper inside switches,
 *   brass reduction gear train + copper solenoid inside SG90/Relay, COG driver stack inside LCD/OLED,
 *   and exposed CPU/Flash silicon dies + bond wires + Wi-Fi meander antenna inside Arduino & ESP32!
 */

import * as THREE from 'three';
import type { ComponentLesson } from '../../core/learning';
import type { AnatomyControlValues, AnatomyPhysicsInput } from '../ComponentAnatomy3D';

export interface RichCutawayRig {
  group: THREE.Group;
  setCutaway: (value: number) => void;
  applyPhysics: (p: AnatomyPhysicsInput, controls: AnatomyControlValues) => void;
  update: (dt: number) => boolean;
  dispose: () => void;
}

/** Generate a crisp etched iridescent dark-blue silicon wafer die texture (reusable for DIP-8/14/16 & MCUs!) */
export function createSiliconDieCanvasTexture(
  label: string,
  accentColor = '#38bdf8',
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Iridescent monocrystalline silicon wafer base gradient
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0.0, '#0a1f4a');
  bg.addColorStop(0.35, '#12336e');
  bg.addColorStop(0.68, '#0f2857');
  bg.addColorStop(1.0, '#1a3f7a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle photolithography reticle grid
  ctx.strokeStyle = 'rgba(96, 165, 250, 0.22)';
  ctx.lineWidth = 1.5;
  for (let p = 32; p < size; p += 32) {
    ctx.beginPath();
    ctx.moveTo(p, 24);
    ctx.lineTo(p, size - 24);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(24, p);
    ctx.lineTo(size - 24, p);
    ctx.stroke();
  }

  // Functional logic / SRAM / analog macro blocks with bright copper-gold & cyan metal-2 bus routing
  const blocks: Array<[number, number, number, number, string]> = [
    [62, 62, 170, 155, 'rgba(56, 189, 248, 0.24)'],
    [276, 62, 174, 155, 'rgba(167, 139, 250, 0.24)'],
    [62, 260, 170, 188, 'rgba(34, 211, 238, 0.22)'],
    [276, 260, 174, 188, 'rgba(251, 191, 36, 0.20)'],
  ];
  for (const [bx, by, bw, bh, fill] of blocks) {
    ctx.fillStyle = fill;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.2;
    ctx.strokeRect(bx, by, bw, bh);
    // Fine CMOS transistor cell stripes inside each macro block
    ctx.fillStyle = 'rgba(224, 242, 254, 0.28)';
    for (let ry = by + 12; ry < by + bh - 10; ry += 14) {
      ctx.fillRect(bx + 10, ry, bw - 20, 4);
    }
  }

  // Central metal-3 interconnect spine
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3;
  for (let offset = -12; offset <= 12; offset += 8) {
    ctx.beginPath();
    ctx.moveTo(size * 0.5 + offset, 48);
    ctx.lineTo(size * 0.5 + offset, size - 48);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(48, size * 0.5 + offset);
    ctx.lineTo(size - 48, size * 0.5 + offset);
    ctx.stroke();
  }

  // Perimeter aluminum/gold wirebond pads
  ctx.fillStyle = '#fde68a';
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const t = 58 + i * ((size - 116) / 7);
    for (const py of [16, size - 32]) {
      ctx.fillRect(t - 8, py, 16, 16);
      ctx.strokeRect(t - 8, py, 16, 16);
    }
  }

  // Tiny center laser die ID watermark
  ctx.fillStyle = 'rgba(240, 249, 255, 0.92)';
  ctx.font = 'bold 26px "Consolas", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 14), size * 0.5, size * 0.5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

class CutawayBuilder {
  readonly group = new THREE.Group();
  readonly geos: THREE.BufferGeometry[] = [];
  readonly mats: THREE.Material[] = [];
  readonly texes: THREE.Texture[] = [];
  readonly activeGlowMats: Array<{ mat: THREE.MeshStandardMaterial; base: number; boost: number }> = [];
  readonly thermalMats: THREE.MeshStandardMaterial[] = [];
  readonly spinNodes: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; ratio: number }> = [];
  rgbDieMats: { r?: THREE.MeshStandardMaterial; g?: THREE.MeshStandardMaterial; b?: THREE.MeshStandardMaterial } = {};
  switchWiper: { obj: THREE.Object3D; baseX: number; travelX: number } | null = null;
  relayArmature: { obj: THREE.Object3D; restRotZ: number; activeRotZ: number } | null = null;
  servoGears: Array<{ obj: THREE.Object3D; ratio: number }> = [];
  private servoCurAngle = 0;
  private servoTargetAngle = 0;
  private motorOmega = 0;
  private animPhase = 0;
  private pulseMats: Array<{ mat: THREE.MeshBasicMaterial; baseOp: number }> = [];

  constructor(name: string) {
    this.group.name = name;
  }

  trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  trackMat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  trackTex<T extends THREE.Texture>(t: T): T {
    this.texes.push(t);
    return t;
  }

  addMesh(geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh {
    const m = new THREE.Mesh(this.trackGeo(geo), mat);
    m.name = name;
    m.renderOrder = 10;
    this.group.add(m);
    return m;
  }

  addGlow(mat: THREE.MeshStandardMaterial, base: number, boost: number): void {
    this.activeGlowMats.push({ mat, base, boost });
  }

  addPulse(mat: THREE.MeshBasicMaterial, baseOp: number): void {
    this.pulseMats.push({ mat, baseOp });
  }

  toRig(): RichCutawayRig {
    let disposed = false;
    return {
      group: this.group,
      setCutaway: (value: number) => {
        this.group.visible = value > 0.04;
      },
      applyPhysics: (p: AnatomyPhysicsInput, controls: AnatomyControlValues) => {
        const activeFactor = p.burnedOut
          ? 0
          : THREE.MathUtils.clamp(
              Math.max(
                p.ledBrightness,
                p.fluxIntensity,
                p.channelConductance,
                Math.abs(p.outputV) / 5.0,
                typeof controls.voltageV === 'number' ? Math.abs(controls.voltageV) / 9.0 : 0,
                controls.inputA || controls.inputB || controls.bit0 || controls.closed ? 0.85 : 0.35
              ),
              0.18,
              1.0
            );
        const heat = THREE.MathUtils.clamp((p.tempC - 42) / Math.max(25, p.maxTempC - 42), 0, 1);

        for (const g of this.activeGlowMats) {
          g.mat.emissiveIntensity = p.burnedOut ? 0.04 : g.base + activeFactor * g.boost;
        }
        for (const tm of this.thermalMats) {
          if (p.burnedOut) {
            tm.emissive.setHex(0x7c2d12);
            tm.emissiveIntensity = 0.45;
          } else if (heat > 0.05) {
            tm.emissive.setRGB(0.95 * heat, 0.25 * heat, 0.04);
            tm.emissiveIntensity = 0.2 + heat * 1.1;
          } else {
            tm.emissive.setHex(0x000000);
            tm.emissiveIntensity = 0;
          }
        }

        if (this.rgbDieMats.r && this.rgbDieMats.g && this.rgbDieMats.b) {
          const r = typeof controls.redPct === 'number' ? controls.redPct / 100 : 0.9;
          const g = typeof controls.greenPct === 'number' ? controls.greenPct / 100 : 0.85;
          const b = typeof controls.bluePct === 'number' ? controls.bluePct / 100 : 0.95;
          this.rgbDieMats.r.emissiveIntensity = p.burnedOut ? 0 : 0.25 + r * 1.35;
          this.rgbDieMats.g.emissiveIntensity = p.burnedOut ? 0 : 0.25 + g * 1.15;
          this.rgbDieMats.b.emissiveIntensity = p.burnedOut ? 0 : 0.25 + b * 1.45;
        }

        if (this.switchWiper) {
          const closed = Boolean(controls.closed ?? controls.position ?? controls.bit0);
          this.switchWiper.obj.position.x =
            this.switchWiper.baseX + (closed ? this.switchWiper.travelX : -this.switchWiper.travelX);
        }

        if (this.relayArmature) {
          const energized = Boolean(controls.closed ?? controls.coilOn ?? p.fluxIntensity > 0.3);
          this.relayArmature.obj.rotation.z = energized
            ? this.relayArmature.activeRotZ
            : this.relayArmature.restRotZ;
        }

        if (this.spinNodes.length > 0) {
          const v = typeof controls.voltageV === 'number' ? controls.voltageV : p.outputV || 5;
          this.motorOmega = p.burnedOut ? 0 : THREE.MathUtils.clamp(v * 3.4, -28, 28);
        }

        if (this.servoGears.length > 0) {
          const deg = typeof controls.angleDeg === 'number' ? controls.angleDeg : 90;
          this.servoTargetAngle = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(deg, 0, 180) - 90);
        }
      },
      update: (dt: number) => {
        if (disposed || !this.group.visible) return false;
        let dirty = false;
        if (this.spinNodes.length > 0 && Math.abs(this.motorOmega) > 0.15) {
          for (const sn of this.spinNodes) {
            sn.obj.rotation[sn.axis] =
              (sn.obj.rotation[sn.axis] + this.motorOmega * sn.ratio * dt) % (Math.PI * 2);
          }
          dirty = true;
        }
        if (this.servoGears.length > 0) {
          const diff = this.servoTargetAngle - this.servoCurAngle;
          if (Math.abs(diff) > 0.002) {
            this.servoCurAngle += diff * Math.min(1, dt * 12);
            for (const g of this.servoGears) {
              g.obj.rotation.y = this.servoCurAngle * g.ratio;
            }
            dirty = true;
          }
        }
        if (this.pulseMats.length > 0) {
          this.animPhase += dt * 3.2;
          const wave = 0.5 + 0.5 * Math.sin(this.animPhase);
          for (const pm of this.pulseMats) {
            pm.mat.opacity = pm.baseOp * (0.55 + 0.45 * wave);
          }
          dirty = true;
        }
        return dirty;
      },
      dispose: () => {
        disposed = true;
        this.group.parent?.remove(this.group);
        for (const g of this.geos) g.dispose();
        for (const m of this.mats) m.dispose();
        for (const t of this.texes) t.dispose();
        this.geos.length = 0;
        this.mats.length = 0;
        this.texes.length = 0;
      },
    };
  }
}

/** Shared helper: build a rich DIP-14 / DIP-16 monolithic silicon die + gold bond wires + silver leadframe */
function populateDipIcSilicon(
  b: CutawayBuilder,
  center: THREE.Vector3,
  size: THREE.Vector3,
  pinCount: 14 | 16,
  dieLabel: string,
  maxAniso: number
): void {
  const halfCols = pinCount / 2;
  const sx = size.x;
  const sy = size.y;
  const sz = size.z;

  const silverLeadMat = b.trackMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.94 })
  );
  const copperPaddleMat = b.trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.24, metalness: 0.92 })
  );
  const goldMat = b.trackMat(
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.14, metalness: 0.98 })
  );
  const dieTex = b.trackTex(createSiliconDieCanvasTexture(dieLabel, '#38bdf8', maxAniso));
  const dieMat = b.trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: dieTex,
      emissive: new THREE.Color(0x38bdf8),
      emissiveMap: dieTex,
      emissiveIntensity: 0.65,
      roughness: 0.14,
      metalness: 0.72,
    })
  );
  b.addGlow(dieMat, 0.45, 0.85);

  const dieW = sx * 0.28;
  const dieD = sz * 0.34;
  const dieH = Math.max(sy * 0.14, 0.00028);
  const cy = center.y + sy * 0.04;

  // Copper/silver central die-attach flag paddle
  const paddle = b.addMesh(
    new THREE.BoxGeometry(dieW * 1.24, dieH * 0.55, dieD * 1.22),
    copperPaddleMat,
    'Inner_DiePaddle'
  );
  paddle.position.set(center.x, cy - dieH * 0.65, center.z);

  // Reflective dark-blue iridescent silicon wafer die with etched CMOS gate pattern
  const die = b.addMesh(new THREE.BoxGeometry(dieW, dieH, dieD), dieMat, 'Inner_SiliconDie');
  die.position.set(center.x, cy, center.z);

  // Converging silver-copper leadframe fingers & arched 24k gold bond wires (14 or 16!)
  const fingerR = Math.max(sx * 0.008, 0.00011);
  const wireR = Math.max(sx * 0.0032, 0.000042);
  const xSpan = sx * 0.82;

  for (const side of [-1, 1] as const) {
    for (let i = 0; i < halfCols; i++) {
      const frac = halfCols > 1 ? i / (halfCols - 1) - 0.5 : 0;
      const outerX = center.x + frac * xSpan;
      const outerZ = center.z + side * sz * 0.44;
      const tipX = center.x + frac * dieW * 1.55;
      const tipZ = center.z + side * Math.max(dieD * 0.78, sz * 0.21);
      const padX = center.x + frac * dieW * 0.82;
      const padZ = center.z + side * dieD * 0.42;

      const pOuter = new THREE.Vector3(outerX, cy - dieH * 0.55, outerZ);
      const pTip = new THREE.Vector3(tipX, cy - dieH * 0.4, tipZ);
      const pPad = new THREE.Vector3(padX, cy + dieH * 0.52, padZ);

      b.addMesh(
        new THREE.TubeGeometry(new THREE.LineCurve3(pOuter, pTip), 2, fingerR, 5, false),
        silverLeadMat,
        `Inner_Leadframe_${side > 0 ? 'S' : 'N'}_${i}`
      );

      const archMid = new THREE.Vector3(
        (pTip.x + pPad.x) * 0.5,
        cy + dieH * 1.85,
        (pTip.z + pPad.z) * 0.5
      );
      b.addMesh(
        new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(pTip, archMid, pPad), 10, wireR, 5, false),
        goldMat,
        `Inner_GoldBond_${side > 0 ? 'S' : 'N'}_${i}`
      );
    }
  }
}

/** Build a lesson-specific rich internal 3D cutaway inside `glbModel`'s local body bounding box */
export function buildRichInternalCutaway(
  lesson: ComponentLesson,
  glbModel: THREE.Group,
  manifestEntry: ReturnType<typeof import('../AssetLoader').AssetLoader.getManifestAssetByGlb>,
  maxAnisotropy: number
): RichCutawayRig {
  const b = new CutawayBuilder(`RichCutaway_${lesson.id}`);

  // Compute exact local bounding box of the component body (excluding pin legs when possible)
  glbModel.updateMatrixWorld(true);
  const bodyNodes = new Set(manifestEntry?.bodyNodeNames ?? []);
  const leadNodes = new Set(manifestEntry?.leadNodeNames ?? []);
  const localBox = new THREE.Box3();
  const invRoot = new THREE.Matrix4().copy(glbModel.matrixWorld).invert();
  const tmpBox = new THREE.Box3();

  glbModel.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    if (leadNodes.has(obj.name)) return;
    const low = obj.name.toLowerCase();
    if (bodyNodes.size > 0 && !bodyNodes.has(obj.name)) return;
    if (bodyNodes.size === 0 && (low.includes('pin') || low.includes('lead'))) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;
    tmpBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld).applyMatrix4(invRoot);
    localBox.union(tmpBox);
  });

  if (localBox.isEmpty()) {
    localBox.setFromObject(glbModel);
  }
  const center = localBox.getCenter(new THREE.Vector3());
  const size = localBox.getSize(new THREE.Vector3());
  const sx = Math.max(size.x, 0.004);
  const sy = Math.max(size.y, 0.0025);
  const sz = Math.max(size.z, 0.004);

  switch (lesson.id) {
    // 1. LOGIC & MSI DIP-14 / DIP-16 ICs: Silicon die + etched CMOS traces + 14/16 gold bond wires!
    case 'logic-gates':
      populateDipIcSilicon(b, center, size, 14, '74HC08 AND', maxAnisotropy);
      break;
    case 'flipflop-74hc74':
      populateDipIcSilicon(b, center, size, 14, '74HC74 D-FF', maxAnisotropy);
      break;
    case 'counter-74hc90':
      populateDipIcSilicon(b, center, size, 14, '74HC90 BCD', maxAnisotropy);
      break;
    case 'decoder-cd4511':
      populateDipIcSilicon(b, center, size, 16, 'CD4511 DEC', maxAnisotropy);
      break;
    case 'counter-cd4026':
      populateDipIcSilicon(b, center, size, 16, 'CD4026 CNT', maxAnisotropy);
      break;

    // 2. 7-SEGMENT DISPLAYS (5161AS & BCD-4): 8 reflector cups + LED dies + COB CMOS decoder die!
    case 'seven-seg-5161as': {
      const pcbMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x0f5132, roughness: 0.55, metalness: 0.15 })
      );
      const cupMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.85 })
      );
      const ledDieMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xff2222,
          emissive: new THREE.Color(0xff2020),
          emissiveIntensity: 1.15,
          roughness: 0.2,
        })
      );
      b.addGlow(ledDieMat, 0.65, 0.85);
      const goldMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.16, metalness: 0.96 })
      );
      const dieTex = b.trackTex(createSiliconDieCanvasTexture('BCD4 COB', '#22d3ee', maxAnisotropy));
      const cobMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          map: dieTex,
          emissive: new THREE.Color(0x22d3ee),
          emissiveMap: dieTex,
          emissiveIntensity: 0.55,
          roughness: 0.18,
          metalness: 0.7,
        })
      );

      // Internal FR4 substrate PCB at bottom of display module
      const pcb = b.addMesh(new THREE.BoxGeometry(sx * 0.84, sy * 0.1, sz * 0.84), pcbMat, 'Inner_7SegPcb');
      pcb.position.set(center.x, center.y - sy * 0.26, center.z);

      // Integrated COB CMOS BCD decoder silicon die centered on internal PCB
      const cob = b.addMesh(new THREE.BoxGeometry(sx * 0.26, sy * 0.12, sz * 0.18), cobMat, 'Inner_CobDie');
      cob.position.set(center.x, center.y - sy * 0.16, center.z);

      // 8 parabolic reflector cavities + tiny glowing LED semiconductor chips + micro gold bonds
      const cupCoords: Array<[number, number]> = [
        [0, -0.30], [0.24, -0.15], [0.24, 0.15], [0, 0.30],
        [-0.24, 0.15], [-0.24, -0.15], [0, 0], [0.34, 0.30],
      ];
      for (let i = 0; i < cupCoords.length; i++) {
        const [fx, fz] = cupCoords[i];
        const px = center.x + fx * sx;
        const pz = center.z + fz * sz;
        const cup = b.addMesh(
          new THREE.CylinderGeometry(sx * 0.085, sx * 0.045, sy * 0.28, 12, 1, true),
          cupMat,
          `Inner_SegReflector_${i}`
        );
        cup.position.set(px, center.y + sy * 0.02, pz);

        const chip = b.addMesh(
          new THREE.BoxGeometry(sx * 0.045, sy * 0.06, sx * 0.045),
          ledDieMat,
          `Inner_SegDie_${i}`
        );
        chip.position.set(px, center.y - sy * 0.14, pz);

        const bond = b.addMesh(
          new THREE.TubeGeometry(
            new THREE.QuadraticBezierCurve3(
              new THREE.Vector3(px, center.y - sy * 0.11, pz),
              new THREE.Vector3((px + center.x) * 0.5, center.y + sy * 0.04, (pz + center.z) * 0.5),
              new THREE.Vector3(center.x + fx * sx * 0.25, center.y - sy * 0.11, center.z + fz * sz * 0.2)
            ),
            8,
            Math.max(sx * 0.005, 0.00005),
            5,
            false
          ),
          goldMat,
          `Inner_SegBond_${i}`
        );
        void bond;
      }
      break;
    }

    // 3. RGB LED: 3 parabolic reflector cups + 3 separate glowing R/G/B dies + fine gold wirebonds!
    case 'rgb-led': {
      const cupMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.96 })
      );
      const goldMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.14, metalness: 0.98 })
      );
      const rMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: new THREE.Color(0xff1414), emissiveIntensity: 1.25 })
      );
      const gMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x059624, emissive: new THREE.Color(0x00dc38), emissiveIntensity: 1.15 })
      );
      const bMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, emissive: new THREE.Color(0x1060ff), emissiveIntensity: 1.35 })
      );
      b.rgbDieMats = { r: rMat, g: gMat, b: bMat };

      const specs = [
        { x: -sx * 0.17, mat: rMat, name: 'R' },
        { x: 0, mat: gMat, name: 'G' },
        { x: sx * 0.17, mat: bMat, name: 'B' },
      ];
      const baseY = center.y - sy * 0.12;
      for (const s of specs) {
        const cup = b.addMesh(
          new THREE.CylinderGeometry(sx * 0.085, sx * 0.048, sy * 0.11, 14),
          cupMat,
          `Inner_RgbCup_${s.name}`
        );
        cup.position.set(center.x + s.x, baseY, center.z);

        const die = b.addMesh(
          new THREE.BoxGeometry(sx * 0.068, sy * 0.048, sx * 0.068),
          s.mat,
          `Inner_RgbDie_${s.name}`
        );
        die.position.set(center.x + s.x, baseY + sy * 0.065, center.z);

        const post = b.addMesh(
          new THREE.BoxGeometry(sx * 0.032, sy * 0.22, sx * 0.025),
          cupMat,
          `Inner_RgbPost_${s.name}`
        );
        post.position.set(center.x + s.x * 1.15, baseY - sy * 0.16, center.z + sz * 0.16);

        b.addMesh(
          new THREE.TubeGeometry(
            new THREE.QuadraticBezierCurve3(
              new THREE.Vector3(center.x + s.x, baseY + sy * 0.088, center.z),
              new THREE.Vector3(center.x + s.x * 1.08, baseY + sy * 0.22, center.z + sz * 0.09),
              new THREE.Vector3(center.x + s.x * 1.15, baseY - sy * 0.05, center.z + sz * 0.16)
            ),
            10,
            Math.max(sx * 0.008, 0.00004),
            5,
            false
          ),
          goldMat,
          `Inner_RgbBond_${s.name}`
        );
      }
      break;
    }

    // 4. LDR (GL5528): Alumina ceramic disc + serpentine CdS photo-track + silver interdigitated comb!
    case 'ldr-gl5528': {
      const ceramicMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.65, metalness: 0.05 })
      );
      const cdsMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xd97706,
          emissive: new THREE.Color(0xf59e0b),
          emissiveIntensity: 0.65,
          roughness: 0.35,
          metalness: 0.25,
        })
      );
      b.addGlow(cdsMat, 0.35, 1.0);
      const silverMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.94 })
      );

      const disc = b.addMesh(
        new THREE.CylinderGeometry(sx * 0.38, sx * 0.38, sy * 0.35, 24),
        ceramicMat,
        'Inner_LdrCeramic'
      );
      disc.position.copy(center);

      // Serpentine CdS ribbon winding back and forth across top of ceramic substrate
      const pts: THREE.Vector3[] = [];
      const zigRows = 5;
      for (let i = 0; i < zigRows; i++) {
        const fz = (i / (zigRows - 1) - 0.5) * sz * 0.56;
        const xA = center.x + (i % 2 === 0 ? -sx * 0.26 : sx * 0.26);
        const xB = center.x + (i % 2 === 0 ? sx * 0.26 : -sx * 0.26);
        pts.push(new THREE.Vector3(xA, center.y + sy * 0.22, center.z + fz));
        pts.push(new THREE.Vector3(xB, center.y + sy * 0.22, center.z + fz));
      }
      b.addMesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, Math.max(sx * 0.028, 0.00012), 6, false),
        cdsMat,
        'Inner_CdsSerpentineTrack'
      );

      // Interdigitated metallic silver electrode combs
      for (const side of [-1, 1] as const) {
        const bar = b.addMesh(
          new THREE.BoxGeometry(sx * 0.06, sy * 0.14, sz * 0.58),
          silverMat,
          `Inner_LdrElectrode_${side}`
        );
        bar.position.set(center.x + side * sx * 0.30, center.y + sy * 0.22, center.z);
      }
      break;
    }

    // 5. NTC THERMISTOR: Sintered Mn-Ni-Co oxide ceramic bead pellet + silvered disc electrodes!
    case 'ntc-mf52': {
      const oxideMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x334155,
          roughness: 0.42,
          metalness: 0.58,
        })
      );
      b.thermalMats.push(oxideMat);
      const silverMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.95 })
      );

      const pellet = b.addMesh(
        new THREE.CylinderGeometry(sx * 0.34, sx * 0.34, sz * 0.36, 20),
        oxideMat,
        'Inner_NtcOxidePellet'
      );
      pellet.rotation.x = Math.PI / 2;
      pellet.position.copy(center);

      for (const s of [-1, 1] as const) {
        const plate = b.addMesh(
          new THREE.CylinderGeometry(sx * 0.32, sx * 0.32, sz * 0.07, 20),
          silverMat,
          `Inner_NtcPlate_${s}`
        );
        plate.rotation.x = Math.PI / 2;
        plate.position.set(center.x, center.y, center.z + s * sz * 0.21);
      }
      break;
    }

    // 6. LM7805 REGULATOR: Solid copper thermal slug + large power-transistor silicon die + heavy bond wires!
    case 'reg-lm7805': {
      const copperMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.22, metalness: 0.94 })
      );
      const goldMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.16, metalness: 0.96 })
      );
      const dieTex = b.trackTex(createSiliconDieCanvasTexture('LM7805 PASS', '#f59e0b', maxAnisotropy));
      const dieMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          map: dieTex,
          emissive: new THREE.Color(0xf59e0b),
          emissiveMap: dieTex,
          emissiveIntensity: 0.55,
          roughness: 0.16,
          metalness: 0.72,
        })
      );
      b.addGlow(dieMat, 0.35, 0.85);
      b.thermalMats.push(copperMat);

      const slug = b.addMesh(
        new THREE.BoxGeometry(sx * 0.76, sy * 0.52, sz * 0.28),
        copperMat,
        'Inner_CopperThermalSlug'
      );
      slug.position.set(center.x, center.y - sy * 0.08, center.z - sz * 0.14);

      const passDie = b.addMesh(
        new THREE.BoxGeometry(sx * 0.36, sy * 0.24, sz * 0.14),
        dieMat,
        'Inner_PowerPassDie'
      );
      passDie.position.set(center.x, center.y - sy * 0.1, center.z + sz * 0.06);

      for (const side of [-1, 0, 1] as const) {
        const p0 = new THREE.Vector3(center.x + side * sx * 0.12, center.y - sy * 0.1, center.z + sz * 0.13);
        const p1 = new THREE.Vector3(center.x + side * sx * 0.24, center.y - sy * 0.32, center.z + sz * 0.06);
        const mid = new THREE.Vector3(
          (p0.x + p1.x) * 0.5,
          (p0.y + p1.y) * 0.5 + sy * 0.04,
          center.z + sz * 0.24
        );
        b.addMesh(
          new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p0, mid, p1), 10, Math.max(sx * 0.015, 0.00012), 6, false),
          goldMat,
          `Inner_PowerBond_${side}`
        );
      }
      break;
    }

    // 7. 9V ALKALINE BATTERY: 6 stacked cylindrical alkaline AAAA cells (2×3) + series nickel busbars!
    case 'battery-9v': {
      const brassCanMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd4a343, roughness: 0.26, metalness: 0.9 })
      );
      const steelCapMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.22, metalness: 0.94 })
      );
      const redBandMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.1 })
      );
      const busMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.96 })
      );

      const cellR = Math.min(sx * 0.135, sz * 0.21);
      const cellH = sy * 0.72;
      const cellCenters: Array<[number, number]> = [];
      for (let ix = -1; ix <= 1; ix++) {
        for (const iz of [-0.5, 0.5]) {
          const cx = center.x + ix * cellR * 2.15;
          const cz = center.z + iz * cellR * 2.15;
          cellCenters.push([cx, cz]);

          const can = b.addMesh(
            new THREE.CylinderGeometry(cellR, cellR, cellH, 16),
            brassCanMat,
            `Inner_AAAACell_${ix}_${iz}`
          );
          can.position.set(cx, center.y - sy * 0.04, cz);

          const band = b.addMesh(
            new THREE.CylinderGeometry(cellR * 1.02, cellR * 1.02, cellH * 0.18, 16),
            redBandMat,
            `Inner_CellLabel_${ix}_${iz}`
          );
          band.position.set(cx, center.y + cellH * 0.28, cz);

          const nub = b.addMesh(
            new THREE.CylinderGeometry(cellR * 0.36, cellR * 0.36, sy * 0.05, 12),
            steelCapMat,
            `Inner_CellCap_${ix}_${iz}`
          );
          nub.position.set(cx, center.y - sy * 0.04 + cellH * 0.5 + sy * 0.025, cz);
        }
      }

      // Nickel series interconnect busbars linking the 6× 1.5V cells into 9.0V!
      for (let i = 0; i < cellCenters.length - 1; i++) {
        const [x0, z0] = cellCenters[i];
        const [x1, z1] = cellCenters[i + 1];
        const yBar = i % 2 === 0 ? center.y + cellH * 0.48 : center.y - cellH * 0.48;
        const p0 = new THREE.Vector3(x0, yBar, z0);
        const p1 = new THREE.Vector3(x1, yBar, z1);
        b.addMesh(
          new THREE.TubeGeometry(new THREE.LineCurve3(p0, p1), 2, cellR * 0.22, 6, false),
          busMat,
          `Inner_CellBus_${i}`
        );
      }
      break;
    }

    // 8. SLIDE / DIP SWITCHES: 3 brass stationary contacts + sliding curved copper leaf wiper!
    case 'switches-spdt-dip': {
      const brassMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.24, metalness: 0.94 })
      );
      const copperWiperMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf97316,
          emissive: new THREE.Color(0xf59e0b),
          emissiveIntensity: 0.35,
          roughness: 0.22,
          metalness: 0.92,
        })
      );
      b.addGlow(copperWiperMat, 0.2, 0.55);

      for (const s of [-1, 0, 1] as const) {
        const pad = b.addMesh(
          new THREE.BoxGeometry(sx * 0.14, sy * 0.32, sz * 0.34),
          brassMat,
          `Inner_SwitchContact_${s}`
        );
        pad.position.set(center.x + s * sx * 0.28, center.y - sy * 0.16, center.z);
      }

      const wiper = b.addMesh(
        new THREE.BoxGeometry(sx * 0.38, sy * 0.14, sz * 0.26),
        copperWiperMat,
        'Inner_CopperWiper'
      );
      wiper.position.set(center.x - sx * 0.14, center.y + sy * 0.04, center.z);
      b.switchWiper = { obj: wiper, baseX: center.x, travelX: sx * 0.14 };
      break;
    }

    // 9. FA-130 BRUSHED DC MOTOR: Curved Red/Blue N/S stator magnets + spinning 3-pole copper armature + brass commutator + carbon brushes!
    case 'motor-dc': {
      const nMagMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.35 })
      );
      const sMagMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.35 })
      );
      const steelMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.88 })
      );
      const copperCoilMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.24, metalness: 0.92 })
      );
      b.thermalMats.push(copperCoilMat);
      const brassMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.95 })
      );
      const carbonMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.15 })
      );

      // Determine longest axis of the FA-130 motor barrel (typically Z or X)
      const motorLen = Math.max(sx, sz);
      const motorR = Math.min(sy, Math.min(sx, sz)) * 0.44;
      const alongZ = sz >= sx;

      const motorSub = new THREE.Group();
      motorSub.position.copy(center);
      if (!alongZ) motorSub.rotation.y = Math.PI / 2;
      b.group.add(motorSub);

      // Curved North (red) & South (blue) stator magnet shells hugging inner steel can
      const arcN = new THREE.Mesh(
        b.trackGeo(new THREE.CylinderGeometry(motorR, motorR, motorLen * 0.62, 18, 1, true, -Math.PI * 0.36, Math.PI * 0.72)),
        nMagMat
      );
      arcN.rotation.x = Math.PI / 2;
      const arcS = new THREE.Mesh(
        b.trackGeo(new THREE.CylinderGeometry(motorR, motorR, motorLen * 0.62, 18, 1, true, Math.PI * 0.64, Math.PI * 0.72)),
        sMagMat
      );
      arcS.rotation.x = Math.PI / 2;
      motorSub.add(arcN, arcS);

      // Rotating 3-pole copper-wound rotor armature + segmented brass commutator!
      const rotor = new THREE.Group();
      rotor.name = 'Inner_MotorRotor';
      motorSub.add(rotor);
      b.spinNodes.push({ obj: rotor, axis: 'z', ratio: 1 });

      const hub = new THREE.Mesh(
        b.trackGeo(new THREE.CylinderGeometry(motorR * 0.22, motorR * 0.22, motorLen * 0.78, 12)),
        steelMat
      );
      hub.rotation.x = Math.PI / 2;
      rotor.add(hub);

      for (let k = 0; k < 3; k++) {
        const ang = (k * Math.PI * 2) / 3;
        const poleGrp = new THREE.Group();
        poleGrp.rotation.z = ang;
        const stem = new THREE.Mesh(
          b.trackGeo(new THREE.BoxGeometry(motorR * 0.24, motorR * 0.68, motorLen * 0.44)),
          steelMat
        );
        stem.position.y = motorR * 0.36;
        const coil = new THREE.Mesh(
          b.trackGeo(new THREE.TorusGeometry(motorR * 0.26, motorR * 0.14, 10, 18)),
          copperCoilMat
        );
        coil.position.y = motorR * 0.42;
        coil.rotation.x = Math.PI / 2;
        poleGrp.add(stem, coil);
        rotor.add(poleGrp);
      }

      // 3-bar segmented brass commutator cylinder near rear endbell
      const comm = new THREE.Mesh(
        b.trackGeo(new THREE.CylinderGeometry(motorR * 0.3, motorR * 0.3, motorLen * 0.16, 16)),
        brassMat
      );
      comm.rotation.x = Math.PI / 2;
      comm.position.z = -motorLen * 0.32;
      rotor.add(comm);

      // Twin spring-loaded carbon brushes pressing radially onto commutator
      for (const side of [-1, 1] as const) {
        const brush = new THREE.Mesh(
          b.trackGeo(new THREE.BoxGeometry(motorR * 0.24, motorR * 0.18, motorLen * 0.12)),
          carbonMat
        );
        brush.position.set(side * motorR * 0.42, 0, -motorLen * 0.32);
        motorSub.add(brush);
      }
      break;
    }

    // 10. HC-SR04 ULTRASONIC: Twin gold piezo ceramic discs + silver acoustic horns + rear driver silicon IC!
    case 'hcsr04': {
      const goldPiezoMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: new THREE.Color(0xf59e0b),
          emissiveIntensity: 0.45,
          roughness: 0.18,
          metalness: 0.95,
        })
      );
      b.addGlow(goldPiezoMat, 0.3, 0.8);
      const hornMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.94 })
      );
      const waveMat = b.trackMat(
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
      );
      b.addPulse(waveMat, 0.55);

      const drumR = Math.min(sy * 0.34, sx * 0.16);
      for (const side of [-1, 1] as const) {
        const dx = center.x + side * sx * 0.26;
        const piezo = b.addMesh(
          new THREE.CylinderGeometry(drumR * 0.72, drumR * 0.72, sz * 0.08, 20),
          goldPiezoMat,
          `Inner_PiezoDisc_${side}`
        );
        piezo.rotation.x = Math.PI / 2;
        piezo.position.set(dx, center.y + sy * 0.04, center.z - sz * 0.04);

        const horn = b.addMesh(
          new THREE.ConeGeometry(drumR * 0.64, sz * 0.28, 18, 1, true),
          hornMat,
          `Inner_AcousticHorn_${side}`
        );
        horn.rotation.x = -Math.PI / 2;
        horn.position.set(dx, center.y + sy * 0.04, center.z + sz * 0.12);

        const ring = b.addMesh(new THREE.RingGeometry(drumR * 0.55, drumR * 0.68, 22), waveMat, `Inner_Wave_${side}`);
        ring.position.set(dx, center.y + sy * 0.04, center.z + sz * 0.32);
      }
      break;
    }

    // 11. DHT22 / SOIL / PIR SENSORS: Gold capacitive interdigitated comb + NTC bead + ASIC die!
    case 'dht22-soil-pir': {
      const pcbMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55, metalness: 0.15 })
      );
      const goldMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: new THREE.Color(0xf59e0b),
          emissiveIntensity: 0.35,
          roughness: 0.2,
          metalness: 0.95,
        })
      );
      b.addGlow(goldMat, 0.25, 0.6);
      const dieTex = b.trackTex(createSiliconDieCanvasTexture('DHT22 ASIC', '#22d3ee', maxAnisotropy));
      const asicMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          map: dieTex,
          emissive: new THREE.Color(0x22d3ee),
          emissiveMap: dieTex,
          emissiveIntensity: 0.5,
          roughness: 0.18,
          metalness: 0.7,
        })
      );

      const board = b.addMesh(new THREE.BoxGeometry(sx * 0.7, sy * 0.72, sz * 0.12), pcbMat, 'Inner_SensorPcb');
      board.position.copy(center);

      // Interdigitated gold capacitive polymer humidity sensing plate
      for (let i = 0; i < 6; i++) {
        const finger = b.addMesh(
          new THREE.BoxGeometry(sx * 0.46, sy * 0.035, sz * 0.06),
          goldMat,
          `Inner_CapFinger_${i}`
        );
        finger.position.set(center.x, center.y + sy * 0.24 - i * sy * 0.07, center.z + sz * 0.09);
      }

      const asic = b.addMesh(new THREE.BoxGeometry(sx * 0.24, sy * 0.18, sz * 0.1), asicMat, 'Inner_AsicDie');
      asic.position.set(center.x, center.y - sy * 0.22, center.z + sz * 0.1);
      break;
    }

    // 12. RFID RC522: Prominent 13.56 MHz golden planar spiral RF antenna + exposed MFRC522 silicon die + crystal!
    case 'rfid-rc522': {
      const goldMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: new THREE.Color(0x22d3ee),
          emissiveIntensity: 0.55,
          roughness: 0.18,
          metalness: 0.95,
        })
      );
      b.addGlow(goldMat, 0.35, 0.9);
      const dieTex = b.trackTex(createSiliconDieCanvasTexture('MFRC522 RF', '#22d3ee', maxAnisotropy));
      const dieMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          map: dieTex,
          emissive: new THREE.Color(0x38bdf8),
          emissiveMap: dieTex,
          emissiveIntensity: 0.65,
          roughness: 0.15,
          metalness: 0.75,
        })
      );
      b.addGlow(dieMat, 0.45, 0.75);

      const topY = center.y + sy * 0.18;
      // 4 concentric golden planar spiral RF loop traces on the PCB
      for (let turn = 0; turn < 4; turn++) {
        const f = 0.78 - turn * 0.1;
        const w = sx * 0.48 * f;
        const d = sz * 0.76 * f;
        const pts = [
          new THREE.Vector3(center.x - sx * 0.16 - w * 0.5, topY, center.z - d * 0.5),
          new THREE.Vector3(center.x - sx * 0.16 + w * 0.5, topY, center.z - d * 0.5),
          new THREE.Vector3(center.x - sx * 0.16 + w * 0.5, topY, center.z + d * 0.5),
          new THREE.Vector3(center.x - sx * 0.16 - w * 0.5, topY, center.z + d * 0.5),
          new THREE.Vector3(center.x - sx * 0.16 - w * 0.5, topY, center.z - d * 0.5),
        ];
        b.addMesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, Math.max(sx * 0.008, 0.00025), 5, false),
          goldMat,
          `Inner_RfSpiral_${turn}`
        );
      }

      // Exposed QFN32 MFRC522 silicon die + radiating gold wirebonds
      const die = b.addMesh(new THREE.BoxGeometry(sx * 0.14, sy * 0.18, sx * 0.14), dieMat, 'Inner_Mfrc522Die');
      die.position.set(center.x + sx * 0.2, topY + sy * 0.06, center.z);
      break;
    }

    // 13. LCD / OLED DISPLAYS: Multi-layer backlight diffuser + active-matrix pixel grid + COG silicon driver IC!
    case 'lcd-oled-displays': {
      const backlightMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x22d3ee,
          emissive: new THREE.Color(0x0ea5e9),
          emissiveIntensity: 0.75,
          transparent: true,
          opacity: 0.65,
        })
      );
      b.addGlow(backlightMat, 0.45, 0.8);
      const dieTex = b.trackTex(createSiliconDieCanvasTexture('COG DRIVER', '#38bdf8', maxAnisotropy));
      const cogMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          map: dieTex,
          emissive: new THREE.Color(0x38bdf8),
          emissiveMap: dieTex,
          emissiveIntensity: 0.6,
          roughness: 0.16,
          metalness: 0.75,
        })
      );
      const goldMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.94 })
      );

      const diffuser = b.addMesh(
        new THREE.BoxGeometry(sx * 0.76, sy * 0.12, sz * 0.64),
        backlightMat,
        'Inner_BacklightDiffuser'
      );
      diffuser.position.set(center.x, center.y + sy * 0.05, center.z);

      const cog = b.addMesh(
        new THREE.BoxGeometry(sx * 0.48, sy * 0.14, sz * 0.14),
        cogMat,
        'Inner_CogDriverDie'
      );
      cog.position.set(center.x, center.y - sy * 0.12, center.z + sz * 0.24);

      for (let i = -3; i <= 3; i++) {
        const trace = b.addMesh(
          new THREE.BoxGeometry(sx * 0.025, sy * 0.04, sz * 0.22),
          goldMat,
          `Inner_FlexTrace_${i}`
        );
        trace.position.set(center.x + i * sx * 0.08, center.y - sy * 0.04, center.z + sz * 0.08);
      }
      break;
    }

    // 14. ACTUATORS (SG90 SERVO / RELAY / BUZZER): Copper solenoid/motor coil + brass reduction gears + pivoting armature!
    case 'actuators-servo-relay-buzzer': {
      const copperMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.24, metalness: 0.92 })
      );
      const brassMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.22, metalness: 0.94 })
      );
      const steelMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.92 })
      );
      b.thermalMats.push(copperMat);

      // Internal copper-wound DC drive motor / solenoid coil cylinder
      const coil = b.addMesh(
        new THREE.CylinderGeometry(sz * 0.24, sz * 0.24, sy * 0.48, 20),
        copperMat,
        'Inner_ActuatorCoil'
      );
      coil.position.set(center.x - sx * 0.2, center.y - sy * 0.1, center.z);

      // 3-stage interlocking brass reduction gear train rotating live with servoAngleDeg!
      const gearSpecs = [
        { x: -sx * 0.16, y: sy * 0.22, r: sz * 0.18, ratio: 3.5 },
        { x: sx * 0.04, y: sy * 0.26, r: sz * 0.22, ratio: -2.0 },
        { x: sx * 0.22, y: sy * 0.22, r: sz * 0.25, ratio: 1.0 },
      ];
      for (let i = 0; i < gearSpecs.length; i++) {
        const gs = gearSpecs[i];
        const gear = b.addMesh(
          new THREE.CylinderGeometry(gs.r, gs.r, sy * 0.11, 14),
          i === 1 ? steelMat : brassMat,
          `Inner_Gear_${i}`
        );
        gear.position.set(center.x + gs.x, center.y + gs.y, center.z);
        b.servoGears.push({ obj: gear, ratio: gs.ratio });
      }

      // Pivoting brass armature contact arm (reacts cleanly to closed/coilOn!)
      const arm = b.addMesh(
        new THREE.BoxGeometry(sx * 0.34, sy * 0.08, sz * 0.14),
        brassMat,
        'Inner_ArmatureContact'
      );
      arm.position.set(center.x + sx * 0.06, center.y - sy * 0.18, center.z);
      b.relayArmature = { obj: arm, restRotZ: 0.18, activeRotZ: -0.14 };
      break;
    }

    // 15. MICROCONTROLLERS (ARDUINO UNO / ESP32 DEVKIT): Exposed blue silicon MCU die + gold bond wires + copper bus + Wi-Fi meander!
    case 'arduino-uno':
    case 'esp32-devkit': {
      const isEsp = lesson.id === 'esp32-devkit';
      const dieTex = b.trackTex(
        createSiliconDieCanvasTexture(isEsp ? 'ESP32 DUAL' : 'ATMEGA328P', '#38bdf8', maxAnisotropy)
      );
      const dieMat = b.trackMat(
        new THREE.MeshStandardMaterial({
          map: dieTex,
          emissive: new THREE.Color(0x38bdf8),
          emissiveMap: dieTex,
          emissiveIntensity: 0.72,
          roughness: 0.14,
          metalness: 0.76,
        })
      );
      b.addGlow(dieMat, 0.45, 0.85);
      const goldMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.16, metalness: 0.96 })
      );
      const copperMat = b.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.25, metalness: 0.92 })
      );

      const dieY = center.y + sy * 0.14;
      const dieW = sx * 0.22;
      const dieD = sz * 0.28;
      const die = b.addMesh(new THREE.BoxGeometry(dieW, sy * 0.16, dieD), dieMat, 'Inner_McuSiliconDie');
      die.position.set(center.x, dieY, center.z);

      // 16 radiating fine gold bond wires from the MCU silicon die to copper PCB traces
      for (const side of [-1, 1] as const) {
        for (let i = 0; i < 8; i++) {
          const frac = i / 7 - 0.5;
          const p0 = new THREE.Vector3(center.x + frac * dieW * 0.82, dieY + sy * 0.08, center.z + side * dieD * 0.45);
          const p1 = new THREE.Vector3(center.x + frac * dieW * 1.45, dieY - sy * 0.04, center.z + side * dieD * 0.92);
          const mid = new THREE.Vector3((p0.x + p1.x) * 0.5, dieY + sy * 0.22, (p0.z + p1.z) * 0.5);
          b.addMesh(
            new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p0, mid, p1), 8, Math.max(sx * 0.0028, 0.00009), 5, false),
            goldMat,
            `Inner_McuBond_${side}_${i}`
          );
        }
      }

      // Internal copper PCB signal bus rails
      for (const zOff of [-sz * 0.34, sz * 0.34]) {
        const rail = b.addMesh(new THREE.BoxGeometry(sx * 0.72, sy * 0.05, sz * 0.04), copperMat, 'Inner_PcbBus');
        rail.position.set(center.x, center.y + sy * 0.02, center.z + zOff);
      }

      // Serpentine 2.4 GHz golden PCB Wi-Fi meander antenna on ESP32
      if (isEsp) {
        const antPts: THREE.Vector3[] = [];
        for (let i = 0; i < 5; i++) {
          const ax = center.x + sx * 0.36 + (i % 2 === 0 ? 0 : sx * 0.08);
          const az = center.z + (i / 4 - 0.5) * sz * 0.52;
          antPts.push(new THREE.Vector3(ax, dieY + sy * 0.04, az));
        }
        b.addMesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(antPts), 24, Math.max(sx * 0.007, 0.0002), 5, false),
          goldMat,
          'Inner_WifiMeanderAntenna'
        );
      }
      break;
    }

    default:
      populateDipIcSilicon(b, center, size, 14, lesson.id.slice(0, 10).toUpperCase(), maxAnisotropy);
      break;
  }

  return b.toRig();
}
