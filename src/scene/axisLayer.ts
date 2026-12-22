import * as THREE from "three";
import type { AxisMilestone, CentralAxisData, CityManifest } from "../types";

interface AxisPoint {
  x: number;
  y: number;
  z: number;
  km: number;
}

function resolveCentralAxisData(manifest: CityManifest): CentralAxisData {
  if (manifest.centralAxis && manifest.centralAxis.points.length >= 2) {
    return manifest.centralAxis;
  }

  const originLm = manifest.landmarks.find((l) => l.id === "tianfu-square");
  const originPos: [number, number, number] = originLm
    ? [originLm.position[0], originLm.groundY, originLm.position[1]]
    : [-0.14, 0.08, -0.13];

  const raw2d = (manifest.miniMap?.tianfuAxis ?? []).slice();
  if (raw2d.length < 2) {
    raw2d.push([7.6, -357], [originPos[0], originPos[2]], [0.5, 453]);
  }
  raw2d.sort((a, b) => a[1] - b[1]);

  const kmPerUnit = (manifest.metresPerUnit || 100) / 1000;
  const cumUnits: number[] = [0];
  let nearestIdx = 0;
  let nearestDistSq = Infinity;

  for (let i = 0; i < raw2d.length; i++) {
    if (i > 0) {
      const dx = raw2d[i][0] - raw2d[i - 1][0];
      const dz = raw2d[i][1] - raw2d[i - 1][1];
      cumUnits.push(cumUnits[i - 1] + Math.hypot(dx, dz));
    }
    const dSq = Math.pow(raw2d[i][0] - originPos[0], 2) + Math.pow(raw2d[i][1] - originPos[2], 2);
    if (dSq < nearestDistSq) {
      nearestDistSq = dSq;
      nearestIdx = i;
    }
  }

  const originCum = cumUnits[nearestIdx];
  const points: [number, number, number, number][] = raw2d.map((pt, i) => [
    pt[0],
    originPos[1],
    pt[1],
    Number(((cumUnits[i] - originCum) * kmPerUnit).toFixed(2))
  ]);

  const milestones: AxisMilestone[] = manifest.landmarks
    .filter((lm) => lm.onCentralAxis && typeof lm.axisKm === "number")
    .sort((a, b) => (a.axisKm ?? 0) - (b.axisKm ?? 0))
    .map((lm) => ({
      id: lm.id,
      label: lm.axisKm === 0 ? "天府广场原点" : lm.name,
      km: lm.axisKm ?? 0,
      worldPos: [lm.position[0], lm.groundY, lm.position[1]]
    }));

  if (!milestones.some((m) => m.km === 0)) {
    milestones.unshift({
      id: "tianfu-origin",
      label: "天府广场原点",
      km: 0,
      worldPos: originPos
    });
  }

  return {
    totalMetroKm: 150,
    chengduSegmentKm: 84.9,
    originPos,
    points,
    milestones
  };
}

