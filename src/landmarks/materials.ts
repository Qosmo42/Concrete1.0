import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { LandmarkManifest, ObservationLens } from "../types";

export const METRES_TO_UNITS = 0.01;

export interface LandmarkMaterialBank {
  limestone: THREE.MeshStandardMaterial;
  warmStone: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  glassDark: THREE.MeshStandardMaterial;
  roofTile: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  crimson: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  bambooGreen: THREE.MeshStandardMaterial;
  waterPool: THREE.MeshStandardMaterial;
  pandaWhite: THREE.MeshStandardMaterial;
  pandaBlack: THREE.MeshStandardMaterial;
  emissiveWarm: THREE.MeshStandardMaterial;
  emissiveCool: THREE.MeshStandardMaterial;
  emissiveTwin: THREE.ShaderMaterial;
  dispose(): void;
}

export type StandardMaterialKey = Exclude<keyof LandmarkMaterialBank, "dispose" | "emissiveTwin">;
export type MaterialKey = Exclude<keyof LandmarkMaterialBank, "dispose">;

export interface MaterialRuntimeMeta {
  baseColors: Map<THREE.MeshStandardMaterial, THREE.Color>;
  doubleSidedClones: Map<MaterialKey, THREE.Material>;
  getMaterial(key: MaterialKey, doubleSided: boolean): THREE.Material;
  updateAppearance(nightFactor: number, timeSec: number, lensMode: ObservationLens): void;
}

