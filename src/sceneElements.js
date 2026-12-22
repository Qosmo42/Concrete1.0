import * as THREE from 'three';
import {
  createSkyDomeMaterial,
  createPineFrondMaterial,
  createInnerCanopyMaterial,
  createOrnamentMaterial,
  createBulbMeshMaterial,
  createFairyLightsMaterial,
  createAnimeFlareMaterial,
  createSnowMaterial,
} from './shaders.js';
import {
  createPineFrondTextures,
  createBarkTextures,
  createBirchBarkTexture,
  createMagicCircleTexture,
} from './textures.js';

/**
 * 优雅分层西式冷杉外轮廓函数：
 * 打破呆板直三角形！引入 7 层清晰的枝裙阶梯起伏，底部饱满舒展、中段层次分明、树冠修长挺拔
 */
export function getTreeRadiusAtHeight(y) {
  const minY = 0.88;
  const maxY = 8.65;
  const t = THREE.MathUtils.clamp((y - minY) / (maxY - minY), 0, 1);
  // 经典的优雅微凹西式冷杉轮廓
  const baseProfile = Math.pow(1 - t, 1.12) * 3.18 + 0.06;
  // 7 大自然枝层锯齿波（每层下方宽阔下垂、上方略收，形成真实冷杉层次！）
  const tierPhase = (t * 7.0) % 1.0;
  const tierFlare = 1.0 + (1.0 - tierPhase) * 0.14 - 0.06;
  return baseProfile * tierFlare;
}

/**
 * 计算螺旋点亮前沿在进度 p (0..1) 处的 3D 坐标
 */
export function getSpiralWispPosition(p) {
  const clamped = THREE.MathUtils.clamp(p, 0, 1);
  const y = THREE.MathUtils.lerp(0.98, 8.95, clamped);
  const turns = 5.5;
  const angle = clamped * Math.PI * 2 * turns;
  const rScale = clamped > 0.90
    ? THREE.MathUtils.lerp(1.06, 0.0, (clamped - 0.90) / 0.10)
    : 1.06;
  const r = getTreeRadiusAtHeight(y) * rScale;
  return new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);
}

/**
 * 立体双层交叉弧面冷杉松枝簇几何体（将两片自然微拱且呈 28° 夹角的羽状松枝合并为单个 BufferGeometry）：
 * 零额外 DrawCall，却彻底消除单片平面从侧面看“纸片感”的穿帮，树冠饱满蓬松如真冷杉
 */
function createCurvedFrondGeometry() {
  const buildSheet = (tiltZ, yOffset, scaleX) => {
    const g = new THREE.PlaneGeometry(1.0 * scaleX, 1.18, 2, 3);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = (y + 0.59) / 1.18;
      // 自然重力微拱下垂 + 横向轻度槽形内卷
      const archZ = -Math.sin(t * Math.PI * 0.85) * 0.14 + t * t * 0.22 + x * x * 0.26;
      pos.setZ(i, archZ);
    }
    g.translate(0, 0.59, 0);
    g.rotateX(Math.PI * 0.5);
    g.rotateZ(tiltZ);
    g.translate(0, yOffset, 0);
    g.computeVertexNormals();
    return g;
  };

  const sheets = [
    buildSheet(0.0, 0.0, 1.0),
    buildSheet(0.46, -0.025, 0.84),
    buildSheet(-0.46, -0.025, 0.84),
  ];

  // 手工合并为单一非索引/索引 BufferGeometry（避免依赖外部 mergeGeometries）
  let totalVerts = 0;
  let totalIdx = 0;
  for (const s of sheets) {
    totalVerts += s.attributes.position.count;
    totalIdx += s.index.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint16Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const s of sheets) {
    const p = s.attributes.position.array;
    const n = s.attributes.normal.array;
    const u = s.attributes.uv.array;
    const idx = s.index.array;
    positions.set(p, vOff * 3);
    normals.set(n, vOff * 3);
    uvs.set(u, vOff * 2);
    for (let k = 0; k < idx.length; k++) {
      indices[iOff + k] = idx[k] + vOff;
    }
    vOff += s.attributes.position.count;
    iOff += idx.length;
    s.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/**
 * 写实雪松果几何体（多层凸起鳞片纹理 + 自然卵形轮廓，顶点色记录木褐底座与雪霜鳞尖）
 */
function createFrostedPineconeGeometry() {
  const geo = new THREE.SphereGeometry(0.11, 14, 12);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cDark = new THREE.Color(0x3a2010);
  const cMid = new THREE.Color(0x6e4122);
  const cFrost = new THREE.Color(0xdbe8f6);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const yn = y / 0.11; // -1..1
    const ang = Math.atan2(z, x);
    // 松果下丰上尖的卵圆锥比例 + 螺旋状鳞片凹凸
    const taper = 1.0 - Math.max(0, yn) * 0.42;
    const scaleWave = 0.88 + 0.24 * Math.abs(Math.sin(yn * 9.5 + ang * 3.0));
    x *= taper * scaleWave * 0.92;
    z *= taper * scaleWave * 0.92;
    y *= 1.48;
    pos.setXYZ(i, x, y, z);

    // 鳞片外缘与上半部点缀柔和积霜
    const ridge = THREE.MathUtils.clamp((scaleWave - 0.94) / 0.18, 0, 1);
    const snowMask = ridge * THREE.MathUtils.smoothstep(yn, -0.25, 0.75) * 0.65;
    tmp.copy(cDark).lerp(cMid, ridge).lerp(cFrost, snowMask);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 立体雕塑感西式丝绒蝴蝶结（双鼓瓣环 + 中心结 + 双燕尾飘带）
 */
function createWesternBowGroup(material) {
  const bow = new THREE.Group();

  const loopGeo = new THREE.TorusGeometry(0.105, 0.034, 12, 24);
  loopGeo.scale(1.24, 0.82, 0.62);

  const leftLoop = new THREE.Mesh(loopGeo, material);
  leftLoop.position.set(-0.102, 0.025, 0.025);
  leftLoop.rotation.set(0.18, -0.28, 0.28);

  const rightLoop = new THREE.Mesh(loopGeo, material);
  rightLoop.position.set(0.102, 0.025, 0.025);
  rightLoop.rotation.set(0.18, 0.28, -0.28);

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), material);
  knot.scale.set(0.95, 1.05, 0.78);
  knot.position.set(0, 0.018, 0.04);

  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.036, 0);
  tailShape.lineTo(0.036, 0);
  tailShape.lineTo(0.048, -0.26);
  tailShape.lineTo(0.0, -0.20);
  tailShape.lineTo(-0.048, -0.26);
  tailShape.closePath();

  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.014,
    bevelEnabled: false,
  });

  const leftTail = new THREE.Mesh(tailGeo, material);
  leftTail.position.set(-0.035, 0.0, 0.012);
  leftTail.rotation.set(-0.14, 0.12, -0.26);

  const rightTail = new THREE.Mesh(tailGeo, material);
  rightTail.position.set(0.035, 0.0, 0.012);
  rightTail.rotation.set(-0.14, -0.12, 0.26);

  bow.add(leftLoop, rightLoop, knot, leftTail, rightTail);
  return bow;
}

/**
 * 构建 4K 璀璨冬夜星空、随机多彩星云、闪耀十字星光、随机流星雨、弯月与温馨漂浮许愿天灯
 */
