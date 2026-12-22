import * as THREE from 'three';

/**
 * 公用 GLSL 渐进点亮算法（全场景线性色彩空间校准）：
 * 配合 Three.js ACESFilmicToneMapping + OutputPass(linearToSRGB)，
 * 所有着色器均严格输出线性光强，彻底杜绝发白发灰，呈现深邃电影级动漫冬夜质感。
 */
export const IGNITION_GLSL_CHUNK = /* glsl */ `
uniform float uProgress;      // 总体点亮进度: -0.08 ~ 1.25
uniform float uMode;          // 0.0=底部单点螺旋点亮, 1.0=单点球形蔓延, 2.0=树顶倾泻
uniform vec3 uOrigin;         // 点亮起点坐标
uniform float uTime;
uniform float uClimaxFlash;   // 树顶星冠点亮后的轻柔回波
uniform vec3 uRippleOrigin;   // 鼠标点击触发的局部星光涟漪中心
uniform float uRippleAge;

float getIgnitionThreshold(vec3 wp) {
  float hNorm = clamp((wp.y - 0.72) / 8.05, 0.0, 1.0);

  if (uMode < 0.5) {
    // 模式0：从前下方单点沿 5.5 圈螺旋逐颗点亮至树顶
    float angle = atan(wp.x, wp.z);
    if (angle < 0.0) angle += 6.2831853;
    float turns = 5.5;
    float continuousTurn = hNorm * turns;
    float targetTurn = floor(continuousTurn) + angle / 6.2831853;
    float diff = targetTurn - continuousTurn;
    if (diff > 0.5) targetTurn -= 1.0;
    if (diff < -0.5) targetTurn += 1.0;
    float spiralT = clamp(targetTurn / turns, 0.0, 1.0);
    float distOrigin = length(wp - uOrigin);
    float startBias = smoothstep(0.0, 1.25, distOrigin);
    return clamp(mix(0.0, spiralT, startBias) * 0.96 + hNorm * 0.04, 0.0, 1.0);
  } else if (uMode < 1.5) {
    // 模式1：从树身前左单点向外球形蔓延点亮
    float d = length(wp - uOrigin);
    return clamp(d / 8.35, 0.0, 1.0);
  } else {
    // 模式2：从树顶星冠逐层向下点亮
    float dTop = (8.90 - wp.y) / 8.20;
    float radial = length(wp.xz) * 0.045;
    return clamp(dTop + radial, 0.0, 1.0);
  }
}

vec2 evalIgnition(vec3 wp) {
  float thr = getIgnitionThreshold(wp);
  float delta = uProgress - thr;
  float lit = smoothstep(-0.020, 0.034, delta);
  float waveEdge = exp(-pow((delta - 0.008) / 0.030, 2.0)) * smoothstep(-0.05, 0.02, uProgress);

  if (uRippleAge > 0.0 && uRippleAge < 2.0) {
    float rDist = length(wp - uRippleOrigin);
    float rRadius = uRippleAge * 4.2;
    float rBand = exp(-pow((rDist - rRadius) / 0.42, 2.0)) * (1.0 - uRippleAge / 2.0);
    waveEdge += rBand * 0.72;
  }

  if (uClimaxFlash > 0.001) {
    float topWave = exp(-pow(((8.85 - wp.y) / 8.3 - (1.0 - uClimaxFlash)) / 0.15, 2.0));
    waveEdge += topWave * uClimaxFlash * 0.48;
  }

  return vec2(lit, clamp(waveEdge, 0.0, 1.0));
}
`;

/**
 * 深邃新海诚冬夜星空穹顶（严格线性暗蓝渐变 + 极细极光薄纱 + 柔和地平线远城暖雾）
 */
