import * as THREE from 'three/webgpu';
import { scultaAssets } from '../assets/ScultaAssetLibrary';
import {
  createAdditiveGlowMaterial,
  createBambooFlyingSwordMesh,
  createFormationRingMaterial,
  createFresnelShieldMaterial,
  createSpiritBeamMaterial,
} from '../combat/VfxMaterials';
import {
  createDarkArmorLeatherMaterial,
  createGoldBrocadeMaterial,
  createGreenBottleMaterial,
  createInnerSilkMaterial,
  createJadeMaterial,
  createRibbonSilkMaterial,
  createRobeSilkMaterial,
  createSilkHairMaterial,
  createSkinMaterial,
  type HanLiFloatUniform,
} from './HanLiMaterials';

export interface HanLiAnimParams {
  speedRatio: number; // 0 ~ 1.5
  isFlying: boolean;
  isMeditating: boolean;
  isTribulating: boolean;
  isDead: boolean;
  isDashing: boolean;
  attackTimer: number; // > 0 表示正在挥剑连击
  attackCombo: number; // 1 | 2 | 3
  shieldRatio: number; // 0 ~ 1
  flyingSwordCap: number;
  greenBottleCharge: number; // 0 ~ 100
  swordsLaunchedTimer: number; // > 0 时背后飞剑暂时飞出
  tiltX: number; // 左右转弯倾角
}

interface DynamicRibbon {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  side: -1 | 1;
  segments: number;
  length: number;
  halfWidth: number;
}

interface HairStrandRef {
  mesh: THREE.Mesh;
  baseRotX: number;
  baseRotZ: number;
  phase: number;
  flex: number;
}

// ======================== 雕塑级程序化几何工具 ========================

/**
 * 沿任意三维样条曲线生成平滑变粗细、末端自然收尖的有机管体（用于长发束、碎发、流苏）
 */
function createTaperedTubeGeometry(
  points: THREE.Vector3[],
  tubularSegments: number,
  radialSegments: number,
  radiusAt: (t: number) => number
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const p = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const vertex = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, p);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = Math.max(0.0018, radiusAt(t));

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sinV = Math.sin(v);
      const cosV = -Math.cos(v);

      normal.set(
        cosV * N.x + sinV * B.x,
        cosV * N.y + sinV * B.y,
        cosV * N.z + sinV * B.z
      ).normalize();

      vertex.copy(p).addScaledVector(normal, r);
      positions.push(vertex.x, vertex.y, vertex.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(j / radialSegments, t);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 生成带圆弧包裹、自然外展与柔褶皱曲率的古风弧面衣摆片
 */
function createCurvedClothPanelGeometry(
  topRadius: number,
  bottomRadius: number,
  height: number,
  arcStart: number,
  arcLength: number,
  segX = 12,
  segY = 10,
  pleatAmp = 0.012
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY; // 0 在腰部，1 在底摆
    const y = -v * height;
    // 柔和下摆外展曲线（呈优雅钟形微张）
    const flare = Math.pow(v, 1.35);
    const rBase = THREE.MathUtils.lerp(topRadius, bottomRadius, flare);
    const localArcLen = arcLength * (1 + flare * 0.22);
    const localArcStart = arcStart - (localArcLen - arcLength) * 0.5;

    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const theta = localArcStart + u * localArcLen;
      const pleat = Math.sin(u * Math.PI * 4) * pleatAmp * v;
      // 椭圆躯干包裹比例（宽于厚）
      const rx = (rBase + pleat) * 1.12;
      const rz = (rBase + pleat) * 0.88;
      // 下摆轻微后扬/外翘弧度
      const x = Math.sin(theta) * rx;
      const z = Math.cos(theta) * rz;
      // 边缘略微自然圆角上收，消除僵硬直切角
      const edgeTrim = Math.pow(Math.abs(u - 0.5) * 2, 3) * 0.045 * v;
      positions.push(x, y + edgeTrim, z);
      uvs.push(u, 1 - v);
    }
  }

  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * stride + ix;
      const b = (iy + 1) * stride + ix;
      const c = (iy + 1) * stride + (ix + 1);
      const d = iy * stride + (ix + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 立体雕塑感青年剑修头雕（瓜子下颌、自然面颊、眉弓、挺直鼻梁）
 */
function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.118, 28, 22);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // 整体比例：修长略窄，微椭
    v.x *= 0.86;
    v.y *= 1.12;
    v.z *= 0.96;

    // 面向 -Z 区域精雕面部轮廓
    if (v.z < 0) {
      const faceMask = Math.min(1, -v.z / 0.11);
      // 下巴收尖塑出干净下颌线
      if (v.y < -0.015) {
        const chinT = Math.min(1, (-v.y - 0.015) / 0.11);
        v.x *= 1 - chinT * 0.34;
        v.z -= chinT * 0.014 * Math.exp(-(v.x * v.x) / 0.0022);
      }
      // 柔和颧骨微隆
      const cheek = Math.exp(-Math.pow((v.y + 0.008) / 0.036, 2)) *
        Math.exp(-Math.pow((Math.abs(v.x) - 0.056) / 0.026, 2));
      v.z -= cheek * 0.011 * faceMask;

      // 立体眉弓微凸 + 眼窝微凹
      const brow = Math.exp(-Math.pow((v.y - 0.032) / 0.016, 2)) *
        Math.exp(-Math.pow(v.x / 0.068, 2));
      const eyeSocket = Math.exp(-Math.pow((v.y - 0.012) / 0.018, 2)) *
        Math.exp(-Math.pow((Math.abs(v.x) - 0.036) / 0.02, 2));
      v.z -= brow * 0.01 * faceMask;
      v.z += eyeSocket * 0.009 * faceMask;

      // 挺直鼻梁
      const nose = Math.exp(-Math.pow(v.x / 0.014, 2)) *
        Math.exp(-Math.pow((v.y + 0.006) / 0.028, 2));
      v.z -= nose * 0.022 * faceMask;
    } else {
      // 后脑微饱满圆润
      if (v.y > -0.02) {
        v.z += 0.012 * Math.exp(-Math.pow((v.y - 0.025) / 0.07, 2));
      }
    }

    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 雕塑感宽肩劲腰青年剑修躯干道袍（LatheGeometry + 椭圆非均匀雕塑）
 */
function createSculptedTorsoGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.145, -0.02),
    new THREE.Vector2(0.132, 0.05), // 劲瘦腰身
    new THREE.Vector2(0.146, 0.16),
    new THREE.Vector2(0.175, 0.29),
    new THREE.Vector2(0.198, 0.40), // 挺拔宽胸
    new THREE.Vector2(0.178, 0.46), // 柔和落肩
    new THREE.Vector2(0.088, 0.50), // 领口收束
  ];
  const geo = new THREE.LatheGeometry(profile, 22);
  // 宽肩扁胸自然人体横截面
  geo.scale(1.18, 1.0, 0.78);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 优雅曲线云肩披肩（贴合肩背弧度，绝非生硬圆锥）
 */
function createCloudCollarGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.245, 0.34),
    new THREE.Vector2(0.228, 0.41),
    new THREE.Vector2(0.185, 0.465),
    new THREE.Vector2(0.092, 0.495),
  ];
  const geo = new THREE.LatheGeometry(profile, 24);
  geo.scale(1.16, 1.0, 0.82);

  // 下缘雕出四瓣祥云波形弧口
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y < 0.42) {
      const a = Math.atan2(x, z);
      const cloudWave = Math.cos(a * 4) * 0.028 * Math.max(0, (0.42 - y) / 0.08);
      pos.setY(i, y - cloudWave);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 精致垂坠流云广袖（非僵直圆锥，带前后飘逸垂摆弧度）
 */
function createFlowingSleeveGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.068, 0.0),
    new THREE.Vector2(0.078, -0.10),
    new THREE.Vector2(0.118, -0.22),
    new THREE.Vector2(0.155, -0.34),
    new THREE.Vector2(0.145, -0.38),
  ];
  const geo = new THREE.LatheGeometry(profile, 18);
  // 向后下垂形成真实汉服广袖垂坠造型
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.min(1, -y / 0.38);
    // 袖口扁椭圆并向后下方自然垂落
    const newX = x * (0.86 + t * 0.14);
    const newZ = z * (1.0 + t * 0.45) + t * t * 0.085;
    const droop = z > 0 ? -z * 0.38 * t : 0;
    pos.setXYZ(i, newX, y + droop, newZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * 仙侠云纹玄靴（带微微上翘靴头）
 */
function createCloudBootGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.055, -0.07);
  shape.quadraticCurveTo(-0.062, 0.06, -0.04, 0.13);
  shape.quadraticCurveTo(0, 0.175, 0.04, 0.13);
  shape.quadraticCurveTo(0.062, 0.06, 0.055, -0.07);
  shape.quadraticCurveTo(0, -0.095, -0.055, -0.07);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 3,
  });
  // 旋转使靴尖朝向 -Z，靴底贴近 y = 0
  geo.rotateX(-Math.PI / 2);
  geo.rotateY(Math.PI);
  geo.translate(0, 0.018, 0.02);
  return geo;
}

/**
 * 韩立 3D 国漫仙侠级重塑角色模型：
 * - 1.86m 修长青年剑修比例，雕塑感头雕 + 多层变径动态乌发 + 青玉莲花发冠
 * - 素白交领中衣 + 黛青织锦外袍 + 鎏金云肩与革带 + 四片式弧面分层衣摆
 * - 精雕翡翠葫芦掌天瓶 + 双条动态波浪轻纱仙气披帛
 * - 背后 1~12 柄精雕青竹蜂云剑莲华羽翼阵 + 脚踏放大本命飞剑 + TSL 打坐八卦聚灵阵
 */
export class HanLiModel {
  public readonly root = new THREE.Group();

  private readonly bodyPivot = new THREE.Group();
  private readonly torsoGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();

  // 分节四肢关节
  private readonly leftShoulder = new THREE.Group();
  private readonly leftElbow = new THREE.Group();
  private readonly rightShoulder = new THREE.Group();
  private readonly rightElbow = new THREE.Group();
  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();

  // 多片弧面衣摆
  private readonly frontSkirtPivot = new THREE.Group();
  private readonly backSkirtPivot = new THREE.Group();
  private readonly leftSkirtPivot = new THREE.Group();
  private readonly rightSkirtPivot = new THREE.Group();

  // 动态发束与发带
  private readonly hairStrands: HairStrandRef[] = [];
  private readonly crownRibbons: HairStrandRef[] = [];

  // 双条动态轻纱仙气披帛
  private readonly ribbons: DynamicRibbon[] = [];
  private readonly ribbonOpacity: HanLiFloatUniform;

  // 手持本命青竹剑 & 掌天瓶动态充能
  private readonly handSword: THREE.Group;
  private readonly bottleChargeUniform: HanLiFloatUniform;

  // 背后青竹蜂云剑阵
  private readonly swordOrbitGroup = new THREE.Group();
  private readonly orbitSwords: THREE.Group[] = [];
  private activeOrbitCount = 3;

  // 御剑飞行脚踏本命飞剑与双层拖尾
  private readonly rideSwordGroup = new THREE.Group();
  private readonly rideTrailMesh: THREE.Mesh;
  private readonly rideTrailOuter: THREE.Mesh;
  private readonly rideTrailOpacity: ReturnType<typeof createAdditiveGlowMaterial>['opacityUniform'];

  // 打坐聚灵阵与灵气丝线
  private readonly meditateGroup = new THREE.Group();
  private readonly meditateRingMesh: THREE.Mesh;
  private readonly meditateRingOpacity: ReturnType<typeof createFormationRingMaterial>['opacityUniform'];
  private readonly meditateStreams: THREE.Mesh[] = [];
  private readonly meditateStreamOpacity: ReturnType<typeof createSpiritBeamMaterial>['opacityUniform'];

  // 青元剑盾 & 渡劫金钟光罩
  private readonly shieldMesh: THREE.Mesh;
  private readonly shieldOpacity: ReturnType<typeof createFresnelShieldMaterial>['opacityUniform'];
  private readonly shieldPulse: ReturnType<typeof createFresnelShieldMaterial>['pulseUniform'];

  private readonly tribulationBellMesh: THREE.Mesh;
  private readonly tribulationBellOpacity: ReturnType<typeof createFresnelShieldMaterial>['opacityUniform'];