export function buildSkyAndStars(scene, sharedUniforms) {
  const skyGeo = new THREE.SphereGeometry(98, 56, 36);
  const skyMat = createSkyDomeMaterial(sharedUniforms);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // 1. 1,600 颗多层级璀璨星辰（含随机闪耀十字星芒的亮星）
  const starCount = 1600;
  const positions = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const phases = new Float32Array(starCount);
  const heroFlags = new Float32Array(starCount);

  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.08 + Math.random() * 0.92);
    const radius = 78 + Math.random() * 14;
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    const isHero = i < 55 ? 1.0 : 0.0;
    heroFlags[i] = isHero;
    sizes[i] = isHero
      ? 6.2 + Math.random() * 6.5
      : 1.2 + Math.pow(Math.random(), 2.4) * 4.4;
    phases[i] = Math.random();
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  starGeo.setAttribute('aHero', new THREE.BufferAttribute(heroFlags, 1));

  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 3) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      attribute float aHero;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vTwinkle;
      varying float vHue;
      varying float vHero;
      void main() {
        float baseWave = 0.42 + 0.58 * sin(uTime * (1.2 + aPhase * 2.5) + aPhase * 37.7);
        // 亮星间歇迸发璀璨星芒闪耀
        float flash = aHero * pow(max(0.0, sin(uTime * (0.9 + aPhase * 1.4) + aPhase * 19.3)), 8.0);
        vTwinkle = clamp(baseWave + flash * 0.85, 0.0, 1.65);
        vHue = aPhase;
        vHero = aHero;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (0.78 + 0.36 * vTwinkle + flash * 0.55) * uPixelRatio;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vTwinkle;
      varying float vHue;
      varying float vHero;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float core = exp(-d * d * 48.0);
        float crossStar = (exp(-abs(uv.y) * 38.0) * exp(-abs(uv.x) * (vHero > 0.5 ? 3.8 : 6.2))
                        +  exp(-abs(uv.x) * 38.0) * exp(-abs(uv.y) * (vHero > 0.5 ? 3.8 : 6.2))) * (vHero > 0.5 ? 0.95 : 0.52);
        vec3 col = mix(vec3(0.55, 0.76, 1.0), vec3(1.0, 0.86, 0.62), vHue);
        if (vHero > 0.5 && vHue > 0.65) col = mix(col, vec3(1.0, 0.72, 0.88), 0.45);
        float intensity = (core + crossStar) * vTwinkle;
        gl_FragColor = vec4(col * intensity * 0.96, clamp(intensity, 0.0, 1.0));
      }
    `,
  });

  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // 2. 随机划过夜空的浪漫流星群（6 颗独立循环流星，支持随机轨迹、不同色温尾迹与偶发双流星雨）
  const meteorGeo = new THREE.PlaneGeometry(1.0, 0.16);
  const meteorPalette = [
    new THREE.Color(0xcce8ff), // 星尘冰蓝
    new THREE.Color(0xffe6b2), // 暖金许愿星
    new THREE.Color(0xffc6e5), // 浪漫粉紫流星
    new THREE.Color(0xdcf8ff), // 银白流星
  ];
  const meteorGroup = new THREE.Group();
  const meteors = [];

  for (let i = 0; i < 6; i++) {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: meteorPalette[i % meteorPalette.length].clone() },
        uOpacity: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          // vUv.x = 1.0 为炽亮流星头，0.0 为渐变消散长尾迹
          float along = pow(clamp(vUv.x, 0.0, 1.0), 2.2);
          float across = exp(-pow((vUv.y - 0.5) * 2.0, 2.0) * (10.0 + (1.0 - vUv.x) * 14.0));
          float head = exp(-length(vec2((vUv.x - 0.94) * 8.0, (vUv.y - 0.5) * 4.5)) * 2.6);
          vec3 col = mix(uColor, vec3(1.0, 0.98, 0.92), clamp(head * 1.4, 0.0, 1.0));
          float alpha = clamp((along * across * 0.95 + head * 1.15) * uOpacity, 0.0, 1.0);
          gl_FragColor = vec4(col * (1.35 + head * 1.8), alpha);
        }
      `,
    });
    const mesh = new THREE.Mesh(meteorGeo, mat);
    mesh.visible = false;
    meteorGroup.add(mesh);
    meteors.push({
      mesh,
      mat,
      active: false,
      age: 0,
      duration: 1.2,
      start: new THREE.Vector3(),
      end: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      len: 7.0,
      cooldown: 0.8 + i * 1.7 + Math.random() * 2.0,
    });
  }
  scene.add(meteorGroup);

  const spawnMeteor = (m) => {
    const az = Math.random() * Math.PI * 2;
    const dist = 52 + Math.random() * 20;
    const startY = 26 + Math.random() * 26;
    const span = 22 + Math.random() * 22;
    const dropY = 10 + Math.random() * 14;
    const tangent = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az));
    const sideDir = Math.random() < 0.5 ? 1 : -1;

    m.start.set(Math.cos(az) * dist, startY, Math.sin(az) * dist);
    m.end.copy(m.start).addScaledVector(tangent, span * sideDir);
    m.end.y = Math.max(8, startY - dropY);
    m.dir.subVectors(m.end, m.start).normalize();
    m.len = 6.5 + Math.random() * 7.5;
    m.duration = 0.85 + Math.random() * 0.85;
    m.age = 0;
    m.active = true;
    m.mat.uniforms.uColor.value.copy(meteorPalette[Math.floor(Math.random() * meteorPalette.length)]);
    m.mesh.visible = true;
  };

  // 3. 温馨浪漫元素：远空缓缓飘升的暖光许愿天灯（14 盏）
  const lanternGroup = new THREE.Group();
  const lanternGeo = new THREE.CylinderGeometry(0.16, 0.11, 0.28, 10, 1, false);
  const lanterns = [];
  for (let i = 0; i < 14; i++) {
    const lMat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xffb86b : 0xffd188,
      transparent: true,
      opacity: 0.85,
    });
    const mesh = new THREE.Mesh(lanternGeo, lMat);
    const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
    const rad = 18 + Math.random() * 22;
    const baseY = 3.5 + Math.random() * 22;
    mesh.position.set(Math.cos(ang) * rad, baseY, Math.sin(ang) * rad);
    lanternGroup.add(mesh);
    lanterns.push({
      mesh,
      mat: lMat,
      ang,
      rad,
      y: baseY,
      speed: 0.22 + Math.random() * 0.28,
      phase: Math.random() * Math.PI * 2,
    });
  }
  scene.add(lanternGroup);

  // 4. 右上方清冷弯月
  const moonDir = new THREE.Vector3(0.46, 0.44, -0.77).normalize().multiplyScalar(74);
  const moonMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vec2 uv = (vUv - 0.5) * 2.0;
        float r1 = length(uv);
        float r2 = length(uv - vec2(0.25, 0.16));
        float disc = smoothstep(0.54, 0.48, r1);
        float cut = smoothstep(0.47, 0.41, r2);
        float crescent = clamp(disc - cut, 0.0, 1.0);
        float glow = exp(-r1 * 2.8) * 0.24;
        vec3 col = vec3(0.96, 0.89, 0.70) * crescent * 1.18 + vec3(0.22, 0.42, 0.82) * glow;
        gl_FragColor = vec4(col, clamp(crescent + glow, 0.0, 1.0));
      }
    `,
  });
  const moonPlane = new THREE.Mesh(new THREE.PlaneGeometry(10.0, 10.0), moonMat);
  moonPlane.position.copy(moonDir);
  moonPlane.lookAt(0, 4, 0);
  scene.add(moonPlane);

  const tmpPos = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpToCam = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  const update = (dt, elapsed, cameraPos) => {
    // 更新随机流星划过
    for (const m of meteors) {
      if (!m.active) {
        m.cooldown -= dt;
        if (m.cooldown <= 0) {
          spawnMeteor(m);
        }
        continue;
      }
      m.age += dt;
      const p = m.age / m.duration;
      if (p >= 1.0) {
        m.active = false;
        m.mesh.visible = false;
        m.cooldown = 1.6 + Math.random() * 5.2;
        continue;
      }
      tmpPos.lerpVectors(m.start, m.end, p);
      m.mesh.position.copy(tmpPos);
      // 公告板对齐：让流星长轴严格沿飞行方向，同时宽度始终面向相机
      tmpToCam.subVectors(cameraPos, tmpPos).normalize();
      tmpUp.crossVectors(tmpToCam, m.dir).normalize();
      tmpRight.crossVectors(m.dir, tmpUp).normalize();
      tmpMat.makeBasis(m.dir, tmpUp, tmpRight);
      m.mesh.quaternion.setFromRotationMatrix(tmpMat);
      m.mesh.scale.set(m.len * (0.65 + 0.55 * Math.sin(p * Math.PI)), 1.0, 1.0);
      m.mat.uniforms.uOpacity.value = Math.sin(p * Math.PI) * 1.05;
    }

    // 更新远空缓缓上升的浪漫许愿天灯
    for (const l of lanterns) {
      l.y += l.speed * dt;
      if (l.y > 28) l.y = 2.6;
      const swayX = Math.sin(elapsed * 0.65 + l.phase) * 0.65;
      const swayZ = Math.cos(elapsed * 0.55 + l.phase) * 0.65;
      l.mesh.position.set(Math.cos(l.ang) * l.rad + swayX, l.y, Math.sin(l.ang) * l.rad + swayZ);
      const fade = THREE.MathUtils.smoothstep(l.y, 2.6, 5.5) * (1.0 - THREE.MathUtils.smoothstep(l.y, 23.0, 28.0));
      l.mat.opacity = fade * (0.72 + 0.22 * Math.sin(elapsed * 3.2 + l.phase));
    }
  };

  return { skyDome, stars, update };
}

/**
 * 构建欧式冬夜雪景广场：柔和起伏雪丘、暖光雪地倒影、覆雪远山松林、维多利亚暖光街灯与精致礼盒
 */
export function buildWinterPlaza(scene, sharedUniforms) {
  const group = new THREE.Group();

  // 街灯坐标（传入地面着色器，在每盏街灯下方投射真实温暖的雪地光池！）
  const lampRadius = 8.9;
  const lampAngles = [0.68, 2.38, 3.88, 5.48];
  const lampPositions = lampAngles.map((a) => new THREE.Vector3(Math.cos(a) * lampRadius, 0, Math.sin(a) * lampRadius));

  // 广袤柔缓的雪地地形（外围温柔隆起如冬夜雪丘，自然融入深蓝远雾，绝无生硬地平线！）
  const groundGeo = new THREE.PlaneGeometry(110, 110, 96, 96);
  groundGeo.rotateX(-Math.PI / 2);
  const gPos = groundGeo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i);
    const z = gPos.getZ(i);
    const dist = Math.hypot(x, z);
    const hillMask = THREE.MathUtils.smoothstep(dist, 8.0, 32.0);
    // 在圣诞树与雪山之间的冰湖区域（中心 (0, -19.5)，宽 27、深 11.4）将地形平滑压平，让冰面完整呈现
    const lakeEllip = Math.hypot(x / 27.5, (z + 19.5) / 12.2);
    const lakeFlatten = THREE.MathUtils.smoothstep(lakeEllip, 0.85, 1.25);
    const gentleHill = (Math.sin(x * 0.14) * Math.cos(z * 0.13) * 1.35 + Math.sin((x + z) * 0.08) * 0.95 + 0.85) * hillMask * lakeFlatten;
    const microDrift = Math.sin(x * 0.45) * Math.cos(z * 0.42) * 0.08 * THREE.MathUtils.smoothstep(dist, 3.8, 10.0) * lakeFlatten;
    gPos.setY(i, gentleHill + microDrift);
  }
  groundGeo.computeVertexNormals();

  const groundMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uGlobalWarmth: sharedUniforms.uGlobalWarmth,
      uProgress: sharedUniforms.uProgress,
      uOrigin: sharedUniforms.uOrigin,
      uLamp0: { value: lampPositions[0] },
      uLamp1: { value: lampPositions[1] },
      uLamp2: { value: lampPositions[2] },
      uLamp3: { value: lampPositions[3] },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlobalWarmth;
      uniform float uProgress;
      uniform vec3 uOrigin;
      uniform vec3 uLamp0;
      uniform vec3 uLamp1;
      uniform vec3 uLamp2;
      uniform vec3 uLamp3;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        float dist = length(vWorldPos.xz);
        vec3 moonDir = normalize(vec3(0.45, 0.72, 0.52));
        float ndl = dot(N, moonDir) * 0.5 + 0.5;

        // 线性深冬月夜雪地（静谧蓝灰雪色，起伏处有柔和明暗）
        vec3 snowBase = mix(vec3(0.012, 0.024, 0.056), vec3(0.042, 0.068, 0.135), ndl);

        // 广场微细石纹（低调精致）
        float ringLines = smoothstep(0.022, 0.0, abs(fract(dist * 0.52) - 0.5) - 0.472)
                        * smoothstep(10.0, 4.4, dist) * smoothstep(3.4, 4.2, dist);
        snowBase += vec3(0.008, 0.014, 0.028) * ringLines;

        // 圣诞树点亮后投射在雪地上的暖蜜桃金 + 红绿柔彩光池（温馨治愈感！）
        float warmPool = exp(-dist * dist / 46.0) * (0.28 + 0.72 * uGlobalWarmth);
        float innerWarmRing = exp(-pow((dist - 4.65) / 1.45, 2.0)) * 0.48;
        float rgTint = sin(atan(vWorldPos.x, vWorldPos.z) * 4.0 + dist * 0.9) * 0.5 + 0.5;
        vec3 treePoolCol = mix(vec3(0.32, 0.16, 0.05), mix(vec3(0.30, 0.07, 0.06), vec3(0.08, 0.22, 0.08), rgTint), 0.28);

        // 4 盏维多利亚街灯投在雪地上的真实暖琥珀光池
        float lp = exp(-dot(vWorldPos.xz - uLamp0.xz, vWorldPos.xz - uLamp0.xz) / 12.5)
                 + exp(-dot(vWorldPos.xz - uLamp1.xz, vWorldPos.xz - uLamp1.xz) / 12.5)
                 + exp(-dot(vWorldPos.xz - uLamp2.xz, vWorldPos.xz - uLamp2.xz) / 12.5)
                 + exp(-dot(vWorldPos.xz - uLamp3.xz, vWorldPos.xz - uLamp3.xz) / 12.5);

        vec3 col = snowBase;
        col += treePoolCol * warmPool * 1.15;
        col += vec3(0.30, 0.16, 0.05) * innerWarmRing;
        col += vec3(0.34, 0.18, 0.048) * lp * (0.38 + 0.62 * uGlobalWarmth);

        // 雪面细腻圆形钻石星霜闪光（告别小方格像素）
        vec2 gUv = vWorldPos.xz * 4.5;
        vec2 cell = floor(gUv);
        vec2 local = fract(gUv) - 0.5;
        float rnd = hash21(cell);
        float dotShape = exp(-dot(local, local) * 65.0);
        float glint = step(0.93, rnd) * dotShape * pow(max(sin(uTime * 2.2 + rnd * 40.0), 0.0), 8.0);
        col += mix(vec3(0.32, 0.54, 0.92), vec3(0.95, 0.72, 0.36), clamp(warmPool + lp, 0.0, 1.0))
             * glint * (0.65 + 1.1 * uGlobalWarmth) * smoothstep(20.0, 2.5, dist);

        // 远景雪地丝滑融入温馨暖雾夜色
        vec3 fogCol = mix(vec3(0.022, 0.036, 0.082), vec3(0.062, 0.045, 0.062), uGlobalWarmth);
        float fogFactor = smoothstep(16.0, 50.0, dist);
        col = mix(col, fogCol, fogFactor);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  group.add(ground);

  // 欧式积雪广场矮石围环
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x6c7c99,
    roughness: 0.78,
    metalness: 0.06,
  });
  const curbRing = new THREE.Mesh(new THREE.TorusGeometry(3.62, 0.14, 12, 64), curbMat);
  curbRing.rotation.x = Math.PI / 2;
  curbRing.scale.set(1, 1, 0.6);
  curbRing.position.y = 0.07;
  group.add(curbRing);

  // 西式深红天鹅绒金边树裙
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0x5c0c19,
    roughness: 0.85,
    metalness: 0.06,
  });
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 3.42, 0.18, 56), skirtMat);
  skirt.position.y = 0.08;
  group.add(skirt);

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xdca846,
    roughness: 0.30,
    metalness: 0.82,
    emissive: 0x3b2004,
    emissiveIntensity: 0.25,
  });
  const skirtTrim = new THREE.Mesh(new THREE.TorusGeometry(3.38, 0.046, 12, 64), trimMat);
  skirtTrim.rotation.x = Math.PI / 2;
  skirtTrim.position.y = 0.05;
  group.add(skirtTrim);

  // 精致西式圣诞礼盒群（外移到树裙边缘，不被下层松枝吞没，配色华丽清晰）
  const giftPalette = [
    { box: 0x9e1628, ribbon: 0xf0c25c },
    { box: 0x144e34, ribbon: 0xdfb454 },
    { box: 0x1c3468, ribbon: 0xeed088 },
    { box: 0xe6dac4, ribbon: 0xa6182b },
    { box: 0x731d3a, ribbon: 0xf4cc6e },
    { box: 0xb8732a, ribbon: 0x8f1422 },
  ];

  const giftCount = 16;
  for (let i = 0; i < giftCount; i++) {
    const angle = (i / giftCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
    const dist = 2.45 + (i % 3) * 0.34 + Math.random() * 0.25;
    const w = 0.44 + Math.random() * 0.38;
    const h = 0.34 + Math.random() * 0.42;
    const d = 0.44 + Math.random() * 0.38;
    const pal = giftPalette[i % giftPalette.length];

    const giftGroup = new THREE.Group();
    const boxMat = new THREE.MeshStandardMaterial({
      color: pal.box,
      roughness: 0.46,
      metalness: 0.14,
    });
    const ribMat = new THREE.MeshStandardMaterial({
      color: pal.ribbon,
      roughness: 0.25,
      metalness: 0.78,
      emissive: new THREE.Color(pal.ribbon).multiplyScalar(0.08),
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
    box.position.y = h / 2;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(w + 0.032, 0.065, d + 0.032), boxMat);
    lid.position.y = h - 0.01;
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.042, h + 0.035, 0.075), ribMat);
    r1.position.y = h / 2;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(0.075, h + 0.035, d + 0.042), ribMat);
    r2.position.y = h / 2;
    giftGroup.add(box, lid, r1, r2);

    const giftBow = createWesternBowGroup(ribMat);
    giftBow.position.set(0, h + 0.04, 0);
    giftBow.scale.setScalar(0.75);
    giftBow.rotation.x = -Math.PI * 0.42;
    giftGroup.add(giftBow);

    giftGroup.position.set(Math.cos(angle) * dist, 0.11, Math.sin(angle) * dist);
    giftGroup.rotation.y = Math.random() * Math.PI;
    group.add(giftGroup);
  }

  // 维多利亚欧式复古街灯（配月光金属质感 + 柔和暖灯晕 + 真实点光源照亮雪地与礼盒）
  const lampLanterns = [];
  const lampLights = [];
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x222c42,
    roughness: 0.38,
    metalness: 0.72,
  });

  lampPositions.forEach((lPos) => {
    const lampGroup = new THREE.Group();
    lampGroup.position.copy(lPos);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.25, 0.85, 8), poleMat);
    base.position.y = 0.425;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.082, 4.3, 8), poleMat);
    pole.position.y = 2.72;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.028, 8, 16), poleMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 4.66;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.34, 6), poleMat);
    cap.position.y = 5.50;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), poleMat);
    finial.position.y = 5.70;

    const glassMat = new THREE.MeshBasicMaterial({
      color: 0xffc668,
      transparent: true,
      opacity: 0.32,
    });
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.15, 0.54, 6), glassMat);
    lantern.position.y = 5.08;
    lampLanterns.push(glassMat);

    const flareMat = createAnimeFlareMaterial(0xffb852);
    flareMat.uniforms.uIntensity.value = 0.25;
    const flare = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), flareMat);
    flare.position.y = 5.08;
    lampLights.push({ flare, flareMat });

    lampGroup.add(base, pole, collar, cap, finial, lantern, flare);
    group.add(lampGroup);
  });

  // 周边写实冬日阔叶树林与银白桦林（非圣诞树！自然分叉树干 + 伸展冬枝 + 枝头轻覆雾凇积雪）
  const birchTex = createBirchBarkTexture();
  const oakBark = createBarkTextures();
  const birchMat = new THREE.MeshStandardMaterial({
    map: birchTex,
    roughness: 0.84,
    metalness: 0.02,
  });
  const oakMat = new THREE.MeshStandardMaterial({
    map: oakBark.map,
    bumpMap: oakBark.bumpMap,
    bumpScale: 0.06,
    color: 0x6a5a4e,
    roughness: 0.90,
    metalness: 0.02,
  });
  const frostCrownMat = new THREE.MeshStandardMaterial({
    color: 0xcfe0f4,
    roughness: 0.78,
    metalness: 0.04,
    emissive: 0x162642,
    emissiveIntensity: 0.32,
  });
  const frostTwigMat = new THREE.MeshStandardMaterial({
    color: 0xe8f1fc,
    roughness: 0.72,
    emissive: 0x203250,
    emissiveIntensity: 0.28,
  });

  // 辅助创建一棵真实的冬日白桦 / 落雪阔叶乔木（非圆锥圣诞树！）
  const buildWinterDeciduousTree = (isBirch, seed) => {
    const tGroup = new THREE.Group();
    const bark = isBirch ? birchMat : oakMat;
    const trunkH = isBirch ? 4.6 : 3.8;
    const baseR = isBirch ? 0.22 : 0.30;
    const topR = isBirch ? 0.08 : 0.12;

    // 微微弯曲的自然主干
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.sin(seed) * 0.16, trunkH * 0.38, Math.cos(seed) * 0.14),
      new THREE.Vector3(Math.sin(seed + 1.4) * 0.12, trunkH * 0.74, Math.cos(seed + 1.1) * 0.12),
      new THREE.Vector3(0, trunkH, 0),
    ]);
    const trunkMesh = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 10, baseR, 8, false), bark);
    // 手工轻微收窄主干上方半径
    const tPos = trunkMesh.geometry.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const y = tPos.getY(i);
      const frac = THREE.MathUtils.clamp(y / trunkH, 0, 1);
      const taper = THREE.MathUtils.lerp(1.0, topR / baseR, frac);
      tPos.setX(i, tPos.getX(i) * taper);
      tPos.setZ(i, tPos.getZ(i) * taper);
    }
    trunkMesh.geometry.computeVertexNormals();
    tGroup.add(trunkMesh);

    // 5~6 根向四周优雅舒展的分叉主枝 + 二级细枝 + 枝梢蓬松雾凇雪团
    const branchCount = isBirch ? 6 : 5;
    for (let b = 0; b < branchCount; b++) {
      const bFrac = 0.48 + (b / branchCount) * 0.46;
      const startPt = trunkCurve.getPoint(bFrac);
      const ang = b * 2.3999 + seed * 1.7;
      const len = (isBirch ? 1.55 : 1.95) * (1.08 - bFrac * 0.38);
      const lift = (isBirch ? 1.35 : 1.05) * (0.85 + (b % 2) * 0.25);

      const midPt = startPt.clone().add(new THREE.Vector3(Math.cos(ang) * len * 0.55, lift * 0.62, Math.sin(ang) * len * 0.55));
      const endPt = startPt.clone().add(new THREE.Vector3(Math.cos(ang) * len, lift, Math.sin(ang) * len));
      const bCurve = new THREE.CatmullRomCurve3([startPt, midPt, endPt]);
      const bMesh = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 6, 0.055 * (1.15 - bFrac * 0.4), 6, false), bark);
      tGroup.add(bMesh);

      // 二级岔枝
      for (let s = -1; s <= 1; s += 2) {
        const subAng = ang + s * 0.52;
        const subEnd = midPt.clone().add(new THREE.Vector3(Math.cos(subAng) * len * 0.52, lift * 0.48, Math.sin(subAng) * len * 0.52));
        const subCurve = new THREE.CatmullRomCurve3([midPt, subEnd]);
        tGroup.add(new THREE.Mesh(new THREE.TubeGeometry(subCurve, 4, 0.028, 5, false), bark));

        // 枝梢柔软不规则冬雪雾凇冠簇（扁椭球自然错落，完全不是圆锥形）
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46 + (b % 3) * 0.11, 1), (b + s) % 2 === 0 ? frostCrownMat : frostTwigMat);
        puff.position.copy(subEnd).add(new THREE.Vector3(0, 0.14, 0));
        puff.scale.set(1.25, 0.68, 1.12);
        puff.rotation.set(seed * 0.3, subAng, 0.2 * s);
        tGroup.add(puff);
      }

      const tipPuff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.54 + (b % 2) * 0.12, 1), frostCrownMat);
      tipPuff.position.copy(endPt).add(new THREE.Vector3(0, 0.12, 0));
      tipPuff.scale.set(1.3, 0.72, 1.15);
      tGroup.add(tipPuff);
    }

    // 树顶柔云状雾凇冠顶
    const topPuff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 1), frostTwigMat);
    topPuff.position.set(0, trunkH + 0.52, 0);
    topPuff.scale.set(1.35, 0.74, 1.25);
    tGroup.add(topPuff);

    return tGroup;
  };

  // 环绕雪丘错落布置 28 棵白桦与冬雪阔叶乔木（避开正前方相机视角与小屋位置）
  const woodlandCount = 28;
  for (let i = 0; i < woodlandCount; i++) {
    const a = (i / woodlandCount) * Math.PI * 2 + (Math.sin(i * 7.3) * 0.12);
    const dist = 16.8 + (i % 4) * 3.6 + Math.abs(Math.cos(i * 3.1)) * 3.2;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    // 给正前方相机以及圣诞树与雪山之间的冰湖打铁花区域留出开阔视野
    if (z > 12.0 && Math.abs(x) < 7.5) continue;
    const lakeEllip = Math.hypot(x / 28.0, (z + 19.5) / 12.8);
    if (lakeEllip < 1.08) continue;

    const isBirch = i % 2 === 0;
    const treeObj = buildWinterDeciduousTree(isBirch, i * 1.93 + 0.5);
    const hillMask = THREE.MathUtils.smoothstep(dist, 8.0, 32.0);
    const groundY = (Math.sin(x * 0.14) * Math.cos(z * 0.13) * 1.35 + Math.sin((x + z) * 0.08) * 0.95 + 0.85) * hillMask;
    const sc = 0.88 + (i % 5) * 0.18;
    treeObj.position.set(x, groundY - 0.15, z);
    treeObj.rotation.y = i * 1.37;
    treeObj.scale.set(sc, sc * (0.94 + (i % 3) * 0.12), sc);
    group.add(treeObj);
  }

  scene.add(group);
  return { group, lampLanterns, lampLights };
}

/**
 * 构建西式高定动漫圣诞树本体：
 * - 分层波浪深影内芯 + 2,500+ 浓郁深绿霜尖羽状松枝簇（真正自然分层的冷杉轮廓）
 * - 隐藏式极细暗绿灯线 + 420 颗高饱和 3D 红/绿/暖黄复古玻璃灯泡 + 同色柔光晕
 * - 悬链线鎏金珍珠花环 + 镜面反射玻璃彩球与水滴挂坠 + 深红天鹅绒立体蝴蝶结
 * - 纤细精致的八角鎏金伯利恒之星
 */
export function buildChristmasTree(scene, sharedUniforms) {
  const treeGroup = new THREE.Group();

  // 1. 真实冷杉树皮树干、雕花做旧黄铜底座与酒红天鹅绒树裙
  const barkTex = createBarkTextures();
  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkTex.map,
    bumpMap: barkTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.92,
    metalness: 0.02,
  });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.36, 4.4, 16), trunkMat);
  trunk.position.y = 2.3;
  treeGroup.add(trunk);

  const standMat = new THREE.MeshStandardMaterial({
    color: 0xcfa048,
    roughness: 0.26,
    metalness: 0.90,
    envMapIntensity: 1.25,
  });
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.68, 0.44, 24), standMat);
  stand.position.y = 0.34;
  treeGroup.add(stand);

  const standRim = new THREE.Mesh(new THREE.TorusGeometry(0.67, 0.045, 10, 32), standMat);
  standRim.rotation.x = Math.PI * 0.5;
  standRim.position.y = 0.14;
  treeGroup.add(standRim);

  // 奢华酒红天鹅绒金边树裙（柔和垂褶覆在雪地上）
  const skirtGeo = new THREE.CylinderGeometry(0.66, 2.35, 0.22, 48, 3, true);
  const skPos = skirtGeo.attributes.position;
  for (let i = 0; i < skPos.count; i++) {
    const x = skPos.getX(i);
    const y = skPos.getY(i);
    const z = skPos.getZ(i);
    const a = Math.atan2(z, x);
    const fold = Math.sin(a * 14.0) * 0.025 + Math.cos(a * 7.0) * 0.015;
    skPos.setY(i, y + fold);
  }
  skirtGeo.computeVertexNormals();
  const skirtMat = createOrnamentMaterial(sharedUniforms, {
    metallic: 0.05,
    emissiveBoost: 0.12,
    gloss: 0.2,
    velvet: true,
    defaultColor: 0x7e0e1e,
  });
  const treeSkirt = new THREE.Mesh(skirtGeo, skirtMat);
  treeSkirt.position.y = 0.14;
  treeGroup.add(treeSkirt);

  const skirtTrim = new THREE.Mesh(new THREE.TorusGeometry(2.34, 0.032, 10, 64), standMat);
  skirtTrim.rotation.x = Math.PI * 0.5;
  skirtTrim.position.y = 0.045;
  treeGroup.add(skirtTrim);

  // 2. 分层阴影波浪内芯冠体
  const innerCanopyMat = createInnerCanopyMaterial(sharedUniforms);
  const innerTiers = 12;
  for (let i = 0; i < innerTiers; i++) {
    const t = i / (innerTiers - 1);
    const yBot = THREE.MathUtils.lerp(0.92, 7.72, t);
    const h = THREE.MathUtils.lerp(1.42, 0.92, t);
    const rBot = getTreeRadiusAtHeight(yBot) * 0.76;
    const rTop = getTreeRadiusAtHeight(yBot + h) * 0.30;
    const cone = new THREE.ConeGeometry(rBot, h, 18, 2, true);
    const pAttr = cone.attributes.position;
    for (let k = 0; k < pAttr.count; k++) {
      const x = pAttr.getX(k);
      const y = pAttr.getY(k);
      const z = pAttr.getZ(k);
      const ang = Math.atan2(z, x);
      const skirtWave = 1.0 + 0.12 * Math.sin(ang * 9.0 + i * 1.1) * (y < 0 ? 1.0 : 0.2);
      const scaleTop = y > 0 ? Math.max(0.14, rTop / Math.max(rBot, 0.01)) : 1.0;
      pAttr.setXYZ(k, x * skirtWave * scaleTop, y, z * skirtWave * scaleTop);
    }
    cone.computeVertexNormals();
    const tierMesh = new THREE.Mesh(cone, innerCanopyMat);
    tierMesh.position.y = yBot + h * 0.48;
    treeGroup.add(tierMesh);
  }

  // 3. 2,500+ 立体三叶交叉北欧冷杉松枝簇（高精细 1024 贴图 + 微观针叶法线贴图）
  const { map: frondTex, detailMap: frondDetailTex } = createPineFrondTextures();
  const frondMat = createPineFrondMaterial(sharedUniforms, frondTex, frondDetailTex);
  const frondGeo = createCurvedFrondGeometry();

  const frondMatrices = [];
  const frondColors = [];
  const dummy = new THREE.Object3D();
  // 深邃饱满的冷杉绿微差（线性染色偏向森林深绿，杜绝发粉发白）
  const tintDeep = new THREE.Color(0x528f6c);
  const tintMid = new THREE.Color(0x74b58d);
  const tintTip = new THREE.Color(0x98cfa9);
  const tmpCol = new THREE.Color();

  const whorlCount = 24;
  for (let w = 0; w < whorlCount; w++) {
    const t = w / (whorlCount - 1);
    const yBase = THREE.MathUtils.lerp(0.95, 8.48, t);
    const outerR = getTreeRadiusAtHeight(yBase);
    const branches = Math.max(7, Math.round(THREE.MathUtils.lerp(32, 7, Math.pow(t, 0.9))));
    const phase = w * 1.375;

    for (let b = 0; b < branches; b++) {
      const ang = (b / branches) * Math.PI * 2 + phase + (Math.random() - 0.5) * 0.16;
      const layers = t < 0.78 ? 3 : 2;
      for (let l = 0; l < layers; l++) {
        const radialFrac = THREE.MathUtils.lerp(0.24, 0.74, l / Math.max(layers - 1, 1));
        const rStart = outerR * radialFrac;
        const y = yBase + (Math.random() - 0.5) * 0.15 - l * 0.085 * (1 - t);

        dummy.position.set(Math.cos(ang) * rStart, y, Math.sin(ang) * rStart);
        const droop = THREE.MathUtils.lerp(-0.50, 0.56, Math.pow(t, 1.12)) + (Math.random() - 0.5) * 0.18;
        dummy.lookAt(
          Math.cos(ang) * (rStart + 1.4),
          y + droop,
          Math.sin(ang) * (rStart + 1.4)
        );
        dummy.rotateZ((Math.random() - 0.5) * 0.54);
        dummy.rotateX((Math.random() - 0.5) * 0.16);

        const len = THREE.MathUtils.lerp(1.44, 0.44, Math.pow(t, 0.92)) * (0.85 + Math.random() * 0.30);
        const wid = THREE.MathUtils.lerp(1.40, 0.46, Math.pow(t, 0.92)) * (0.85 + Math.random() * 0.30);
        dummy.scale.set(wid, wid * 0.9, len);
        dummy.updateMatrix();

        frondMatrices.push(dummy.matrix.clone());
        tmpCol.copy(tintDeep).lerp(tintMid, radialFrac).lerp(tintTip, Math.random() * 0.32 + t * 0.18);
        frondColors.push(tmpCol.clone());
      }
    }
  }

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const h = 8.32 + Math.random() * 0.28;
    dummy.position.set(Math.cos(a) * 0.08, h, Math.sin(a) * 0.08);
    dummy.lookAt(Math.cos(a) * 0.52, h + 0.74, Math.sin(a) * 0.52);
    dummy.scale.set(0.40, 0.40, 0.46);
    dummy.updateMatrix();
    frondMatrices.push(dummy.matrix.clone());
    frondColors.push(tintTip.clone());
  }

  const foliageMesh = new THREE.InstancedMesh(frondGeo, frondMat, frondMatrices.length);
  for (let i = 0; i < frondMatrices.length; i++) {
    foliageMesh.setMatrixAt(i, frondMatrices[i]);
    foliageMesh.setColorAt(i, frondColors[i]);
  }
  foliageMesh.instanceMatrix.needsUpdate = true;
  foliageMesh.instanceColor.needsUpdate = true;
  treeGroup.add(foliageMesh);

  // 4. 优雅悬链线鎏金珍珠花环（衬托在深绿冷杉上如金珠流苏！）
  const pearlGeo = new THREE.SphereGeometry(1, 10, 8);
  const pearlMat = createOrnamentMaterial(sharedUniforms, { metallic: 0.95, emissiveBoost: 0.18, gloss: 1.2 });
  const pearlMatrices = [];
  const pearlColors = [];
  const pearlGold = new THREE.Color(0xdca93e);
  const pearlChampagne = new THREE.Color(0xf4d88c);

  const swagTiers = [
    { y: 1.85, swags: 8, dip: 0.46 },
    { y: 3.25, swags: 7, dip: 0.40 },
    { y: 4.65, swags: 6, dip: 0.34 },
    { y: 6.05, swags: 5, dip: 0.28 },
    { y: 7.30, swags: 4, dip: 0.22 },
  ];

  swagTiers.forEach((tier, ti) => {
    const beadsPerSwag = 16;
    const totalBeads = tier.swags * beadsPerSwag;
    for (let i = 0; i < totalBeads; i++) {
      const frac = i / totalBeads;
      const localSwag = (i % beadsPerSwag) / beadsPerSwag;
      const catenary = Math.sin(localSwag * Math.PI);
      const y = tier.y - catenary * tier.dip;
      const ang = frac * Math.PI * 2 + ti * 0.45;
      const r = getTreeRadiusAtHeight(y) * (1.01 + catenary * 0.045);

      dummy.position.set(Math.sin(ang) * r, y, Math.cos(ang) * r);
      dummy.rotation.set(0, 0, 0);
      const beadSize = (i % 4 === 0 ? 0.046 : 0.030) * (1 - ti * 0.05);
      dummy.scale.setScalar(beadSize);
      dummy.updateMatrix();
      pearlMatrices.push(dummy.matrix.clone());
      pearlColors.push(i % 2 === 0 ? pearlGold : pearlChampagne);
    }
  });

  const pearlMesh = new THREE.InstancedMesh(pearlGeo, pearlMat, pearlMatrices.length);
  for (let i = 0; i < pearlMatrices.length; i++) {
    pearlMesh.setMatrixAt(i, pearlMatrices[i]);
    pearlMesh.setColorAt(i, pearlColors[i]);
  }
  pearlMesh.instanceMatrix.needsUpdate = true;
  pearlMesh.instanceColor.needsUpdate = true;
  treeGroup.add(pearlMesh);

  // 5. 高光泽吹制玻璃圣诞彩球 + 欧式泪滴挂坠（浓郁红、镜面金、香槟白、宝石蓝）
  const baubleGeo = new THREE.SphereGeometry(1, 22, 18);
  const baubleMat = createOrnamentMaterial(sharedUniforms, { metallic: 0.92, emissiveBoost: 0.28, gloss: 1.45 });
  const baubleColors = [
    new THREE.Color(0xe01228), // 饱和圣诞红琉璃
    new THREE.Color(0xf0be48), // 镜面鎏金
    new THREE.Color(0xf5e8cf), // 暖珍珠白
    new THREE.Color(0xe01228), // 经典红金比例
    new THREE.Color(0xe0806e), // 玫瑰铜金
    new THREE.Color(0x2052b0), // 皇家蓝宝石点缀
  ];

  const baubleCount = 128;
  const baubles = new THREE.InstancedMesh(baubleGeo, baubleMat, baubleCount);
  const capGeo = new THREE.CylinderGeometry(0.24, 0.30, 0.26, 8);
  const capMat = createOrnamentMaterial(sharedUniforms, { metallic: 1.0, emissiveBoost: 0.12, gloss: 1.0 });
  const caps = new THREE.InstancedMesh(capGeo, capMat, baubleCount);
  const goldCap = new THREE.Color(0xe8be58);

  const goldenAngle = 2.3999632;
  for (let i = 0; i < baubleCount; i++) {
    const t = Math.pow((i + 0.5) / baubleCount, 0.78);
    const y = THREE.MathUtils.lerp(1.26, 8.14, t);
    const ang = i * goldenAngle + (Math.random() - 0.5) * 0.18;
    const r = getTreeRadiusAtHeight(y) * (0.94 + Math.random() * 0.10);
    const size = THREE.MathUtils.lerp(0.16, 0.084, t) * (0.86 + Math.random() * 0.26);

    const bx = Math.sin(ang) * r;
    const bz = Math.cos(ang) * r;
    dummy.position.set(bx, y, bz);
    dummy.rotation.set(0, ang, 0);
    const isFinial = i % 5 === 0;
    dummy.scale.set(size * (isFinial ? 0.78 : 1.0), size * (isFinial ? 1.42 : 1.0), size * (isFinial ? 0.78 : 1.0));
    dummy.updateMatrix();
    baubles.setMatrixAt(i, dummy.matrix);
    baubles.setColorAt(i, baubleColors[i % baubleColors.length]);

    dummy.position.set(bx, y + size * (isFinial ? 1.38 : 0.98), bz);
    dummy.scale.setScalar(size);
    dummy.updateMatrix();
    caps.setMatrixAt(i, dummy.matrix);
    caps.setColorAt(i, goldCap);
  }
  baubles.instanceMatrix.needsUpdate = true;
  baubles.instanceColor.needsUpdate = true;
  caps.instanceMatrix.needsUpdate = true;
  caps.instanceColor.needsUpdate = true;
  treeGroup.add(baubles, caps);

  // 6. 浓郁圣诞红天鹅绒 & 香槟金立体蝴蝶结（真实丝绒织物光泽）
  const bowRedMat = createOrnamentMaterial(sharedUniforms, {
    metallic: 0.08,
    emissiveBoost: 0.22,
    gloss: 0.25,
    velvet: true,
    defaultColor: 0xb80e24,
  });
  const bowGoldMat = createOrnamentMaterial(sharedUniforms, {
    metallic: 0.18,
    emissiveBoost: 0.18,
    gloss: 0.38,
    velvet: true,
    defaultColor: 0xd9a844,
  });

  const bowCount = 24;
  for (let i = 0; i < bowCount; i++) {
    const t = (i + 0.35) / bowCount;
    const y = THREE.MathUtils.lerp(1.48, 7.68, t);
    const ang = i * goldenAngle * 1.618 + 0.4;
    const r = getTreeRadiusAtHeight(y) * 1.01;
    const bowGroup = createWesternBowGroup(i % 4 === 0 ? bowGoldMat : bowRedMat);
    bowGroup.position.set(Math.sin(ang) * r, y, Math.cos(ang) * r);
    bowGroup.lookAt(Math.sin(ang) * (r + 3.0), y - 0.16, Math.cos(ang) * (r + 3.0));
    bowGroup.scale.setScalar(THREE.MathUtils.lerp(1.18, 0.70, t));
    treeGroup.add(bowGroup);
  }

  // 6.5 自然雪松果点缀（38 颗带霜雪鳞片的真实松果错落藏于冷杉外枝）
  const pineconeGeo = createFrostedPineconeGeometry();
  const pineconeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
  });
  const pineconeCount = 38;
  const pinecones = new THREE.InstancedMesh(pineconeGeo, pineconeMat, pineconeCount);
  for (let i = 0; i < pineconeCount; i++) {
    const t = Math.pow((i + 0.4) / pineconeCount, 0.84);
    const y = THREE.MathUtils.lerp(1.38, 7.75, t);
    const ang = i * goldenAngle * 1.93 + 1.15;
    const r = getTreeRadiusAtHeight(y) * (0.91 + (i % 3) * 0.045);
    dummy.position.set(Math.sin(ang) * r, y, Math.cos(ang) * r);
    dummy.rotation.set(0.32 * Math.cos(ang), ang, -0.32 * Math.sin(ang));
    const sc = THREE.MathUtils.lerp(1.15, 0.68, t) * (0.88 + (i % 4) * 0.07);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    pinecones.setMatrixAt(i, dummy.matrix);
  }
  pinecones.instanceMatrix.needsUpdate = true;
  treeGroup.add(pinecones);

  // 7. 高级西式红绿圣诞灯串（隐入松枝的极细深绿灯线 + 420 颗高饱和宝石红/翠绿/暖黄 3D 灯泡 + 温柔同色晕）
  const cordPts = [];
  for (let i = 0; i <= 220; i++) {
    const p = i / 220;
    const y = THREE.MathUtils.lerp(0.98, 8.60, p);
    const ang = p * Math.PI * 2 * 5.5;
    const swag = Math.sin(p * Math.PI * 2 * 5.5 * 5.0) * 0.055 * (1 - p * 0.5);
    const r = getTreeRadiusAtHeight(y) * 0.99;
    cordPts.push(new THREE.Vector3(Math.sin(ang) * r, y + swag, Math.cos(ang) * r));
  }
  const cordCurve = new THREE.CatmullRomCurve3(cordPts);
  // 极细暗冷杉绿灯线隐入枝叶中，不再像黑铁丝横在树表面！
  const cordGeo = new THREE.TubeGeometry(cordCurve, 260, 0.006, 5, false);
  const cordMat = new THREE.MeshStandardMaterial({
    color: 0x071d12,
    roughness: 0.95,
  });
  const lightCord = new THREE.Mesh(cordGeo, cordMat);
  treeGroup.add(lightCord);

  const bulbGeo = new THREE.SphereGeometry(0.058, 12, 10);
  bulbGeo.scale(0.84, 1.38, 0.84);
  const bulbMat = createBulbMeshMaterial(sharedUniforms);

  const socketGeo = new THREE.CylinderGeometry(0.022, 0.028, 0.042, 8);
  const socketMat = new THREE.MeshStandardMaterial({ color: 0x0c2417, roughness: 0.8 });

  // 经典高饱和圣诞红绿灯配色（红/绿占 80%，点缀 20% 温暖烛光琥珀）
  const bulbPalette = [
    new THREE.Color(0xff1428), // 宝石圣诞红
    new THREE.Color(0x0ce052), // 翡翠圣诞绿
    new THREE.Color(0xff1428), // 宝石圣诞红
    new THREE.Color(0x0ce052), // 翡翠圣诞绿
    new THREE.Color(0xffa818), // 温暖烛光金点缀
  ];

  const spiralBulbCount = 270;
  const branchBulbCount = 150;
  const totalBulbCount = spiralBulbCount + branchBulbCount;

  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, totalBulbCount);
  const socketInst = new THREE.InstancedMesh(socketGeo, socketMat, totalBulbCount);

  const bulbPhases = new Float32Array(totalBulbCount);
  const haloPos = new Float32Array(totalBulbCount * 3);
  const haloSize = new Float32Array(totalBulbCount);
  const haloPhase = new Float32Array(totalBulbCount);
  const haloCol = new Float32Array(totalBulbCount * 3);

  for (let i = 0; i < totalBulbCount; i++) {
    let bx, by, bz, outAng;
    if (i < spiralBulbCount) {
      const p = i / (spiralBulbCount - 1);
      const pt = cordCurve.getPoint(p);
      outAng = Math.atan2(pt.x, pt.z);
      // 灯泡微突出于灯线外侧，像真正挂在松枝尖端的彩灯
      bx = pt.x * 1.035;
      by = pt.y;
      bz = pt.z * 1.035;
    } else {
      const j = i - spiralBulbCount;
      const t = Math.pow((j + 0.5) / branchBulbCount, 0.80);
      by = THREE.MathUtils.lerp(1.10, 8.40, t);
      outAng = j * goldenAngle * 1.37 + (Math.random() - 0.5) * 0.25;
      const r = getTreeRadiusAtHeight(by) * (0.86 + Math.random() * 0.18);
      bx = Math.sin(outAng) * r;
      bz = Math.cos(outAng) * r;
    }

    const col = bulbPalette[i % bulbPalette.length];
    const phase = Math.random();
    bulbPhases[i] = phase;

    dummy.position.set(bx, by - 0.028, bz);
    dummy.rotation.set(0.28 * Math.cos(outAng), outAng, -0.28 * Math.sin(outAng));
    const scale = i < spiralBulbCount ? 1.04 : 0.90;
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
    bulbInst.setColorAt(i, col);

    dummy.position.set(bx, by + 0.04, bz);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    socketInst.setMatrixAt(i, dummy.matrix);

    haloPos[i * 3] = bx;
    haloPos[i * 3 + 1] = by - 0.028;
    haloPos[i * 3 + 2] = bz;
    haloSize[i] = (i < spiralBulbCount ? 16.5 : 13.5) + Math.random() * 4.5;
    haloPhase[i] = phase;
    haloCol[i * 3] = col.r;
    haloCol[i * 3 + 1] = col.g;
    haloCol[i * 3 + 2] = col.b;
  }

  bulbGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(bulbPhases, 1));
  bulbInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceColor.needsUpdate = true;
  socketInst.instanceMatrix.needsUpdate = true;
  treeGroup.add(bulbInst, socketInst);

  const fairyGeo = new THREE.BufferGeometry();
  fairyGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  fairyGeo.setAttribute('aSize', new THREE.BufferAttribute(haloSize, 1));
  fairyGeo.setAttribute('aPhase', new THREE.BufferAttribute(haloPhase, 1));
  fairyGeo.setAttribute('aColor', new THREE.BufferAttribute(haloCol, 3));

  const fairyMat = createFairyLightsMaterial(sharedUniforms);
  const fairyLights = new THREE.Points(fairyGeo, fairyMat);
  treeGroup.add(fairyLights);

  // 8. 树顶精雕伯利恒八角鎏金星冠
  const topperGroup = new THREE.Group();
  topperGroup.position.set(0, 9.05, 0);

  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffd970,
    roughness: 0.14,
    metalness: 0.96,
    envMapIntensity: 1.5,
    emissive: 0xffa824,
    emissiveIntensity: 0.08,
  });

  const buildSlenderSpike = (len, rad) => {
    const spike = new THREE.ConeGeometry(rad, len, 4);
    spike.translate(0, len * 0.5, 0);
    return spike;
  };

  const starCore = new THREE.Group();
  const mainSpikes = [
    { dir: [0, 1, 0], len: 0.88, rad: 0.11 },
    { dir: [0, -1, 0], len: 0.68, rad: 0.10 },
    { dir: [1, 0, 0], len: 0.65, rad: 0.10 },
    { dir: [-1, 0, 0], len: 0.65, rad: 0.10 },
  ];
  mainSpikes.forEach(({ dir, len, rad }) => {
    const m = new THREE.Mesh(buildSlenderSpike(len, rad), starMat);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir));
    starCore.add(m);
  });

  const subSpikes = [
    { dir: [1, 1, 0], len: 0.42, rad: 0.07 },
    { dir: [-1, 1, 0], len: 0.42, rad: 0.07 },
    { dir: [1, -1, 0], len: 0.42, rad: 0.07 },
    { dir: [-1, -1, 0], len: 0.42, rad: 0.07 },
    { dir: [0, 0, 1], len: 0.25, rad: 0.085 },
    { dir: [0, 0, -1], len: 0.25, rad: 0.085 },
  ];
  subSpikes.forEach(({ dir, len, rad }) => {
    const m = new THREE.Mesh(buildSlenderSpike(len, rad), starMat);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
    starCore.add(m);
  });

  const filigreeRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.016, 10, 48), starMat);
  starCore.add(filigreeRing);

  const crystalCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.13, 0),
    new THREE.MeshBasicMaterial({ color: 0xffe8a4 })
  );
  starCore.add(crystalCore);
  topperGroup.add(starCore);

  // 纤细克制的星象微光环
  const magicTex = createMagicCircleTexture();
  const haloRingMat = new THREE.MeshBasicMaterial({
    map: magicTex,
    color: 0xffd274,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const haloRingA = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 1.95), haloRingMat);
  const haloRingB = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.42), haloRingMat);
  haloRingB.rotation.x = Math.PI * 0.35;
  topperGroup.add(haloRingA, haloRingB);

  const topperFlareMat = createAnimeFlareMaterial(0xffc95e);
  topperFlareMat.uniforms.uIntensity.value = 0.02;
  const topperFlare = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), topperFlareMat);
  topperGroup.add(topperFlare);

  const shockwaveMat = new THREE.MeshBasicMaterial({
    color: 0xffd982,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shockwaveRing = new THREE.Mesh(new THREE.RingGeometry(0.90, 0.97, 64), shockwaveMat);
  topperGroup.add(shockwaveRing);

  treeGroup.add(topperGroup);
  scene.add(treeGroup);

  return {
    treeGroup,
    foliageMesh,
    topperGroup,
    starCore,
    starMat,
    haloRingA,
    haloRingB,
    haloRingMat,
    topperFlare,
    topperFlareMat,
    shockwaveRing,
    shockwaveMat,
    fairyMat,
  };
}

/**
 * 构建漫天柔和飘雪与暖金星尘萤火
 */
export function buildSnowAndFireflies(scene, sharedUniforms) {
  const snowCount = 1500;
  const pos = new Float32Array(snowCount * 3);
  const sizes = new Float32Array(snowCount);
  const seeds = new Float32Array(snowCount);

  for (let i = 0; i < snowCount; i++) {
    const r = 1.4 + Math.sqrt(Math.random()) * 25;
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = Math.random() * 24;
    pos[i * 3 + 2] = Math.sin(a) * r;
    sizes[i] = 3.6 + Math.pow(Math.random(), 2.2) * 9.5;
    seeds[i] = Math.random();
  }

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  snowGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const snowMat = createSnowMaterial(sharedUniforms);
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  scene.add(snowPoints);

  // 树周缓缓升腾的细腻星尘萤火
  const moteCount = 95;
  const mPos = new Float32Array(moteCount * 3);
  const mSizes = new Float32Array(moteCount);
  const mSeeds = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const r = 1.6 + Math.random() * 5.2;
    const a = Math.random() * Math.PI * 2;
    mPos[i * 3] = Math.cos(a) * r;
    mPos[i * 3 + 1] = Math.random() * 10.8;
    mPos[i * 3 + 2] = Math.sin(a) * r;
    mSizes[i] = 6.5 + Math.random() * 9.5;
    mSeeds[i] = Math.random();
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  moteGeo.setAttribute('aSize', new THREE.BufferAttribute(mSizes, 1));
  moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(mSeeds, 1));

  const moteMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uGlobalWarmth: sharedUniforms.uGlobalWarmth,
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vSeed;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uTime * (0.24 + aSeed * 0.30), 11.4);
        float swirl = uTime * (0.18 + aSeed * 0.22) + aSeed * 6.283;
        p.x += sin(swirl) * 0.45;
        p.z += cos(swirl) * 0.45;
        vAlpha = smoothstep(0.0, 1.5, p.y) * smoothstep(11.4, 8.2, p.y);
        vSeed = aSeed;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * uPixelRatio * (16.0 / max(-mvPos.z, 2.0));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uGlobalWarmth;
      uniform float uTime;
      varying float vAlpha;
      varying float vSeed;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float core = exp(-d * d * 42.0);
        float star = (exp(-abs(uv.y) * 30.0) * exp(-abs(uv.x) * 5.5)
                   +  exp(-abs(uv.x) * 30.0) * exp(-abs(uv.y) * 5.5)) * 0.55;
        float pulse = 0.55 + 0.45 * sin(uTime * 2.8 + vSeed * 25.0);
        vec3 col = mix(vec3(0.95, 0.68, 0.24), vec3(0.42, 0.78, 1.0), step(0.82, vSeed));
        float a = clamp((core + star) * vAlpha * pulse * uGlobalWarmth * 0.78, 0.0, 0.88);
        gl_FragColor = vec4(col * 1.05, a);
      }
    `,
  });

  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  return { snowPoints, snowMat, motes, moteMat };
}