function buildAxisRibbonGeometry(
  points: AxisPoint[],
  halfWidth: number,
  yLift: number
): THREE.BufferGeometry {
  const count = points.length;
  const positions = new Float32Array(count * 2 * 3);
  const alongKm = new Float32Array(count * 2);
  const across = new Float32Array(count * 2);
  const indices: number[] = [];

  for (let i = 0; i < count; i++) {
    const curr = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(count - 1, i + 1)];

    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;

    const nx = -dz * halfWidth;
    const nz = dx * halfWidth;
    const y = curr.y + yLift;

    const v0 = i * 2;
    const v1 = v0 + 1;

    positions[v0 * 3] = curr.x - nx;
    positions[v0 * 3 + 1] = y;
    positions[v0 * 3 + 2] = curr.z - nz;
    alongKm[v0] = curr.km;
    across[v0] = -1;

    positions[v1 * 3] = curr.x + nx;
    positions[v1 * 3 + 1] = y;
    positions[v1 * 3 + 2] = curr.z + nz;
    alongKm[v1] = curr.km;
    across[v1] = 1;

    if (i > 0) {
      const a = (i - 1) * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setAttribute("aAlongKm", new THREE.BufferAttribute(alongKm, 1));
  geom.setAttribute("aAcross", new THREE.BufferAttribute(across, 1));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

export class AxisLayer {
  public readonly group = new THREE.Group();
  public readonly totalMetroKm: number;
  public readonly chengduSegmentKm: number;
  public readonly originPos: THREE.Vector3;
  public readonly minKm: number;
  public readonly maxKm: number;

  private points: AxisPoint[] = [];
  private milestones: AxisMilestone[] = [];
  private extensionMarkers: AxisMilestone[] = [];

  private spineMat: THREE.ShaderMaterial;
  private haloMat: THREE.ShaderMaterial;
  private ringOuterMat: THREE.MeshBasicMaterial;
  private ringInnerMat: THREE.MeshBasicMaterial;
  private ticksMat: THREE.LineBasicMaterial;
  private extLineMat: THREE.LineDashedMaterial;
  private pinMat: THREE.LineBasicMaterial;
  private dotMat: THREE.MeshBasicMaterial;

  constructor(manifest: CityManifest) {
    this.group.name = "central-axis-layer";
    this.group.visible = false;

    const data = resolveCentralAxisData(manifest);
    this.totalMetroKm = data.totalMetroKm || 150;
    this.chengduSegmentKm = data.chengduSegmentKm || 84.9;
    this.originPos = new THREE.Vector3(data.originPos[0], data.originPos[1], data.originPos[2]);

    this.points = data.points
      .map(([x, y, z, km]) => ({ x, y, z, km }))
      .sort((a, b) => a.km - b.km);
    this.milestones = (data.milestones ?? []).slice().sort((a, b) => a.km - b.km);

    this.minKm = this.points[0]?.km ?? -36;
    this.maxKm = this.points[this.points.length - 1]?.km ?? 46;

    // 1. Core Golden Spine Ribbon (width = 1.6 units = 160m, elevated y + 0.08)
    const spineGeom = buildAxisRibbonGeometry(this.points, 0.8, 0.08);
    this.spineMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      uniforms: {
        uTime: { value: 0 },
        uNight: { value: 0 }
      },
      vertexShader: [
        "attribute float aAlongKm;",
        "attribute float aAcross;",
        "varying float vAlongKm;",
        "varying float vAcross;",
        "void main() {",
        "  vAlongKm = aAlongKm;",
        "  vAcross = aAcross;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime;",
        "uniform float uNight;",
        "varying float vAlongKm;",
        "varying float vAcross;",
        "void main() {",
        "  float d = abs(vAcross);",
        "  float edge = 1.0 - smoothstep(0.62, 1.0, d);",
        "  float core = 1.0 - smoothstep(0.0, 0.30, d);",
        "  float wave = pow(max(0.0, sin(vAlongKm * 0.36 + uTime * 1.15)), 5.0);",
        "  float harmonic = 0.5 + 0.5 * sin(vAlongKm * 0.14 - uTime * 0.45);",
        "  vec3 brassGold = vec3(0.902, 0.757, 0.424);",
        "  vec3 warmIvory = vec3(1.000, 0.945, 0.780);",
        "  vec3 col = mix(brassGold, warmIvory, core * 0.42 + wave * 0.35);",
        "  float nightGain = mix(1.0, 1.24, uNight);",
        "  float alpha = edge * mix(0.84, 0.94, uNight) * (0.86 + 0.14 * (wave * 0.7 + harmonic * 0.3));",
        "  gl_FragColor = vec4(col * nightGain, clamp(alpha, 0.0, 0.96));",
        "}"
      ].join("\n")
    });
    const spineMesh = new THREE.Mesh(spineGeom, this.spineMat);
    spineMesh.name = "axis-core-spine";
    spineMesh.renderOrder = 6;
    spineMesh.frustumCulled = false;
    this.group.add(spineMesh);

    // 2. Soft Translucent Corridor Halo (width = 12.0 units = 1.2km, 0.14 day / 0.22 night)
    const haloGeom = buildAxisRibbonGeometry(this.points, 6.0, 0.04);
    this.haloMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: {
        uTime: { value: 0 },
        uNight: { value: 0 }
      },
      vertexShader: [
        "attribute float aAlongKm;",
        "attribute float aAcross;",
        "varying float vAlongKm;",
        "varying float vAcross;",
        "void main() {",
        "  vAlongKm = aAlongKm;",
        "  vAcross = aAcross;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float uTime;",
        "uniform float uNight;",
        "varying float vAlongKm;",
        "varying float vAcross;",
        "void main() {",
        "  float feather = pow(max(0.0, 1.0 - abs(vAcross)), 2.2);",
        "  float shimmer = 0.92 + 0.08 * sin(vAlongKm * 0.22 + uTime * 0.75);",
        "  vec3 haloCol = mix(vec3(0.902, 0.757, 0.424), vec3(0.955, 0.805, 0.440), uNight);",
        "  float alpha = mix(0.14, 0.22, uNight) * feather * shimmer;",
        "  gl_FragColor = vec4(haloCol, alpha);",
        "}"
      ].join("\n")
    });
    const haloMesh = new THREE.Mesh(haloGeom, this.haloMat);
    haloMesh.name = "axis-corridor-halo";
    haloMesh.renderOrder = 4;
    haloMesh.frustumCulled = false;
    this.group.add(haloMesh);

    // 3. Tianfu Square 0 km Origin Concentric Rings & Compass Ticks
    const originGroup = new THREE.Group();
    originGroup.name = "axis-origin-ring";
    originGroup.position.set(this.originPos.x, this.originPos.y + 0.11, this.originPos.z);

    const innerRingGeo = new THREE.RingGeometry(3.32, 3.68, 72);
    innerRingGeo.rotateX(-Math.PI / 2);
    this.ringInnerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#e6c16c"),
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    });
    const innerRing = new THREE.Mesh(innerRingGeo, this.ringInnerMat);
    innerRing.renderOrder = 7;

    const outerRingGeo = new THREE.RingGeometry(6.02, 6.38, 96);
    outerRingGeo.rotateX(-Math.PI / 2);
    this.ringOuterMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#e6c16c"),
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    });
    const outerRing = new THREE.Mesh(outerRingGeo, this.ringOuterMat);
    outerRing.renderOrder = 7;

    const tickPositions: number[] = [];
    const tickCount = 24;
    for (let i = 0; i < tickCount; i++) {
      const ang = (i / tickCount) * Math.PI * 2;
      const isCardinal = i % 6 === 0;
      const isMajor = i % 2 === 0;
      const r0 = isCardinal ? 2.55 : isMajor ? 3.55 : 4.25;
      const r1 = isCardinal ? 7.25 : isMajor ? 6.2 : 5.75;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      tickPositions.push(c * r0, 0.01, s * r0, c * r1, 0.01, s * r1);
    }
    const ticksGeo = new THREE.BufferGeometry();
    ticksGeo.setAttribute("position", new THREE.Float32BufferAttribute(tickPositions, 3));
    this.ticksMat = new THREE.LineBasicMaterial({
      color: new THREE.Color("#e6c16c"),
      transparent: true,
      opacity: 0.68,
      depthWrite: false
    });
    const ticksLines = new THREE.LineSegments(ticksGeo, this.ticksMat);
    ticksLines.renderOrder = 7;

    originGroup.add(innerRing, outerRing, ticksLines);
    this.group.add(originGroup);

    // 4. North & South Metropolitan Extension Vectors (150 km Deyang - Chengdu - Meishan/Renshou)
    this.extLineMat = new THREE.LineDashedMaterial({
      color: new THREE.Color("#e6c16c"),
      dashSize: 4.8,
      gapSize: 2.8,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });

    const p0 = this.points[0];
    const p1 = this.points[Math.min(3, this.points.length - 1)];
    let nDx = p0.x - p1.x;
    let nDz = p0.z - p1.z;
    const nLen = Math.hypot(nDx, nDz) || 1;
    nDx /= nLen;
    nDz /= nLen;
    const extLen = 68;
    const northTip = new THREE.Vector3(p0.x + nDx * extLen, p0.y + 0.14, p0.z + nDz * extLen);
    const northLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(p0.x, p0.y + 0.12, p0.z),
      northTip
    ]);
    const northLine = new THREE.Line(northLineGeo, this.extLineMat);
    northLine.computeLineDistances();
    northLine.renderOrder = 6;
    this.group.add(northLine);

    const pLast = this.points[this.points.length - 1];
    const pPrev = this.points[Math.max(0, this.points.length - 4)];
    let sDx = pLast.x - pPrev.x;
    let sDz = pLast.z - pPrev.z;
    const sLen = Math.hypot(sDx, sDz) || 1;
    sDx /= sLen;
    sDz /= sLen;
    const southTip = new THREE.Vector3(pLast.x + sDx * extLen, pLast.y + 0.14, pLast.z + sDz * extLen);
    const southLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(pLast.x, pLast.y + 0.12, pLast.z),
      southTip
    ]);
    const southLine = new THREE.Line(southLineGeo, this.extLineMat);
    southLine.computeLineDistances();
    southLine.renderOrder = 6;
    this.group.add(southLine);

    // Arrowhead chevrons at north & south extension tips
    const arrowPos: number[] = [];
    const addArrow = (tip: THREE.Vector3, dx: number, dz: number): void => {
      const backX = tip.x - dx * 5.2;
      const backZ = tip.z - dz * 5.2;
      const perpX = -dz * 2.6;
      const perpZ = dx * 2.6;
      arrowPos.push(
        tip.x, tip.y, tip.z, backX + perpX, tip.y, backZ + perpZ,
        tip.x, tip.y, tip.z, backX - perpX, tip.y, backZ - perpZ
      );
    };
    addArrow(northTip, nDx, nDz);
    addArrow(southTip, sDx, sDz);
    const arrowGeo = new THREE.BufferGeometry();
    arrowGeo.setAttribute("position", new THREE.Float32BufferAttribute(arrowPos, 3));
    const arrowLines = new THREE.LineSegments(arrowGeo, this.ticksMat);
    arrowLines.renderOrder = 6;
    this.group.add(arrowLines);

    if (!this.milestones.some((m) => m.label.includes("德阳"))) {
      this.extensionMarkers.push({
        id: "axis-ext-north",
        label: "↑ 德阳界 · 北延至 150 km",
        km: Math.round((this.minKm - extLen * 0.08) * 10) / 10,
        worldPos: [
          p0.x + nDx * (extLen * 0.65),
          p0.y + 0.5,
          p0.z + nDz * (extLen * 0.65)
        ]
      });
    }
    if (!this.milestones.some((m) => m.label.includes("眉山") || m.label.includes("仁寿"))) {
      this.extensionMarkers.push({
        id: "axis-ext-south",
        label: "↓ 眉山仁寿界 · 南延至 150 km",
        km: Math.round((this.maxKm + extLen * 0.08) * 10) / 10,
        worldPos: [
          pLast.x + sDx * (extLen * 0.65),
          pLast.y + 0.5,
          pLast.z + sDz * (extLen * 0.65)
        ]
      });
    }

    // 5. Ultra-slender vertical brass hairlines at each milestone
    this.pinMat = new THREE.LineBasicMaterial({
      color: new THREE.Color("#e6c16c"),
      transparent: true,
      opacity: 0.62,
      depthWrite: false
    });
    this.dotMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#f3d78a"),
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    if (this.milestones.length > 0) {
      const pinPositions: number[] = [];
      const ringGeo = new THREE.RingGeometry(0.42, 0.66, 20);
      ringGeo.rotateX(-Math.PI / 2);
      const instDots = new THREE.InstancedMesh(ringGeo, this.dotMat, this.milestones.length);
      const dummy = new THREE.Object3D();

      this.milestones.forEach((ms, idx) => {
        const [mx, my, mz] = ms.worldPos;
        const pinH = ms.km === 0 ? 4.2 : 2.8;
        pinPositions.push(mx, my + 0.08, mz, mx, my + pinH, mz);
        dummy.position.set(mx, my + 0.1, mz);
        dummy.updateMatrix();
        instDots.setMatrixAt(idx, dummy.matrix);
      });

      const pinGeo = new THREE.BufferGeometry();
      pinGeo.setAttribute("position", new THREE.Float32BufferAttribute(pinPositions, 3));
      const pinLines = new THREE.LineSegments(pinGeo, this.pinMat);
      pinLines.renderOrder = 7;
      instDots.renderOrder = 7;
      instDots.frustumCulled = false;
      this.group.add(pinLines, instDots);
    }
  }

  public getMilestoneMarkers(): AxisMilestone[] {
    return [...this.milestones, ...this.extensionMarkers];
  }

  public update(elapsedSec: number, nightFactor: number): void {
    if (!this.group.visible) return;
    this.spineMat.uniforms.uTime.value = elapsedSec;
    this.spineMat.uniforms.uNight.value = nightFactor;
    this.haloMat.uniforms.uTime.value = elapsedSec;
    this.haloMat.uniforms.uNight.value = nightFactor;

    const breathe = 0.92 + 0.08 * Math.sin(elapsedSec * 1.4);
    this.ringOuterMat.opacity = THREE.MathUtils.lerp(0.56, 0.78, nightFactor) * breathe;
    this.ringInnerMat.opacity = THREE.MathUtils.lerp(0.82, 0.95, nightFactor);
    this.extLineMat.opacity = THREE.MathUtils.lerp(0.72, 0.90, nightFactor);
    this.pinMat.opacity = THREE.MathUtils.lerp(0.56, 0.78, nightFactor);
  }

  public sampleAtKm(signedKm: number): { pos: THREE.Vector3; tangent: THREE.Vector3; label: string } {
    const pts = this.points;
    const pos = new THREE.Vector3();
    const tangent = new THREE.Vector3(0, 0, 1);

    if (pts.length >= 2) {
      if (signedKm <= pts[0].km) {
        const a = pts[0];
        const b = pts[1];
        const dKm = Math.max(0.01, b.km - a.km);
        const t = (signedKm - a.km) / dKm;
        pos.set(
          a.x + (b.x - a.x) * t,
          a.y + (b.y - a.y) * t,
          a.z + (b.z - a.z) * t
        );
        tangent.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      } else if (signedKm >= pts[pts.length - 1].km) {
        const a = pts[pts.length - 2];
        const b = pts[pts.length - 1];
        const dKm = Math.max(0.01, b.km - a.km);
        const t = (signedKm - b.km) / dKm;
        pos.set(
          b.x + (b.x - a.x) * t,
          b.y + (b.y - a.y) * t,
          b.z + (b.z - a.z) * t
        );
        tangent.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      } else {
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          if (signedKm <= b.km || i === pts.length - 1) {
            const span = Math.max(1e-4, b.km - a.km);
            const t = THREE.MathUtils.clamp((signedKm - a.km) / span, 0, 1);
            pos.set(
              THREE.MathUtils.lerp(a.x, b.x, t),
              THREE.MathUtils.lerp(a.y, b.y, t),
              THREE.MathUtils.lerp(a.z, b.z, t)
            );
            tangent.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
            break;
          }
        }
      }
    }

    let bestLabel = "天府广场原点";
    if (signedKm < -4.5) {
      bestLabel = "北星大道 · 天府大道北延线";
    } else if (signedKm < -0.5) {
      bestLabel = "人民北路 / 人民中路";
    } else if (signedKm > 5.8) {
      bestLabel = "天府大道南段";
    } else if (signedKm > 0.5) {
      bestLabel = "人民南路";
    }
    let bestDist = Infinity;
    for (const ms of this.milestones) {
      const d = Math.abs(ms.km - signedKm);
      if (d < bestDist) {
        bestDist = d;
        if (d <= 2.4) {
          bestLabel = ms.label;
        }
      }
    }

    return { pos, tangent, label: bestLabel };
  }

  public dispose(): void {
    this.group.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh ||
        obj instanceof THREE.Line ||
        obj instanceof THREE.LineSegments ||
        obj instanceof THREE.InstancedMesh
      ) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }
}
