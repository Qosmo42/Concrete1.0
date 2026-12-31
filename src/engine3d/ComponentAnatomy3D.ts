/**
 * CircuitLoft — Interactive 3D Component X-Ray Cutaway & Internal Anatomy Renderer
 *
 * Builds authentic, millimeter-accurate procedural 3D internal physical anatomy inside
 * all 12 verified Blender GLB component shells for the Phase 4 Learning Studio:
 *   1. resistor      — Alumina ceramic core, helical carbon resistive film, nickel end caps
 *   2. capacitor     — Wound aluminum anode/cathode foils, Al2O3 oxide dielectric, live +/- rings
 *   3. inductor      — Ferrite magnetic core, copper coil winding, live 3D toroidal B-field flux loops
 *   4. diode         — P-type / N-type silicon blocks + live dynamic width Depletion Zone barrier
 *   5. led           — Reflective parabolic anvil cup, GaAsP die, gold bond wire, radial photon rays
 *   6. bjt           — 3-layer N+/P/N silicon wafer stack + dual Base (I_B) & Collector-Emitter (I_C) streams
 *   7. mosfet        — Copper drain plate, P-substrate, N+ S/D, SiO2 gate oxide, live glowing N-Channel bridge
 *   8. transformer   — Laminated E-I core, primary & secondary copper coils, pulsing 3D magnetic flux rings
 *   9. ic-dip8       — 8 converging copper leadframe fingers, central monolithic silicon die, gold bond wires
 *  10. potentiometer — Horseshoe carbon resistive arc + physically rotating brass wiper brush
 *  11. fuse          — Calibrated alloy filament that glows incandescent orange-white & physically snaps on blow
 *  12. switch        — Fixed brass contact pads + snap-action stainless dome that flexes flat when pressed
 *
 * Also drives:
 * - Smooth X-Ray translucent casing transition (0 = Cycles PBR, 1 = crystal-clear X-Ray shell)
 * - Pooled InstancedMesh 3D current-flow particle beads (0 per-frame allocations!)
 * - Live thermal heating glow, burnout charring, blown fuse snap, and 100% lossless material reset
 */

import * as THREE from 'three';
import { applyResistorColorBandsToObject } from './componentRig/resistorColorTexture';
import { createSiliconDieCanvasTexture } from './learning/richCutaways';

export type AnatomyComponentId =
  | 'resistor'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'led'
  | 'bjt'
  | 'mosfet'
  | 'transformer'
  | 'ic-dip8'
  | 'potentiometer'
  | 'fuse'
  | 'switch';

export interface AnatomyPhysicsInput {
  tempC: number;
  maxTempC: number;
  burnedOut: boolean;
  flowSpeed: number;
  flowDirection: number;
  fluxIntensity: number;
  depletionWidth: number;
  channelConductance: number;
  ledBrightness: number;
  chargeLevel: number;
  secondaryV: number;
  outputV: number;
}

export type AnatomyControlValues = Record<string, number | boolean | string>;

interface SavedMeshMaterial {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  colorHex: number;
  emissiveHex: number;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
  map: THREE.Texture | null;
  isCasing: boolean;
  isGlass: boolean;
}

const MAX_BEADS = 40;
const AMBIENT_TEMP_C = 25;

/** Build a smooth 3D helical curve along the X axis for resistors & axial inductors */
function buildHelixCurveX(
  xStart: number,
  xEnd: number,
  yCenter: number,
  radius: number,
  turns: number,
  segments = 96
): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = THREE.MathUtils.lerp(xStart, xEnd, t);
    const angle = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(x, yCenter + Math.sin(angle) * radius, Math.cos(angle) * radius));
  }
  return new THREE.CatmullRomCurve3(pts);
}

/** Create a radial additive glow texture for LED photon burst halo */
let sharedPhotonHaloTex: THREE.CanvasTexture | null = null;
function getPhotonHaloTexture(): THREE.CanvasTexture {
  if (sharedPhotonHaloTex) return sharedPhotonHaloTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,160,120,0.85)');
  grad.addColorStop(0.62, 'rgba(255,60,30,0.28)');
  grad.addColorStop(1.0, 'rgba(255,20,10,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  sharedPhotonHaloTex = tex;
  return tex;
}

/** Decide whether a GLB mesh is an X-Ray fadeable outer shell vs solid metal lead / shaft / tab */
function classifyGlbMesh(
  lessonId: AnatomyComponentId,
  meshName: string,
  leadNodeNames: Set<string>
): { isCasing: boolean; isGlass: boolean } {
  const low = meshName.toLowerCase();
  if (leadNodeNames.has(meshName) || low.includes('lead') || low.includes('pin')) {
    return { isCasing: false, isGlass: false };
  }
  if (lessonId === 'fuse') {
    if (low.includes('glass')) return { isCasing: true, isGlass: true };
    if (low.includes('cap')) return { isCasing: true, isGlass: false };
    return { isCasing: false, isGlass: false };
  }
  if (lessonId === 'mosfet') {
    // Keep metal heatsink tab & backplate gleaming solid while fading black epoxy housing!
    if (low.includes('heatsink') || low.includes('backplate')) {
      return { isCasing: false, isGlass: false };
    }
    return { isCasing: true, isGlass: false };
  }
  if (lessonId === 'potentiometer') {
    // Keep rotary shaft solid so user watches it physically spin with the internal brass wiper!
    if (low.includes('shaft')) return { isCasing: false, isGlass: false };
    return { isCasing: true, isGlass: false };
  }
  if (lessonId === 'switch') {
    // Keep plunger cap solid so user watches it depress onto the flexing stainless dome!
    if (low.includes('cap')) return { isCasing: false, isGlass: false };
    return { isCasing: true, isGlass: false };
  }
  if (lessonId === 'transformer') {
    // Fade outer Kapton tape, bobbin & partial outer shell so inner windings + E-I flux rings pop!
    return { isCasing: true, isGlass: false };
  }
  if (lessonId === 'led') {
    return { isCasing: true, isGlass: true };
  }
  if (lessonId === 'capacitor') {
    if (low.includes('vent')) return { isCasing: false, isGlass: false };
    return { isCasing: true, isGlass: false };
  }
  return { isCasing: true, isGlass: false };
}

export class ComponentAnatomy3D {
  readonly group = new THREE.Group();

  private readonly lessonId: AnatomyComponentId;
  private readonly glbScale: number;
  private readonly savedMeshes: SavedMeshMaterial[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];

  // Component-specific dynamic handles
  private heatGlowMats: THREE.MeshStandardMaterial[] = [];
  private innerCharMats: Array<{ mat: THREE.MeshStandardMaterial; origColor: number }> = [];

  // Capacitor dynamic charge plates
  private capAnodeRingMat: THREE.MeshStandardMaterial | null = null;
  private capCathodeRingMat: THREE.MeshStandardMaterial | null = null;
  private capDielectricMat: THREE.MeshStandardMaterial | null = null;

  // Inductor / Transformer dynamic magnetic flux rings
  private fluxGroup: THREE.Group | null = null;
  private fluxMats: THREE.MeshBasicMaterial[] = [];
  private fluxRings: THREE.Mesh[] = [];

  // Diode dynamic depletion zone
  private depletionMesh: THREE.Mesh | null = null;
  private depletionMat: THREE.MeshStandardMaterial | null = null;

  // LED dynamic die, photon rays & halo
  private ledDieMat: THREE.MeshStandardMaterial | null = null;
  private ledRaysGroup: THREE.Group | null = null;
  private ledRayMeshes: Array<{ mesh: THREE.Mesh; dir: THREE.Vector3; phase: number }> = [];
  private ledRayMat: THREE.MeshBasicMaterial | null = null;
  private ledHalo: THREE.Sprite | null = null;

  // BJT dynamic P-base glow
  private bjtBaseMat: THREE.MeshStandardMaterial | null = null;

  // MOSFET dynamic luminous N-Channel bridge
  private mosfetChannelMesh: THREE.Mesh | null = null;
  private mosfetChannelMat: THREE.MeshStandardMaterial | null = null;
  private mosfetGateMat: THREE.MeshStandardMaterial | null = null;

  // IC-DIP8 dynamic silicon die glow
  private icDieMat: THREE.MeshStandardMaterial | null = null;

  // Potentiometer rotating shaft & internal brass wiper arm
  private potShaftObj: THREE.Object3D | null = null;
  private potWiperPivot: THREE.Group | null = null;
  private potCurAngle = 0;

  // Fuse dynamic filament halves & scorched melt beads
  private fuseLeftMesh: THREE.Mesh | null = null;
  private fuseRightMesh: THREE.Mesh | null = null;
  private fuseBridgeMesh: THREE.Mesh | null = null;
  private fuseMeltBeads: THREE.Group | null = null;
  private fuseFilamentMat: THREE.MeshStandardMaterial | null = null;

  // Switch plunger cap & flexing stainless snap dome
  private switchCapObj: THREE.Object3D | null = null;
  private switchCapBaseY = 0;
  private switchDomeMesh: THREE.Mesh | null = null;
  private switchContactGlowMat: THREE.MeshStandardMaterial | null = null;
  private switchCurPress = 0;

  // Pooled 3D current-flow particle beads (0 per-frame GC!)
  private readonly beadMesh: THREE.InstancedMesh;
  private readonly beadMat: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private mainCurve: THREE.Curve<THREE.Vector3> | null = null;
  private auxCurve: THREE.Curve<THREE.Vector3> | null = null;
  private mainBeadCount = 18;
  private auxBeadCount = 0;

