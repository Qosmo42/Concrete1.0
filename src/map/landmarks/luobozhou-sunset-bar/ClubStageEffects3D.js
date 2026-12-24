import * as THREE from 'three';
import { DICE_TABLE_SPECS, DICE_SEAT_HEIGHT, DICE_SEAT_RADIUS } from './ClubTables.js';
import { BOWL } from './ClubPlan.js';
import { createDanceEnsemble, DANCE_GUESTS } from './DanceEnsemble.js';
import { getAnimeToonGradient } from '../../../engine/ClayToonMaterials.js';
import {
  ISLAND_FRAME,
  LUOBOZHOU_PALETTE,
  createLuobozhouBarMaterials,
  boxPart,
  cylPart,
  lathePart,
  torusPart,
  octaPart,
  mergePartsWithColors,
} from './LuobozhouBarKit.js';

/**
 * 萝卜洲 · 巴厘落日俱乐部 2.0 — 主舞台电音视效 × 活体蹦迪人群 × 8 座实景骰盅桌（ClubStageEffects3D.js）
 *
 * 严格遵循全部永久工程与美术铁律：
 * - 100% MeshToonMaterial(getAnimeToonGradient('crisp3')) + Additive/Translucent MeshBasicMaterial（激光束/冷烟花/荧光棒）
 * - 0 MeshStandardMaterial / 0 IcosahedronGeometry / 0 SphereGeometry / 0 动态 PointLight/SpotLight / 0 系统 Emoji
 * - 碰撞契约 100% 合规：
 *   * 12 道舞台体积激光束、6 座低矮喷火口、72 颗冷烟花火星、24 位热舞 NPC 显式标注 obstacle = false + passthrough 注释
 *   * 8 座青蓝八角骰桌与配套高脚椅标为 obstacle = true 并导出精确 obstacleBoxes 供 index.js 注册 OBB
 */

const DJ_DECK_Y = ISLAND_FRAME.ZONES.westDjStage.deckY; // +0.82
const DANCE_PLAZA_Y = BOWL.floor;
const POOL_DECK_Y = 1.84;

const STAGE_CX = -21.4;
const STAGE_CZ = -36.0;
const PLAZA_CX = BOWL.x;
const PLAZA_CZ = BOWL.z;

// 24 位节拍同步蹦迪热舞人群（18 位位于 Savaya 圆形舞池，避开 4 座火盆与中央神龙套巡游通道；6 位位于无边泳池干区步道）
const DANCER_SPECS = Object.freeze([
  ...DANCE_GUESTS,
  // 蓝宝石无边泳池干区平台热舞派对客（彻底避开火盆/台阶/树篱）
  { lx: -12.4, ly: POOL_DECK_Y, lz: 70.8, yaw: 0.18, style: 1 },
  { lx: -9.8, ly: POOL_DECK_Y, lz: 70.6, yaw: -0.15, style: 3 },
  { lx: 9.8, ly: POOL_DECK_Y, lz: 70.6, yaw: 0.22, style: 0 },
  { lx: 12.6, ly: POOL_DECK_Y, lz: 70.8, yaw: -0.20, style: 4 },
  { lx: -12.8, ly: POOL_DECK_Y, lz: 45.9, yaw: 2.85, style: 2 },
  { lx: 12.8, ly: POOL_DECK_Y, lz: 45.9, yaw: -2.85, style: 5 },
]);

const DANCER_PALETTES = Object.freeze([
  { skin: 0xf4c7a8, hair: 0x261c17, top: 0xffffff, bottom: 0x26b6b8, accent: 0x38f2ff, hat: 0xead8b0 },
  { skin: 0xeab692, hair: 0x3a2419, top: 0xff8566, bottom: 0xfaf6ee, accent: 0xccf73a, hat: null },
  { skin: 0xf8d2ba, hair: 0x1b1d24, top: 0x38d2cf, bottom: 0x1f2a38, accent: 0xffd166, hat: 0xffffff },
  { skin: 0xdeb08c, hair: 0x4b2f1f, top: 0xf484a6, bottom: 0xfbf8f2, accent: 0x52f2ea, hat: null },
  { skin: 0xf2c2a2, hair: 0x241d29, top: 0xffe066, bottom: 0x283546, accent: 0xff7597, hat: 0xd9b882 },
  { skin: 0xe6b593, hair: 0x1f1916, top: 0xccf73a, bottom: 0x19202b, accent: 0xff9a44, hat: null },
]);

function makeToonMat(color, extra = null) {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: getAnimeToonGradient('crisp3'),
    ...(extra || {}),
  });
}

function tagPassthrough(mesh, reason) {
  mesh.userData.obstacle = false; // collision-allow-passthrough: animated club stage effect or dancer
  mesh.userData.passthroughReason = reason;
  mesh.userData.skipPlanarReflection = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * 构建 12 道体积扫描电音激光束与摇头灯头（0 动态光源，AdditiveBlending 体积双层光锥）
 */
function softenBeam(mat) {
  // Integrate an approximate round light shaft. The sides fade to zero as
  // the ray becomes tangent. Don't draw a sheet of colour over close faces.
  mat.customProgramCacheKey=()=>'lbz-light-shaft';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vShaft;\n'+shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
      #include <project_vertex>
      vec3 axis=normalize(modelViewMatrix[1].xyz);
      vec3 origin=-modelViewMatrix[3].xyz;
      vec3 eye=origin-dot(origin,axis)*axis;
      vec3 radial=normalize(mat3(modelViewMatrix)*vec3(position.x,0.,position.z));
      vShaft=vec3(dot(radial,eye/max(length(eye),.001)),-position.y,-mvPosition.z);
    `);
    shader.fragmentShader='varying vec3 vShaft;\n'+shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      float core=vShaft.x*vShaft.x;
      float attenuation=(1.-smoothstep(.74,1.,vShaft.y))*(1.+1.3*exp2(-vShaft.y*8.));
      diffuseColor.a*=core*core*attenuation*smoothstep(.3,2.9,vShaft.z);
      #include <opaque_fragment>`);
  };
}