  constructor() {
    this.root.name = 'HanLiRoot';
    this.root.add(this.bodyPivot);

    // ---- TSL 专属仙侠材质套件 ----
    const robeOuterMat = createRobeSilkMaterial({
      topHex: '#1f5460',
      midHex: '#143945',
      bottomHex: '#0b1e28',
      rimHex: '#62f5cf',
      rimStrength: 0.58,
    });
    const robeSkirtMat = createRobeSilkMaterial({
      topHex: '#184450',
      midHex: '#112f3a',
      bottomHex: '#091822',
      rimHex: '#5ef2c8',
      rimStrength: 0.62,
    });
    const robeAccentMat = createRobeSilkMaterial({
      topHex: '#276870',
      midHex: '#1a4a54',
      bottomHex: '#10303a',
      rimHex: '#84ffe0',
      rimStrength: 0.52,
    });
    const innerSilkMat = createInnerSilkMaterial();
    const goldMat = createGoldBrocadeMaterial(0.36);
    const hairMat = createSilkHairMaterial();
    const skinMat = createSkinMaterial();
    const jadeMat = createJadeMaterial('#e2fbf2', '#4ef5c2', 0.58);
    const darkLeatherMat = createDarkArmorLeatherMaterial();
    const crimsonCordMat = new THREE.MeshStandardNodeMaterial({
      color: '#b83238',
      emissive: new THREE.Color('#6b161b'),
      emissiveIntensity: 0.35,
      roughness: 0.45,
      metalness: 0.25,
    });

    const bottleBundle = createGreenBottleMaterial();
    this.bottleChargeUniform = bottleBundle.chargeUniform;

    const ribbonBundle = createRibbonSilkMaterial();
    this.ribbonOpacity = ribbonBundle.opacityUniform;

    // ==================== 1. 躯干与多层汉服道袍 ====================
    this.torsoGroup.position.set(0, 0.98, 0);
    this.bodyPivot.add(this.torsoGroup);

    // 修长雕塑上身外袍
    const chestMesh = new THREE.Mesh(createSculptedTorsoGeometry(), robeOuterMat);
    chestMesh.castShadow = true;
    this.torsoGroup.add(chestMesh);

    // 素白右衽交领中衣（立体 V 领斜襟层次）
    const collarRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.115, 0.12, 16, 1, true),
      innerSilkMat
    );
    collarRing.scale.set(1.05, 1.0, 0.88);
    collarRing.position.set(0, 0.495, -0.006);
    this.torsoGroup.add(collarRing);

    // 右衽斜交领襟条（左压右的经典汉服领线 + 鎏金滚边）
    const lapelCurveL = [
      new THREE.Vector3(-0.072, 0.51, -0.068),
      new THREE.Vector3(-0.02, 0.38, -0.145),
      new THREE.Vector3(0.068, 0.18, -0.132),
      new THREE.Vector3(0.11, 0.04, -0.095),
    ];
    const lapelCurveR = [
      new THREE.Vector3(0.072, 0.51, -0.068),
      new THREE.Vector3(0.025, 0.41, -0.138),
      new THREE.Vector3(-0.015, 0.32, -0.142),
    ];
    const lapelL = new THREE.Mesh(
      createTaperedTubeGeometry(lapelCurveL, 14, 6, () => 0.016),
      innerSilkMat
    );
    const lapelGoldL = new THREE.Mesh(
      createTaperedTubeGeometry(lapelCurveL, 14, 6, () => 0.008),
      goldMat
    );
    lapelGoldL.position.z = -0.011;
    const lapelR = new THREE.Mesh(
      createTaperedTubeGeometry(lapelCurveR, 10, 6, () => 0.015),
      innerSilkMat
    );
    this.torsoGroup.add(lapelL, lapelGoldL, lapelR);

    // 曲线云肩披肩 + 鎏金肩饰
    const cloudCollar = new THREE.Mesh(createCloudCollarGeometry(), robeAccentMat);
    cloudCollar.castShadow = true;
    this.torsoGroup.add(cloudCollar);

    const collarRim = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.01, 8, 22), goldMat);
    collarRim.rotation.x = Math.PI / 2;
    collarRim.scale.set(1.12, 0.88, 1);
    collarRim.position.set(0, 0.485, -0.005);
    this.torsoGroup.add(collarRim);

    // 精雕鎏金束腰宽革带（微曲贴合腰线）
    const beltGeo = new THREE.CylinderGeometry(0.152, 0.162, 0.125, 22);
    beltGeo.scale(1.16, 1.0, 0.82);
    const beltBase = new THREE.Mesh(beltGeo, darkLeatherMat);
    beltBase.position.y = 0.05;
    this.torsoGroup.add(beltBase);

    for (const yOff of [0.108, -0.006]) {
      const beltTrim = new THREE.Mesh(new THREE.TorusGeometry(0.158, 0.011, 8, 24), goldMat);
      beltTrim.rotation.x = Math.PI / 2;
      beltTrim.scale.set(1.16, 0.82, 1);
      beltTrim.position.y = yOff;
      this.torsoGroup.add(beltTrim);
    }

    // 中央八角鎏金玉带扣（Sculta）
    const buckleGroup = scultaAssets.clone('item_belt_buckle', {
      materialOverrides: { gold_trim: goldMat, jade_ornament: jadeMat },
    });
    buckleGroup.position.set(0, 0.052, -0.132);
    this.torsoGroup.add(buckleGroup);

    // 腹前青玉平安扣与朱砂金丝绦（Sculta）
    const pendantGroup = scultaAssets.clone('item_jade_pendant', {
      materialOverrides: {
        crimson_cord: crimsonCordMat,
        jade_ornament: jadeMat,
        gold_trim: goldMat,
      },
    });
    pendantGroup.position.set(0.085, 0.0, -0.135);
    this.torsoGroup.add(pendantGroup);

    // 左腰精雕翡翠葫芦形掌天瓶（Sculta 标志性神器！）
    const bottleGroup = new THREE.Group();
    bottleGroup.position.set(-0.205, 0.03, -0.045);
    bottleGroup.rotation.z = 0.14;
    bottleGroup.rotation.y = 0.25;

    const bottleModel = scultaAssets.clone('item_green_bottle', {
      castShadow: true,
      materialOverrides: {
        green_bottle_body: bottleBundle.material,
        gold_trim: goldMat,
      },
    });
    bottleModel.position.y = -0.22;
    bottleGroup.add(bottleModel);
    this.torsoGroup.add(bottleGroup);

    // ==================== 2. 四片式弧面分层衣摆 ====================
    // 前摆（弧面微曲 + 鎏金云纹底边）
    this.frontSkirtPivot.position.set(0, 0.02, 0);
    this.torsoGroup.add(this.frontSkirtPivot);
    const frontPanel = new THREE.Mesh(
      createCurvedClothPanelGeometry(0.155, 0.255, 0.74, Math.PI - 0.56, 1.12, 12, 10, 0.014),
      robeSkirtMat
    );
    frontPanel.castShadow = true;
    const frontHem = new THREE.Mesh(
      createCurvedClothPanelGeometry(0.246, 0.262, 0.055, Math.PI - 0.58, 1.16, 12, 2, 0.004),
      goldMat
    );
    frontHem.position.y = -0.695;
    this.frontSkirtPivot.add(frontPanel, frontHem);

    // 素白内衬长衫下摆（从两侧开叉处若隐若现，层次感极佳）
    const innerFrontUnder = new THREE.Mesh(
      createCurvedClothPanelGeometry(0.142, 0.225, 0.78, Math.PI - 0.72, 1.44, 12, 8, 0.008),
      innerSilkMat
    );
    this.frontSkirtPivot.add(innerFrontUnder);

    // 后长摆（修长优雅及踝，第三人称背面视角核心美感！）
    this.backSkirtPivot.position.set(0, 0.02, 0);
    this.torsoGroup.add(this.backSkirtPivot);
    const backPanel = new THREE.Mesh(
      createCurvedClothPanelGeometry(0.16, 0.34, 0.88, -0.78, 1.56, 16, 12, 0.018),
      robeSkirtMat
    );
    backPanel.castShadow = true;
    const backHem = new THREE.Mesh(
      createCurvedClothPanelGeometry(0.328, 0.348, 0.06, -0.82, 1.64, 16, 2, 0.005),
      goldMat
    );
    backHem.position.y = -0.825;
    this.backSkirtPivot.add(backPanel, backHem);

    // 左右开叉飘摆
    this.leftSkirtPivot.position.set(0, 0.02, 0);
    this.rightSkirtPivot.position.set(0, 0.02, 0);
    this.torsoGroup.add(this.leftSkirtPivot, this.rightSkirtPivot);

    const leftFlap = new THREE.Mesh(
      createCurvedClothPanelGeometry(0.158, 0.285, 0.76, -Math.PI * 0.74, 0.76, 8, 9, 0.012),
      robeAccentMat
    );
    const leftHem = new THREE.Mesh(
      createCurvedClothPanelGeometry(0.275, 0.292, 0.048, -Math.PI * 0.75, 0.78, 8, 2, 0.003),
      goldMat
    );
    leftHem.position.y = -0.715;
    this.leftSkirtPivot.add(leftFlap, leftHem);

    const rightFlap = new THREE.Mesh(
      createCurvedClothPanelGeometry(0.158, 0.285, 0.76, Math.PI * 0.26, 0.76, 8, 9, 0.012),
      robeAccentMat
    );
    const rightHem = new THREE.Mesh(
      createCurvedClothPanelGeometry(0.275, 0.292, 0.048, Math.PI * 0.25, 0.78, 8, 2, 0.003),
      goldMat
    );
    rightHem.position.y = -0.715;
    this.rightSkirtPivot.add(rightFlap, rightHem);

    // ==================== 3. 双条动态仙气披帛 / 流云轻纱 ====================
    for (const side of [-1, 1] as const) {
      const segments = 22;
      const vertCount = (segments + 1) * 2;
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const indices: number[] = [];

      for (let i = 0; i <= segments; i++) {
        const u = i / segments;
        uvs[i * 4] = u;
        uvs[i * 4 + 1] = 0;
        uvs[i * 4 + 2] = u;
        uvs[i * 4 + 3] = 1;
        if (i < segments) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, c, b, b, c, d);
        }
      }

      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);

      const mesh = new THREE.Mesh(geo, ribbonBundle.material);
      mesh.frustumCulled = false;
      this.torsoGroup.add(mesh);

      this.ribbons.push({
        mesh,
        geometry: geo,
        side,
        segments,
        length: 1.55,
        halfWidth: 0.068,
      });
    }

    // ==================== 4. 立体头雕、青玉莲花发冠与多层飘逸乌发 ====================
    this.headGroup.position.set(0, 0.59, 0);
    this.torsoGroup.add(this.headGroup);

    // 颈部
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.13, 12), skinMat);
    neck.position.y = -0.055;
    this.headGroup.add(neck);

    // 雕塑感青年头雕
    const headMesh = new THREE.Mesh(createSculptedHeadGeometry(), skinMat);
    headMesh.position.y = 0.095;
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    // 双耳（精致耳廓）
    const earGeo = new THREE.SphereGeometry(0.024, 10, 8);
    earGeo.scale(0.55, 1.35, 0.85);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.position.set(side * 0.102, 0.09, 0.008);
      ear.rotation.y = side * 0.25;
      this.headGroup.add(ear);
    }

    // 英气剑眉 + 沉稳墨眸 + 灵动眼神高光 + 淡唇
    const browMat = new THREE.MeshBasicNodeMaterial({ color: '#10141c' });
    const eyeWhiteMat = new THREE.MeshBasicNodeMaterial({ color: '#eef4f5' });
    const irisMat = new THREE.MeshBasicNodeMaterial({ color: '#0f1620' });
    const eyeSpecMat = new THREE.MeshBasicNodeMaterial({ color: '#d8fff4' });
    const lipMat = new THREE.MeshStandardNodeMaterial({ color: '#c98878', roughness: 0.65 });

    for (const side of [-1, 1]) {
      // 剑眉（微挑弧度）
      const brow = new THREE.Mesh(
        createTaperedTubeGeometry(
          [
            new THREE.Vector3(side * 0.016, 0.132, -0.108),
            new THREE.Vector3(side * 0.042, 0.138, -0.104),
            new THREE.Vector3(side * 0.066, 0.141, -0.088),
          ],
          6,
          5,
          (t) => 0.0045 * (1 - t * 0.55)
        ),
        browMat
      );
      this.headGroup.add(brow);

      // 眼眶与眸珠
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), eyeWhiteMat);
      sclera.scale.set(1.25, 0.68, 0.45);
      sclera.position.set(side * 0.036, 0.108, -0.101);
      this.headGroup.add(sclera);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), irisMat);
      iris.scale.set(1.0, 0.92, 0.45);
      iris.position.set(side * 0.036, 0.108, -0.106);
      this.headGroup.add(iris);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 6, 6), eyeSpecMat);
      glint.position.set(side * 0.032, 0.111, -0.111);
      this.headGroup.add(glint);
    }

    const lip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, 0.022, 4, 6), lipMat);
    lip.rotation.z = Math.PI / 2;
    lip.position.set(0, 0.042, -0.102);
    this.headGroup.add(lip);

    // 饱满墨发发顶罩 + 高束发髻
    const hairCrownCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.128, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat
    );
    hairCrownCap.scale.set(0.92, 1.08, 1.04);
    hairCrownCap.position.set(0, 0.108, 0.012);
    hairCrownCap.castShadow = true;
    this.headGroup.add(hairCrownCap);

    const topBun = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 12), hairMat);
    topBun.scale.set(0.92, 1.25, 0.92);
    topBun.position.set(0, 0.258, 0.022);
    this.headGroup.add(topBun);

    // 精细青玉莲花发冠 + 横贯白玉鎏金发簪（Sculta）
    const lotusCrownGroup = scultaAssets.clone('item_lotus_crown', {
      materialOverrides: {
        jade_ornament: jadeMat,
        gold_trim: goldMat,
      },
    });
    lotusCrownGroup.position.set(0, 0.215, 0.022);
    this.headGroup.add(lotusCrownGroup);

    for (const side of [-1, 1]) {
      // 发冠两侧垂落青金丝带（动态飘荡）
      const crPts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.04, -0.14, 0.06),
        new THREE.Vector3(side * 0.07, -0.32, 0.13),
        new THREE.Vector3(side * 0.05, -0.48, 0.19),
      ];
      const crMesh = new THREE.Mesh(
        createTaperedTubeGeometry(crPts, 12, 5, (t) => 0.011 * (1 - t * 0.55)),
        jadeMat
      );
      crMesh.position.set(side * 0.04, 0.23, 0.068);
      this.headGroup.add(crMesh);
      this.crownRibbons.push({
        mesh: crMesh,
        baseRotX: 0.06,
        baseRotZ: side * 0.06,
        phase: side * 1.1,
        flex: 1.35,
      });
    }

    // 前额三缕飘逸剑修碎发（增强正面近景英气）
    const bangConfigs = [
      { x: -0.052, z: -0.095, tipX: -0.085, tipY: -0.085, r: 0.016 },
      { x: 0.012, z: -0.106, tipX: 0.036, tipY: -0.072, r: 0.014 },
      { x: 0.056, z: -0.092, tipX: 0.088, tipY: -0.09, r: 0.016 },
    ];
    for (const b of bangConfigs) {
      const bangGeo = createTaperedTubeGeometry(
        [
          new THREE.Vector3(b.x, 0.205, b.z + 0.02),
          new THREE.Vector3((b.x + b.tipX) * 0.52, 0.15, b.z - 0.012),
          new THREE.Vector3(b.tipX, 0.15 + b.tipY, b.z - 0.004),
        ],
        8,
        6,
        (t) => b.r * (1 - t * 0.85)
      );
      this.headGroup.add(new THREE.Mesh(bangGeo, hairMat));
    }

    // 左右两鬓柔顺垂发（自然垂至锁骨前）
    for (const side of [-1, 1]) {
      const sideLock = createTaperedTubeGeometry(
        [
          new THREE.Vector3(side * 0.092, 0.165, -0.042),
          new THREE.Vector3(side * 0.118, 0.04, -0.052),
          new THREE.Vector3(side * 0.112, -0.11, -0.048),
          new THREE.Vector3(side * 0.088, -0.22, -0.035),
        ],
        10,
        6,
        (t) => 0.022 * Math.sin(t * Math.PI * 0.72 + 0.25) * (1 - t * 0.65)
      );
      this.headGroup.add(new THREE.Mesh(sideLock, hairMat));
    }

    // 脑后 9 束高低长短错落的动态长发束（背面视角灵魂！）
    const backStrandDefs = [
      { ox: 0.0, oy: 0.13, oz: 0.115, len: 0.74, spreadX: 0.0, r: 0.044, phase: 0.0, flex: 1.0 },
      { ox: -0.055, oy: 0.125, oz: 0.105, len: 0.70, spreadX: -0.085, r: 0.038, phase: 0.55, flex: 1.08 },
      { ox: 0.055, oy: 0.125, oz: 0.105, len: 0.70, spreadX: 0.085, r: 0.038, phase: 1.15, flex: 1.08 },
      { ox: -0.095, oy: 0.11, oz: 0.082, len: 0.60, spreadX: -0.145, r: 0.032, phase: 1.75, flex: 1.18 },
      { ox: 0.095, oy: 0.11, oz: 0.082, len: 0.60, spreadX: 0.145, r: 0.032, phase: 2.35, flex: 1.18 },
      { ox: -0.032, oy: 0.21, oz: 0.085, len: 0.58, spreadX: -0.055, r: 0.032, phase: 0.9, flex: 1.25 },
      { ox: 0.032, oy: 0.21, oz: 0.085, len: 0.58, spreadX: 0.055, r: 0.032, phase: 2.0, flex: 1.25 },
      { ox: -0.075, oy: 0.18, oz: 0.075, len: 0.50, spreadX: -0.12, r: 0.026, phase: 2.8, flex: 1.32 },
      { ox: 0.075, oy: 0.18, oz: 0.075, len: 0.50, spreadX: 0.12, r: 0.026, phase: 3.4, flex: 1.32 },
    ];

    for (const def of backStrandDefs) {
      const curvePts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(def.spreadX * 0.35, -def.len * 0.32, 0.065),
        new THREE.Vector3(def.spreadX * 0.8, -def.len * 0.68, 0.115),
        new THREE.Vector3(def.spreadX * 1.15, -def.len, 0.085),
      ];
      const geo = createTaperedTubeGeometry(
        curvePts,
        14,
        7,
        (t) => def.r * Math.pow(1 - t * 0.88, 0.72)
      );
      const strandMesh = new THREE.Mesh(geo, hairMat);
      strandMesh.position.set(def.ox, def.oy, def.oz);
      strandMesh.castShadow = true;
      this.headGroup.add(strandMesh);
      this.hairStrands.push({
        mesh: strandMesh,
        baseRotX: 0.08,
        baseRotZ: def.spreadX * 0.45,
        phase: def.phase,
        flex: def.flex,
      });
    }

    // ==================== 5. 分节双臂、广袖流云与手持青竹剑 ====================
    this.leftShoulder.position.set(-0.255, 0.435, 0);
    this.rightShoulder.position.set(0.255, 0.435, 0);
    this.torsoGroup.add(this.leftShoulder, this.rightShoulder);

    const buildArmAssembly = (
      shoulder: THREE.Group,
      elbow: THREE.Group,
      isRight: boolean
    ): void => {
      // 圆润肩头连接球
      const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.076, 12, 10), robeOuterMat);
      shoulder.add(shoulderCap);

      // 上臂道袖
      const upperArm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.072, 0.27, 12),
        robeOuterMat
      );
      upperArm.position.y = -0.14;
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      // 肘关节
      elbow.position.set(0, -0.27, 0);
      shoulder.add(elbow);

      // 垂坠流云广袖（非僵直圆锥！）
      const flowingSleeve = new THREE.Mesh(createFlowingSleeveGeometry(), robeOuterMat);
      flowingSleeve.castShadow = true;
      elbow.add(flowingSleeve);

      // 素白内袖口 + 鎏金云纹滚边
      const innerCuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.088, 0.14, 12, 1, true),
        innerSilkMat
      );
      innerCuff.position.set(0, -0.22, 0.01);
      elbow.add(innerCuff);

      const bracer = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.04, 0.12, 10),
        darkLeatherMat
      );
      bracer.position.y = -0.21;
      elbow.add(bracer);

      const bracerTrim = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.007, 6, 12), goldMat);
      bracerTrim.rotation.x = Math.PI / 2;
      bracerTrim.position.y = -0.265;
      elbow.add(bracerTrim);

      // 自然手掌与手指（左掌并指剑诀 / 右手握剑）
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), skinMat);
      palm.scale.set(0.88, 1.15, 0.72);
      palm.position.y = -0.31;
      elbow.add(palm);

      if (!isRight) {
        // 左手二指剑诀
        const swordFingers = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.011, 0.052, 4, 6),
          skinMat
        );
        swordFingers.position.set(0, -0.37, -0.012);
        elbow.add(swordFingers);

        const spellSpark = new THREE.Mesh(new THREE.OctahedronGeometry(0.022, 0), jadeMat);
        spellSpark.position.set(0, -0.41, -0.02);
        elbow.add(spellSpark);
      }
    };

    buildArmAssembly(this.leftShoulder, this.leftElbow, false);
    buildArmAssembly(this.rightShoulder, this.rightElbow, true);

    // 右手持精雕本命青竹蜂云剑
    this.handSword = createBambooFlyingSwordMesh(0.95, false);
    this.handSword.position.set(0, -0.33, -0.04);
    this.handSword.rotation.set(-Math.PI * 0.44, 0, 0);
    this.rightElbow.add(this.handSword);

    // ==================== 6. 修长分节双腿与云纹玄靴 ====================
    this.leftHip.position.set(-0.105, 0.94, 0);
    this.rightHip.position.set(0.105, 0.94, 0);
    this.bodyPivot.add(this.leftHip, this.rightHip);

    const buildLegAssembly = (hip: THREE.Group, knee: THREE.Group): void => {
      const thigh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.076, 0.062, 0.44, 12),
        innerSilkMat
      );
      thigh.position.y = -0.22;
      hip.add(thigh);

      knee.position.set(0, -0.44, 0);
      hip.add(knee);

      // 小腿束脚护胫
      const calf = new THREE.Mesh(
        new THREE.CylinderGeometry(0.056, 0.046, 0.42, 12),
        darkLeatherMat
      );
      calf.position.y = -0.21;
      calf.castShadow = true;
      knee.add(calf);

      // 护膝鎏金云饰
      const kneeTrim = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.008, 6, 12), goldMat);
      kneeTrim.rotation.x = Math.PI / 2;
      kneeTrim.position.y = -0.03;
      knee.add(kneeTrim);

      // 云纹翘头玄靴（精确贴合 y = 0 地面）
      const boot = new THREE.Mesh(createCloudBootGeometry(), darkLeatherMat);
      boot.position.set(0, -0.5, 0);
      boot.castShadow = true;
      knee.add(boot);

      const bootTrim = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.015, 0.055), goldMat);
      bootTrim.position.set(0, -0.445, -0.085);
      knee.add(bootTrim);
    };

    buildLegAssembly(this.leftHip, this.leftKnee);
    buildLegAssembly(this.rightHip, this.rightKnee);

    // ==================== 7. 背后青竹蜂云剑莲华羽翼阵（1~12 柄）====================
    this.swordOrbitGroup.position.set(0, 1.44, 0.48);
    this.bodyPivot.add(this.swordOrbitGroup);
    for (let i = 0; i < 12; i++) {
      const sword = createBambooFlyingSwordMesh(0.76, i % 4 === 0);
      sword.visible = i < 3;
      this.orbitSwords.push(sword);
      this.swordOrbitGroup.add(sword);
    }

    // ==================== 8. 御剑飞行脚踏放大本命飞剑 + 双层流光拖尾 ====================
    const rideSword = createBambooFlyingSwordMesh(2.25, false);
    rideSword.rotation.x = -Math.PI / 2;
    rideSword.position.set(0, 0.09, 0.25);
    this.rideSwordGroup.add(rideSword);

    const trailBundle = createAdditiveGlowMaterial('#56ffd0', 2.4, 0.65);
    this.rideTrailOpacity = trailBundle.opacityUniform;
    const trailGeo = new THREE.ConeGeometry(0.24, 4.4, 12, 1, true);
    trailGeo.rotateX(Math.PI / 2);
    this.rideTrailMesh = new THREE.Mesh(trailGeo, trailBundle.material);
    this.rideTrailMesh.position.set(0, 0.08, 2.75);
    this.rideSwordGroup.add(this.rideTrailMesh);

    const outerTrailGeo = new THREE.ConeGeometry(0.46, 3.2, 12, 1, true);
    outerTrailGeo.rotateX(Math.PI / 2);
    this.rideTrailOuter = new THREE.Mesh(outerTrailGeo, trailBundle.material);
    this.rideTrailOuter.position.set(0, 0.08, 2.15);
    this.rideSwordGroup.add(this.rideTrailOuter);

    this.rideSwordGroup.visible = false;
    this.root.add(this.rideSwordGroup);

    // ==================== 9. 打坐吐纳 TSL 聚灵阵与灵气丝线 ====================
    const ringMatBundle = createFormationRingMaterial('#3af0b6', '#ffd66b', 1.25);
    this.meditateRingOpacity = ringMatBundle.opacityUniform;
    this.meditateRingMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 4.6),
      ringMatBundle.material
    );
    this.meditateRingMesh.rotation.x = -Math.PI / 2;
    this.meditateRingMesh.position.y = 0.08;
    this.meditateGroup.add(this.meditateRingMesh);

    const streamBundle = createSpiritBeamMaterial('#3cf5b5', '#b4fff2', 4.5);
    this.meditateStreamOpacity = streamBundle.opacityUniform;
    const streamGeo = new THREE.CylinderGeometry(0.028, 0.075, 2.7, 8, 1, true);
    for (let i = 0; i < 6; i++) {
      const stream = new THREE.Mesh(streamGeo, streamBundle.material);
      const angle = (i / 6) * Math.PI * 2;
      stream.position.set(Math.cos(angle) * 1.48, 1.32, Math.sin(angle) * 1.48);
      stream.rotation.z = Math.cos(angle) * 0.24;
      stream.rotation.x = -Math.sin(angle) * 0.24;
      this.meditateStreams.push(stream);
      this.meditateGroup.add(stream);
    }
    this.meditateGroup.visible = false;
    this.root.add(this.meditateGroup);

    // ==================== 10. 青元剑盾 & 渡劫抗劫金钟光罩 ====================
    const shieldBundle = createFresnelShieldMaterial('#28c8b8', '#78ffe4', 0.0);
    this.shieldOpacity = shieldBundle.opacityUniform;
    this.shieldPulse = shieldBundle.pulseUniform;
    this.shieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.48, 2),
      shieldBundle.material
    );
    this.shieldMesh.position.y = 1.12;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    const bellBundle = createFresnelShieldMaterial('#e69f28', '#fff29c', 0.0);
    this.tribulationBellOpacity = bellBundle.opacityUniform;
    this.tribulationBellMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.96, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.68),
      bellBundle.material
    );
    this.tribulationBellMesh.position.y = 0.72;
    this.tribulationBellMesh.visible = false;
    this.root.add(this.tribulationBellMesh);

    // 初始化静态披帛顶点，防止首帧零面积
    this.updateRibbons(0, 0, false, false);
  }

  /**
   * 实时驱动双条仙气轻纱披帛的 3D 波浪顶点形变
   */
  private updateRibbons(
    elapsed: number,
    speedRatio: number,
    isFlying: boolean,
    isMeditating: boolean
  ): void {
    const wind = isFlying ? 1.55 + speedRatio * 0.9 : 0.32 + speedRatio * 0.85;
    const freq = isFlying ? 7.8 : 3.2 + speedRatio * 3.0;

    for (const r of this.ribbons) {
      const posAttr = r.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i <= r.segments; i++) {
        const t = i / r.segments;
        const env = Math.pow(t, 1.15);

        let cx: number;
        let cy: number;
        let cz: number;

        if (isMeditating) {
          // 打坐时仙气披帛在身周优雅盘旋浮游
          const orbit = elapsed * 1.15 + (r.side === -1 ? 0 : Math.PI) + t * 2.2;
          const rad = 0.24 + t * 0.52;
          cx = Math.sin(orbit) * rad * r.side;
          cy = 0.44 - t * 0.42 + Math.sin(elapsed * 2.4 + t * 4.0) * 0.09 * t;
          cz = 0.11 + Math.cos(orbit) * rad * 0.65;
        } else {
          // 常规与御剑：从肩背优雅绕臂向外划出 S 形仙气弧线并迎风波浪翻飞
          const shoulderArch = Math.sin(t * Math.PI * 0.85) * 0.28;
          const lateralWave = Math.sin(elapsed * freq - t * 5.2 + r.side) * (0.06 + wind * 0.075) * env;
          const vertWave = Math.cos(elapsed * (freq * 0.82) - t * 4.8 + r.side * 0.7) * (0.045 + wind * 0.06) * env;

          cx = r.side * (0.20 + shoulderArch + t * (isFlying ? 0.18 : 0.22)) + lateralWave;
          cy = 0.45 - t * (isFlying ? 0.22 : 0.78 - Math.min(0.32, speedRatio * 0.22)) + vertWave;
          cz = 0.12 + t * (0.34 + wind * 0.68) + Math.sin(t * Math.PI) * 0.08;
        }

        // 飘带宽度从肩部略宽到末端轻盈收尖
        const w = r.halfWidth * (0.65 + Math.sin(t * Math.PI * 0.85) * 0.55) * (1 - t * 0.45);
        const twist = Math.sin(elapsed * 2.6 - t * 3.5 + r.side) * 0.55;
        const wx = Math.cos(twist) * w * 0.42;
        const wy = Math.sin(twist) * w;
        const wz = Math.cos(twist) * w * 0.9;

        const idxA = i * 2;
        const idxB = idxA + 1;
        posAttr.setXYZ(idxA, cx - wx, cy + wy, cz - wz * 0.25);
        posAttr.setXYZ(idxB, cx + wx, cy - wy, cz + wz * 0.25);
      }
      posAttr.needsUpdate = true;
    }

    this.ribbonOpacity.value = isFlying ? 0.86 : isMeditating ? 0.8 : 0.72;
  }

  public updateAnimation(dt: number, elapsed: number, params: HanLiAnimParams): void {
    const smooth = Math.min(1, dt * 10);

    // 1. 掌天瓶绿液充能与脉动同步
    this.bottleChargeUniform.value = THREE.MathUtils.clamp(params.greenBottleCharge / 100, 0, 1);

    // 2. 背后青竹蜂云剑莲华羽翼阵（1~12 柄随境界动态铺展）
    const targetSwordCount = Math.min(12, Math.max(1, Math.round(params.flyingSwordCap)));
    this.activeOrbitCount = targetSwordCount;
    const swordsHidden = params.swordsLaunchedTimer > 0;

    for (let i = 0; i < this.orbitSwords.length; i++) {
      const sword = this.orbitSwords[i];
      const show = i < this.activeOrbitCount && !swordsHidden && !params.isDead;
      sword.visible = show;
      if (!show) continue;

      const t = this.activeOrbitCount === 1 ? 0.5 : i / (this.activeOrbitCount - 1);
      // 优雅上扬的半月剑匣莲华扇弧（不再平躺叉开）
      const maxSpread = this.activeOrbitCount <= 3 ? Math.PI * 0.42 : Math.PI * 0.92;
      const spreadAngle = (t - 0.5) * maxSpread;
      const radius = 0.78 + Math.min(0.42, this.activeOrbitCount * 0.03);
      const bob = Math.sin(elapsed * 2.6 + i * 0.8) * 0.065;

      sword.position.set(
        Math.sin(spreadAngle) * radius,
        Math.cos(spreadAngle) * radius * 0.62 - 0.14 + bob,
        Math.abs(spreadAngle) * 0.12 + Math.sin(elapsed * 1.8 + i) * 0.03
      );
      sword.rotation.set(
        params.isFlying ? -0.32 : 0.12 + 0.05 * Math.sin(elapsed * 2 + i),
        0,
        -spreadAngle * 0.82
      );
    }

    // 3. 动态长发束 & 发冠垂带御风飘动
    const windStrength = params.isDead
      ? 0.05
      : params.isFlying
        ? 1.25 + params.speedRatio * 0.55
        : params.isDashing
          ? 1.4
          : 0.18 + params.speedRatio * 0.68;

    for (const hs of this.hairStrands) {
      const waveX = Math.sin(elapsed * (3.6 + windStrength * 3.8) + hs.phase) * 0.09 * hs.flex * (0.4 + windStrength);
      const waveZ = Math.cos(elapsed * (2.9 + windStrength * 2.8) + hs.phase) * 0.06 * hs.flex;
      const targetRotX = hs.baseRotX + windStrength * 0.52 * hs.flex + waveX;
      hs.mesh.rotation.x = THREE.MathUtils.lerp(hs.mesh.rotation.x, targetRotX, smooth);
      hs.mesh.rotation.z = THREE.MathUtils.lerp(hs.mesh.rotation.z, hs.baseRotZ + waveZ, smooth);
    }

    for (const cr of this.crownRibbons) {
      const wave = Math.sin(elapsed * (4.5 + windStrength * 4.2) + cr.phase) * 0.16 * (0.4 + windStrength);
      cr.mesh.rotation.x = THREE.MathUtils.lerp(
        cr.mesh.rotation.x,
        cr.baseRotX + windStrength * 0.68 + wave,
        smooth
      );
    }

    // 更新双条仙气轻纱披帛
    if (!params.isDead) {
      this.updateRibbons(elapsed, params.speedRatio, params.isFlying, params.isMeditating);
    }

    // 4. 四大核心姿态动画
    if (params.isDead) {
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, -0.52, dt * 6);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0.82, dt * 6);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0.22, dt * 6);
      this.rideSwordGroup.visible = false;
      this.meditateGroup.visible = false;
    } else if (params.isMeditating) {
      // ---- 盘膝悬空吐纳 ----
      const hoverY = 0.66 + Math.sin(elapsed * 2.1) * 0.09;
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, hoverY, dt * 7);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, dt * 8);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, dt * 8);
      this.torsoGroup.rotation.y = THREE.MathUtils.lerp(this.torsoGroup.rotation.y, 0, dt * 8);

      // 端庄盘膝收腿
      this.leftHip.rotation.set(-1.32, 0.28, -0.62);
      this.leftKnee.rotation.set(1.65, 0, 0);
      this.rightHip.rotation.set(-1.32, -0.28, 0.62);
      this.rightKnee.rotation.set(1.65, 0, 0);

      // 双手丹田结太极法印
      this.leftShoulder.rotation.set(-0.55, 0.2, 0.35);
      this.leftElbow.rotation.set(-0.85, 0, 0.22);
      this.rightShoulder.rotation.set(-0.55, -0.2, -0.35);
      this.rightElbow.rotation.set(-0.85, 0, -0.22);
      this.handSword.visible = false;

      // 衣摆端庄铺展
      this.frontSkirtPivot.rotation.x = THREE.MathUtils.lerp(this.frontSkirtPivot.rotation.x, -0.45, dt * 6);
      this.backSkirtPivot.rotation.x = THREE.MathUtils.lerp(this.backSkirtPivot.rotation.x, 0.28, dt * 6);
      this.leftSkirtPivot.rotation.z = THREE.MathUtils.lerp(this.leftSkirtPivot.rotation.z, -0.25, dt * 6);
      this.rightSkirtPivot.rotation.z = THREE.MathUtils.lerp(this.rightSkirtPivot.rotation.z, 0.25, dt * 6);

      // TSL 聚灵阵旋转与灵丝汇聚
      this.meditateGroup.visible = true;
      this.meditateRingMesh.rotation.z = elapsed * 0.68;
      this.meditateRingOpacity.value = 0.84 + Math.sin(elapsed * 3.0) * 0.12;
      this.meditateStreamOpacity.value = 0.68 + Math.sin(elapsed * 4.2) * 0.2;
      this.meditateStreams.forEach((s, idx) => {
        const a = elapsed * 1.15 + (idx / this.meditateStreams.length) * Math.PI * 2;
        const r = 1.38 + Math.sin(elapsed * 2.2 + idx) * 0.18;
        s.position.set(Math.cos(a) * r, 1.18, Math.sin(a) * r);
      });
      this.rideSwordGroup.visible = false;
    } else if (params.isFlying) {
      // ---- 御剑飞行（脚踏放大本命剑 + 潇洒前倾御风）----
      this.meditateGroup.visible = false;
      this.handSword.visible = false;
      this.rideSwordGroup.visible = true;

      const hover = Math.sin(elapsed * 3.8) * 0.07;
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0.18 + hover, dt * 8);
      const forwardLean = 0.14 + Math.min(0.24, params.speedRatio * 0.16);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, -forwardLean, dt * 8);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, -params.tiltX * 0.36, dt * 8);
      this.torsoGroup.rotation.y = THREE.MathUtils.lerp(this.torsoGroup.rotation.y, 0.18, dt * 8);

      this.rideSwordGroup.position.y = hover * 0.7;
      this.rideSwordGroup.rotation.z = -params.tiltX * 0.36;

      const trailScale = 0.8 + params.speedRatio * 0.9;
      this.rideTrailMesh.scale.set(1, 1, trailScale);
      this.rideTrailOuter.scale.set(1 + params.speedRatio * 0.25, 1 + params.speedRatio * 0.25, trailScale * 0.85);
      this.rideTrailOpacity.value = 0.48 + Math.min(0.45, params.speedRatio * 0.34);

      // 剑修前后丁字步稳踏剑身
      this.leftHip.rotation.set(-0.22, -0.15, -0.08);
      this.leftKnee.rotation.set(0.28, 0, 0);
      this.rightHip.rotation.set(0.26, 0.22, 0.1);
      this.rightKnee.rotation.set(0.22, 0, 0);

      // 左手前指剑诀、右手轻负背后
      this.leftShoulder.rotation.set(-0.52, 0.15, -0.22);
      this.leftElbow.rotation.set(-0.62, 0, 0.15);
      this.rightShoulder.rotation.set(0.38, -0.1, 0.22);
      this.rightElbow.rotation.set(-0.42, 0, -0.18);

      // 四片弧面衣摆向后猎猎飘飞
      this.backSkirtPivot.rotation.x = 0.56 + Math.sin(elapsed * 13) * 0.08;
      this.frontSkirtPivot.rotation.x = 0.24 + Math.sin(elapsed * 11) * 0.06;
      this.leftSkirtPivot.rotation.z = -0.18 - Math.sin(elapsed * 10) * 0.05;
      this.rightSkirtPivot.rotation.z = 0.18 + Math.cos(elapsed * 10) * 0.05;
    } else {
      // ---- 地面待机 / 行走 / 疾跑 / 闪避 ----
      this.meditateGroup.visible = false;
      this.rideSwordGroup.visible = false;
      this.handSword.visible = true;

      const moveAmp = Math.min(1.0, params.speedRatio);
      const runFreq = 9.2 + params.speedRatio * 2.8;
      const stride = Math.sin(elapsed * runFreq) * moveAmp;
      const strideCos = Math.cos(elapsed * runFreq) * moveAmp;
      const bounce = Math.abs(strideCos) * 0.048 * moveAmp;

      const breath = Math.sin(elapsed * 2.1) * 0.012 * (1 - moveAmp);
      const targetY = params.isDashing ? 0.1 : bounce + breath;
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, targetY, dt * 12);
      const leanX = params.isDashing ? -0.32 : -moveAmp * 0.13;
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, leanX, dt * 10);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, dt * 10);

      // 自然屈膝迈步步态
      this.leftHip.rotation.set(stride * 0.58, 0, 0);
      this.leftKnee.rotation.set(Math.max(0, -stride * 0.65 + moveAmp * 0.14), 0, 0);
      this.rightHip.rotation.set(-stride * 0.58, 0, 0);
      this.rightKnee.rotation.set(Math.max(0, stride * 0.65 + moveAmp * 0.14), 0, 0);

      if (params.attackTimer <= 0) {
        this.torsoGroup.rotation.y = THREE.MathUtils.lerp(
          this.torsoGroup.rotation.y,
          -stride * 0.12,
          dt * 10
        );
        // 潇洒自然摆臂（右手微后持剑）
        this.leftShoulder.rotation.set(-stride * 0.42, 0, -0.1 - moveAmp * 0.05);
        this.leftElbow.rotation.set(-0.22 - Math.max(0, stride * 0.35), 0, 0);
        this.rightShoulder.rotation.set(stride * 0.34 + 0.14, 0, 0.14);
        this.rightElbow.rotation.set(-0.26 - Math.max(0, -stride * 0.25), 0, 0);
      }

      // 四片弧面衣摆随步幅与清风错相轻摆
      this.backSkirtPivot.rotation.x = 0.08 + moveAmp * 0.32 + Math.sin(elapsed * 4.5) * 0.045;
      this.frontSkirtPivot.rotation.x = -0.02 - moveAmp * 0.14 + Math.abs(stride) * 0.18;
      this.leftSkirtPivot.rotation.z = -0.04 - moveAmp * 0.08 - stride * 0.09;
      this.rightSkirtPivot.rotation.z = 0.04 + moveAmp * 0.08 - stride * 0.09;
    }

    // 5. 三段挥剑连击转身动作（大臂+肘部协同舒展发力）
    if (params.attackTimer > 0 && !params.isDead) {
      const progress = 1.0 - Math.min(1.0, params.attackTimer / 0.34);
      const swing = Math.sin(progress * Math.PI);
      this.handSword.visible = true;

      if (params.attackCombo === 1) {
        // 第一段：剑诀起手右斜撩斩
        this.torsoGroup.rotation.y = THREE.MathUtils.lerp(-0.5, 0.72, progress);
        this.rightShoulder.rotation.set(-1.35 + swing * 1.15, 0.38, -0.45 + progress * 1.35);
        this.rightElbow.rotation.set(-0.35 + swing * 0.2, 0, 0);
        this.leftShoulder.rotation.set(-0.42, 0.25, -0.42);
        this.leftElbow.rotation.set(-0.75, 0, 0.2);
      } else if (params.attackCombo === 2) {
        // 第二段：反手舒展横扫
        this.torsoGroup.rotation.y = THREE.MathUtils.lerp(0.72, -0.68, progress);
        this.rightShoulder.rotation.set(-1.05, -0.25, 0.95 - progress * 1.85);
        this.rightElbow.rotation.set(-0.28, 0, 0);
        this.leftShoulder.rotation.set(-0.55, 0, -0.32);
        this.leftElbow.rotation.set(-0.55, 0, 0);
      } else {
        // 第三段：旋身 360° 青元重劈
        this.torsoGroup.rotation.y = progress * Math.PI * 2;
        this.rightShoulder.rotation.set(-2.15 + progress * 2.75, 0, 0.25);
        this.rightElbow.rotation.set(-0.22, 0, 0);
        this.leftShoulder.rotation.set(-0.82, 0, -0.58);
        this.leftElbow.rotation.set(-0.65, 0, 0);
      }
    }

    // 6. 青元剑盾护体光球
    if (params.shieldRatio > 0.005 && !params.isDead) {
      this.shieldMesh.visible = true;
      this.shieldMesh.rotation.y = elapsed * 0.85;
      this.shieldMesh.rotation.x = Math.sin(elapsed * 1.2) * 0.18;
      this.shieldOpacity.value = 0.32 + params.shieldRatio * 0.45;
      this.shieldPulse.value = 0.9 + Math.sin(elapsed * 4.5) * 0.18;
    } else {
      this.shieldMesh.visible = false;
    }

    // 7. 渡劫抗劫金钟光罩
    if (params.isTribulating && !params.isDead) {
      this.tribulationBellMesh.visible = true;
      this.tribulationBellMesh.rotation.y = -elapsed * 1.3;
      this.tribulationBellOpacity.value = 0.72 + Math.sin(elapsed * 10.0) * 0.18;
    } else {
      this.tribulationBellMesh.visible = false;
    }
  }

  public dispose(): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();

    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!obj.geometry.userData?.scultaShared && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m.userData?.scultaShared && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    });
  }
}