export function createSkyDomeMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uGlobalWarmth: sharedUniforms.uGlobalWarmth,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlobalWarmth;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.02 + vec2(17.1, 31.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, -0.2, 1.0);
        float az = atan(dir.z, dir.x);

        // 4K 线性深靛夜空 + 柔和银河星尘底色
        vec3 zenith = vec3(0.0020, 0.0045, 0.018);
        vec3 midSky = vec3(0.0085, 0.017, 0.052);
        vec3 horizon = mix(vec3(0.026, 0.038, 0.086), vec3(0.090, 0.055, 0.068), uGlobalWarmth);

        vec3 col = mix(horizon, midSky, smoothstep(-0.02, 0.36, h));
        col = mix(col, zenith, smoothstep(0.28, 0.85, h));

        // 倾斜银河星尘带与随机明暗呼吸的多彩浪漫星云（玫瑰紫、星海青、蜜桃金、极光翠）
        if (h > 0.03) {
          vec2 skyUv = dir.xz / (h + 0.42);
          float bandMask = smoothstep(0.04, 0.24, h) * (1.0 - smoothstep(0.72, 0.98, h));

          // 银河主轴斜带
          float mwCoord = dir.x * 0.68 + dir.z * 0.52 - dir.y * 0.50;
          float milkyWay = exp(-mwCoord * mwCoord * 5.5) * smoothstep(0.06, 0.28, h);
          float mwDetail = fbm(skyUv * 2.4 + vec2(uTime * 0.008, -uTime * 0.006));
          col += vec3(0.028, 0.042, 0.088) * milkyWay * (0.45 + 0.95 * mwDetail);

          // 星云 1：玫瑰紫霞星云（缓慢随机明暗呼吸）
          float neb1Pulse = 0.42 + 0.58 * sin(uTime * 0.17 + 0.7);
          float neb1 = smoothstep(0.42, 0.86, fbm(skyUv * 1.45 + vec2(2.3 + uTime * 0.012, -1.4)));
          float neb1Mask = smoothstep(-0.3, 0.7, sin(az * 1.2 + 0.4)) * bandMask;
          col += vec3(0.18, 0.036, 0.16) * neb1 * neb1Mask * neb1Pulse * 0.78;

          // 星云 2：宝石蓝青星云
          float neb2Pulse = 0.45 + 0.55 * sin(uTime * 0.13 + 2.6);
          float neb2 = smoothstep(0.44, 0.88, fbm(skyUv * 1.75 + vec2(-3.1, 2.2 - uTime * 0.010)));
          float neb2Mask = smoothstep(-0.2, 0.8, cos(az * 1.4 - 1.1)) * bandMask;
          col += vec3(0.024, 0.13, 0.24) * neb2 * neb2Mask * neb2Pulse * 0.82;

          // 星云 3：暖桃金浪漫星云
          float neb3Pulse = 0.35 + 0.65 * sin(uTime * 0.19 + 4.3);
          float neb3 = smoothstep(0.48, 0.89, fbm(skyUv * 2.1 + vec2(5.4 - uTime * 0.009, 4.1)));
          float neb3Mask = smoothstep(0.0, 0.85, sin(az * 2.0 + 2.1)) * bandMask;
          col += vec3(0.20, 0.085, 0.072) * neb3 * neb3Mask * neb3Pulse * 0.56;

          // 轻盈极光丝带
          float n1 = noise(skyUv * 1.9 + vec2(uTime * 0.024, -uTime * 0.014));
          float n2 = noise(skyUv * 3.8 - vec2(uTime * 0.018, uTime * 0.016));
          float ribbon = smoothstep(0.54, 0.90, n1 * 0.65 + n2 * 0.35);
          float aurMask = smoothstep(0.08, 0.28, h) * (1.0 - smoothstep(0.48, 0.80, h));
          vec3 auroraCol = mix(vec3(0.016, 0.088, 0.115), vec3(0.064, 0.028, 0.115), n2);
          col += auroraCol * ribbon * aurMask * 0.62;
        }

        // 右上方清冷月晕
        vec3 moonDir = normalize(vec3(0.46, 0.44, -0.77));
        float moonDot = max(dot(dir, moonDir), 0.0);
        col += vec3(0.06, 0.12, 0.28) * pow(moonDot, 16.0) * 0.35;
        col += vec3(0.55, 0.68, 0.95) * pow(moonDot, 220.0) * 0.45;

        // 地平线柔和温馨暖橙薄雾（呼应圣诞小屋与广场暖灯）
        float horizonMist = exp(-abs(h - 0.012) * 11.5);
        col += mix(vec3(0.024, 0.036, 0.072), vec3(0.115, 0.064, 0.038), uGlobalWarmth * 0.72) * horizonMist * 0.88;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 写实高质感北欧冷杉松针着色器：
 * - uDetailMap 微观针叶法线扰动（旋转视角时每根松针呈现真实明暗起伏）
 * - 真实针叶蜡质表皮高光 + 树冠内部彩灯次表面透射光 (SSS) + 霜雪冰晶微闪
 */