function buildVolumetricClubLasers(ownedGeos, ownedMats) {
  const group = new THREE.Group();
  group.name = 'SavayaClubVolumetricLasers';

  const housingMat = makeToonMat(0x202630);
  const brassMat = makeToonMat(0x92b0cf);
  ownedMats.push(housingMat, brassMat);

  const housingGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.36, 10);
  const lensRingGeo = new THREE.TorusGeometry(0.16, 0.025, 6, 14);
  lensRingGeo.rotateX(Math.PI * 0.5);

  // 向下沿 -Y 延伸的纤细锐利体积激光光锥（长度 1m，按 beamLen 动态缩放 Y；杜绝宽雾光锥叠加泛白！）
  const outerConeGeo = new THREE.CylinderGeometry(0.128, .94, 1.0, 20, 1, true);
  outerConeGeo.translate(0, -0.5, 0);
  const coreConeGeo = new THREE.CylinderGeometry(0.048, 0.095, 1.0, 14, 1, true);
  coreConeGeo.translate(0, -0.5, 0);
  ownedGeos.push(housingGeo, lensRingGeo, outerConeGeo, coreConeGeo);

  const laserColors = [0x4bf6ff,0x679bff,0xda57ff,0xff408c,0x5cf2e8,0x9764ff];

  const mountConfigs = [];
  // (A) Savaya 11m 巨蛋前拱肋 6 门高空主扫描激光
  const archX = STAGE_CX + 6.2; // -15.2
  const archSpanZ = 9.8;
  const archHeight = 10.4;
  for (let i = 0; i < 6; i++) {
    const a = THREE.MathUtils.lerp(0.38, Math.PI - 0.38, i / 5);
    const ly = DJ_DECK_Y + 0.5 + Math.sin(a) * archHeight - 0.25;
    const lz = STAGE_CZ - Math.cos(a) * archSpanZ;
    mountConfigs.push({
      pos: new THREE.Vector3(archX, ly, lz),
      homeTarget: new THREE.Vector3(PLAZA_CX + (i % 2 === 0 ? -1.5 : 3.2), DANCE_PLAZA_Y + 0.2, PLAZA_CZ + (i - 2.5) * 3.1),
      color: laserColors[i % laserColors.length],
      phase: i * 0.95,
      sweepAmpX: 6.5,
      sweepAmpZ: 7.2,
      beamLen: 22.0,
    });
  }
  // (B) 双座 5.2m 音箱图腾顶 2 门对角交叉扫射激光
  for (let i = 0; i < 2; i++) {
    const sz = i === 0 ? -6.4 : 6.4;
    mountConfigs.push({
      pos: new THREE.Vector3(STAGE_CX - 2.35, DJ_DECK_Y + 5.65, STAGE_CZ + sz),
      homeTarget: new THREE.Vector3(PLAZA_CX + 2.5, DANCE_PLAZA_Y + 0.4, PLAZA_CZ - sz * 0.65),
      color: i === 0 ? 0xff529d : 0x38f2ff,
      phase: 1.8 + i * 2.1,
      sweepAmpX: 5.5,
      sweepAmpZ: 6.5,
      beamLen: 24.5,
    });
  }
  // (C) 舞池四角高灯柱顶 4 门回扫聚光激光（在舞池上空织出星际光幕，并在神龙套时锁定花车！）
  const d=BOWL.mast;
  const mastCorners=[[-d,-d],[d,-d],[-d,d],[d,d]];
  for (let i = 0; i < mastCorners.length; i++) {
    const [mx, mz] = mastCorners[i];
    mountConfigs.push({
      pos: new THREE.Vector3(PLAZA_CX + mx, ISLAND_FRAME.RESORT_SAND_Y + 6.08, PLAZA_CZ + mz),
      homeTarget: new THREE.Vector3(PLAZA_CX - mx * 0.32, DANCE_PLAZA_Y + 0.8, PLAZA_CZ - mz * 0.32),
      color: laserColors[(i + 2) % laserColors.length],
      phase: 0.5 + i * 1.45,
      sweepAmpX: 5.0,
      sweepAmpZ: 5.0,
      beamLen: 18.5,
    });
  }

  const lasers = [];
  for (let i = 0; i < mountConfigs.length; i++) {
    const cfg = mountConfigs[i];
    const pivot = new THREE.Group();
    pivot.position.copy(cfg.pos);
    group.add(pivot);

    const head = new THREE.Mesh(housingGeo, housingMat);
    head.position.y = -0.12;
    tagPassthrough(head, 'high overhead moving-head laser housing');
    head.userData.skipAnimeOutline = true;
    pivot.add(head);

    const ring = new THREE.Mesh(lensRingGeo, brassMat);
    ring.position.y = -0.30;
    tagPassthrough(ring, 'high overhead moving-head brass lens ring');
    ring.userData.skipAnimeOutline = true;
    pivot.add(ring);

    // 光锥与地面光环用加法混色且不写深度，同一趟就能画出正反两面。
    const outerMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.075,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(cfg.color).lerp(new THREE.Color(0xffffff), 0.32),
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    softenBeam(outerMat);
    softenBeam(coreMat);
    outerMat.userData.skipAnimeOutline = true;
    coreMat.userData.skipAnimeOutline = true;
    ownedMats.push(outerMat, coreMat);

    const outerCone = new THREE.Mesh(outerConeGeo, outerMat);
    outerCone.position.y = -0.30;
    outerCone.scale.set(1, cfg.beamLen, 1);
    tagPassthrough(outerCone, 'volumetric club laser outer beam');
    outerCone.userData.skipAnimeOutline = true;
    pivot.add(outerCone);

    const coreCone = new THREE.Mesh(coreConeGeo, coreMat);
    coreCone.position.y = -0.30;
    coreCone.scale.set(1, cfg.beamLen, 1);
    tagPassthrough(coreCone, 'volumetric club laser core beam');
    coreCone.userData.skipAnimeOutline = true;
    pivot.add(coreCone);

    lasers.push({
      pivot,
      outerCone,
      coreCone,
      outerMat,
      coreMat,
      baseColor: new THREE.Color(cfg.color),
      cfg,
    });
  }

  return { group, lasers };
}

