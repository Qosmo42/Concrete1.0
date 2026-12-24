import * as THREE from 'three/webgpu';
import { scultaAssets } from '../assets/ScultaAssetLibrary';
import {
  getTerrainHeight,
  getTerrainNormal,
  ROAD_SEGMENTS,
  TERRAIN_SEGMENTS,
  WATER_LEVEL,
  WORLD_SIZE,
} from './TerrainMath';
import {
  createTerrainMaterial,
  createWaterfallMaterial,
  createJadeWaterMaterial,
  type WorldShaderUniforms,
} from './shaders';

export interface TerrainBuildResult {
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  minHeight: number;
  maxHeight: number;
  update: (dt: number, elapsed: number) => void;
}

/**
 * 构建连续 320x320 仙侠山谷地形、Sculta 青石山道踏板、碧波灵潭水面与高山悬崖飞瀑
 */
export function buildTerrainAndWater(uniforms: WorldShaderUniforms): TerrainBuildResult {
  const group = new THREE.Group();
  group.name = 'TerrainAndWaterGroup';

  // 1. 连续山谷主地形网格（顶点高度 100% 调用 getTerrainHeight）
  const terrainGeo = new THREE.PlaneGeometry(
    WORLD_SIZE,
    WORLD_SIZE,
    TERRAIN_SEGMENTS,
    TERRAIN_SEGMENTS
  );
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  let minHeight = Infinity;
  let maxHeight = -Infinity;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);
    if (y < minHeight) minHeight = y;
    if (y > maxHeight) maxHeight = y;
  }
  posAttr.needsUpdate = true;
  terrainGeo.computeVertexNormals();

  const terrainMat = createTerrainMaterial(uniforms);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'XianxiaValleyTerrain';
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = true;
  group.add(terrainMesh);

  // 2. 四区域连通青石山道与玉阶（Sculta 倒角八角踏板 + InstancedMesh 贴合地形法线）
  const stonesData: Array<{ x: number; y: number; z: number; yaw: number; scaleX: number; scaleZ: number }> = [];
  for (const seg of ROAD_SEGMENTS) {
    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const segLen = Math.hypot(dx, dz);
    const steps = Math.max(8, Math.floor(segLen / 2.35));
    const yaw = Math.atan2(dx, dz);

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const jitter = ((i * 73) % 11 - 5) * 0.08;
      const cx = seg.ax + dx * t - (dz / segLen) * jitter;
      const cz = seg.az + dz * t + (dx / segLen) * jitter;
      const cy = getTerrainHeight(cx, cz);
      if (cy < WATER_LEVEL + 0.15) continue;
      stonesData.push({
        x: cx,
        y: cy + 0.05,
        z: cz,
        yaw: yaw + (((i * 31) % 7) - 3) * 0.04,
        scaleX: seg.width * 0.44 + ((i * 19) % 5) * 0.09,
        scaleZ: 1.55 + ((i * 13) % 4) * 0.12,
      });
    }
  }

  const slabGeo = scultaAssets.getMergedGeometry('stepping_stone');
  const slabMat = new THREE.MeshStandardNodeMaterial({
    color: '#9db1ac',
    roughness: 0.72,
    metalness: 0.08,
    vertexColors: slabGeo.hasAttribute('color'),
  });
  const slabInstanced = new THREE.InstancedMesh(slabGeo, slabMat, stonesData.length);
  slabInstanced.name = 'MountainPathSteppingStones';
  slabInstanced.receiveShadow = true;
  slabInstanced.castShadow = true;

  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const normalVec = new THREE.Vector3();
  const alignQuat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();

  stonesData.forEach((s, idx) => {
    const n = getTerrainNormal(s.x, s.z);
    normalVec.set(n.x, n.y, n.z).normalize();
    alignQuat.setFromUnitVectors(upVec, normalVec);
    yawQuat.setFromAxisAngle(upVec, s.yaw);
    dummy.position.set(s.x, s.y, s.z);
    dummy.quaternion.copy(alignQuat).multiply(yawQuat);
    dummy.scale.set(s.scaleX, 1, s.scaleZ);
    dummy.updateMatrix();
    slabInstanced.setMatrixAt(idx, dummy.matrix);
  });
  slabInstanced.instanceMatrix.needsUpdate = true;
  group.add(slabInstanced);

  // 3. 碧波灵潭 TSL 水面
  const waterGeo = new THREE.PlaneGeometry(44, 40, 52, 52);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = createJadeWaterMaterial(uniforms);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.name = 'JadeSpiritPondWater';
  waterMesh.position.set(48, WATER_LEVEL, -15);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // 4. 东侧高山悬崖飞瀑（从 (69, cliffTop, -22) 飞泻入灵潭 (61.5, WATER_LEVEL, -19.5)）
  const cliffTopY = Math.max(16.5, getTerrainHeight(70, -22.5));
  const fallHeight = cliffTopY - WATER_LEVEL + 1.2;

  const waterfallGeo = new THREE.PlaneGeometry(7.2, fallHeight, 12, 24);
  const wfPos = waterfallGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wfPos.count; i++) {
    const vy = wfPos.getY(i);
    const normT = (vy + fallHeight * 0.5) / fallHeight;
    const curveZ = Math.sin(normT * Math.PI) * 1.15 - normT * 2.2;
    wfPos.setZ(i, curveZ);
  }
  wfPos.needsUpdate = true;
  waterfallGeo.computeVertexNormals();

  const waterfallMat = createWaterfallMaterial(uniforms);
  const waterfallMesh = new THREE.Mesh(waterfallGeo, waterfallMat);
  waterfallMesh.name = 'JadeCliffWaterfall';
  waterfallMesh.position.set(64.2, WATER_LEVEL + fallHeight * 0.5 - 0.5, -20.5);
  waterfallMesh.rotation.y = -Math.PI * 0.62;
  group.add(waterfallMesh);

  // 瀑布入潭水雾光环（动态脉动）
  const mistRings: THREE.Mesh[] = [];
  const mistMat = new THREE.MeshBasicNodeMaterial({
    color: '#baf9f5',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  for (let i = 0; i < 3; i++) {
    const mistGeo = new THREE.RingGeometry(1.4 + i * 0.9, 3.2 + i * 1.4, 28);
    mistGeo.rotateX(-Math.PI / 2);
    const mist = new THREE.Mesh(mistGeo, mistMat);
    mist.position.set(61.6, WATER_LEVEL + 0.12 + i * 0.08, -19.4);
    group.add(mist);
    mistRings.push(mist);
  }

  // 瀑布崖口灵泉石檐（Sculta 分层苔岩）
  const spoutRockA = scultaAssets.clone('cliff_spout_rock', { castShadow: true, receiveShadow: true });
  spoutRockA.position.set(67.2, cliffTopY - 0.8, -24.2);
  spoutRockA.scale.set(1.2, 0.85, 1.1);
  group.add(spoutRockA);

  const spoutRockB = scultaAssets.clone('cliff_spout_rock', { castShadow: true, receiveShadow: true });
  spoutRockB.position.set(66.4, cliffTopY - 1.1, -17.0);
  spoutRockB.scale.set(1.1, 0.9, 1.3);
  spoutRockB.rotation.y = 2.1;
  group.add(spoutRockB);

  return {
    group,
    terrainMesh,
    minHeight,
    maxHeight,
    update: (_dt: number, elapsed: number) => {
      for (let i = 0; i < mistRings.length; i++) {
        const phase = (elapsed * 0.75 + i * 0.33) % 1;
        const scale = 0.72 + phase * 0.85;
        mistRings[i].scale.set(scale, 1, scale);
        mistRings[i].rotation.y = elapsed * (0.25 + i * 0.12);
      }
    },
  };
}