export function createPineFrondMaterial(sharedUniforms, frondTexture, detailTexture) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: frondTexture },
      uDetailMap: { value: detailTexture || frondTexture },
      uProgress: sharedUniforms.uProgress,
      uMode: sharedUniforms.uMode,
      uOrigin: sharedUniforms.uOrigin,
      uTime: sharedUniforms.uTime,
      uClimaxFlash: sharedUniforms.uClimaxFlash,
      uRippleOrigin: sharedUniforms.uRippleOrigin,
      uRippleAge: sharedUniforms.uRippleAge,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vTint;
      varying float vRadialAO;
      varying float vHeightNorm;

      uniform float uTime;

      void main() {
        vUv = uv;

        #ifdef USE_INSTANCING
          vec4 localPos = instanceMatrix * vec4(position, 1.0);
          vec3 localNormal = normalize(mat3(instanceMatrix) * normal);
        #else
          vec4 localPos = vec4(position, 1.0);
          vec3 localNormal = normalize(normal);
        #endif

        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #else
          vTint = vec3(1.0);
        #endif

        vec4 wp = modelMatrix * localPos;
        // 柔和冬夜微风轻拂松枝梢端
        float tipMove = uv.y * 0.014 * smoothstep(1.0, 8.2, wp.y);
        wp.x += sin(uTime * 1.15 + wp.y * 1.4 + wp.z * 1.1) * tipMove;
        wp.z += cos(uTime * 0.95 + wp.y * 1.2 + wp.x * 1.1) * tipMove;

        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
        vHeightNorm = clamp((wp.y - 0.9) / 7.8, 0.0, 1.0);
        // 枝条根部深陷阴影、梢端通透受光，强化松枝层叠体积感
        vRadialAO = mix(0.24, 1.0, smoothstep(0.04, 0.86, uv.y));

        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${IGNITION_GLSL_CHUNK}
      uniform sampler2D uMap;
      uniform sampler2D uDetailMap;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vTint;
      varying float vRadialAO;
      varying float vHeightNorm;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.53);
        return fract(p.x * p.y);
      }

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.36) discard;

        vec3 det = texture2D(uDetailMap, vUv).rgb;
        vec2 nOff = (det.rg - 0.5) * 0.65;
        float waxAndFrost = det.b;

        vec3 baseN = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
        vec3 upRef = abs(baseN.y) < 0.96 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 T = normalize(cross(upRef, baseN));
        vec3 B = cross(baseN, T);
        // 微观针叶法线扰动：每簇针叶都具有立体光影起伏
        vec3 N = normalize(baseN + T * nOff.x + B * nOff.y);

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 moonDir = normalize(vec3(0.46, 0.78, 0.44));
        vec3 fillDir = normalize(vec3(-0.55, 0.36, 0.72));
        vec3 Hmoon = normalize(moonDir + V);
        vec3 Hfill = normalize(fillDir + V);

        vec2 ign = evalIgnition(vWorldPos);
        float lit = ign.x;
        float waveEdge = ign.y;

        // 精细区分松针本体与枝梢霜雪
        float frostMask = clamp(
          smoothstep(0.22, 0.52, tex.b) * smoothstep(0.18, 0.46, tex.r) + smoothstep(0.84, 0.97, waxAndFrost) * 0.55,
          0.0,
          1.0
        );

        // 物理环绕漫反射（真实针叶林冠柔和散射光，告别生硬色块阶梯）
        float ndlMoon = clamp((dot(N, moonDir) + 0.32) / 1.32, 0.0, 1.0);
        float ndlFill = clamp((dot(N, fillDir) + 0.25) / 1.25, 0.0, 1.0);
        float hemiUp = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
        float ao = vRadialAO * (0.42 + 0.58 * smoothstep(-0.35, 0.85, baseN.y));

        vec3 baseTex = tex.rgb * vTint;

        // 松针蜡质表皮高光（真实冷杉针叶特有的柔和蜡面反光）
        float waxyMask = (1.0 - frostMask) * smoothstep(0.18, 0.72, waxAndFrost);
        float specMoon = pow(max(dot(N, Hmoon), 0.0), 42.0) * (0.28 + 0.45 * waxyMask);
        float specWarm = pow(max(dot(N, Hfill), 0.0), 26.0) * (0.20 + 0.35 * waxyMask);

        // 霜雪上的细碎冰晶闪烁（随镜头转动轻轻闪耀）
        float crystalCell = hash21(floor(vUv * 120.0 + floor(vWorldPos.xz * 7.0)));
        float sparkle = pow(max(dot(N, Hmoon), 0.0), 28.0) * smoothstep(0.86, 0.99, crystalCell) * frostMask;

        // 1) 未点亮状态：清冷月光下的真实深邃北欧云杉
        vec3 coldLight = mix(vec3(0.05, 0.09, 0.18), vec3(0.30, 0.48, 0.78), ndlMoon * 0.75 + hemiUp * 0.25);
        vec3 coldCol = baseTex * coldLight * ao;
        coldCol += vec3(0.14, 0.24, 0.42) * specMoon * ao;
        coldCol = mix(coldCol, vec3(0.22, 0.34, 0.58) * (0.55 + 0.45 * ndlMoon) * ao, frostMask * 0.68);
        coldCol += vec3(0.55, 0.76, 1.0) * sparkle * 0.55;

        // 2) 点亮状态：浓郁丝绒森林冷杉 + 暖金/红绿彩灯次表面透光 (SSS)
        vec3 warmLight = mix(vec3(0.14, 0.24, 0.16), vec3(0.76, 0.94, 0.70), ndlMoon * 0.58 + ndlFill * 0.42);
        vec3 warmCol = baseTex * warmLight * ao;

        // 树身内部彩灯透射：暖金烛光 + 邻近红绿彩灯柔和反光（让松针看起来真正被灯串照透！）
        vec3 toCenter = normalize(vec3(-vWorldPos.x, 0.25, -vWorldPos.z) + vec3(0.0001));
        float backTrans = pow(clamp(dot(V, toCenter), 0.0, 1.0), 1.8) * 0.55 + 0.45;
        float rgPhase = sin(vWorldPos.y * 4.6 + atan(vWorldPos.x, vWorldPos.z) * 3.5) * 0.5 + 0.5;
        vec3 bulbBounce = mix(vec3(0.11, 0.012, 0.014), vec3(0.010, 0.082, 0.022), rgPhase);
        float innerDepth = smoothstep(0.92, 0.10, vUv.y);
        vec3 sssGlow = (vec3(0.075, 0.042, 0.012) + bulbBounce) * (0.38 + 0.62 * innerDepth) * backTrans;
        warmCol += sssGlow * (0.45 + 0.55 * (1.0 - frostMask));

        // 针叶蜡质高光（冷月高光 + 暖灯高光）
        warmCol += (vec3(0.22, 0.32, 0.46) * specMoon + vec3(0.32, 0.24, 0.12) * specWarm) * ao;

        // 枝梢落雪反射温柔奶金暖光 + 微细冰晶闪光
        vec3 warmSnow = mix(vec3(0.34, 0.36, 0.42), vec3(0.74, 0.68, 0.60), ndlMoon * 0.5 + ndlFill * 0.5);
        warmCol = mix(warmCol, warmSnow * (0.62 + 0.38 * ao), frostMask * 0.68);
        warmCol += vec3(1.0, 0.92, 0.76) * sparkle * 0.85;

        vec3 col = mix(coldCol, warmCol, lit);

        // 克制的边缘轮廓散射光
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
        col += mix(vec3(0.035, 0.085, 0.20), vec3(0.16, 0.12, 0.05), lit) * fresnel * ao;

        // 点亮前沿极柔和的暖金掠影
        col += vec3(0.24, 0.14, 0.04) * waveEdge * 0.34;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 树冠深层阴影内芯着色器（提供浓郁墨绿阴影底座，强化分层立体感）
 */