/**
 * 构建 6 座舞台喷火冷烟花喷口 + 72 颗共享实例化星火粒子（0 动态光源）
 */
function buildStagePyroAndSparklers(ownedGeos, ownedMats) {
  const group = new THREE.Group();
  group.name = 'SavayaStagePyroJets';

  const nozzleCoords = [
    // 4 座舞台前缘喷火冷烟花喷口（完整避开钢琴与大阶）
    { lx: STAGE_CX + 7.8, ly: DJ_DECK_Y, lz: STAGE_CZ - 4.8 },
    { lx: STAGE_CX + 7.8, ly: DJ_DECK_Y, lz: STAGE_CZ - 2.4 },
    { lx: STAGE_CX + 7.8, ly: DJ_DECK_Y, lz: STAGE_CZ + 2.4 },
    { lx: STAGE_CX + 7.8, ly: DJ_DECK_Y, lz: STAGE_CZ + 4.8 },
    // 2 座水晶 DJ 立方双翼冲天火焰炮
    { lx: STAGE_CX + 0.6, ly: DJ_DECK_Y, lz: STAGE_CZ - 3.6 },
    { lx: STAGE_CX + 0.6, ly: DJ_DECK_Y, lz: STAGE_CZ + 3.6 },
  ];

  // 低矮精钢黄铜喷口底座合并为 1 个 Mesh（贴地 14cm，不挡视线不阻行走）
  const baseParts = [];
  for (let i = 0; i < nozzleCoords.length; i++) {
    const n = nozzleCoords[i];
    baseParts.push(
      boxPart(0.38, 0.10, 0.38, n.lx, n.ly + 0.05, n.lz, 0x232933),
      cylPart(0.11, 0.14, 0.12, 10, n.lx, n.ly + 0.14, n.lz, LUOBOZHOU_PALETTE.brass),
      torusPart(0.12, 0.022, 6, 12, n.lx, n.ly + 0.20, n.lz, LUOBOZHOU_PALETTE.coral, [Math.PI * 0.5, 0, 0])
    );
  }
  const baseGeo = mergePartsWithColors(baseParts, 'SavayaPyroNozzles');
  const baseMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  ownedGeos.push(baseGeo);
  ownedMats.push(baseMat);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  tagPassthrough(baseMesh, 'low-profile flush stage pyro nozzle housing');
  group.add(baseMesh);

  // 赛璐璐分层火舌 LatheGeometry
  const flameGeo = new THREE.LatheGeometry(
    [
      [0.01, 0.0],
      [0.24, 0.22],
      [0.34, 0.62],
      [0.26, 1.25],
      [0.14, 2.05],
      [0.04, 2.85],
      [0.005, 3.35],
    ].map(([rx, ry]) => new THREE.Vector2(rx, ry)),
    10
  );
  const matOut = new THREE.MeshBasicMaterial({
    color: 0xff6229,
    transparent: true,
    opacity: 0.84,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const matMid = new THREE.MeshBasicMaterial({
    color: 0xffbe3b,
    transparent: true,
    opacity: 0.90,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const matCore = new THREE.MeshBasicMaterial({
    color: 0xfff8cf,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  ownedGeos.push(flameGeo);
  ownedMats.push(matOut, matMid, matCore);

  const plumes = [];
  for (let i = 0; i < nozzleCoords.length; i++) {
    const n = nozzleCoords[i];
    const holder = new THREE.Group();
    holder.position.set(n.lx, n.ly + 0.20, n.lz);
    holder.visible = false;

    const mOut = new THREE.Mesh(flameGeo, matOut);
    const mMid = new THREE.Mesh(flameGeo, matMid);
    mMid.scale.set(0.68, 0.82, 0.68);
    const mCore = new THREE.Mesh(flameGeo, matCore);
    mCore.scale.set(0.36, 0.56, 0.36);

    for (const m of [mOut, mMid, mCore]) {
      tagPassthrough(m, 'animated stage pyro flame plume');
      m.userData.skipAnimeOutline = true;
      holder.add(m);
    }
    group.add(holder);
    plumes.push({ holder, phase: i * 1.17, origin: n });
  }

  // 72 颗实例化金色冷烟花火花喷泉（6 座喷口 × 12 颗星芒）
  const sparkCount = nozzleCoords.length * 12;
  const sparkGeo = new THREE.OctahedronGeometry(0.068, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffe484,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  ownedGeos.push(sparkGeo);
  ownedMats.push(sparkMat);
  const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
  sparkInst.frustumCulled = false;
  sparkInst.visible = false;
  tagPassthrough(sparkInst, 'rising stage cold-sparkler sparks');
  sparkInst.userData.skipAnimeOutline = true;
  group.add(sparkInst);

  const sparkSeeds = Array.from({ length: sparkCount }, (_, idx) => {
    const nozzleIdx = idx % nozzleCoords.length;
    const sub = Math.floor(idx / nozzleCoords.length);
    return {
      origin: nozzleCoords[nozzleIdx],
      angle: (sub / 12) * Math.PI * 2 + nozzleIdx * 0.6,
      spread: 0.22 + (sub % 4) * 0.16,
      speed: 0.85 + (sub % 5) * 0.24,
      offset: (idx * 0.23) % 1.0,
      maxH: 3.6 + (sub % 3) * 0.95,
    };
  });

  return { group, plumes, sparkInst, sparkSeeds };
}

/**
 * 构建 24 位节拍同步蹦迪热舞人群（多元巴厘夏日穿搭 + 双手发光霓虹荧光棒，0 球体，0 碰撞阻挡！）
 */
function buildDancingClubCrowd(ownedGeos, ownedMats) {
  const group = new THREE.Group();
  group.name = 'SavayaDancingClubCrowd';

  const bodyMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getAnimeToonGradient('crisp3'),
  });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff });
  glow.userData.skipAnimeOutline = true;
  bodyMat.customProgramCacheKey=()=>'lbz-guest-rim';
  bodyMat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',/* glsl */ `
      vec3 n=inverseTransformDirection(normal,viewMatrix);
      float fresnel=pow(max(0.,1.-abs(dot(normalize(vViewPosition),normal))),2.);
      float night=min(1.,emissive.r*40.);
      vec3 rim=mix(vec3(1.,.075,.37),vec3(.06,.58,1.),smoothstep(-.65,.65,n.z));
      outgoingLight+=night*(diffuseColor.rgb*vec3(.18,.15,.195)+rim*(.018+.24*fresnel+.05*abs(n.z)));
      #include <opaque_fragment>`);
  };
  ownedMats.push(bodyMat, glow);

  // 按 6 套穿搭缓存主体与手臂几何，24 位舞者高效复用几何（极低内存与 Draw Call！）
  const torsoGeos = [];
  const sleeves = [];

  for (let s = 0; s < DANCER_PALETTES.length; s++) {
    const p = DANCER_PALETTES[s];
    const isDress = s % 2 === 1;
    const parts = [
      // 双腿与度假凉鞋
      cylPart(0.068, 0.060, 0.72, 7, -0.10, 0.36, 0, isDress ? p.skin : p.bottom),
      cylPart(0.068, 0.060, 0.72, 7, 0.10, 0.36, 0, isDress ? p.skin : p.bottom),
      boxPart(0.11, 0.06, 0.19, -0.10, 0.03, 0.03, 0xfaf7f0),
      boxPart(0.11, 0.06, 0.19, 0.10, 0.03, 0.03, 0xfaf7f0),
      // 躯干与巴厘休闲衬衫 / 吊带度假连衣裙
      isDress
        ? cylPart(0.16, 0.27, 0.62, 10, 0, 0.88, 0, p.top)
        : boxPart(0.36, 0.50, 0.20, 0, 1.00, 0, p.top),
      // 腰带 / 泳滩短裤过渡
      !isDress
        ? boxPart(0.34, 0.18, 0.21, 0, 0.72, 0, p.bottom)
        : torusPart(0.17, 0.026, 6, 12, 0, 1.08, 0, LUOBOZHOU_PALETTE.brass, [Math.PI * 0.5, 0, 0]),
      // 颈部与流畅赛璐璐 Lathe 头部（0 SphereGeometry！）
      cylPart(0.055, 0.062, 0.12, 8, 0, 1.30, 0, p.skin),
      lathePart(
        [
          [0.01, -0.13],
          [0.10, -0.10],
          [0.13, 0.0],
          [0.118, 0.10],
          [0.01, 0.14],
        ],
        10,
        0,
        1.48,
        0,
        p.skin
      ),
      // 时尚发型
      lathePart(
        [
          [0.01, 0.0],
          [0.138, 0.02],
          [0.145, 0.09],
          [0.095, 0.16],
          [0.01, 0.175],
        ],
        10,
        0,
        1.50,
        -0.02,
        p.hair
      ),
      // 潮流墨镜
      boxPart(0.22, 0.052, 0.04, 0, 1.49, 0.125, 0x161b22),
    ];
    if (p.hat) {
      parts.push(
        cylPart(0.24, 0.26, 0.026, 12, 0, 1.62, 0, p.hat),
        cylPart(0.13, 0.15, 0.11, 10, 0, 1.68, 0, p.hat)
      );
    }
    // Near the dance floor, silhouettes are recognizable from behind too.
    if (s === 1 || s === 5) {
      parts.push(
        cylPart(.066, .043, .275, 9, .046, 1.434, -.118, p.hair, [.23,0,-.15]),
        cylPart(.073, .068, .045, 9, .064, 1.528, -.105, p.accent)
      );
    } else if (s === 3) {
      for(const side of [-1,1]) parts.push(cylPart(.065,.069,.074,9,side*.125,1.49,0,p.accent,[0,0,Math.PI/2]));
    }
    if (s % 2 === 0) {
      parts.push(boxPart(.365,.043,.205,0,.98,0,p.accent),boxPart(.366,.017,.206,0,.925,0,0xf7ebda));
    }
    const tGeo = mergePartsWithColors(parts, `ClubDancerBody_${s}`);
    ownedGeos.push(tGeo);
    torsoGeos.push(tGeo);

    const upper = mergePartsWithColors([
      cylPart(0.045, 0.052, 0.28, 8, 0, 0.14, 0, p.skin),
      cylPart(0.059, 0.058, 0.146, 8, 0, 0.05, 0, p.top),
      cylPart(0.060, 0.060, 0.022, 8, 0, 0.114, 0, p.accent),
    ], 'Sleeve_' + s);
    sleeves.push(upper);
    ownedGeos.push(upper);
  }
  const wrists = mergePartsWithColors([
    cylPart(.035, .046, .25, 8, 0, .118, 0, 0xffffff),
    boxPart(.079, .09, .068, 0, .262, .014, 0xffffff),
  ], 'Forearms');
  const sticks = new THREE.CylinderGeometry(0.018, 0.018, 0.34, 7);
  sticks.translate(0, 0.17, 0);
  sticks.name = 'GlowSticks';
  ownedGeos.push(wrists, sticks);
  return createDanceEnsemble({
    group, specs: DANCER_SPECS, palettes: DANCER_PALETTES, bodies: torsoGeos, sleeves,
    wrists, sticks, cloth: bodyMat, glow, tag: tagPassthrough,
  });
}

// Eight tables share their geometry. Props hide independently when a table
// is occupied and the playable cups take over.
function makeDiceGeometry(ownedGeos) {
  const white = 0x51617b;
  const teak = 0x1a243d;
  const teakDeep = 0x0c152b;
  const honey = 0x16d9e6;
  const brass = 0x5cdae9;
  const emeraldFelt = 0x064f61;
  const emeraldCenter = 0x0b6e77;
  const leatherDark = 0x212344;
  const ivory = 0xfaf6ec;

  const props = [];
  const tableH = 0.84;
  const tableR = 0.94;
  const solidParts = [
    // 1) 八角桌脚和嵌圈
    cylPart(0.56, 0.62, 0.09, 8, 0, 0.045, 0, white),
    torusPart(0.57, 0.024, 6, 16, 0, 0.09, 0, brass, [Math.PI * 0.5, 0, 0]),
    // 2) 八角主柱和双饰环
    cylPart(0.24, 0.34, tableH - 0.18, 8, 0, 0.09 + (tableH - 0.18) * 0.5, 0, teakDeep),
    torusPart(0.29, 0.026, 6, 16, 0, 0.34, 0, brass, [Math.PI * 0.5, 0, 0]),
    torusPart(0.27, 0.022, 6, 16, 0, 0.62, 0, brass, [Math.PI * 0.5, 0, 0]),
    // 3) 深蓝桌沿和青色镶边
    cylPart(tableR, tableR * 0.95, 0.11, 8, 0, tableH - 0.055, 0, teakDeep),
    torusPart(tableR * 0.98, 0.018, 6, 8, 0, tableH, 0, brass, [Math.PI * 0.5, 0, 0]),
    // 4) 双层台呢和内圈
    cylPart(tableR * 0.82, tableR * 0.82, 0.028, 16, 0, tableH + 0.008, 0, emeraldFelt),
    cylPart(tableR * 0.48, tableR * 0.48, 0.032, 16, 0, tableH + 0.009, 0, emeraldCenter),
    torusPart(tableR * 0.748, 0.005, 6, 48, 0, tableH + 0.022, 0, brass, [Math.PI * 0.5, 0, 0]),
  ];

  // 5) 桌面 4 只精工缝线皮革金箍骰盅 + 8 颗精致象牙小骰子 + 4 个黄铜酒杯槽
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const cx = Math.cos(a) * 0.50;
    const cz = Math.sin(a) * 0.50;
    // 皮革骰盅（微锥形经典酒吧手工皮盅 + 底部/腰部香槟金箍）
    props.push(
      cylPart(0.056, 0.068, 0.135, 12, cx, tableH + 0.088, cz, leatherDark),
      torusPart(0.066, 0.008, 5, 12, cx, tableH + 0.032, cz, brass, [Math.PI * 0.5, 0, 0]),
      torusPart(0.058, 0.007, 5, 12, cx, tableH + 0.138, cz, brass, [Math.PI * 0.5, 0, 0])
    );
    // 骰盅旁散落 2 颗立体象牙小骰子
    for (let d = 0; d < 2; d++) {
      const da = a + (d === 0 ? 0.26 : -0.24);
      const dx = Math.cos(da) * 0.42;
      const dz = Math.sin(da) * 0.42;
      props.push(
        boxPart(0.030, 0.030, 0.030, dx, tableH + 0.036, dz, ivory, [0, da + d * 0.5, 0])
      );
    }
    // 对应桌沿黄铜凹槽杯托
    const bx = Math.cos(a - 0.35) * (tableR * 0.87);
    const bz = Math.sin(a - 0.35) * (tableR * 0.87);
    solidParts.push(
      torusPart(0.055, 0.011, 5, 12, bx, tableH + 0.014, bz, brass, [Math.PI * 0.5, 0, 0])
    );

    // 6) 四张实景座椅，与联机入座的位置和坐垫高一致。
    const seatX = Math.cos(a) * DICE_SEAT_RADIUS;
    const seatZ = Math.sin(a) * DICE_SEAT_RADIUS;
    const faceYaw = -a - Math.PI * 0.5;
    const seatH = DICE_SEAT_HEIGHT - 0.1;
    solidParts.push(
      cylPart(0.030, 0.036, seatH, 7, seatX - Math.sin(a) * 0.15, seatH * 0.5, seatZ + Math.cos(a) * 0.15, teak),
      cylPart(0.030, 0.036, seatH, 7, seatX + Math.sin(a) * 0.15, seatH * 0.5, seatZ - Math.cos(a) * 0.15, teak),
      cylPart(0.030, 0.036, seatH, 7, seatX + Math.cos(a) * 0.15, seatH * 0.5, seatZ + Math.sin(a) * 0.15, teak),
      cylPart(0.030, 0.036, seatH, 7, seatX - Math.cos(a) * 0.15, seatH * 0.5, seatZ - Math.sin(a) * 0.15, teak),
      torusPart(0.18, 0.012, 5, 12, seatX, 0.22, seatZ, brass, [Math.PI * 0.5, 0, 0]),
      cylPart(0.22, 0.20, 0.05, 12, seatX, seatH + 0.02, seatZ, honey),
      cylPart(0.20, 0.21, 0.06, 12, seatX, seatH + 0.07, seatZ, LUOBOZHOU_PALETTE.linen),
      boxPart(0.36, 0.18, 0.05, seatX + Math.cos(a) * 0.20, seatH + 0.22, seatZ + Math.sin(a) * 0.20, teak, [0, faceYaw, 0])
    );
  }

  // Low rim and flush five-petal bauhinia inlay leave a sight line across all four cups.
  solidParts.push(
    cylPart(0.16, 0.17, 0.014, 32, 0, 0.872, 0, teakDeep),
    torusPart(0.146, 0.004, 5, 32, 0, 0.88, 0, brass, [Math.PI / 2, 0, 0]),
    cylPart(0.026, 0.03, 0.007, 10, 0, 0.884, 0, 0xfef8d8)
  );
  for (let petal = 0; petal < 5; petal++) {
    const a = (petal * 2 * Math.PI) / 5;
    const part = cylPart(0.039, 0.042, 0.006, 10, 0.077 * Math.sin(a), 0.881, 0.077 * Math.cos(a), 0xfe73bc, [0, a, 0]);
    part.geo.scale(0.89, 1, 1.23);
    solidParts.push(part);
  }
  const tableGeo = mergePartsWithColors(solidParts, 'ClubDiceTable');
  const propGeo = mergePartsWithColors(props, 'ClosedDiceCups');
  const ringGeo = new THREE.RingGeometry(1.48, 1.62, 28);
  ringGeo.rotateX(-Math.PI * 0.5);
  ownedGeos.push(tableGeo, propGeo, ringGeo);
  return { tableGeo, propGeo, ringGeo };
}

function buildDiceTable(spec, mats, obstacleBoxes, geometry, ownedMats) {
  const { tableGeo, propGeo, ringGeo } = geometry;
  const tableGroup = new THREE.Group();
  tableGroup.name = `ClubDiceTable_${spec.id}`;
  tableGroup.position.set(spec.lx, spec.ly, spec.lz);
  tableGroup.rotation.y = spec.yaw;
  const tableMesh = new THREE.Mesh(tableGeo, mats.toonVertexSolid);
  tableMesh.castShadow = true;
  tableMesh.receiveShadow = true;
  tableMesh.userData.obstacle = true;
  tableMesh.userData.extraObstacle = true;
  tableMesh.userData.isThinBarrier = true;
  tableGroup.add(tableMesh);
  const idleCups = new THREE.Mesh(propGeo, mats.toonVertexSolid);
  tagPassthrough(idleCups, 'dice props are contained within the table OBB');
  tableGroup.add(idleCups);

  // 青色引导环与音乐节拍同步。
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x52deed,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  ownedMats.push(ringMat);
  const floorHalo = new THREE.Mesh(ringGeo, ringMat);
  floorHalo.position.y = 0.025;
  tagPassthrough(floorHalo, 'dice table soft golden floor indicator halo');
  floorHalo.userData.skipAnimeOutline = true;
  tableGroup.add(floorHalo);

  // 精确注册 1:1 实体 OBB（仅包覆桌体 r=0.98m，保留外围椅子与站立走动空间畅通无空气墙！）
  obstacleBoxes.push({
    id: `lbz_${spec.id}`,
    lx: spec.lx,
    lz: spec.lz,
    halfW: 0.96,
    halfL: 0.96,
    yaw: spec.yaw,
    yMin: spec.ly - 0.05,
    yMax: spec.ly + 1.25,
    tag: 'bar_dice_table',
  });

  return { group: tableGroup, floorHalo, ringMat, idleCups };
}

/**
 * 导出工厂：创建萝卜洲俱乐部主舞台电音激光、冷烟花、24 位热舞人群与 8 座实景骰盅桌
 */
export function createClubStageEffects3D({ mats: sharedMats = null } = {}) {
  const ownsMats = !sharedMats;
  const mats = sharedMats || createLuobozhouBarMaterials();

  const root = new THREE.Group();
  root.name = 'LuobozhouClubStageEffects3D';

  const ownedGeos = [];
  const ownedMats = [];
  const obstacleBoxes = [];

  // 1) 12 道体积扫描电音激光束
  const laserRig = buildVolumetricClubLasers(ownedGeos, ownedMats);
  root.add(laserRig.group);

  // 2) 6 座舞台喷火冷烟花喷口 + 72 颗火星喷泉
  const pyroRig = buildStagePyroAndSparklers(ownedGeos, ownedMats);
  root.add(pyroRig.group);

  // 3) 24 位节拍同步蹦迪热舞人群
  const crowdRig = buildDancingClubCrowd(ownedGeos, ownedMats);
  root.add(crowdRig.group);

  // 4) 实景骰桌
  const diceGeometry = makeDiceGeometry(ownedGeos);
  const diceTableVisuals = [];
  for (let i = 0; i < DICE_TABLE_SPECS.length; i++) {
    const built = buildDiceTable(DICE_TABLE_SPECS[i], mats, obstacleBoxes, diceGeometry, ownedMats);
    root.add(built.group);
    diceTableVisuals.push(built);
  }

  // 交互聚焦与特效定时器状态
  let manualPyroRemain = 0;
  let manualLaserStrobeRemain = 0;
  let spotlightFocusLocal = null;
  let curNightMix = 0.5;
  let curClayMode = false;

  // 复用临时向量，每帧 0 GC 分配
  const _targetVec = new THREE.Vector3();
  const _dirVec = new THREE.Vector3();
  const _downAxis = new THREE.Vector3(0, -1, 0);
  const _quat = new THREE.Quaternion();
  const _sparkDummy = new THREE.Object3D();
  const _goldColor = new THREE.Color(0xffd25a);
  const _cyanColor = new THREE.Color(0x38f2ff);
  const _coralColor = new THREE.Color(0xff5d8f);
  const _whiteColor = new THREE.Color(0xffffff);
  const _workColor = new THREE.Color();
  const _coreColor = new THREE.Color();

  function triggerPyroBurst(durationSec = 4.2) {
    manualPyroRemain = Math.max(manualPyroRemain, Math.max(0.5, Number(durationSec) || 4.2));
  }

  function triggerLaserStrobe(durationSec = 6.0) {
    manualLaserStrobeRemain = Math.max(manualLaserStrobeRemain, Math.max(0.5, Number(durationSec) || 6.0));
  }

  function setSpotlightFocusLocal(localPos) {
    if (!localPos || !Number.isFinite(localPos.lx ?? localPos.x)) {
      spotlightFocusLocal = null;
      return;
    }
    if (!spotlightFocusLocal) spotlightFocusLocal = new THREE.Vector3();
    spotlightFocusLocal.set(
      Number(localPos.lx ?? localPos.x) || 0,
      Number(localPos.ly ?? localPos.y) || DANCE_PLAZA_Y + 1.2,
      Number(localPos.lz ?? localPos.z) || PLAZA_CZ
    );
  }

  function setSpotlightFocusWorld(worldPos) {
    if (!worldPos || !Number.isFinite(worldPos.x) || !Number.isFinite(worldPos.z)) {
      spotlightFocusLocal = null;
      return;
    }
    const local = ISLAND_FRAME.worldToLocal(worldPos.x, Number.isFinite(worldPos.y) ? worldPos.y : -1.8, worldPos.z);
    setSpotlightFocusLocal(local);
  }

  function setNightMix(n = 0) {
    curNightMix = THREE.MathUtils.clamp(Number(n) || 0, 0, 1);
  }

  function setClayMode(isClay = false) {
    curClayMode = Boolean(isClay);
    laserRig.group.visible = !curClayMode;
    pyroRig.group.visible = !curClayMode;
    for (let i = 0; i < diceTableVisuals.length; i++) {
      diceTableVisuals[i].floorHalo.visible = !curClayMode;
    }
  }

  function getDiceTableAnchors() {
    return DICE_TABLE_SPECS.map((sp) => {
      const wp = ISLAND_FRAME.localToWorld(sp.lx, sp.ly, sp.lz);
      return {
        id: sp.id,
        name: sp.name,
        zoneLabel: sp.zoneLabel,
        x: wp.x,
        y: wp.y,
        z: wp.z,
        yaw: ISLAND_FRAME.ISLAND_YAW + sp.yaw,
        localX: sp.lx,
        localY: sp.ly,
        localZ: sp.lz,
        interactRadius: 2.85,
      };
    });
  }

  function update(dt = 0.016, elapsed = 0, nightMix = curNightMix, beatState = null) {
    const safeDt = Math.min(0.06, Math.max(0.001, Number(dt) || 0.016));
    const t = Number.isFinite(Number(elapsed)) ? Number(elapsed) : 0;
    if (Number.isFinite(Number(nightMix))) curNightMix = THREE.MathUtils.clamp(Number(nightMix), 0, 1);

    if (manualPyroRemain > 0) manualPyroRemain = Math.max(0, manualPyroRemain - safeDt);
    if (manualLaserStrobeRemain > 0) manualLaserStrobeRemain = Math.max(0, manualLaserStrobeRemain - safeDt);

    const kick = beatState ? Number(beatState.kickPulse) || 0 : Math.pow(Math.max(0, Math.sin(t * 6.5)), 4);
    const beatPhase = beatState ? Number(beatState.beatPhase) || 0 : (t * 2.1) % 1;
    const dropInt = beatState ? Number(beatState.dropIntensity) || 0 : 0;
    const hype01 =
      beatState && Number.isFinite(Number(beatState.hype))
        ? THREE.MathUtils.clamp(Number(beatState.hype) / 100, 0, 1)
        : 0.35;
    const isBuild = Boolean(beatState?.isBuildingUp);
    const buildProg = beatState ? Number(beatState.buildProgress) || 0 : 0;
    const isDrop = Boolean(beatState?.isDropping) || dropInt > 0.05;
    const isStrobe = manualLaserStrobeRemain > 0 || isDrop || hype01 >= 0.85;

    // 1) 更新 12 道舞台体积激光束（纤细锐利、色彩饱满、环状礼冠构图，彻底杜绝叠加泛白遮挡 DJ 或神龙套！）
    if (!curClayMode) {
      const nightVis = THREE.MathUtils.lerp(0.50, 1.0, curNightMix);
      const strobePulse = isStrobe ? 0.78 + 0.22 * Math.sin(t * 22) : 1.0;
      const laserCount = laserRig.lasers.length || 12;

      for (let i = 0; i < laserCount; i++) {
        const ls = laserRig.lasers[i];
        const cfg = ls.cfg;

        if (spotlightFocusLocal) {
          // 神龙套全场礼冠聚焦：12 道激光以 r = 4.4m 环形礼冠环绕花车外沿（绝不穿透花车中心冲淡盘龙剪影！）
          const crownAng = (i / laserCount) * Math.PI * 2 + t * 0.42;
          const crownR = 4.45 + Math.sin(t * 1.8 + cfg.phase) * 0.45;
          _targetVec.set(
            spotlightFocusLocal.x + Math.cos(crownAng) * crownR,
            spotlightFocusLocal.y + 0.45,
            spotlightFocusLocal.z + Math.sin(crownAng) * crownR
          );
          _workColor.copy(_goldColor).lerp(ls.baseColor, 0.30);
        } else if (isBuild) {
          // 蓄力 Build-up：激光围绕水晶 DJ 立方外围形成高空收束光环（r = 4.2m..5.2m，清晰衬托 DJ 剪影！）
          const ringAng = (i / laserCount) * Math.PI * 2 + t * (1.2 + buildProg * 2.2);
          const ringR = THREE.MathUtils.lerp(7.6, 4.3, buildProg);
          _targetVec.set(
            STAGE_CX - 0.8 + Math.cos(ringAng) * ringR,
            DJ_DECK_Y + 3.6 + Math.sin(t * 8 + cfg.phase) * 0.55,
            STAGE_CZ + Math.sin(ringAng) * ringR
          );
          _workColor.copy(_cyanColor).lerp(_goldColor, buildProg);
        } else {
          // 正常巡航 / Drop 炸场广角扫射
          const speed = isStrobe ? 2.15 : 0.88;
          const ampMul = isStrobe ? 1.20 : 0.85;
          _targetVec.set(
            cfg.homeTarget.x + Math.sin(t * speed + cfg.phase) * cfg.sweepAmpX * ampMul,
            cfg.homeTarget.y + Math.sin(t * speed * 1.35 + cfg.phase) * 1.6,
            cfg.homeTarget.z + Math.cos(t * speed * 0.85 + cfg.phase * 1.3) * cfg.sweepAmpZ * ampMul
          );
          if (isStrobe) {
            const band = Math.floor(t * 4.2 + i) % 3;
            _workColor.copy(band === 0 ? _cyanColor : band === 1 ? _goldColor : _coralColor);
          } else {
            _workColor.copy(ls.baseColor);
          }
        }

        _dirVec.subVectors(_targetVec, cfg.pos);
        const dist = Math.max(4.0, _dirVec.length());
        _dirVec.divideScalar(dist);
        _quat.setFromUnitVectors(_downAxis, _dirVec);
        ls.pivot.quaternion.copy(_quat);

        const beamLen = Math.min(cfg.beamLen * 1.25, dist + 1.8);
        const widthMul = 0.84 + kick * 0.18 + (isStrobe ? 0.12 : 0);
        ls.outerCone.scale.set(widthMul, beamLen, widthMul);
        ls.coreCone.scale.set(widthMul * 0.92, beamLen, widthMul * 0.92);

        ls.outerMat.color.copy(_workColor);
        _coreColor.copy(_workColor).lerp(_whiteColor, 0.34);
        ls.coreMat.color.copy(_coreColor);

        // 严格克制叠加透明度上限：outerMat <= 0.12，coreMat <= 0.14，保持深邃夜场层次与主角高对比度！
        ls.outerMat.opacity = THREE.MathUtils.clamp(
          (0.048 + kick * 0.032 + (isStrobe ? 0.024 : 0) + (spotlightFocusLocal ? 0.014 : 0)) * nightVis * strobePulse,
          0.025,
          0.115
        );
        ls.coreMat.opacity = THREE.MathUtils.clamp(
          (0.072 + kick * 0.042 + (isStrobe ? 0.026 : 0)) * nightVis * strobePulse,
          0.040,
          0.140
        );
      }

      // 2) 更新 6 座舞台喷火冷烟花（Drop 期间、DJ 触发喷火、神龙套聚焦或现场热度 >=82% 强拍时燃喷！）
      const hypePyro = hype01 >= 0.82 ? (hype01 - 0.78) * 1.6 * (0.45 + kick * 0.55) : 0;
      const pyroActive = manualPyroRemain > 0 || dropInt > 0.12 || Boolean(spotlightFocusLocal) || hypePyro > 0.06;
      const pyroPower = pyroActive
        ? Math.max(
            manualPyroRemain > 0 ? Math.min(1, manualPyroRemain * 1.4) : 0,
            dropInt,
            spotlightFocusLocal ? 0.78 : 0,
            hypePyro
          )
        : 0;

      for (let i = 0; i < pyroRig.plumes.length; i++) {
        const pl = pyroRig.plumes[i];
        pl.holder.visible = pyroPower > 0.04;
        if (pl.holder.visible) {
          const flick = 0.76 + 0.32 * Math.sin(t * 22 + pl.phase) + kick * 0.32;
          const sy = Math.max(0.25, pyroPower * flick * 1.18);
          const sx = 0.75 + pyroPower * 0.45 + 0.12 * Math.cos(t * 17 + pl.phase);
          pl.holder.scale.set(sx, sy, sx);
          pl.holder.rotation.y = t * 4.5 + pl.phase;
        }
      }

      pyroRig.sparkInst.visible = pyroPower > 0.05;
      if (pyroRig.sparkInst.visible) {
        for (let i = 0; i < pyroRig.sparkSeeds.length; i++) {
          const sd = pyroRig.sparkSeeds[i];
          const life = (sd.offset + t * sd.speed) % 1.0;
          const arcY = sd.origin.ly + 0.24 + life * sd.maxH * (0.65 + pyroPower * 0.55) - life * life * 0.85;
          const rad = life * sd.spread * 2.4;
          const ang = sd.angle + life * 2.2;
          _sparkDummy.position.set(
            sd.origin.lx + Math.cos(ang) * rad,
            arcY,
            sd.origin.lz + Math.sin(ang) * rad
          );
          const sc = Math.sin(life * Math.PI) * (0.65 + pyroPower * 0.75);
          _sparkDummy.scale.setScalar(Math.max(0.01, sc));
          _sparkDummy.rotation.set(t * 6 + i, t * 5 + i, 0);
          _sparkDummy.updateMatrix();
          pyroRig.sparkInst.setMatrixAt(i, _sparkDummy.matrix);
        }
        pyroRig.sparkInst.instanceMatrix.needsUpdate = true;
      }

      // 3) 八张骰桌的引导环
      for (let i = 0; i < diceTableVisuals.length; i++) {
        diceTableVisuals[i].ringMat.opacity = (0.34 + 0.20 * Math.sin(t * 2.8 + i * 1.2) + kick * 0.14) * THREE.MathUtils.lerp(0.65, 1.0, curNightMix);
      }
    }

    // 4) 更新 24 位节拍同步蹦迪热舞人群（随 DJ 现场热度 hype 0..100 与 Drop 炸场逐级狂欢！）
    crowdRig.animate(t, beatPhase, kick, hype01, isDrop, curClayMode ? 0 : curNightMix);
  }

  function dispose() {
    crowdRig.dispose();
    for (let i = 0; i < ownedGeos.length; i++) ownedGeos[i]?.dispose?.();
    for (let i = 0; i < ownedMats.length; i++) ownedMats[i]?.dispose?.();
    ownedGeos.length = 0;
    ownedMats.length = 0;
    if (ownsMats) mats.dispose?.();
  }

  return {
    group: root,
    obstacleBoxes,
    getDiceTableAnchors,
    setDiceActive(id, active) {
      const table = diceTableVisuals[DICE_TABLE_SPECS.findIndex((t) => t.id === id)];
      if (table) table.idleCups.visible = !active;
    },
    triggerPyroBurst,
    triggerLaserStrobe,
    setSpotlightFocusLocal,
    setSpotlightFocusWorld,
    setNightMix,
    setClayMode,
    update,
    dispose,
  };
}

export default createClubStageEffects3D;