const TWIN_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vNormalDir;
  void main() {
    vLocalPos = position;
    vNormalDir = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TWIN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uNight;
  uniform float uTime;
  uniform float uLensDim;
  varying vec3 vLocalPos;
  varying vec3 vNormalDir;

  void main() {
    vec3 dayGlass = vec3(0.42, 0.51, 0.56);
    vec3 mullionTone = vec3(0.58, 0.62, 0.60);

    float hNorm = clamp(vLocalPos.y / 2.18, 0.0, 1.0);
    float floorBand = smoothstep(0.45, 0.92, abs(sin(vLocalPos.y * 92.0)));
    float vMullion = smoothstep(0.65, 0.96, abs(sin((vLocalPos.x + vLocalPos.z) * 75.0)));

    float lightDot = max(dot(normalize(vNormalDir), normalize(vec3(0.48, 0.72, 0.50))), 0.0);
    vec3 baseDay = mix(dayGlass, mullionTone, vMullion * 0.28 + floorBand * 0.16);
    baseDay *= (0.64 + 0.42 * lightDot);

    float waveA = sin(vLocalPos.y * 11.5 - uTime * 0.65 + vLocalPos.x * 4.5);
    float waveB = cos(vLocalPos.y * 6.2 + uTime * 0.42 - vLocalPos.z * 3.8);
    float ribbonMask = smoothstep(0.15, 0.92, 0.5 + 0.35 * waveA + 0.25 * waveB);

    float zoneMask = smoothstep(0.10, 0.26, hNorm) * (1.0 - smoothstep(0.88, 0.99, hNorm));
    float floorLines = 0.55 + 0.45 * smoothstep(-0.2, 0.75, sin(vLocalPos.y * 125.0));

    vec3 silkGold = vec3(0.90, 0.73, 0.42);
    vec3 silkCream = vec3(0.96, 0.86, 0.64);
    vec3 ribbonColor = mix(silkGold, silkCream, ribbonMask * 0.65) * floorLines;

    float nightGlow = uNight * zoneMask * (0.28 + 0.72 * ribbonMask);
    vec3 nightBase = baseDay * mix(1.0, 0.38, uNight);
    vec3 finalColor = nightBase + ribbonColor * nightGlow * 0.95;

    vec3 muted = vec3(dot(finalColor, vec3(0.299, 0.587, 0.114)));
    finalColor = mix(finalColor, muted * 0.85, 1.0 - uLensDim);

    gl_FragColor = vec4(finalColor, 1.0);
  }
`;

const META_MAP = new WeakMap<LandmarkMaterialBank, MaterialRuntimeMeta>();

export function getMaterialRuntimeMeta(bank: LandmarkMaterialBank): MaterialRuntimeMeta | undefined {
  return META_MAP.get(bank);
}

export function createLandmarkMaterials(): LandmarkMaterialBank {
  const baseColors = new Map<THREE.MeshStandardMaterial, THREE.Color>();

  const makeStd = (
    hex: number,
    roughness: number,
    metalness: number,
    extra: Partial<THREE.MeshStandardMaterialParameters> = {}
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness,
      side: THREE.FrontSide,
      ...extra
    });
    baseColors.set(mat, mat.color.clone());
    return mat;
  };

  const limestone = makeStd(0xece7da, 0.78, 0.04);
  const warmStone = makeStd(0xd8cfc0, 0.82, 0.03);
  const concrete = makeStd(0xd8d4c8, 0.85, 0.05);
  const glass = makeStd(0x6f8c96, 0.22, 0.38);
  const glassDark = makeStd(0x475963, 0.26, 0.42);
  const roofTile = makeStd(0x4d5a60, 0.74, 0.08);
  const terracotta = makeStd(0xa87a62, 0.76, 0.05);
  const crimson = makeStd(0x8c4338, 0.72, 0.04);
  const timber = makeStd(0x6f533e, 0.78, 0.03);
  const brass = makeStd(0xcfa756, 0.34, 0.72);
  const metal = makeStd(0x9aa2a8, 0.36, 0.68);
  const bambooGreen = makeStd(0x7d997f, 0.82, 0.02);
  const waterPool = makeStd(0x6e8b92, 0.14, 0.25);
  const pandaWhite = makeStd(0xf2efe9, 0.72, 0.02);
  const pandaBlack = makeStd(0x2c2e32, 0.76, 0.04);

  const emissiveWarm = makeStd(0xd9ba7f, 0.45, 0.15, {
    emissive: new THREE.Color(0xe5b365),
    emissiveIntensity: 0
  });
  const emissiveCool = makeStd(0x7f9eab, 0.32, 0.25, {
    emissive: new THREE.Color(0x7aaac2),
    emissiveIntensity: 0
  });

  const emissiveTwin = new THREE.ShaderMaterial({
    uniforms: {
      uNight: { value: 0 },
      uTime: { value: 0 },
      uLensDim: { value: 1 }
    },
    vertexShader: TWIN_VERTEX_SHADER,
    fragmentShader: TWIN_FRAGMENT_SHADER,
    side: THREE.FrontSide
  });

  const doubleSidedClones = new Map<MaterialKey, THREE.Material>();

  const bank: LandmarkMaterialBank = {
    limestone,
    warmStone,
    concrete,
    glass,
    glassDark,
    roofTile,
    terracotta,
    crimson,
    timber,
    brass,
    metal,
    bambooGreen,
    waterPool,
    pandaWhite,
    pandaBlack,
    emissiveWarm,
    emissiveCool,
    emissiveTwin,
    dispose() {
      for (const mat of baseColors.keys()) {
        mat.dispose();
      }
      emissiveTwin.dispose();
      for (const clone of doubleSidedClones.values()) {
        clone.dispose();
      }
      doubleSidedClones.clear();
    }
  };

  const getMaterial = (key: MaterialKey, doubleSided: boolean): THREE.Material => {
    const base = bank[key];
    if (!doubleSided) return base;
    let clone = doubleSidedClones.get(key);
    if (!clone) {
      clone = base.clone();
      clone.side = THREE.DoubleSide;
      if (clone instanceof THREE.MeshStandardMaterial && base instanceof THREE.MeshStandardMaterial) {
        const orig = baseColors.get(base);
        if (orig) baseColors.set(clone, orig.clone());
      }
      doubleSidedClones.set(key, clone);
    }
    return clone;
  };

  const neutralDimTarget = new THREE.Color(0xb8b5ab);
  const tmpColor = new THREE.Color();

  const updateAppearance = (
    nightFactor: number,
    timeSec: number,
    lensMode: ObservationLens
  ): void => {
    const n = THREE.MathUtils.clamp(nightFactor, 0, 1);
    const dimMode = lensMode === "metro" || lensMode === "greenway";
    const lensFactor = dimMode ? 0.72 : 1.0;

    for (const [mat, origColor] of baseColors.entries()) {
      if (dimMode) {
        tmpColor.copy(origColor).lerp(neutralDimTarget, 0.28).multiplyScalar(0.84);
        mat.color.copy(tmpColor);
      } else {
        mat.color.copy(origColor);
      }
    }

    const warmPulse = 1.0 + 0.03 * Math.sin(timeSec * 0.9);
    const coolPulse = 1.0 + 0.04 * Math.sin(timeSec * 1.3 + 1.1);

    const warmIntensity = n * 1.15 * lensFactor * warmPulse;
    const coolIntensity = n * 0.85 * lensFactor * coolPulse;

    emissiveWarm.emissiveIntensity = warmIntensity;
    emissiveCool.emissiveIntensity = coolIntensity;

    const warmClone = doubleSidedClones.get("emissiveWarm");
    if (warmClone instanceof THREE.MeshStandardMaterial) {
      warmClone.emissiveIntensity = warmIntensity;
    }
    const coolClone = doubleSidedClones.get("emissiveCool");
    if (coolClone instanceof THREE.MeshStandardMaterial) {
      coolClone.emissiveIntensity = coolIntensity;
    }

    emissiveTwin.uniforms.uNight.value = n;
    emissiveTwin.uniforms.uTime.value = timeSec;
    emissiveTwin.uniforms.uLensDim.value = lensFactor;
  };

  META_MAP.set(bank, {
    baseColors,
    doubleSidedClones,
    getMaterial,
    updateAppearance
  });

  return bank;
}

export function mergeByMaterial(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  const prepared: THREE.BufferGeometry[] = [];
  for (const raw of geometries) {
    const pos = raw.getAttribute("position");
    if (!pos || pos.count === 0) {
      raw.dispose();
      continue;
    }
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    raw.dispose();
    if (!g.getAttribute("normal")) {
      g.computeVertexNormals();
    }
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== "position" && attrName !== "normal") {
        g.deleteAttribute(attrName);
      }
    }
    prepared.push(g);
  }
  if (prepared.length === 0) return null;
  if (prepared.length === 1) return prepared[0];
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  return merged ?? null;
}

export interface TransformSpec {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();

export class PartCollector {
  private frontBuckets = new Map<MaterialKey, THREE.BufferGeometry[]>();
  private doubleBuckets = new Map<MaterialKey, THREE.BufferGeometry[]>();

  add(
    mat: MaterialKey,
    geo: THREE.BufferGeometry,
    tx?: TransformSpec,
    doubleSided = false
  ): void {
    if (tx) {
      _pos.set(tx.x ?? 0, tx.y ?? 0, tx.z ?? 0);
      _euler.set(tx.rx ?? 0, tx.ry ?? 0, tx.rz ?? 0, "YXZ");
      _quat.setFromEuler(_euler);
      _scale.set(tx.sx ?? 1, tx.sy ?? 1, tx.sz ?? 1);
      _mat4.compose(_pos, _quat, _scale);
      geo.applyMatrix4(_mat4);
    }
    const target = doubleSided ? this.doubleBuckets : this.frontBuckets;
    let list = target.get(mat);
    if (!list) {
      list = [];
      target.set(mat, list);
    }
    list.push(geo);
  }

  addBox(
    mat: MaterialKey,
    w: number,
    h: number,
    d: number,
    x = 0,
    yCenter = 0,
    z = 0,
    ry = 0,
    rx = 0,
    rz = 0,
    doubleSided = false
  ): void {
    const geo = new THREE.BoxGeometry(w, h, d);
    this.add(mat, geo, { x, y: yCenter, z, rx, ry, rz }, doubleSided);
  }

  addBoxBase(
    mat: MaterialKey,
    w: number,
    h: number,
    d: number,
    x = 0,
    yBase = 0,
    z = 0,
    ry = 0,
    doubleSided = false
  ): void {
    this.addBox(mat, w, h, d, x, yBase + h * 0.5, z, ry, 0, 0, doubleSided);
  }

  addCylBase(
    mat: MaterialKey,
    rTop: number,
    rBot: number,
    h: number,
    segs: number,
    x = 0,
    yBase = 0,
    z = 0,
    ry = 0,
    doubleSided = false
  ): void {
    const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
    this.add(mat, geo, { x, y: yBase + h * 0.5, z, ry }, doubleSided);
  }

  addConeBase(
    mat: MaterialKey,
    r: number,
    h: number,
    segs: number,
    x = 0,
    yBase = 0,
    z = 0,
    ry = 0,
    doubleSided = false
  ): void {
    const geo = new THREE.ConeGeometry(r, h, segs);
    this.add(mat, geo, { x, y: yBase + h * 0.5, z, ry }, doubleSided);
  }

  addSphere(
    mat: MaterialKey,
    r: number,
    wSegs: number,
    hSegs: number,
    x = 0,
    yCenter = 0,
    z = 0,
    sx = 1,
    sy = 1,
    sz = 1
  ): void {
    const geo = new THREE.SphereGeometry(r, wSegs, hSegs);
    this.add(mat, geo, { x, y: yCenter, z, sx, sy, sz });
  }

  addPrismXZ(
    mat: MaterialKey,
    points: [number, number][],
    height: number,
    yBase = 0,
    x = 0,
    z = 0,
    ry = 0,
    bevel = 0
  ): void {
    if (points.length < 3) return;
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], -points[0][1]);
    for (let i = 1; i < points.length; i++) {
      shape.lineTo(points[i][0], -points[i][1]);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: bevel > 0 ? 2 : 0
    });
    geo.rotateX(-Math.PI / 2);
    this.add(mat, geo, { x, y: yBase, z, ry });
  }

  addFoundationSkirt(
    landmark: LandmarkManifest,
    shape: "rect" | "circle" = "rect",
    overrideW?: number,
    overrideD?: number,
    mat: MaterialKey = "warmStone"
  ): number {
    const deltaUnits = Math.max(0, landmark.groundY - landmark.minFootprintY);
    const skirtDepthM = Math.max(4.5, deltaUnits * 100 + 4.5);
    const w = overrideW ?? landmark.footprintSize[0];
    const d = overrideD ?? landmark.footprintSize[1];
    if (shape === "circle") {
      const r = Math.max(w, d) * 0.5;
      this.addCylBase(mat, r, r * 1.03, skirtDepthM, 36, 0, -skirtDepthM, 0);
    } else {
      this.addBoxBase(mat, w, skirtDepthM, d, 0, -skirtDepthM, 0);
    }
    return skirtDepthM;
  }

  buildGroup(landmark: LandmarkManifest, bank: LandmarkMaterialBank): THREE.Group {
    const group = new THREE.Group();
    group.name = `landmark-${landmark.id}`;
    group.position.set(landmark.position[0], landmark.groundY, landmark.position[1]);
    group.rotation.y = landmark.rotation ?? 0;

    const meta = getMaterialRuntimeMeta(bank);

    const flushBuckets = (buckets: Map<MaterialKey, THREE.BufferGeometry[]>, doubleSided: boolean) => {
      for (const [matKey, geos] of buckets.entries()) {
        const merged = mergeByMaterial(geos);
        if (!merged) continue;
        merged.scale(METRES_TO_UNITS, METRES_TO_UNITS, METRES_TO_UNITS);
        merged.computeBoundingBox();
        merged.computeBoundingSphere();

        const mat = meta ? meta.getMaterial(matKey, doubleSided) : bank[matKey];
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { landmarkId: landmark.id, materialKey: matKey };
        group.add(mesh);
      }
      buckets.clear();
    };

    flushBuckets(this.frontBuckets, false);
    flushBuckets(this.doubleBuckets, true);

    return group;
  }
}

export function addSichuanRoof(
  parts: PartCollector,
  width: number,
  depth: number,
  roofH: number,
  x = 0,
  yBase = 0,
  z = 0,
  ry = 0,
  overhang = 1.6,
  roofMat: MaterialKey = "roofTile",
  ridgeMat: MaterialKey = "warmStone",
  eaveMat: MaterialKey = "timber"
): void {
  const totalW = width + overhang * 2;
  const totalD = depth + overhang * 2;
  const halfW = totalW * 0.5;
  const halfD = totalD * 0.5;

  const segX = 10;
  const segZ = 8;
  const positions: number[] = [];

  const evalRoofY = (nx: number, nz: number): number => {
    const az = Math.abs(nz);
    const ax = Math.abs(nx);
    const slope = Math.pow(1 - az, 1.42) * roofH;
    const cornerFlare = Math.pow(ax, 2.0) * Math.pow(az, 1.8) * Math.min(1.1, roofH * 0.24);
    const eaveLift = Math.pow(az, 3.2) * Math.min(0.45, roofH * 0.1);
    return slope + cornerFlare + eaveLift;
  };

  for (let iz = 0; iz < segZ; iz++) {
    const nz0 = -1 + (2 * iz) / segZ;
    const nz1 = -1 + (2 * (iz + 1)) / segZ;
    for (let ix = 0; ix < segX; ix++) {
      const nx0 = -1 + (2 * ix) / segX;
      const nx1 = -1 + (2 * (ix + 1)) / segX;

      const x0 = nx0 * halfW;
      const x1 = nx1 * halfW;
      const z0 = nz0 * halfD;
      const z1 = nz1 * halfD;

      const y00 = evalRoofY(nx0, nz0);
      const y10 = evalRoofY(nx1, nz0);
      const y01 = evalRoofY(nx0, nz1);
      const y11 = evalRoofY(nx1, nz1);

      positions.push(x0, y00, z0, x0, y01, z1, x1, y10, z0);
      positions.push(x1, y10, z0, x0, y01, z1, x1, y11, z1);
    }
  }

  for (const side of [-1, 1]) {
    const gx = side * halfW;
    for (let iz = 0; iz < segZ; iz++) {
      const nz0 = -1 + (2 * iz) / segZ;
      const nz1 = -1 + (2 * (iz + 1)) / segZ;
      const z0 = nz0 * halfD;
      const z1 = nz1 * halfD;
      const y0 = evalRoofY(side, nz0);
      const y1 = evalRoofY(side, nz1);
      if (side > 0) {
        positions.push(gx, 0, z0, gx, y0, z0, gx, y1, z1);
        positions.push(gx, 0, z0, gx, y1, z1, gx, 0, z1);
      } else {
        positions.push(gx, 0, z0, gx, y1, z1, gx, y0, z0);
        positions.push(gx, 0, z0, gx, 0, z1, gx, y1, z1);
      }
    }
  }

  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  roofGeo.computeVertexNormals();
  parts.add(roofMat, roofGeo, { x, y: yBase, z, ry }, true);

  parts.addBox(eaveMat, width + 0.8, 0.7, depth + 0.8, x, yBase - 0.3, z, ry);

  const ridgeY = yBase + roofH + 0.25;
  parts.addBox(ridgeMat, totalW * 0.96, 0.55, 0.55, x, ridgeY, z, ry);
  const cosR = Math.cos(ry);
  const sinR = Math.sin(ry);
  for (const s of [-1, 1]) {
    const lx = s * (totalW * 0.48);
    parts.addBox(
      ridgeMat,
      0.85,
      1.1,
      0.65,
      x + lx * cosR,
      ridgeY + 0.4,
      z - lx * sinR,
      ry
    );
  }
}

export function addCourtyardHall(
  parts: PartCollector,
  width: number,
  depth: number,
  wallH: number,
  roofH: number,
  x = 0,
  yBase = 0,
  z = 0,
  ry = 0,
  opts: {
    wallMat?: MaterialKey;
    colMat?: MaterialKey;
    roofMat?: MaterialKey;
    plinthH?: number;
    doubleEave?: boolean;
    glowFacade?: boolean;
  } = {}
): void {
  const wallMat = opts.wallMat ?? "warmStone";
  const colMat = opts.colMat ?? "crimson";
  const roofMat = opts.roofMat ?? "roofTile";
  const plinthH = opts.plinthH ?? 1.1;

  parts.addBoxBase("limestone", width + 3.2, plinthH, depth + 3.2, x, yBase, z, ry);
  const floorY = yBase + plinthH;

  const innerW = width * 0.84;
  const innerD = depth * 0.78;
  parts.addBoxBase(wallMat, innerW, wallH, innerD, x, floorY, z, ry);

  if (opts.glowFacade !== false) {
    parts.addBoxBase("emissiveWarm", innerW * 0.68, wallH * 0.56, innerD + 0.24, x, floorY + 0.6, z, ry);
  }

  const bays = Math.max(3, Math.round(width / 5.2));
  const cosR = Math.cos(ry);
  const sinR = Math.sin(ry);
  const colZOff = depth * 0.46;
  for (let i = 0; i <= bays; i++) {
    const lx = -width * 0.46 + (width * 0.92 * i) / bays;
    for (const sz of [-1, 1]) {
      const lz = sz * colZOff;
      const wx = x + lx * cosR + lz * sinR;
      const wz = z - lx * sinR + lz * cosR;
      parts.addCylBase(colMat, 0.34, 0.38, wallH, 8, wx, floorY, wz);
    }
  }

  if (opts.doubleEave) {
    const lowerRoofY = floorY + wallH * 0.62;
    addSichuanRoof(parts, width + 1.8, depth + 1.8, roofH * 0.55, x, lowerRoofY, z, ry, 1.5, roofMat);
    parts.addBoxBase(wallMat, width * 0.7, wallH * 0.52, depth * 0.62, x, lowerRoofY + roofH * 0.25, z, ry);
    addSichuanRoof(
      parts,
      width * 0.74,
      depth * 0.66,
      roofH * 0.88,
      x,
      lowerRoofY + roofH * 0.25 + wallH * 0.52,
      z,
      ry,
      1.6,
      roofMat
    );
  } else {
    addSichuanRoof(parts, width, depth, roofH, x, floorY + wallH, z, ry, 1.7, roofMat);
  }
}

export function addPolygonalRoof(
  parts: PartCollector,
  sides: number,
  radius: number,
  height: number,
  x = 0,
  yBase = 0,
  z = 0,
  ry = 0,
  roofMat: MaterialKey = "roofTile",
  ribMat: MaterialKey = "brass"
): void {
  const rings = 5;
  const positions: number[] = [];
  const rotOffset = ry + Math.PI / sides;

  const ringRadius = (t: number) => radius * (1 - t * 0.96);
  const ringY = (t: number) => Math.pow(t, 0.68) * height;

  for (let r = 0; r < rings; r++) {
    const t0 = r / rings;
    const t1 = (r + 1) / rings;
    const rad0 = ringRadius(t0);
    const rad1 = ringRadius(t1);
    const y0 = ringY(t0) + (r === 0 ? Math.min(0.65, height * 0.14) : 0);
    const y1 = ringY(t1);

    for (let s = 0; s < sides; s++) {
      const a0 = rotOffset + (s / sides) * Math.PI * 2;
      const a1 = rotOffset + ((s + 1) / sides) * Math.PI * 2;
      const x00 = Math.cos(a0) * rad0;
      const z00 = Math.sin(a0) * rad0;
      const x01 = Math.cos(a1) * rad0;
      const z01 = Math.sin(a1) * rad0;
      const x10 = Math.cos(a0) * rad1;
      const z10 = Math.sin(a0) * rad1;
      const x11 = Math.cos(a1) * rad1;
      const z11 = Math.sin(a1) * rad1;

      positions.push(x00, y0, z00, x10, y1, z10, x01, y0, z01);
      positions.push(x01, y0, z01, x10, y1, z10, x11, y1, z11);
    }
  }

  const topR = ringRadius(1);
  const topY = ringY(1);
  for (let s = 0; s < sides; s++) {
    const a0 = rotOffset + (s / sides) * Math.PI * 2;
    const a1 = rotOffset + ((s + 1) / sides) * Math.PI * 2;
    positions.push(
      Math.cos(a0) * topR,
      topY,
      Math.sin(a0) * topR,
      0,
      height,
      0,
      Math.cos(a1) * topR,
      topY,
      Math.sin(a1) * topR
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  parts.add(roofMat, geo, { x, y: yBase, z }, true);

  for (let s = 0; s < sides; s++) {
    const a = rotOffset + (s / sides) * Math.PI * 2;
    const tipX = x + Math.cos(a) * radius * 0.96;
    const tipZ = z + Math.sin(a) * radius * 0.96;
    parts.addBox(ribMat, 0.36, 0.55, 0.36, tipX, yBase + Math.min(0.65, height * 0.14) + 0.18, tipZ, -a);
  }
}

export function addBambooCluster(
  parts: PartCollector,
  x: number,
  yBase: number,
  z: number,
  count: number,
  avgHeight: number,
  spreadR: number,
  seed = 1
): void {
  for (let i = 0; i < count; i++) {
    const angle = (i * 2.39996 + seed * 1.7) % (Math.PI * 2);
    const dist = spreadR * (0.25 + 0.72 * (((i * 37 + seed * 13) % 100) / 100));
    const bx = x + Math.cos(angle) * dist;
    const bz = z + Math.sin(angle) * dist;
    const h = avgHeight * (0.78 + 0.35 * (((i * 53 + seed * 7) % 100) / 100));

    parts.addCylBase("bambooGreen", 0.18, 0.24, h * 0.85, 6, bx, yBase, bz);
    parts.addSphere("bambooGreen", h * 0.22, 8, 6, bx, yBase + h * 0.82, bz, 1.35, 0.72, 1.35);
    parts.addSphere("bambooGreen", h * 0.17, 7, 5, bx + 0.4, yBase + h * 0.94, bz - 0.3, 1.25, 0.68, 1.25);
  }
}