export function createInnerCanopyMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: sharedUniforms.uProgress,
      uMode: sharedUniforms.uMode,
      uOrigin: sharedUniforms.uOrigin,
      uTime: sharedUniforms.uTime,
      uClimaxFlash: sharedUniforms.uClimaxFlash,
      uRippleOrigin: sharedUniforms.uRippleOrigin,
      uRippleAge: sharedUniforms.uRippleAge,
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
      ${IGNITION_GLSL_CHUNK}
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec2 ign = evalIgnition(vWorldPos);
        float lit = ign.x;
        float waveEdge = ign.y;

        float up = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 cold = mix(vec3(0.001, 0.005, 0.012), vec3(0.005, 0.016, 0.028), up);
        vec3 warm = mix(vec3(0.004, 0.018, 0.009), vec3(0.018, 0.046, 0.020), up);
        warm += vec3(0.024, 0.010, 0.002) * (0.4 + 0.4 * (1.0 - up));

        vec3 col = mix(cold, warm, lit);
        col += vec3(0.14, 0.09, 0.03) * waveEdge * 0.25;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 写实高定挂件着色器（支持吹制琉璃玻璃球 / 鎏金拉丝金属 / 奢华丝绒蝴蝶结三种真实物理质感）：
 * - 吹制玻璃与金属：清漆镜面层 (Clearcoat) + 程序化冬夜星空/雪地/圣诞彩灯焦外球面反射 + Schlick 菲涅耳
 * - 天鹅绒模式 (velvet: true)：真实绒面暗核 + 柔和边缘绒毛反光 (Sheen)，告别塑料反光感
 */