  // Smooth animation state
  private animPhase = 0;
  private cutaway = 0.85;
  private lastResistorOhms = -1;
  private readonly glbModel: THREE.Group;
  private readonly maxAnisotropy: number;
  private lastPhysics: AnatomyPhysicsInput = {
    tempC: AMBIENT_TEMP_C,
    maxTempC: 155,
    burnedOut: false,
    flowSpeed: 0,
    flowDirection: 1,
    fluxIntensity: 0,
    depletionWidth: 0.35,
    channelConductance: 0,
    ledBrightness: 0,
    chargeLevel: 0,
    secondaryV: 0,
    outputV: 0,
  };
  private lastControls: AnatomyControlValues = {};
  private disposed = false;

  constructor(
    lessonId: AnatomyComponentId,
    glbModel: THREE.Group,
    glbScale: number,
    leadNodeNames: string[] = [],
    maxAnisotropy = 8
  ) {
    this.lessonId = lessonId;
    this.glbModel = glbModel;
    this.glbScale = Math.max(glbScale, 0.001);
    this.maxAnisotropy = maxAnisotropy;
    this.group.name = `ComponentAnatomy_${lessonId}`;

    const leadSet = new Set(leadNodeNames);

    // 1. Snapshot original GLB materials & bind interactive sub-parts (Pot_Shaft, Switch_Cap, Fuse_Filament)
    glbModel.traverse((obj) => {
      if (lessonId === 'potentiometer' && obj.name === 'Pot_Shaft') {
        this.potShaftObj = obj;
      }
      if (lessonId === 'switch' && obj.name === 'Switch_Cap') {
        this.switchCapObj = obj;
        this.switchCapBaseY = obj.position.y;
      }
      if (lessonId === 'fuse' && obj.name === 'Fuse_Filament') {
        // Hide static GLB filament; our dynamic incandescing & snapping filament replaces it cleanly!
        obj.visible = false;
      }

      if (!(obj instanceof THREE.Mesh) || !obj.material) return;
      const { isCasing, isGlass } = classifyGlbMesh(lessonId, obj.name, leadSet);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial)) continue;
        this.savedMeshes.push({
          mesh: obj,
          mat: m,
          colorHex: m.color.getHex(),
          emissiveHex: m.emissive.getHex(),
          emissiveIntensity: m.emissiveIntensity,
          roughness: m.roughness,
          metalness: m.metalness,
          opacity: m.opacity,
          transparent: m.transparent,
          depthWrite: m.depthWrite,
          map: m.map,
          isCasing,
          isGlass,
        });
      }
    });

    // 2. Pooled luminous 3D current-flow particle beads (uniform ~2.1 mm visual diameter in hero space!)
    const beadRadius = 0.00125 / this.glbScale;
    const beadGeo = this.trackGeo(new THREE.SphereGeometry(beadRadius, 8, 6));
    this.beadMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      })
    );
    this.beadMesh = new THREE.InstancedMesh(beadGeo, this.beadMat, MAX_BEADS);
    this.beadMesh.name = 'CurrentFlowBeads';
    this.beadMesh.count = 0;
    this.beadMesh.visible = false;
    this.beadMesh.frustumCulled = false;
    this.beadMesh.renderOrder = 14;
    this.group.add(this.beadMesh);

    // 3. Build bespoke millimeter-accurate internal anatomy for this lesson component!
    this.buildAnatomyFor(lessonId);

    // Apply initial X-Ray cutaway
    this.setCutaway(this.cutaway);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMaterials.push(m);
    return m;
  }

  private makeInnerMesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.trackGeo(geo), mat);
    mesh.name = name;
    mesh.renderOrder = 2;
    return mesh;
  }

  private registerThermalMat(mat: THREE.MeshStandardMaterial): void {
    this.heatGlowMats.push(mat);
    this.innerCharMats.push({ mat, origColor: mat.color.getHex() });
  }

  private buildAnatomyFor(id: AnatomyComponentId): void {
    switch (id) {
      case 'resistor':
        this.buildResistorAnatomy();
        break;
      case 'capacitor':
        this.buildCapacitorAnatomy();
        break;
      case 'inductor':
        this.buildInductorAnatomy();
        break;
      case 'diode':
        this.buildDiodeAnatomy();
        break;
      case 'led':
        this.buildLedAnatomy();
        break;
      case 'bjt':
        this.buildBjtAnatomy();
        break;
      case 'mosfet':
        this.buildMosfetAnatomy();
        break;
      case 'transformer':
        this.buildTransformerAnatomy();
        break;
      case 'ic-dip8':
        this.buildIcDip8Anatomy();
        break;
      case 'potentiometer':
        this.buildPotentiometerAnatomy();
        break;
      case 'fuse':
        this.buildFuseAnatomy();
        break;
      case 'switch':
        this.buildSwitchAnatomy();
        break;
    }
  }

  // ==================== 1. RESISTOR (Alumina core + helical carbon film + nickel caps) ====================
  private buildResistorAnatomy(): void {
    const ceramicMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xefe6d5,
        roughness: 0.62,
        metalness: 0.05,
      })
    );
    this.innerCharMats.push({ mat: ceramicMat, origColor: 0xefe6d5 });

    const carbonMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x262b36,
        roughness: 0.34,
        metalness: 0.65,
      })
    );
    this.registerThermalMat(carbonMat);

    const capMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8dee9,
        roughness: 0.22,
        metalness: 0.94,
      })
    );

    // Cream alumina ceramic rod along X
    const core = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00066, 0.00066, 0.0059, 24),
      ceramicMat,
      'Inner_AluminaCore'
    );
    core.rotation.z = Math.PI / 2;
    this.group.add(core);

    // Precision helical carbon/metal-film resistive track (6.5 turns!)
    const helix = buildHelixCurveX(-0.00225, 0.00225, 0, 0.00079, 6.5, 112);
    const filmMesh = this.makeInnerMesh(
      new THREE.TubeGeometry(helix, 112, 0.000135, 8, false),
      carbonMat,
      'Inner_CarbonHelix'
    );
    this.group.add(filmMesh);

    // Pressed nickel-brass end caps at x = ±0.00265
    for (const side of [-1, 1] as const) {
      const cap = this.makeInnerMesh(
        new THREE.CylinderGeometry(0.00088, 0.00088, 0.00095, 22),
        capMat,
        side < 0 ? 'Inner_EndCap_L' : 'Inner_EndCap_R'
      );
      cap.rotation.z = Math.PI / 2;
      cap.position.x = side * 0.00265;
      this.group.add(cap);
    }

    // Current flow path: left lead -> spiral through carbon helix -> right lead!
    const path = new THREE.CurvePath<THREE.Vector3>();
    path.add(new THREE.LineCurve3(new THREE.Vector3(-0.0102, 0, 0), helix.getPoint(0)));
    path.add(helix);
    path.add(new THREE.LineCurve3(helix.getPoint(1), new THREE.Vector3(0.0102, 0, 0)));
    this.mainCurve = path;
    this.mainBeadCount = 24;
  }

  // ==================== 2. CAPACITOR (Concentric wound foils + Al2O3 dielectric + live +/- rings) ====================
  private buildCapacitorAnatomy(): void {
    const cy = 0.0124;
    const h = 0.0124;

    const paperMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b352c,
        roughness: 0.85,
        metalness: 0.05,
      })
    );
    const anodeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6c88a,
        roughness: 0.24,
        metalness: 0.9,
        side: THREE.DoubleSide,
      })
    );
    this.capDielectricMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: new THREE.Color(0xd97706),
        emissiveIntensity: 0.22,
        roughness: 0.3,
        metalness: 0.2,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      })
    );
    const cathodeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94b8db,
        roughness: 0.22,
        metalness: 0.92,
        side: THREE.DoubleSide,
      })
    );

    this.capAnodeRingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: new THREE.Color(0xf97316),
        emissiveIntensity: 0.25,
        roughness: 0.3,
      })
    );
    this.capCathodeRingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 0.25,
        roughness: 0.3,
      })
    );
    this.registerThermalMat(anodeMat);
    this.innerCharMats.push({ mat: paperMat, origColor: 0x3b352c });
    this.innerCharMats.push({ mat: cathodeMat, origColor: 0x94b8db });

    // Central electrolyte-soaked spacer core
    const paperCore = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00105, 0.00105, h, 20),
      paperMat,
      'Inner_ElectrolyteCore'
    );
    paperCore.position.y = cy;
    this.group.add(paperCore);

    // Concentric open-ended foil cylinders (leaving front wedge cut cleanly so all 3 layers read!)
    const anodeFoil = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00205, 0.00205, h, 28, 1, true, 0.35, Math.PI * 1.75),
      anodeMat,
      'Inner_AnodeFoil'
    );
    anodeFoil.position.y = cy;
    this.group.add(anodeFoil);

    const dielectricLayer = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00285, 0.00285, h + 0.0005, 28, 1, true, 0.65, Math.PI * 1.65),
      this.capDielectricMat,
      'Inner_OxideDielectric'
    );
    dielectricLayer.position.y = cy;
    this.group.add(dielectricLayer);

    const cathodeFoil = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00365, 0.00365, h - 0.0003, 32, 1, true, 0.95, Math.PI * 1.55),
      cathodeMat,
      'Inner_CathodeFoil'
    );
    cathodeFoil.position.y = cy;
    this.group.add(cathodeFoil);

    // Live glowing + / - charge rings on top & bottom rims of anode/cathode foils
    for (const dy of [-h * 0.44, h * 0.44]) {
      const plusRing = this.makeInnerMesh(
        new THREE.TorusGeometry(0.00205, 0.00024, 10, 28),
        this.capAnodeRingMat,
        'Inner_ChargeRing_Plus'
      );
      plusRing.rotation.x = Math.PI / 2;
      plusRing.position.y = cy + dy;
      this.group.add(plusRing);

      const minusRing = this.makeInnerMesh(
        new THREE.TorusGeometry(0.00365, 0.00024, 10, 28),
        this.capCathodeRingMat,
        'Inner_ChargeRing_Minus'
      );
      minusRing.rotation.x = Math.PI / 2;
      minusRing.position.y = cy + dy;
      this.group.add(minusRing);
    }

    // Current path: Anode (+) lead up into inner roll; aux path: outer roll down Cathode (-) lead
    this.mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.00254, -0.0038, 0),
      new THREE.Vector3(0.0023, 0.0046, 0),
      new THREE.Vector3(0.00205, 0.011, 0),
      new THREE.Vector3(0.00205, 0.0175, 0),
    ]);
    this.auxCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.0035, 0.0175, 0),
      new THREE.Vector3(-0.0035, 0.011, 0),
      new THREE.Vector3(-0.0028, 0.0046, 0),
      new THREE.Vector3(-0.00254, -0.0038, 0),
    ]);
    this.mainBeadCount = 10;
    this.auxBeadCount = 10;
  }

  // ==================== 3. INDUCTOR (Ferrite core + copper coil + 3D toroidal B-field loops) ====================
  private buildInductorAnatomy(): void {
    const cy = 0.0044;

    const ferriteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x262b35,
        roughness: 0.42,
        metalness: 0.55,
      })
    );
    const copperMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97736,
        roughness: 0.22,
        metalness: 0.94,
      })
    );
    this.registerThermalMat(copperMat);

    // Dark ferrite dumbbell core
    const core = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00068, 0.00068, 0.0076, 20),
      ferriteMat,
      'Inner_FerriteCore'
    );
    core.rotation.z = Math.PI / 2;
    core.position.y = cy;
    this.group.add(core);

    for (const sx of [-0.00355, 0.00355]) {
      const flange = this.makeInnerMesh(
        new THREE.CylinderGeometry(0.00135, 0.00135, 0.00075, 22),
        ferriteMat,
        'Inner_FerriteFlange'
      );
      flange.rotation.z = Math.PI / 2;
      flange.position.set(sx, cy, 0);
      this.group.add(flange);
    }

    // 11-turn enameled copper winding coil
    const coilCurve = buildHelixCurveX(-0.0031, 0.0031, cy, 0.00112, 11, 144);
    const coilMesh = this.makeInnerMesh(
      new THREE.TubeGeometry(coilCurve, 144, 0.00022, 8, false),
      copperMat,
      'Inner_CopperWinding'
    );
    this.group.add(coilMesh);

    // 6 live animated 3D toroidal magnetic flux loops (B-field lines wrapping around coil axis!)
    this.fluxGroup = new THREE.Group();
    this.fluxGroup.name = 'Inner_MagneticFluxBField';
    this.fluxGroup.position.set(0, cy, 0);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const fluxMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x38bdf8 : 0x818cf8,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
        })
      );
      this.fluxMats.push(fluxMat);

      // Elongated elliptical B-field loop passing through core and looping outside body
      const loopPts: THREE.Vector3[] = [];
      for (let s = 0; s <= 40; s++) {
        const th = (s / 40) * Math.PI * 2;
        const lx = Math.cos(th) * 0.0056;
        const lr = 0.0019 + Math.sin(th) * 0.0019;
        loopPts.push(new THREE.Vector3(lx, Math.cos(angle) * lr, Math.sin(angle) * lr));
      }
      const loopCurve = new THREE.CatmullRomCurve3(loopPts, true);
      const ring = new THREE.Mesh(
        this.trackGeo(new THREE.TubeGeometry(loopCurve, 44, 0.00014, 6, true)),
        fluxMat
      );
      ring.renderOrder = 12;
      this.fluxRings.push(ring);
      this.fluxGroup.add(ring);
    }
    this.group.add(this.fluxGroup);

    // Current flow path: left lead up -> copper winding turns -> right lead down
    const path = new THREE.CurvePath<THREE.Vector3>();
    path.add(new THREE.LineCurve3(new THREE.Vector3(-0.0066, -0.003, 0), new THREE.Vector3(-0.0066, cy, 0)));
    path.add(new THREE.LineCurve3(new THREE.Vector3(-0.0066, cy, 0), coilCurve.getPoint(0)));
    path.add(coilCurve);
    path.add(new THREE.LineCurve3(coilCurve.getPoint(1), new THREE.Vector3(0.0066, cy, 0)));
    path.add(new THREE.LineCurve3(new THREE.Vector3(0.0066, cy, 0), new THREE.Vector3(0.0066, -0.003, 0)));
    this.mainCurve = path;
    this.mainBeadCount = 26;
  }

  // ==================== 4. DIODE (P/N silicon blocks + live dynamic Depletion Zone barrier) ====================
  private buildDiodeAnatomy(): void {
    const pMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: new THREE.Color(0x991b1b),
        emissiveIntensity: 0.25,
        roughness: 0.28,
        metalness: 0.22,
      })
    );
    const nMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: new THREE.Color(0x1e40af),
        emissiveIntensity: 0.25,
        roughness: 0.28,
        metalness: 0.22,
      })
    );
    const copperSlugMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97736,
        roughness: 0.22,
        metalness: 0.92,
      })
    );
    this.depletionMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: new THREE.Color(0xa855f7),
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.1,
        transparent: true,
        opacity: 0.78,
      })
    );
    this.registerThermalMat(pMat);
    this.registerThermalMat(nMat);

    // Left P-Type Silicon Crystal (Anode side)
    const pBlock = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00086, 0.00086, 0.00145, 22),
      pMat,
      'Inner_PTypeSilicon'
    );
    pBlock.rotation.z = Math.PI / 2;
    pBlock.position.x = -0.00095;
    this.group.add(pBlock);

    // Right N-Type Silicon Crystal (Cathode side)
    const nBlock = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00086, 0.00086, 0.00145, 22),
      nMat,
      'Inner_NTypeSilicon'
    );
    nBlock.rotation.z = Math.PI / 2;
    nBlock.position.x = 0.00095;
    this.group.add(nBlock);

    // Copper thermal lead slugs at x = ±0.0020
    for (const side of [-1, 1] as const) {
      const slug = this.makeInnerMesh(
        new THREE.CylinderGeometry(0.00074, 0.00074, 0.00065, 18),
        copperSlugMat,
        side < 0 ? 'Inner_AnodeSlug' : 'Inner_CathodeSlug'
      );
      slug.rotation.z = Math.PI / 2;
      slug.position.x = side * 0.002;
      this.group.add(slug);
    }

    // Dynamic Depletion Zone barrier centered at x = 0 (scales along X from 0.08 thin -> 1.0 wide!)
    this.depletionMesh = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00094, 0.00094, 0.0016, 24),
      this.depletionMat,
      'Inner_DepletionZone'
    );
    this.depletionMesh.rotation.z = Math.PI / 2;
    this.depletionMesh.renderOrder = 5;
    this.group.add(this.depletionMesh);

    this.mainCurve = new THREE.LineCurve3(
      new THREE.Vector3(-0.0092, 0, 0),
      new THREE.Vector3(0.0092, 0, 0)
    );
    this.mainBeadCount = 20;
  }

  // ==================== 5. LED (Reflector cup + GaAsP die + gold bond wire + radial photon rays) ====================
  private buildLedAnatomy(): void {
    const silverMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.16,
        metalness: 0.96,
      })
    );
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        roughness: 0.18,
        metalness: 0.96,
      })
    );
    this.ledDieMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff3333,
        emissive: new THREE.Color(0xff2222),
        emissiveIntensity: 0.3,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    this.registerThermalMat(this.ledDieMat);

    // Cathode metallic anvil post + parabolic reflector cup
    const anvilPost = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0012, 0.0022, 0.0006),
      silverMat,
      'Inner_AnvilPost'
    );
    anvilPost.position.set(-0.00045, 0.0046, 0);
    this.group.add(anvilPost);

    const reflectorCup = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00105, 0.00058, 0.00072, 20, 1, true),
      silverMat,
      'Inner_ReflectorCup'
    );
    reflectorCup.position.set(-0.0003, 0.006, 0);
    this.group.add(reflectorCup);

    // Anode side lead post
    const anodePost = this.makeInnerMesh(
      new THREE.BoxGeometry(0.00065, 0.0024, 0.00055),
      silverMat,
      'Inner_AnodePost'
    );
    anodePost.position.set(0.00115, 0.0048, 0);
    this.group.add(anodePost);

    // Glowing GaAsP semiconductor die nestled inside reflector cup
    const die = this.makeInnerMesh(
      new THREE.BoxGeometry(0.00075, 0.00042, 0.00075),
      this.ledDieMat,
      'Inner_GaAsPDie'
    );
    die.position.set(-0.0003, 0.00605, 0);
    this.group.add(die);

    // Fine gold bond wire arching from die to anode post
    const bondCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.0003, 0.00626, 0),
      new THREE.Vector3(0.00045, 0.00745, 0),
      new THREE.Vector3(0.00115, 0.0059, 0)
    );
    const bondWire = this.makeInnerMesh(
      new THREE.TubeGeometry(bondCurve, 18, 0.000085, 6, false),
      goldMat,
      'Inner_GoldBondWire'
    );
    this.group.add(bondWire);

    // 10 animated radial photon light rays shooting outward from the die!
    this.ledRaysGroup = new THREE.Group();
    this.ledRaysGroup.name = 'Inner_PhotonRays';
    this.ledRaysGroup.position.set(-0.0003, 0.0063, 0);
    this.ledRayMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff5a36,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const rayGeo = this.trackGeo(new THREE.CylinderGeometry(0.00004, 0.0002, 0.0024, 6));
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 10; i++) {
      const az = (i / 10) * Math.PI * 2;
      const elev = i < 2 ? 0.15 : 0.42 + (i % 3) * 0.2;
      const dir = new THREE.Vector3(
        Math.sin(elev) * Math.cos(az),
        Math.cos(elev),
        Math.sin(elev) * Math.sin(az)
      ).normalize();
      const ray = new THREE.Mesh(rayGeo, this.ledRayMat);
      ray.quaternion.setFromUnitVectors(up, dir);
      ray.renderOrder = 15;
      this.ledRayMeshes.push({ mesh: ray, dir, phase: i * 0.1 });
      this.ledRaysGroup.add(ray);
    }
    this.group.add(this.ledRaysGroup);

    // Soft additive halo sprite on the die
    const haloMat = this.trackMat(
      new THREE.SpriteMaterial({
        map: getPhotonHaloTexture(),
        color: 0xff4422,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.ledHalo = new THREE.Sprite(haloMat);
    this.ledHalo.position.set(-0.0003, 0.0065, 0);
    this.ledHalo.scale.set(0.0085, 0.0085, 1);
    this.ledHalo.renderOrder = 16;
    this.group.add(this.ledHalo);

    // Current path: Anode lead up -> gold bond wire -> die -> cathode anvil -> cathode lead down
    this.mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.00127, -0.0038, 0),
      new THREE.Vector3(0.0012, 0.0056, 0),
      new THREE.Vector3(0.00045, 0.0072, 0),
      new THREE.Vector3(-0.0003, 0.0061, 0),
      new THREE.Vector3(-0.00127, 0.0044, 0),
      new THREE.Vector3(-0.00127, -0.0038, 0),
    ]);
    this.mainBeadCount = 18;
  }

  // ==================== 6. BJT TO-92 (N+/P/N silicon wafer stack + dual I_B & I_C streams) ====================
  private buildBjtAnatomy(): void {
    const cy = 0.0101;
    const cz = -0.0005;

    const copperMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.22, metalness: 0.92 })
    );
    const nColMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: new THREE.Color(0x1d4ed8),
        emissiveIntensity: 0.25,
        roughness: 0.3,
      })
    );
    this.bjtBaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: new THREE.Color(0xdc2626),
        emissiveIntensity: 0.3,
        roughness: 0.28,
      })
    );
    const nEmitMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x60a5fa,
        emissive: new THREE.Color(0x2563eb),
        emissiveIntensity: 0.28,
        roughness: 0.28,
      })
    );
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.18, metalness: 0.96 })
    );
    this.registerThermalMat(this.bjtBaseMat);
    this.registerThermalMat(nColMat);

    // Collector copper paddle
    const paddle = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0031, 0.00035, 0.0022),
      copperMat,
      'Inner_CollectorPaddle'
    );
    paddle.position.set(0, cy - 0.0009, cz);
    this.group.add(paddle);

    // N Collector slab
    const nCol = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0025, 0.0007, 0.0018),
      nColMat,
      'Inner_NCollector'
    );
    nCol.position.set(0, cy - 0.00035, cz);
    this.group.add(nCol);

    // Thin P Base active layer
    const pBase = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0021, 0.00038, 0.0016),
      this.bjtBaseMat,
      'Inner_ThinPBase'
    );
    pBase.position.set(0, cy + 0.00022, cz);
    this.group.add(pBase);

    // N+ Emitter top island
    const nEmit = this.makeInnerMesh(
      new THREE.BoxGeometry(0.00135, 0.00048, 0.00115),
      nEmitMat,
      'Inner_NEmitter'
    );
    nEmit.position.set(-0.00025, cy + 0.00066, cz);
    this.group.add(nEmit);

    // Gold bond wires from Emitter (-x) & Base (0) leads to wafer
    const wireE = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.0019, cy - 0.0016, 0),
      new THREE.Vector3(-0.0014, cy + 0.0012, cz),
      new THREE.Vector3(-0.00025, cy + 0.0009, cz)
    );
    const wireB = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, cy - 0.0016, 0),
      new THREE.Vector3(0.00055, cy + 0.0008, cz + 0.0004),
      new THREE.Vector3(0.00065, cy + 0.00032, cz)
    );
    this.group.add(
      this.makeInnerMesh(new THREE.TubeGeometry(wireE, 14, 0.000075, 6, false), goldMat, 'Inner_BondE'),
      this.makeInnerMesh(new THREE.TubeGeometry(wireB, 14, 0.000075, 6, false), goldMat, 'Inner_BondB')
    );

    // Main stream = Amplified Collector -> Emitter current (I_C, large amber stream!)
    this.mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0022, -0.0026, 0),
      new THREE.Vector3(0.0018, cy - 0.0006, cz),
      new THREE.Vector3(0, cy + 0.0003, cz),
      new THREE.Vector3(-0.0016, cy - 0.0006, 0),
      new THREE.Vector3(-0.0022, -0.0026, 0),
    ]);
    // Aux stream = Small cyan Base control current (I_B!)
    this.auxCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.0026, 0),
      new THREE.Vector3(0, cy - 0.0014, 0),
      new THREE.Vector3(0.0003, cy + 0.00025, cz),
      new THREE.Vector3(-0.0016, cy - 0.0012, 0),
      new THREE.Vector3(-0.0022, -0.0026, 0),
    ]);
    this.mainBeadCount = 20;
    this.auxBeadCount = 8;
  }

  // ==================== 7. MOSFET TO-220 (P-sub + N+ S/D + SiO2 oxide + LIVE LUMINOUS N-CHANNEL!) ====================
  private buildMosfetAnatomy(): void {
    const cy = 0.0118;

    const copperMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.22, metalness: 0.94 })
    );
    const pSubMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        emissive: new THREE.Color(0x7f1d1d),
        emissiveIntensity: 0.22,
        roughness: 0.35,
      })
    );
    const nWellMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: new THREE.Color(0x1d4ed8),
        emissiveIntensity: 0.3,
        roughness: 0.26,
      })
    );
    const oxideMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 0.18,
        roughness: 0.14,
        metalness: 0.1,
        transparent: true,
        opacity: 0.72,
      })
    );
    this.mosfetGateMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: new THREE.Color(0xf59e0b),
        emissiveIntensity: 0.15,
        roughness: 0.2,
        metalness: 0.92,
      })
    );
    this.mosfetChannelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: new THREE.Color(0x06b6d4),
        emissiveIntensity: 0.0,
        roughness: 0.15,
        metalness: 0.1,
        transparent: true,
        opacity: 0.0,
      })
    );
    this.registerThermalMat(pSubMat);

    // Copper drain slug behind die
    const drainPlate = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0074, 0.0062, 0.00055),
      copperMat,
      'Inner_DrainBackplate'
    );
    drainPlate.position.set(0, cy, -0.0012);
    this.group.add(drainPlate);

    // P-Type Silicon Substrate
    const pSub = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0068, 0.0046, 0.0012),
      pSubMat,
      'Inner_PSubstrate'
    );
    pSub.position.set(0, cy, -0.00025);
    this.group.add(pSub);

    // Twin N+ Drain (center/left) & N+ Source (right) islands on front of P-substrate
    const nDrain = this.makeInnerMesh(
      new THREE.BoxGeometry(0.00175, 0.0032, 0.0008),
      nWellMat,
      'Inner_NDrainIsland'
    );
    nDrain.position.set(-0.0021, cy, 0.00045);
    this.group.add(nDrain);

    const nSource = this.makeInnerMesh(
      new THREE.BoxGeometry(0.00175, 0.0032, 0.0008),
      nWellMat,
      'Inner_NSourceIsland'
    );
    nSource.position.set(0.0021, cy, 0.00045);
    this.group.add(nSource);

    // LIVE LUMINOUS CONDUCTIVE N-CHANNEL BRIDGE (forms right between N+ Drain & N+ Source when V_GS > 3.5V!)
    this.mosfetChannelMesh = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0028, 0.0026, 0.00048),
      this.mosfetChannelMat,
      'Inner_ConductiveNChannel'
    );
    this.mosfetChannelMesh.position.set(0, cy, 0.00058);
    this.mosfetChannelMesh.renderOrder = 4;
    this.group.add(this.mosfetChannelMesh);

    // Insulating SiO2 Gate Oxide dielectric barrier in front of channel
    const oxide = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0031, 0.003, 0.00038),
      oxideMat,
      'Inner_SiO2GateOxide'
    );
    oxide.position.set(0, cy, 0.00108);
    oxide.renderOrder = 5;
    this.group.add(oxide);

    // Metallic Gate Electrode Plate in front of SiO2 oxide
    const gatePlate = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0026, 0.0024, 0.00034),
      this.mosfetGateMat,
      'Inner_MetalGate'
    );
    gatePlate.position.set(0, cy, 0.00148);
    gatePlate.renderOrder = 6;
    this.group.add(gatePlate);

    // Current path: Drain pin (center x=0) -> N+ Drain -> across luminous N-Channel -> N+ Source -> Source pin (right x=+0.00254)
    this.mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.003, 0),
      new THREE.Vector3(-0.0018, 0.0075, 0.0006),
      new THREE.Vector3(-0.0019, cy, 0.00072),
      new THREE.Vector3(0, cy, 0.00072),
      new THREE.Vector3(0.0021, cy, 0.00072),
      new THREE.Vector3(0.00254, 0.0075, 0.0003),
      new THREE.Vector3(0.00254, -0.003, 0),
    ]);
    this.mainBeadCount = 22;
  }

  // ==================== 8. TRANSFORMER (Laminated E-I core + Pri/Sec coils + pulsing 3D Φ flux rings) ====================
  private buildTransformerAnatomy(): void {
    const cy = 0.0066;

    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.34,
        metalness: 0.88,
      })
    );
    const priCopperMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.24,
        metalness: 0.92,
      })
    );
    const secCopperMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        roughness: 0.22,
        metalness: 0.92,
      })
    );
    this.registerThermalMat(priCopperMat);

    // Laminated E-I silicon-steel core legs
    const centerLeg = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0032, 0.0078, 0.0034),
      steelMat,
      'Inner_EICenterLeg'
    );
    centerLeg.position.set(0, cy, 0);
    this.group.add(centerLeg);

    // Primary Copper Coil (upper/left side of bobbin)
    const priCurve = buildHelixCurveX(-0.0038, -0.0004, cy, 0.0029, 7, 96);
    this.group.add(
      this.makeInnerMesh(new THREE.TubeGeometry(priCurve, 96, 0.00024, 7, false), priCopperMat, 'Inner_PrimaryCoil')
    );

    // Secondary Copper Coil (right side of bobbin)
    const secCurve = buildHelixCurveX(0.0004, 0.0038, cy, 0.0029, 6, 84);
    this.group.add(
      this.makeInnerMesh(new THREE.TubeGeometry(secCurve, 84, 0.00024, 7, false), secCopperMat, 'Inner_SecondaryCoil')
    );

    // 4 pulsing 3D magnetic flux rings (Φ) circulating through left & right E-I magnetic windows!
    this.fluxGroup = new THREE.Group();
    this.fluxGroup.name = 'Inner_TransformerFlux';
    this.fluxGroup.position.set(0, cy, 0);
    for (const side of [-1, 1] as const) {
      for (const zOff of [-0.0012, 0.0012]) {
        const fluxMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: side < 0 ? 0x38bdf8 : 0xc084fc,
            transparent: true,
            opacity: 0.65,
            depthWrite: false,
          })
        );
        this.fluxMats.push(fluxMat);

        const loopPts: THREE.Vector3[] = [];
        for (let s = 0; s <= 32; s++) {
          const th = (s / 32) * Math.PI * 2;
          loopPts.push(
            new THREE.Vector3(
              side * (0.0032 + Math.cos(th) * 0.003),
              Math.sin(th) * 0.0044,
              zOff
            )
          );
        }
        const curve = new THREE.CatmullRomCurve3(loopPts, true);
        const ring = new THREE.Mesh(
          this.trackGeo(new THREE.TubeGeometry(curve, 36, 0.00022, 6, true)),
          fluxMat
        );
        ring.renderOrder = 13;
        this.fluxRings.push(ring);
        this.fluxGroup.add(ring);
      }
    }
    this.group.add(this.fluxGroup);

    // Main beads = Primary coil AC current; Aux beads = Induced Secondary coil AC current!
    this.mainCurve = priCurve;
    this.auxCurve = secCurve;
    this.mainBeadCount = 14;
    this.auxBeadCount = 14;
  }

  // ==================== 9. IC DIP-8 (Copper leadframe fingers + monolithic silicon die + gold bond wires) ====================
  private buildIcDip8Anatomy(): void {
    const cy = 0.00274;

    const copperMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd97736, roughness: 0.24, metalness: 0.94 })
    );
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.16, metalness: 0.96 })
    );
    const dieTex = createSiliconDieCanvasTexture('NE555 / LM741', '#38bdf8', this.maxAnisotropy);
    this.ownedTextures.push(dieTex);
    this.icDieMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: dieTex,
        color: 0xffffff,
        emissive: new THREE.Color(0x38bdf8),
        emissiveMap: dieTex,
        emissiveIntensity: 0.56,
        roughness: 0.16,
        metalness: 0.72,
      })
    );
    this.registerThermalMat(this.icDieMat);

    // Central monolithic silicon IC die + metallic pad
    const diePad = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0026, 0.00022, 0.0022),
      copperMat,
      'Inner_DiePaddle'
    );
    diePad.position.set(0, cy - 0.0002, 0);
    this.group.add(diePad);

    const die = this.makeInnerMesh(
      new THREE.BoxGeometry(0.0021, 0.00038, 0.00175),
      this.icDieMat,
      'Inner_SiliconDie'
    );
    die.position.set(0, cy + 0.00012, 0);
    this.group.add(die);

    // 8 converging copper leadframe fingers + 8 microscopic gold bond wires!
    const pinXs = [-0.00381, -0.00127, 0.00127, 0.00381];
    for (const zSide of [-1, 1] as const) {
      for (const px of pinXs) {
        const outerPt = new THREE.Vector3(px, cy - 0.00015, zSide * 0.003);
        const tipPt = new THREE.Vector3(px * 0.42, cy - 0.0001, zSide * 0.00135);
        const padPt = new THREE.Vector3(px * 0.22, cy + 0.00032, zSide * 0.00068);

        const fingerCurve = new THREE.LineCurve3(outerPt, tipPt);
        this.group.add(
          this.makeInnerMesh(
            new THREE.TubeGeometry(fingerCurve, 4, 0.00014, 6, false),
            copperMat,
            'Inner_LeadframeFinger'
          )
        );

        const bondArch = new THREE.QuadraticBezierCurve3(
          tipPt,
          new THREE.Vector3((tipPt.x + padPt.x) * 0.5, cy + 0.00085, (tipPt.z + padPt.z) * 0.5),
          padPt
        );
        this.group.add(
          this.makeInnerMesh(
            new THREE.TubeGeometry(bondArch, 12, 0.000048, 6, false),
            goldMat,
            'Inner_GoldBondWire'
          )
        );
      }
    }

    // Signal flow path: Pin 2 (IN-) -> silicon die -> Pin 6 (OUT)
    this.mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.00127, -0.0024, 0.0036),
      new THREE.Vector3(-0.00127, cy, 0.0028),
      new THREE.Vector3(-0.0004, cy + 0.00035, 0.0006),
      new THREE.Vector3(0.0004, cy + 0.00035, -0.0006),
      new THREE.Vector3(0.00127, cy, -0.0028),
      new THREE.Vector3(0.00127, -0.0024, -0.0036),
    ]);
    this.mainBeadCount = 18;
  }

  // ==================== 10. POTENTIOMETER (Horseshoe carbon track + rotating brass wiper brush!) ====================
  private buildPotentiometerAnatomy(): void {
    const cy = 0.0041;

    const carbonMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1f242e,
        emissive: new THREE.Color(0x0f172a),
        emissiveIntensity: 0.2,
        roughness: 0.55,
        metalness: 0.25,
      })
    );
    const brassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: new THREE.Color(0xd97706),
        emissiveIntensity: 0.14,
        roughness: 0.2,
        metalness: 0.94,
      })
    );
    const contactGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x22d3ee),
        emissiveIntensity: 1.4,
        roughness: 0.2,
      })
    );
    this.registerThermalMat(carbonMat);

    // 270° Horseshoe black carbon resistive arc
    const arc = this.makeInnerMesh(
      new THREE.TorusGeometry(0.00325, 0.00045, 10, 36, Math.PI * 1.5),
      carbonMat,
      'Inner_CarbonTrack'
    );
    arc.rotation.x = Math.PI / 2;
    arc.rotation.z = -Math.PI * 0.25;
    arc.position.y = cy;
    this.group.add(arc);

    // Central brass slip ring connected to Wiper pin
    const slipRing = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.0011, 0.0011, 0.0007, 20),
      brassMat,
      'Inner_WiperSlipRing'
    );
    slipRing.position.y = cy + 0.0002;
    this.group.add(slipRing);

    // Rotating brass wiper arm pivot synced live with wiperPct (0..100%)!
    this.potWiperPivot = new THREE.Group();
    this.potWiperPivot.name = 'Inner_BrassWiperPivot';
    this.potWiperPivot.position.set(0, cy + 0.00055, 0);

    const wiperArm = this.makeInnerMesh(
      new THREE.BoxGeometry(0.00072, 0.00026, 0.0033),
      brassMat,
      'Inner_BrassWiperArm'
    );
    wiperArm.position.set(0, 0, -0.00165);
    this.potWiperPivot.add(wiperArm);

    const contactTip = this.makeInnerMesh(
      new THREE.SphereGeometry(0.00042, 10, 8),
      contactGlowMat,
      'Inner_WiperContactTip'
    );
    contactTip.position.set(0, -0.00025, -0.00325);
    this.potWiperPivot.add(contactTip);

    this.group.add(this.potWiperPivot);

    // Current path around the horseshoe carbon resistive track
    const trackPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const a = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(135, -135, i / 24));
      trackPts.push(new THREE.Vector3(-Math.sin(a) * 0.00325, cy + 0.0004, -Math.cos(a) * 0.00325));
    }
    this.mainCurve = new THREE.CatmullRomCurve3(trackPts);
    this.mainBeadCount = 18;
  }

  // ==================== 11. GLASS FUSE (Calibrated alloy filament that glows incandescent & SNAPS on blow!) ====================
  private buildFuseAnatomy(): void {
    this.fuseFilamentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdbe4ee,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
        roughness: 0.2,
        metalness: 0.94,
      })
    );

    const charBeadMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e1b18,
        emissive: new THREE.Color(0x7c2d12),
        emissiveIntensity: 0.35,
        roughness: 0.85,
        metalness: 0.2,
      })
    );

    // Left filament half (-0.0038 .. -0.0010)
    this.fuseLeftMesh = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00014, 0.00014, 0.0029, 10),
      this.fuseFilamentMat,
      'Inner_FuseFilament_L'
    );
    this.fuseLeftMesh.rotation.z = Math.PI / 2;
    this.fuseLeftMesh.position.x = -0.00235;
    this.group.add(this.fuseLeftMesh);

    // Right filament half (+0.0010 .. +0.0038)
    this.fuseRightMesh = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00014, 0.00014, 0.0029, 10),
      this.fuseFilamentMat,
      'Inner_FuseFilament_R'
    );
    this.fuseRightMesh.rotation.z = Math.PI / 2;
    this.fuseRightMesh.position.x = 0.00235;
    this.group.add(this.fuseRightMesh);

    // Center calibrated fusible neck bridge (-0.00105 .. +0.00105) — hides cleanly on blow!
    this.fuseBridgeMesh = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00011, 0.00011, 0.0021, 10),
      this.fuseFilamentMat,
      'Inner_FuseBridge'
    );
    this.fuseBridgeMesh.rotation.z = Math.PI / 2;
    this.group.add(this.fuseBridgeMesh);

    // Twin tiny melted/charred metal globules at broken ends (visible ONLY when blown!)
    this.fuseMeltBeads = new THREE.Group();
    this.fuseMeltBeads.visible = false;
    for (const sx of [-0.00105, 0.00105]) {
      const bead = this.makeInnerMesh(
        new THREE.SphereGeometry(0.00028, 10, 8),
        charBeadMat,
        'Inner_FuseMeltBead'
      );
      bead.position.set(sx, -0.00015, 0);
      this.fuseMeltBeads.add(bead);
    }
    this.group.add(this.fuseMeltBeads);

    this.mainCurve = new THREE.LineCurve3(
      new THREE.Vector3(-0.0102, 0, 0),
      new THREE.Vector3(0.0102, 0, 0)
    );
    this.mainBeadCount = 20;
  }

  // ==================== 12. TACTILE SWITCH (Fixed brass pads + flexing stainless snap dome!) ====================
  private buildSwitchAnatomy(): void {
    const brassMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.22, metalness: 0.94 })
    );
    const steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.18,
        metalness: 0.96,
        side: THREE.DoubleSide,
      })
    );
    this.switchContactGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: new THREE.Color(0x10b981),
        emissiveIntensity: 0,
        roughness: 0.2,
      })
    );

    // Outer fixed brass ring pads (left/right terminals)
    for (const sx of [-0.0019, 0.0019]) {
      const pad = this.makeInnerMesh(
        new THREE.BoxGeometry(0.0009, 0.00032, 0.0026),
        brassMat,
        'Inner_BrassPad'
      );
      pad.position.set(sx, 0.00105, 0);
      this.group.add(pad);
    }

    // Center stationary brass contact disc (lights emerald when dome snaps flat!)
    const centerContact = this.makeInnerMesh(
      new THREE.CylinderGeometry(0.00072, 0.00072, 0.00036, 18),
      this.switchContactGlowMat,
      'Inner_CenterContact'
    );
    centerContact.position.set(0, 0.00112, 0);
    this.group.add(centerContact);

    // Snap-action curved stainless-steel dome spring (flattens scale.y from 1.0 -> 0.18 when pressed!)
    this.switchDomeMesh = this.makeInnerMesh(
      new THREE.SphereGeometry(0.00195, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
      steelMat,
      'Inner_SnapDome'
    );
    this.switchDomeMesh.position.set(0, 0.00075, 0);
    this.group.add(this.switchDomeMesh);

    // Current path: Left lead -> across flexed stainless dome -> Right lead
    this.mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.0026, -0.0026, 0.0024),
      new THREE.Vector3(-0.0019, 0.00125, 0),
      new THREE.Vector3(0, 0.00145, 0),
      new THREE.Vector3(0.0019, 0.00125, 0),
      new THREE.Vector3(0.0026, -0.0026, -0.0024),
    ]);
    this.mainBeadCount = 16;
  }

  // ==================== LIVE STATE & ANIMATION UPDATES ====================

  /** Set smooth X-Ray cutaway transparency (0 = solid Cycles PBR, 1 = crystal-clear X-Ray shell) */
  setCutaway(amount: number): void {
    this.cutaway = THREE.MathUtils.clamp(amount, 0, 1);
    this.applyShellAndThermalMaterials();
  }

  /** Push latest live physics output + interactive control values from store */
  applyPhysics(physics: AnatomyPhysicsInput, controls: AnatomyControlValues): void {
    this.lastPhysics = physics;
    this.lastControls = controls;

    // Live 3D resistor IEC color-band update when user switches resistance (100 / 330 / 1k / 4.7k Ω)!
    if (this.lessonId === 'resistor' && typeof controls.resistanceOhms === 'number') {
      if (controls.resistanceOhms !== this.lastResistorOhms) {
        this.lastResistorOhms = controls.resistanceOhms;
        applyResistorColorBandsToObject(this.glbModel, controls.resistanceOhms, 4, 5, this.maxAnisotropy);
        for (const sm of this.savedMeshes) {
          if (sm.mat.name === 'Mat_Resistor_Body') {
            sm.map = sm.mat.map;
            sm.colorHex = 0xffffff;
          }
        }
      }
    }

    this.applyShellAndThermalMaterials();
    this.applyComponentSpecificPhysics();
  }

  private applyShellAndThermalMaterials(): void {
    const p = this.lastPhysics;
    const cut = this.cutaway;
    const thermalSpan = Math.max(20, p.maxTempC - 55);
    const heatFactor = THREE.MathUtils.clamp((p.tempC - 55) / thermalSpan, 0, 1);

    // 1. Update Blender GLB outer casing & solid leads (X-Ray transparency + thermal glow + burnout char)
    for (const sm of this.savedMeshes) {
      if (p.burnedOut) {
        if (sm.isGlass && this.lessonId === 'fuse') {
          // Smoky fogged borosilicate tube when fuse blows!
          sm.mat.map = null;
          sm.mat.color.setHex(0x4a4640);
          sm.mat.emissive.setRGB(heatFactor * 0.25, heatFactor * 0.06, 0);
          sm.mat.emissiveIntensity = heatFactor * 0.5;
          sm.mat.transparent = true;
          sm.mat.opacity = THREE.MathUtils.lerp(0.68, 0.28, cut);
          sm.mat.depthWrite = false;
          sm.mesh.renderOrder = 8;
        } else if (sm.isCasing) {
          sm.mat.map = null;
          sm.mat.color.setHex(0x1e1b18);
          sm.mat.roughness = 0.9;
          sm.mat.metalness = 0.06;
          sm.mat.emissive.setRGB(heatFactor * 0.7, heatFactor * 0.16, 0);
          sm.mat.emissiveIntensity = heatFactor * 0.85;
          const xRayActive = cut > 0.02;
          sm.mat.transparent = xRayActive || sm.transparent;
          sm.mat.opacity = xRayActive ? THREE.MathUtils.lerp(1.0, 0.26, cut) : 1.0;
          sm.mat.depthWrite = !xRayActive;
          sm.mesh.renderOrder = xRayActive ? 8 : 0;
        } else {
          // Leads stay metallic
          sm.mat.color.setHex(sm.colorHex);
          sm.mat.emissive.setHex(sm.emissiveHex);
          sm.mat.emissiveIntensity = sm.emissiveIntensity;
        }
        sm.mat.needsUpdate = true;
        continue;
      }

      // Pristine healthy / heating state
      const mapChanged = sm.mat.map !== sm.map;
      sm.mat.map = sm.map;
      sm.mat.color.setHex(sm.colorHex);
      sm.mat.roughness = sm.roughness;
      sm.mat.metalness = sm.metalness;

      if (sm.isCasing) {
        const xRayActive = cut > 0.02;
        if (this.lessonId === 'led') {
          const br = THREE.MathUtils.clamp(p.ledBrightness, 0, 1);
          sm.mat.color.setHex(0xef4444);
          sm.mat.emissive.setHex(0xff2a1a);
          sm.mat.emissiveIntensity = 0.06 + br * (1.8 * (1 - cut * 0.55));
          sm.mat.transparent = true;
          sm.mat.opacity = THREE.MathUtils.lerp(0.78, 0.2, cut);
          sm.mat.depthWrite = false;
          sm.mesh.renderOrder = 8;
        } else if (sm.isGlass && this.lessonId === 'fuse') {
          sm.mat.transparent = true;
          sm.mat.opacity = THREE.MathUtils.lerp(0.32, 0.14, cut);
          sm.mat.depthWrite = false;
          sm.mat.emissive.setHex(0x0ea5e9);
          sm.mat.emissiveIntensity = 0.06 * cut;
          sm.mesh.renderOrder = 8;
        } else if (xRayActive) {
          sm.mat.transparent = true;
          sm.mat.opacity = THREE.MathUtils.lerp(sm.opacity, 0.15, cut);
          sm.mat.depthWrite = false;
          sm.mesh.renderOrder = 8;
          if (heatFactor > 0.05) {
            sm.mat.emissive.setRGB(heatFactor * 0.95, heatFactor * 0.26, 0.02);
            sm.mat.emissiveIntensity = heatFactor * 1.1;
          } else {
            sm.mat.emissive.setHex(0x38bdf8);
            sm.mat.emissiveIntensity = 0.1 * cut;
          }
        } else {
          sm.mat.transparent = sm.transparent;
          sm.mat.opacity = sm.opacity;
          sm.mat.depthWrite = sm.depthWrite;
          sm.mesh.renderOrder = 0;
          if (heatFactor > 0.05) {
            sm.mat.emissive.setRGB(heatFactor * 0.95, heatFactor * 0.25, 0.02);
            sm.mat.emissiveIntensity = heatFactor * 1.15;
          } else {
            sm.mat.emissive.setHex(sm.emissiveHex);
            sm.mat.emissiveIntensity = sm.emissiveIntensity;
          }
        }
      } else {
        sm.mat.transparent = sm.transparent;
        sm.mat.opacity = sm.opacity;
        sm.mat.depthWrite = sm.depthWrite;
        sm.mesh.renderOrder = 0;
        sm.mat.emissive.setHex(sm.emissiveHex);
        sm.mat.emissiveIntensity = sm.emissiveIntensity;
      }

      if (mapChanged) sm.mat.needsUpdate = true;
    }

    // 2. Internal thermal glow & burnout charring
    for (const ic of this.innerCharMats) {
      ic.mat.color.setHex(p.burnedOut ? 0x1e1b18 : ic.origColor);
    }
    for (const hm of this.heatGlowMats) {
      if (p.burnedOut) {
        hm.emissive.setRGB(heatFactor * 0.75, heatFactor * 0.15, 0);
        hm.emissiveIntensity = heatFactor * 0.9;
      } else if (heatFactor > 0.05) {
        hm.emissive.setRGB(1.0, 0.34 - heatFactor * 0.16, 0.03);
        hm.emissiveIntensity = heatFactor * 1.65;
      } else {
        hm.emissive.setHex(0x000000);
        hm.emissiveIntensity = 0;
      }
    }
  }

  private applyComponentSpecificPhysics(): void {
    const p = this.lastPhysics;

    // Capacitor live +/- charge rings & reverse warning
    if (this.lessonId === 'capacitor' && this.capAnodeRingMat && this.capCathodeRingMat) {
      const ch = THREE.MathUtils.clamp(p.chargeLevel, 0, 1);
      const revWarn = (typeof this.lastControls.voltageV === 'number' && this.lastControls.voltageV < -0.5);
      if (p.burnedOut) {
        this.capAnodeRingMat.emissiveIntensity = 0.05;
        this.capCathodeRingMat.emissiveIntensity = 0.05;
      } else if (revWarn) {
        this.capAnodeRingMat.emissive.setHex(0xef4444);
        this.capAnodeRingMat.emissiveIntensity = 1.8;
        this.capCathodeRingMat.emissive.setHex(0xef4444);
        this.capCathodeRingMat.emissiveIntensity = 1.8;
      } else {
        this.capAnodeRingMat.emissive.setHex(0xf97316);
        this.capAnodeRingMat.emissiveIntensity = 0.15 + ch * 2.1;
        this.capCathodeRingMat.emissive.setHex(0x38bdf8);
        this.capCathodeRingMat.emissiveIntensity = 0.15 + ch * 2.1;
      }
      if (this.capDielectricMat) {
        this.capDielectricMat.emissiveIntensity = p.burnedOut ? 0.05 : 0.18 + ch * 0.95;
      }
    }

    // Diode live dynamic Depletion Zone barrier thickness (0.08 forward -> 1.0 reverse!)
    if (this.lessonId === 'diode' && this.depletionMesh && this.depletionMat) {
      const dw = THREE.MathUtils.clamp(p.depletionWidth, 0.06, 1.0);
      this.depletionMesh.scale.set(1, dw, 1); // Cylinder rotated 90° around Z -> local Y is world X width!
      if (p.burnedOut) {
        this.depletionMat.color.setHex(0x27272a);
        this.depletionMat.emissive.setHex(0x991b1b);
        this.depletionMat.emissiveIntensity = 0.4;
      } else if (dw < 0.25) {
        // Forward conducting: crisp thin emerald-cyan barrier!
        this.depletionMat.color.setHex(0x34d399);
        this.depletionMat.emissive.setHex(0x10b981);
        this.depletionMat.emissiveIntensity = 1.25;
        this.depletionMat.opacity = 0.85;
      } else {
        // Reverse blocking: wide electric violet-amber insulating barrier!
        this.depletionMat.color.setHex(0xc084fc);
        this.depletionMat.emissive.setHex(0x9333ea);
        this.depletionMat.emissiveIntensity = 0.55 + dw * 0.95;
        this.depletionMat.opacity = 0.65 + dw * 0.25;
      }
    }

    // LED die glow & halo
    if (this.lessonId === 'led' && this.ledDieMat) {
      const br = p.burnedOut ? 0 : THREE.MathUtils.clamp(p.ledBrightness, 0, 1);
      this.ledDieMat.emissive.setHex(0xff2a1a);
      this.ledDieMat.emissiveIntensity = p.burnedOut ? 0.04 : 0.12 + br * 4.5;
      if (this.ledHalo) {
        this.ledHalo.visible = br > 0.03;
        this.ledHalo.material.opacity = br * 0.78;
        const sc = 0.005 + br * 0.0095;
        this.ledHalo.scale.set(sc, sc, 1);
      }
    }

    // BJT P-base glow when V_BE forward biases base-emitter junction
    if (this.lessonId === 'bjt' && this.bjtBaseMat && !p.burnedOut) {
      const vbe = typeof this.lastControls.vbeV === 'number' ? this.lastControls.vbeV : 0;
      const active = THREE.MathUtils.clamp((vbe - 0.52) / 0.35, 0, 1);
      this.bjtBaseMat.emissive.setHex(0xf97316);
      this.bjtBaseMat.emissiveIntensity = 0.2 + active * 1.4;
    }

    // MOSFET live luminous conductive N-Channel bridge materializing when V_GS > 3.5V!
    if (this.lessonId === 'mosfet' && this.mosfetChannelMesh && this.mosfetChannelMat) {
      const cond = p.burnedOut ? 0 : THREE.MathUtils.clamp(p.channelConductance, 0, 1);
      this.mosfetChannelMesh.visible = cond > 0.02;
      this.mosfetChannelMesh.scale.set(1, 0.35 + cond * 0.72, 0.35 + cond * 0.95);
      this.mosfetChannelMat.opacity = cond * 0.92;
      this.mosfetChannelMat.emissiveIntensity = cond * 2.8;
      if (this.mosfetGateMat) {
        const vgs = typeof this.lastControls.vgsV === 'number' ? this.lastControls.vgsV : 0;
        this.mosfetGateMat.emissiveIntensity = 0.12 + THREE.MathUtils.clamp(vgs / 12, 0, 1) * 1.1;
      }
    }

    // IC-DIP8 monolithic die live status glow (shifts amber/crimson on rail clipping!)
    if (this.lessonId === 'ic-dip8' && this.icDieMat && !p.burnedOut) {
      const clipped = Math.abs(p.outputV) >= 10.8;
      this.icDieMat.emissive.setHex(clipped ? 0xf59e0b : 0x38bdf8);
      this.icDieMat.emissiveIntensity = clipped ? 1.55 : 0.35 + (Math.abs(p.outputV) / 11) * 0.95;
    }

    // Fuse calibrated filament incandescence & physical snap/split on blow!
    if (this.lessonId === 'fuse' && this.fuseFilamentMat && this.fuseBridgeMesh && this.fuseMeltBeads) {
      if (p.burnedOut) {
        this.fuseBridgeMesh.visible = false;
        this.fuseMeltBeads.visible = true;
        this.fuseFilamentMat.color.setHex(0x2d2926);
        this.fuseFilamentMat.emissive.setHex(0x9a3412);
        const residual = THREE.MathUtils.clamp((p.tempC - 80) / 300, 0, 1);
        this.fuseFilamentMat.emissiveIntensity = residual * 0.9;
      } else {
        this.fuseBridgeMesh.visible = true;
        this.fuseMeltBeads.visible = false;
        const heat = THREE.MathUtils.clamp((p.tempC - 45) / Math.max(40, p.maxTempC - 45), 0, 1);
        this.fuseFilamentMat.color.setHex(0xdbe4ee);
        if (heat > 0.08) {
          // Cherry red -> blazing incandescent orange-white!
          this.fuseFilamentMat.emissive.setRGB(1.0, 0.25 + heat * 0.72, heat * heat * 0.65);
          this.fuseFilamentMat.emissiveIntensity = heat * 4.2;
        } else {
          this.fuseFilamentMat.emissive.setHex(0x10b981);
          this.fuseFilamentMat.emissiveIntensity = p.flowSpeed > 0.02 ? 0.38 : 0.0;
        }
      }
    }
  }

  /**
   * Advance continuous 60fps physics animations:
   * - Current-flow beads along leads & internal path
   * - Toroidal / E-I magnetic flux ring pulsation
   * - LED radial photon rays
   * - Smooth potentiometer wiper + shaft rotation
   * - Smooth tactile switch cap depression + stainless dome snap-flex
   * Returns true if any visual animated this frame (drives Smart CAD Render-On-Demand!).
   */
  update(dt: number): boolean {
    if (this.disposed) return false;
    this.animPhase += dt;
    let dirty = false;
    const p = this.lastPhysics;

    // 1. Potentiometer smooth wiper + Blender shaft rotation
    if (this.lessonId === 'potentiometer' && this.potWiperPivot) {
      const pct = typeof this.lastControls.wiperPct === 'number' ? this.lastControls.wiperPct : 50;
      const targetAngle = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(135, -135, pct / 100));
      const diff = targetAngle - this.potCurAngle;
      if (Math.abs(diff) > 0.001) {
        this.potCurAngle += diff * Math.min(1, dt * 16);
        dirty = true;
      } else {
        this.potCurAngle = targetAngle;
      }
      this.potWiperPivot.rotation.y = this.potCurAngle;
      if (this.potShaftObj) {
        this.potShaftObj.rotation.y = this.potCurAngle;
      }
    }

    // 2. Tactile switch smooth plunger depression + stainless dome flex
    if (this.lessonId === 'switch' && this.switchDomeMesh) {
      const targetPress = this.lastControls.pressed ? 1 : 0;
      const diff = targetPress - this.switchCurPress;
      if (Math.abs(diff) > 0.002) {
        this.switchCurPress += diff * Math.min(1, dt * 22);
        dirty = true;
      } else {
        this.switchCurPress = targetPress;
      }
      // Flatten curved stainless dome smoothly onto center brass pad!
      this.switchDomeMesh.scale.set(1, THREE.MathUtils.lerp(1.0, 0.22, this.switchCurPress), 1);
      this.switchDomeMesh.position.y = THREE.MathUtils.lerp(0.00075, 0.00118, this.switchCurPress);
      if (this.switchCapObj) {
        this.switchCapObj.position.y = this.switchCapBaseY - this.switchCurPress * 0.00085;
      }
      if (this.switchContactGlowMat) {
        this.switchContactGlowMat.emissiveIntensity = this.switchCurPress * 1.9;
      }
    }

    // 3. Magnetic flux ring pulsing / alternating (Inductor & Transformer!)
    if (this.fluxGroup && this.fluxRings.length > 0) {
      const flux = p.burnedOut ? 0 : THREE.MathUtils.clamp(p.fluxIntensity, 0, 1);
      this.fluxGroup.visible = flux > 0.02;
      if (flux > 0.02) {
        const isAc = this.lessonId === 'transformer' || (typeof this.lastControls.freqKhz === 'number' && this.lastControls.freqKhz > 0.01);
        const pulse = isAc ? 0.5 + 0.5 * Math.sin(this.animPhase * 6.2) : 0.85 + 0.15 * Math.sin(this.animPhase * 2.4);
        const sc = 0.72 + flux * (0.28 + pulse * 0.14);
        this.fluxGroup.scale.setScalar(sc);
        for (let i = 0; i < this.fluxMats.length; i++) {
          const m = this.fluxMats[i];
          m.opacity = THREE.MathUtils.clamp(flux * (0.35 + pulse * 0.55), 0, 0.92);
          if (this.lessonId === 'transformer' && isAc) {
            const sign = Math.sin(this.animPhase * 6.2) >= 0;
            m.color.setHex(sign ? 0x38bdf8 : 0xc084fc);
          }
        }
        dirty = true;
      }
    }

    // 4. LED expanding radial photon rays!
    if (this.lessonId === 'led' && this.ledRaysGroup && this.ledRayMat) {
      const br = p.burnedOut ? 0 : THREE.MathUtils.clamp(p.ledBrightness, 0, 1);
      this.ledRaysGroup.visible = br > 0.04;
      if (br > 0.04) {
        this.ledRayMat.opacity = br * 0.82;
        for (const r of this.ledRayMeshes) {
          const cycle = (this.animPhase * (0.9 + br * 1.8) + r.phase) % 1;
          const dist = 0.0012 + cycle * (0.0032 + br * 0.0028);
          r.mesh.position.copy(r.dir).multiplyScalar(dist);
          const fadeScale = Math.sin(cycle * Math.PI) * (0.55 + br * 0.7);
          r.mesh.scale.set(1, Math.max(0.15, fadeScale), 1);
        }
        dirty = true;
      }
    }

    // 5. Pooled InstancedMesh 3D current-flow beads!
    const speed = p.burnedOut ? 0 : Math.abs(p.flowSpeed);
    const showMain = this.mainCurve !== null && speed > 0.008;
    const showAux =
      this.auxCurve !== null &&
      speed > 0.008 &&
      (this.lessonId !== 'transformer' || Math.abs(p.secondaryV) > 0.08);

    if (!showMain && !showAux) {
      if (this.beadMesh.visible) {
        this.beadMesh.visible = false;
        this.beadMesh.count = 0;
        dirty = true;
      }
      return dirty;
    }

    let count = 0;
    const isOscillating =
      (this.lessonId === 'inductor' && typeof this.lastControls.freqKhz === 'number' && this.lastControls.freqKhz > 0.01) ||
      (this.lessonId === 'transformer' && typeof this.lastControls.freqHz === 'number' && this.lastControls.freqHz > 0.01);

    const dirSign = p.flowDirection < 0 ? -1 : 1;
    const travel = isOscillating
      ? Math.sin(this.animPhase * (2.6 + speed * 4.5)) * 0.18
      : this.animPhase * (0.18 + speed * 0.92) * dirSign;

    // Color beads warm amber at high current / thermal load, crisp electric cyan at normal conduction
    const hot = THREE.MathUtils.clamp((p.tempC - 55) / 80, 0, 1);

    if (showMain && this.mainCurve) {
      const nMain = Math.min(this.mainBeadCount, MAX_BEADS);
      this.tmpColor.setHex(this.lessonId === 'bjt' ? 0xfbbf24 : hot > 0.35 ? 0xfb923c : 0x38bdf8);
      for (let i = 0; i < nMain && count < MAX_BEADS; i++) {
        let u = (i / nMain + travel) % 1;
        if (u < 0) u += 1;
        this.mainCurve.getPointAt(u, this.tmpPos);
        this.dummy.position.copy(this.tmpPos);
        const pulse = 0.85 + 0.32 * Math.sin(this.animPhase * 8 + i * 0.9);
        const beadScale = (0.78 + speed * 0.45) * pulse;
        this.dummy.scale.setScalar(beadScale);
        this.dummy.updateMatrix();
        this.beadMesh.setMatrixAt(count, this.dummy.matrix);
        this.beadMesh.setColorAt(count, this.tmpColor);
        count++;
      }
    }

    if (showAux && this.auxCurve && this.auxBeadCount > 0) {
      const nAux = Math.min(this.auxBeadCount, MAX_BEADS - count);
      this.tmpColor.setHex(this.lessonId === 'transformer' ? 0xc084fc : 0x22d3ee);
      for (let i = 0; i < nAux && count < MAX_BEADS; i++) {
        let u = (i / nAux + travel * (this.lessonId === 'bjt' ? 0.55 : 1.0)) % 1;
        if (u < 0) u += 1;
        this.auxCurve.getPointAt(u, this.tmpPos);
        this.dummy.position.copy(this.tmpPos);
        const auxScale = this.lessonId === 'bjt' ? 0.58 : 0.78 + speed * 0.35;
        this.dummy.scale.setScalar(auxScale);
        this.dummy.updateMatrix();
        this.beadMesh.setMatrixAt(count, this.dummy.matrix);
        this.beadMesh.setColorAt(count, this.tmpColor);
        count++;
      }
    }

    this.beadMesh.count = count;
    this.beadMesh.visible = count > 0;
    this.beadMesh.instanceMatrix.needsUpdate = true;
    if (this.beadMesh.instanceColor) {
      this.beadMesh.instanceColor.needsUpdate = true;
    }
    return true;
  }

  dispose(): void {
    this.disposed = true;
    this.group.parent?.remove(this.group);
    for (const g of this.ownedGeometries) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.ownedTextures) t.dispose();
    this.ownedGeometries.length = 0;
    this.ownedMaterials.length = 0;
    this.ownedTextures.length = 0;
    this.savedMeshes.length = 0;
  }
}