export function createOrnamentMaterial(sharedUniforms, options = {}) {
  const {
    metallic = 0.9,
    emissiveBoost = 0.15,
    gloss = 1.0,
    velvet = false,
    defaultColor = 0xf5c75c,
  } = options;
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: sharedUniforms.uProgress,
      uMode: sharedUniforms.uMode,
      uOrigin: sharedUniforms.uOrigin,
      uTime: sharedUniforms.uTime,
      uClimaxFlash: sharedUniforms.uClimaxFlash,
      uRippleOrigin: sharedUniforms.uRippleOrigin,
      uRippleAge: sharedUniforms.uRippleAge,
      uMetallic: { value: metallic },
      uEmissiveBoost: { value: emissiveBoost },
      uGloss: { value: gloss },
      uVelvet: { value: velvet ? 1.0 : 0.0 },
      uDefaultColor: { value: new THREE.Color(defaultColor) },
    },
    vertexShader: /* glsl */ `
      uniform vec3 uDefaultColor;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vColor;

      void main() {
        #ifdef USE_INSTANCING
          vec4 localPos = instanceMatrix * vec4(position, 1.0);
          vec3 localNormal = normalize(mat3(instanceMatrix) * normal);
        #else
          vec4 localPos = vec4(position, 1.0);
          vec3 localNormal = normalize(normal);
        #endif

        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = uDefaultColor;
        #endif

        vec4 wp = modelMatrix * localPos;
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${IGNITION_GLSL_CHUNK}
      uniform float uMetallic;
      uniform float uEmissiveBoost;
      uniform float uGloss;
      uniform float uVelvet;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vColor;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);
        vec3 L1 = normalize(vec3(0.50, 0.84, 0.58));
        vec3 L2 = normalize(vec3(-0.62, 0.34, 0.58));
        vec3 L3 = normalize(vec3(0.15, -0.45, 0.88));
        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);

        vec2 ign = evalIgnition(vWorldPos);
        float lit = ign.x;
        float waveEdge = ign.y;

        float ndv = max(dot(N, V), 0.0);
        float ndl1 = max(dot(N, L1), 0.0);
        float ndl2 = max(dot(N, L2), 0.0);
        float ndl3 = max(dot(N, L3), 0.0);
        // Schlick 菲涅耳
        float fresnel = pow(1.0 - ndv, 4.0);
        float sheenRim = pow(1.0 - ndv, 2.0);

        if (uVelvet > 0.5) {
          // 真实丝绒织物：中心深邃吸光、边缘呈现柔和绒毛漫射高光与织物微颗粒
          float weave = 0.94 + 0.06 * sin(vWorldPos.x * 160.0 + vWorldPos.y * 120.0) * cos(vWorldPos.z * 160.0);
          vec3 velvetCore = vColor * (0.12 + 0.44 * ndl1 + 0.22 * ndl2 + 0.08 * ndl3) * weave;
          vec3 velvetSheen = mix(vColor * 1.45 + vec3(0.14, 0.05, 0.05), vec3(1.0, 0.85, 0.62), 0.22) * sheenRim * (0.48 + 0.35 * ndl1);
          vec3 coldVelvet = vColor * (0.05 + 0.14 * ndl1) + vec3(0.12, 0.20, 0.38) * sheenRim * 0.25;
          vec3 warmVelvet = velvetCore + velvetSheen + vColor * uEmissiveBoost * 0.16;
          vec3 col = mix(coldVelvet, warmVelvet, lit);
          col += vec3(0.50, 0.30, 0.10) * waveEdge * 0.30;
          gl_FragColor = vec4(col, 1.0);
          return;
        }

        // 真实冬夜球面环境反射：顶部深靛星空 + 地平线暖金小镇 + 底部雪地反光 + 环绕彩灯虚化光斑
        float horizonBand = exp(-abs(R.y) * 5.2);
        float skyUp = smoothstep(-0.08, 0.72, R.y);
        float snowBounce = smoothstep(0.05, -0.75, R.y);

        vec3 envCold = mix(vec3(0.015, 0.028, 0.055), vec3(0.09, 0.18, 0.38), skyUp)
                     + vec3(0.08, 0.14, 0.28) * snowBounce;

        // 圣诞彩灯球面焦外反射光斑（金、红、翡翠绿）
        float b1 = pow(max(sin(R.x * 11.0 + R.y * 6.0) * cos(R.z * 11.0 - R.y * 5.0), 0.0), 8.0);
        float b2 = pow(max(cos(R.x * 8.5 - R.z * 9.5) * sin(R.y * 10.0 + 1.2), 0.0), 9.0);
        vec3 bokehLights = vec3(0.95, 0.68, 0.24) * b1 * 0.72
                         + mix(vec3(0.85, 0.12, 0.16), vec3(0.12, 0.78, 0.32), smoothstep(-0.3, 0.3, R.x)) * b2 * 0.52;

        vec3 envWarm = mix(vec3(0.04, 0.03, 0.02), vec3(0.14, 0.22, 0.38), skyUp)
                     + vec3(0.32, 0.20, 0.09) * horizonBand
                     + vec3(0.14, 0.12, 0.10) * snowBounce
                     + bokehLights;

        // 双层物理高光：锐利玻璃清漆镜面 (Clearcoat) + 金属内部缎面高光
        float clearcoat = pow(max(dot(N, H1), 0.0), 180.0) * 1.65 * uGloss;
        float clearcoat2 = pow(max(dot(N, H2), 0.0), 96.0) * 0.65 * uGloss;
        float satinSpec = pow(max(dot(N, H1), 0.0), 28.0) * 0.58 * uGloss;

        // 未点亮状态：清冷月夜下的高级吹制琉璃质感
        vec3 coldRefl = mix(envCold, envCold * (vColor * 1.8 + 0.25), uMetallic);
        vec3 coldBase = vColor * (0.04 + 0.14 * ndl1) * (1.0 - uMetallic * 0.45)
                      + coldRefl * (0.35 + 0.55 * fresnel)
                      + vec3(0.55, 0.74, 1.0) * (clearcoat * 0.45 + fresnel * 0.25);

        // 点亮状态：高饱和镜面吹制玻璃 + 鎏金金属反射
        vec3 diffuse = vColor * (0.10 + 0.44 * ndl1 + 0.22 * ndl2 + 0.10 * ndl3) * (1.0 - uMetallic * 0.52);
        vec3 metalTint = mix(vec3(1.0), vColor * 1.9 + vec3(0.12), uMetallic * 0.78);
        vec3 warmBase = diffuse
                      + envWarm * metalTint * (0.42 * uMetallic + 0.18 + 0.52 * fresnel)
                      + vColor * uEmissiveBoost * 0.18;
        warmBase += metalTint * satinSpec * (0.55 * uMetallic + 0.15);
        warmBase += vec3(1.18, 1.10, 0.96) * (clearcoat + clearcoat2) * (0.55 + 0.45 * fresnel);

        vec3 col = mix(coldBase, warmBase, lit);
        col += vec3(0.65, 0.42, 0.14) * waveEdge * 0.35;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 写实复古玻璃圣诞灯泡着色器（钨丝暖白内芯 + 晶莹饱和彩色玻璃罩 + 曲面玻璃反光）
 */
export function createBulbMeshMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: sharedUniforms.uProgress,
      uMode: sharedUniforms.uMode,
      uOrigin: sharedUniforms.uOrigin,
      uTime: sharedUniforms.uTime,
      uClimaxFlash: sharedUniforms.uClimaxFlash,
      uRippleOrigin: sharedUniforms.uRippleOrigin,
      uRippleAge: sharedUniforms.uRippleAge,
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vColor;
      varying float vPhase;

      void main() {
        vPhase = aPhase;
        #ifdef USE_INSTANCING
          vec4 localPos = instanceMatrix * vec4(position, 1.0);
          vec3 localNormal = normalize(mat3(instanceMatrix) * normal);
        #else
          vec4 localPos = vec4(position, 1.0);
          vec3 localNormal = normalize(normal);
        #endif

        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0, 0.05, 0.05);
        #endif

        vec4 wp = modelMatrix * localPos;
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * localNormal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${IGNITION_GLSL_CHUNK}
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vColor;
      varying float vPhase;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(vec3(0.45, 0.82, 0.55));
        vec3 H = normalize(L + V);

        vec2 ign = evalIgnition(vWorldPos);
        float lit = ign.x;
        float waveEdge = ign.y;

        float ndl = max(dot(N, L), 0.0);
        float glassSpec = pow(max(dot(N, H), 0.0), 96.0);
        float ndv = max(dot(N, V), 0.0);

        // 未点亮状态：深邃透明复古彩玻小灯泡 + 清晰玻璃高光点
        vec3 unlitCol = vColor * (0.025 + 0.055 * ndl) + vec3(0.32, 0.45, 0.68) * glassSpec * 0.85;

        // 点亮状态：真实复古玻璃灯罩（中心炽热钨丝暖芯 -> 外壁高饱和红/绿/琥珀透光玻璃）
        float filamentCore = pow(ndv, 3.2);
        float glassBody = pow(ndv, 1.15);
        float twinkle = 0.86 + 0.14 * sin(uTime * 2.8 + vPhase * 22.0);
        vec3 rimGlass = vColor * 1.05;
        vec3 midGlass = pow(max(vColor, vec3(0.001)), vec3(0.80)) * 1.68;
        vec3 filament = mix(midGlass, vec3(1.45, 1.28, 0.96), 0.42);
        vec3 litCol = mix(rimGlass, midGlass, glassBody);
        litCol = mix(litCol, filament, filamentCore * 0.68);
        litCol = litCol * twinkle * (1.0 + waveEdge * 0.40) + vec3(0.85, 0.90, 1.0) * glassSpec * 0.55;

        vec3 col = mix(unlitCol, litCol, lit);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 圣诞红绿彩灯柔和彩色光晕着色器（纯正红/绿/暖金柔晕，温柔梦幻、绝不刺眼）
 */
export function createFairyLightsMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uProgress: sharedUniforms.uProgress,
      uMode: sharedUniforms.uMode,
      uOrigin: sharedUniforms.uOrigin,
      uTime: sharedUniforms.uTime,
      uClimaxFlash: sharedUniforms.uClimaxFlash,
      uRippleOrigin: sharedUniforms.uRippleOrigin,
      uRippleAge: sharedUniforms.uRippleAge,
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */ `
      ${IGNITION_GLSL_CHUNK}
      attribute float aSize;
      attribute float aPhase;
      attribute vec3 aColor;

      uniform float uPixelRatio;

      varying vec3 vColor;
      varying float vLit;
      varying float vWave;
      varying float vTwinkle;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec2 ign = evalIgnition(wp.xyz);
        vLit = ign.x;
        vWave = ign.y;
        vColor = aColor;

        float twinkle = 0.80 + 0.20 * sin(uTime * 2.9 + aPhase * 22.0);
        float gentleGlint = pow(max(sin(uTime * 1.7 + aPhase * 27.0), 0.0), 14.0);
        vTwinkle = twinkle + gentleGlint * 0.40;

        float sizeScale = vLit * (0.95 + gentleGlint * 0.22) + vWave * 0.48;

        vec4 mvPosition = viewMatrix * wp;
        gl_PointSize = aSize * sizeScale * uPixelRatio * (19.0 / max(-mvPosition.z, 1.8));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vLit;
      varying float vWave;
      varying float vTwinkle;

      void main() {
        float alpha = clamp(vLit * 0.82 + vWave * 0.55, 0.0, 0.92);
        if (alpha < 0.01) discard;

        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        // 线性空间下柔和的同色红/绿/金小光晕 + 细腻动漫小十字星芒
        float core = exp(-d * d * 56.0) * 0.65;
        float halo = exp(-d * 6.4) * 0.34;
        float starH = exp(-abs(uv.y) * 44.0) * exp(-abs(uv.x) * 6.2);
        float starV = exp(-abs(uv.x) * 44.0) * exp(-abs(uv.y) * 6.2);
        float star = (starH + starV) * (0.28 + vWave * 0.38);

        vec3 col = vColor * (core * 1.35 + halo + star * 0.9) * vTwinkle * (0.95 + vWave * 0.45);
        gl_FragColor = vec4(col, alpha * clamp(core + halo + star, 0.0, 1.0));
      }
    `,
  });
}

/**
 * 柔和动漫星芒着色器（用于星冠暖金光晕与街灯暖晕，严格线性校准）
 */
export function createAnimeFlareMaterial(colorHex = 0xffc858) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: 0.6 },
      uTime: { value: 0.0 },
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
      uniform float uIntensity;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vec2 uv = vUv - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        float angle = uTime * 0.22;
        mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
        vec2 ruv = rot * uv;

        float core = exp(-d * d * 48.0) * 0.95;
        float halo = exp(-d * 6.8) * 0.32;

        float cross1 = (exp(-abs(uv.y) * 48.0) * exp(-abs(uv.x) * 4.2)
                     +  exp(-abs(uv.x) * 48.0) * exp(-abs(uv.y) * 4.2)) * 0.68;
        float cross2 = (exp(-abs(ruv.y) * 62.0) * exp(-abs(ruv.x) * 8.5)
                     +  exp(-abs(ruv.x) * 62.0) * exp(-abs(ruv.y) * 8.5)) * 0.28;

        float lum = (core + halo + cross1 + cross2) * uIntensity;
        vec3 col = mix(uColor, vec3(1.0, 0.95, 0.80), clamp(core * 0.45, 0.0, 1.0)) * lum;
        gl_FragColor = vec4(col, clamp(lum, 0.0, 0.95));
      }
    `,
  });
}

/**
 * 飘雪着色器（深邃夜空下的柔白景深雪花）
 */
export function createSnowMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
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
      varying float vWarmMix;

      void main() {
        vec3 pos = position;
        float speed = 0.48 + aSeed * 0.65;
        pos.y = mod(pos.y - uTime * speed + 24.0, 24.0) - 0.5;
        pos.x += sin(uTime * (0.45 + aSeed * 0.32) + aSeed * 18.0) * 0.55;
        pos.z += cos(uTime * (0.40 + aSeed * 0.28) + aSeed * 13.0) * 0.55;

        float distTree = length(pos.xz);
        vWarmMix = smoothstep(8.5, 1.8, distTree) * smoothstep(10.5, 0.4, pos.y);
        vAlpha = smoothstep(-0.2, 1.6, pos.y) * smoothstep(23.2, 19.5, pos.y) * (0.35 + 0.42 * aSeed);

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = aSize * uPixelRatio * (16.5 / max(-mvPos.z, 2.0));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uGlobalWarmth;
      varying float vAlpha;
      varying float vWarmMix;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        float soft = smoothstep(0.5, 0.10, d);
        float core = exp(-d * d * 30.0);
        vec3 coldSnow = vec3(0.45, 0.62, 0.92);
        vec3 warmSnow = vec3(0.92, 0.74, 0.48);
        vec3 col = mix(coldSnow, warmSnow, vWarmMix * uGlobalWarmth * 0.6);

        gl_FragColor = vec4(col * (0.48 + core * 0.55), (soft * 0.58 + core * 0.32) * vAlpha);
      }
    `,
  });
}

/**
 * 细腻星尘微粒着色器
 */
export function createTrailParticlesMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aLife;
      attribute float aSize;
      attribute vec3 aColor;
      uniform float uPixelRatio;

      varying float vLife;
      varying vec3 vColor;

      void main() {
        vLife = aLife;
        vColor = aColor;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * vLife * uPixelRatio * (17.0 / max(-mvPos.z, 1.4));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vLife;
      varying vec3 vColor;

      void main() {
        if (vLife <= 0.01) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        float core = exp(-d * d * 40.0);
        float star = (exp(-abs(uv.y) * 34.0) * exp(-abs(uv.x) * 6.0)
                   +  exp(-abs(uv.x) * 34.0) * exp(-abs(uv.y) * 6.0)) * 0.45;

        vec3 col = vColor * (0.95 + core * 0.8 + star * 0.7);
        gl_FragColor = vec4(col, clamp((core + star * 0.65) * vLife * 0.88, 0.0, 0.92));
      }
    `,
  });
}
