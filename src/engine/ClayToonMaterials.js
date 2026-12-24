import * as THREE from 'three';
import { DISTANT_FACADE_COLOR, DISTANT_FOG, DISTANT_ROOMS } from './DistantFacade.js';
import { createCreaseEdges } from './CreaseEdges.js';
import { createUrbanPBRTextureSet } from './UrbanPBRTextures.js';
import { assetUrl } from './AssetUrl.js';

/**
 * 建筑师级白膜（素模） + 纯正日式「fwidth 锐利 2–3 阶赛璐璐三渲二」双模式统一材质系统
 * - 完整实现三渲二赛璐璐核心着色工艺：
 *   * `fwidth` 抗锯齿锐利 2–3 阶明暗交界线（物体暗面与地面投影无缝统一为明澈动漫蓝紫影 vec3(0.75, 0.82, 1.06)）
 *   * 暖金亮部 vec3(1.08, 1.03, 0.94) + 金属/沥青硬切动漫高光 + 受光轮廓亮边
 *   * `'toon'` 模式下交由屏幕空间 `AnimeOutlinePass` 统一绘制抗锯齿墨线，隐藏旧几何折痕线杜绝双层重影
 *   * `'clay'` 模式 100% 保持博物馆级建筑师纯白素模与锐利工程折痕线（0.48 / 0.30）
 *   * 完整保留百里柳江蓝调夜晚万家灯火（`#ffcf70` / `#ffaa3b` 调优暖金强度）
 * - 同时导出 4 大标准动漫精模材质工厂（支持模块级调用与实例方法调用，自动联动昼夜与白膜双态）：
 *   `createAnimeToonMaterial`, `createAnimeMetalMaterial`, `createAnimeGlassMaterial`, `createAnimeBlossomMaterial`
 */

const _toonGradientCache = new Map();

export function getAnimeToonGradient(style = 'crisp3') {
  if (_toonGradientCache.has(style)) return _toonGradientCache.get(style);
  const stops = style === 'brightSakura' ? [145, 225, 255] : [85, 195, 255];
  const data = new Uint8Array(stops.length * 4);
  for (let i = 0; i < stops.length; i++) {
    const v = stops[i];
    data[i * 4 + 0] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, stops.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  _toonGradientCache.set(style, tex);
  return tex;
}

/**
 * 为 MeshToonMaterial 注入三渲二赛璐璐光照 shader 补丁
 * `fwidth` 锐利 2–3 阶日式赛璐璐着色器，并支持 `uPbrMix`（clay 白膜纯净退回）与 `uNightFactor`（蓝调夜冷影）。
 */
function enhanceToonMaterialWithCelShader(mat, config = {}, sharedUniforms = null, lib = null) {
  const {
    shadowCutoff = 0.08,
    highlightCutoff = 0.62,
    midTone = 0.88,
    litTint = new THREE.Color(1.06, 1.02, 0.95),
    shadowLift = new THREE.Color(0.0, 0.0, 0.0),
    indirectShadowTint = new THREE.Color(0.82, 0.87, 1.06),
    specStrength = 0.0,
    specThreshold = 0.92,
    rimStrength = 0.22,
    rimColor = new THREE.Color(1.0, 0.96, 0.86),
    cacheKey = 'liuzhou_mesh_toon_cel_v8',
  } = config;

  const uPbrMix = sharedUniforms?.uPbrMix || { value: 1.0 };
  const uNightFactor = sharedUniforms?.uNightFactor || { value: 0.0 };
  const isLowQuality = () => Boolean(lib && lib._isLowQualityShader);

  mat.customProgramCacheKey = () => (isLowQuality() ? `${cacheKey}_lq` : cacheKey);
  mat.onBeforeCompile = (shader) => {
    const lowQ = isLowQuality();
    const lqHeader = lowQ ? '#define LZ_LOW_QUALITY 1\n#define CITY_LIGHT_N 8\n' : '';
    shader.uniforms.uPbrMix = uPbrMix;
    shader.uniforms.uNightFactor = uNightFactor;
    shader.uniforms.uCelShadowCutoff = { value: shadowCutoff };
    shader.uniforms.uCelHighlightCutoff = { value: highlightCutoff };
    shader.uniforms.uCelMidTone = { value: midTone };
    shader.uniforms.uCelLitTint = { value: litTint };
    shader.uniforms.uCelShadowLift = { value: shadowLift };
    shader.uniforms.uCelIndirectTint = { value: indirectShadowTint };
    shader.uniforms.uCelSpecStrength = { value: specStrength };
    shader.uniforms.uCelSpecThresh = { value: specThreshold };
    shader.uniforms.uCelRimStrength = { value: rimStrength };
    shader.uniforms.uCelRimColor = { value: rimColor };
    if (sharedUniforms?.uCityLightPosV) {
      shader.uniforms.uCityLightPosV = sharedUniforms.uCityLightPosV;
      shader.uniforms.uCityLightCol = sharedUniforms.uCityLightCol;
      shader.uniforms.uCityLightOn = sharedUniforms.uCityLightOn;
    } else {
      shader.uniforms.uCityLightPosV = { value: Array.from({ length: 24 }, () => new THREE.Vector4()) };
      shader.uniforms.uCityLightCol = { value: Array.from({ length: 24 }, () => new THREE.Vector4()) };
      shader.uniforms.uCityLightOn = { value: 0.0 };
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <lights_toon_pars_fragment>',
        /* glsl */ `${lqHeader}
        varying vec3 vViewPosition;
        uniform float uPbrMix;
        uniform float uNightFactor;
        uniform float uCelShadowCutoff;
        uniform float uCelHighlightCutoff;
        uniform float uCelMidTone;
        uniform vec3 uCelLitTint;
        uniform vec3 uCelShadowLift;
        uniform vec3 uCelIndirectTint;
        uniform float uCelSpecStrength;
        uniform float uCelSpecThresh;
        uniform float uCelRimStrength;
        uniform vec3 uCelRimColor;
        #ifndef CITY_LIGHT_N
        #define CITY_LIGHT_N 24
        #endif
        uniform vec4 uCityLightPosV[ CITY_LIGHT_N ];
        uniform vec4 uCityLightCol[ CITY_LIGHT_N ];
        uniform float uCityLightOn;

        float toon_cityLight_band( float f ) {
          // 日漫式分层光圈：三圈带软边的亮度台阶，叠一点平滑衰减
          float b = smoothstep( 0.015, 0.05, f ) * 0.30 + smoothstep( 0.16, 0.22, f ) * 0.32 + smoothstep( 0.48, 0.56, f ) * 0.38;
          return mix( f, b, 0.38 );
        }
        vec3 toon_cityLight( vec3 p, vec3 n ) {
          vec3 acc = vec3( 0.0 );
          if ( uCityLightOn < 0.001 ) return acc;
          for ( int i = 0; i < CITY_LIGHT_N; i++ ) {
            vec4 L = uCityLightPosV[ i ];
            if ( L.w <= 0.0 ) continue;
            vec3 d = L.xyz - p;
            float distSq = dot( d, d );
            if ( distSq >= L.w * L.w ) continue;
            float dist = sqrt( distSq );
            vec3 l = d / max( dist, 1e-3 );
            float ndl = dot( n, l );
            float wrap = clamp( ( ndl + 0.30 ) / 1.30, 0.0, 1.0 );
            float x = dist / L.w;
            float f = 1.0 - x * x;
            f *= f;
            acc += uCityLightCol[ i ].rgb * toon_cityLight_band( f ) * mix( 0.18, 1.0, wrap );
          }
          return acc * uCityLightOn;
        }
        
        struct ToonMaterial {
          vec3 diffuseColor;
        };

        void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
          float dotNL = dot( geometryNormal, directLight.direction );
          if ( uPbrMix <= 0.5 ) {
            // 白膜模式下回退纯净柔和建筑石膏漫反射
            float lambert = max( dotNL, 0.0 );
            reflectedLight.directDiffuse += lambert * directLight.color * BRDF_Lambert( material.diffuseColor );
            return;
          }

          float fw = clamp( fwidth( dotNL ) * 1.35, 0.025, 0.075 );
          float litBand = smoothstep( uCelShadowCutoff - fw, uCelShadowCutoff + fw, dotNL );
          float highBand = smoothstep( uCelHighlightCutoff - fw, uCelHighlightCutoff + fw, dotNL );

          vec3 celTone = mix( uCelShadowLift, vec3( uCelMidTone ), litBand );
          celTone = mix( celTone, uCelLitTint, highBand );

          reflectedLight.directDiffuse += celTone * directLight.color * BRDF_Lambert( material.diffuseColor );

          // 硬切动漫高光带（金属 / 漆面 / 车架 / 路灯 / 屋顶）
          if ( uCelSpecStrength > 0.001 ) {
            vec3 halfDir = normalize( directLight.direction + geometryViewDir );
            float nh = max( dot( geometryNormal, halfDir ), 0.0 );
            float specBand = smoothstep( uCelSpecThresh - 0.016, uCelSpecThresh + 0.016, nh ) * litBand;
            reflectedLight.directSpecular += directLight.color * specBand * uCelSpecStrength * ( 1.0 - uNightFactor * 0.55 );
          }

          // 受光动漫菲涅尔轮廓亮边
          if ( uCelRimStrength > 0.001 ) {
            float ndv = max( dot( geometryNormal, geometryViewDir ), 0.0 );
            float fresnel = pow( 1.0 - ndv, 3.0 );
            float rimBand = smoothstep( 0.36, 0.44, fresnel ) * litBand;
            reflectedLight.directSpecular += uCelRimColor * directLight.color * rimBand * uCelRimStrength * ( 1.0 - uNightFactor * 0.65 );
          }
        }

        void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
          float nf = clamp( uNightFactor, 0.0, 1.0 );
          float deepNight = smoothstep( 0.48, 0.95, nf );
          vec3 nightShift = mix( uCelIndirectTint, vec3( 0.27, 0.37, 0.66 ), deepNight );
          vec3 tint = mix( vec3( 1.0 ), nightShift, clamp( uPbrMix, 0.0, 1.0 ) );
          vec3 nightMat = material.diffuseColor * mix( 1.0, 0.44, deepNight * clamp( uPbrMix, 0.0, 1.0 ) );
          reflectedLight.indirectDiffuse += ( irradiance * tint ) * BRDF_Lambert( nightMat );
          if ( deepNight > 0.01 && uPbrMix > 0.5 ) {
            reflectedLight.indirectDiffuse += vec3( 0.088, 0.054, 0.026 ) * deepNight * mix( vec3( 0.5 ), material.diffuseColor, 0.5 );
          }
        }

        #define RE_Direct RE_Direct_Toon
        #define RE_IndirectDiffuse RE_IndirectDiffuse_Toon
        `
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        'reflectedLight.directDiffuse += toon_cityLight( -vViewPosition, normal ) * diffuseColor.rgb * uPbrMix;\n' +
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.directSpecular + reflectedLight.indirectDiffuse + totalEmissiveRadiance;'
      );
  };
  return mat;
}

function attachClayAndNightSync(mat, lib, cfg) {
  if (!lib || typeof lib.onModeChange !== 'function') return mat;
  const {
    toonColorHex,
    clayColorHex,
    baseEmissiveHex = 0x000000,
    baseEmissiveIntensity = 0.0,
    nightEmissiveIntensity = null,
    dimEmissiveAtNight = false,
  } = cfg;

  const sync = () => {
    const isClay = lib.mode === 'clay';
    const night = lib.pbrUniforms?.uNightFactor?.value ?? 0.0;
    mat.color.setHex(isClay ? clayColorHex : toonColorHex);
    if ('emissive' in mat) {
      if (isClay) {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0.0;
      } else {
        mat.emissive.setHex(baseEmissiveHex);
        if (typeof nightEmissiveIntensity === 'number') {
          mat.emissiveIntensity = THREE.MathUtils.lerp(baseEmissiveIntensity, nightEmissiveIntensity, night);
        } else if (dimEmissiveAtNight) {
          mat.emissiveIntensity = baseEmissiveIntensity * (1.0 - night * 0.82);
        } else {
          mat.emissiveIntensity = baseEmissiveIntensity;
        }
      }
    }
  };

  sync();
  const unsubMode = lib.onModeChange(sync);
  const unsubTod = typeof lib._onNightSync === 'function' ? lib._onNightSync(sync) : () => {};
  const untrackPatched = typeof lib._trackPatchedMaterial === 'function' ? lib._trackPatchedMaterial(mat) : () => {};
  const origDispose = mat.dispose.bind(mat);
  mat.dispose = () => {
    unsubMode();
    unsubTod();
    untrackPatched();
    origDispose();
  };
  return mat;
}

function buildAnimeToonMaterial(color, options = {}, lib = null) {
  const {
    gradient = 'crisp3',
    map = null,
    bumpMap = null,
    bumpScale = 0.015,
    emissive = 0x000000,
    emissiveIntensity = 0.0,
    emissiveMap = null,
    transparent = false,
    opacity = 1.0,
    side = THREE.FrontSide,
    alphaTest = 0,
    polygonOffset = false,
    polygonOffsetFactor = 0,
    polygonOffsetUnits = 0,
    depthWrite = true,
    specStrength = 0.0,
    specThreshold = 0.90,
    rimStrength = 0.22,
    shadowLift = null,
    indirectShadowTint = null,
    clayColor = 0xebe6dc,
    nightEmissiveIntensity = null,
  } = options;

  const baseColor = new THREE.Color(color);
  const emissiveCol = new THREE.Color(emissive);
  const mat = new THREE.MeshToonMaterial({
    color: baseColor,
    gradientMap: getAnimeToonGradient(gradient),
    map,
    bumpMap,
    bumpScale,
    emissive: emissiveCol,
    emissiveIntensity,
    emissiveMap,
    transparent,
    opacity,
    side,
    alphaTest,
    polygonOffset,
    polygonOffsetFactor,
    polygonOffsetUnits,
    depthWrite,
  });

  const isSoft = gradient === 'soft4';
  const hasSpec = specStrength > 0.001;
  enhanceToonMaterialWithCelShader(
    mat,
    {
      shadowCutoff: isSoft ? 0.04 : 0.10,
      highlightCutoff: isSoft ? 0.56 : 0.64,
      midTone: 0.88,
      litTint: new THREE.Color(1.06, 1.02, 0.95),
      ...(shadowLift ? { shadowLift: shadowLift.isColor ? shadowLift : new THREE.Color(shadowLift) } : {}),
      indirectShadowTint: indirectShadowTint
        ? (indirectShadowTint.isColor ? indirectShadowTint : new THREE.Color(indirectShadowTint))
        : new THREE.Color(0.82, 0.87, 1.06),
      specStrength,
      specThreshold,
      rimStrength,
      cacheKey: hasSpec
        ? 'liuzhou_anime_toon_gloss_v8'
        : isSoft
          ? 'liuzhou_anime_toon_soft_v8'
          : 'liuzhou_anime_toon_crisp_v8',
    },
    lib?.pbrUniforms || null,
    lib
  );

  attachClayAndNightSync(mat, lib, {
    toonColorHex: baseColor.getHex(),
    clayColorHex: new THREE.Color(clayColor).getHex(),
    baseEmissiveHex: emissiveCol.getHex(),
    baseEmissiveIntensity: emissiveIntensity,
    nightEmissiveIntensity,
  });

  return mat;
}

function buildAnimeMetalMaterial(color, options = {}, lib = null) {
  const {
    roughness = 0.28,
    map = null,
    emissive = 0x000000,
    emissiveIntensity = 0.0,
    side = THREE.FrontSide,
    clayColor = 0xc8c3ba,
    nightEmissiveIntensity = null,
  } = options;

  const baseColor = new THREE.Color(color);
  const emissiveCol = new THREE.Color(emissive);
  const mat = new THREE.MeshToonMaterial({
    color: baseColor,
    gradientMap: getAnimeToonGradient('crisp3'),
    map,
    emissive: emissiveCol,
    emissiveIntensity,
    side,
  });

  const isChrome = roughness < 0.3;
  enhanceToonMaterialWithCelShader(
    mat,
    {
      shadowCutoff: 0.12,
      highlightCutoff: 0.55,
      midTone: 0.82,
      litTint: new THREE.Color(1.10, 1.08, 1.04),
      indirectShadowTint: new THREE.Color(0.74, 0.81, 1.02),
      specStrength: isChrome ? 0.58 : 0.34,
      specThreshold: isChrome ? 0.91 : 0.85,
      rimStrength: 0.42,
      rimColor: new THREE.Color(0.92, 0.97, 1.0),
      cacheKey: isChrome ? 'liuzhou_anime_chrome_v8' : 'liuzhou_anime_metal_v8',
    },
    lib?.pbrUniforms || null,
    lib
  );

  attachClayAndNightSync(mat, lib, {
    toonColorHex: baseColor.getHex(),
    clayColorHex: new THREE.Color(clayColor).getHex(),
    baseEmissiveHex: emissiveCol.getHex(),
    baseEmissiveIntensity: emissiveIntensity,
    nightEmissiveIntensity,
  });

  return mat;
}

function buildAnimeGlassMaterial(options = {}, lib = null) {
  const {
    color = 0xdff4ff,
    opacity = 0.22,
    roughness = 0.06,
    metalness = 0.08,
    envMapIntensity = 1.5,
    side = THREE.DoubleSide,
    clayColor = 0xd4e0e6,
    clayOpacity = 0.26,
  } = options;

  const baseColor = new THREE.Color(color);
  const mat = new THREE.MeshPhysicalMaterial({
    color: baseColor,
    transparent: true,
    opacity,
    roughness,
    metalness,
    reflectivity: 0.92,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity,
    depthWrite: false,
    side,
  });
  mat.userData.isAnimeGlass = true;
  mat.userData.skipAnimeOutline = true;

  if (lib && typeof lib.onModeChange === 'function') {
    const sync = (mode) => {
      const isClay = mode === 'clay';
      mat.color.setHex(isClay ? new THREE.Color(clayColor).getHex() : baseColor.getHex());
      mat.opacity = isClay ? clayOpacity : opacity;
      mat.envMapIntensity = isClay ? 0.8 : envMapIntensity;
      mat.needsUpdate = true;
    };
    sync(lib.mode);
    const unsub = lib.onModeChange(sync);
    const origDispose = mat.dispose.bind(mat);
    mat.dispose = () => {
      unsub();
      origDispose();
    };
  }

  return mat;
}

function buildAnimeBlossomMaterial(color = 0xffcde2, options = {}, lib = null) {
  const {
    transparent = false,
    opacity = 1.0,
    side = THREE.DoubleSide,
    clayColor = 0xe4dfe3,
  } = options;

  const baseColor = new THREE.Color(color);
  // 顶点色实心树冠（color=0xffffff）保留立体层次，飘落/散落花瓣全量提亮为通透樱粉微光（杜绝暗红黑点）
  const isVertexColoredCrown = baseColor.getHex() === 0xffffff;
  const isFloatingPetal = options.emissiveIntensity !== undefined && side === THREE.DoubleSide;
  const emissiveScale = isVertexColoredCrown ? 0.12 : 0.62;
  const dayEmissive = isVertexColoredCrown ? 0.34 : 0.88;
  const nightEmissive = isVertexColoredCrown ? 0.16 : 0.35;
  const baseEmissive = baseColor.clone().multiplyScalar(emissiveScale);
  const mat = new THREE.MeshToonMaterial({
    color: baseColor,
    gradientMap: getAnimeToonGradient('brightSakura'),
    emissive: baseEmissive,
    emissiveIntensity: dayEmissive,
    side,
    transparent,
    opacity,
    depthWrite: isFloatingPetal ? false : true,
  });

  enhanceToonMaterialWithCelShader(
    mat,
    {
      shadowCutoff: 0.14,
      highlightCutoff: 0.60,
      midTone: 0.94,
      litTint: new THREE.Color(1.08, 1.04, 1.02),
      shadowLift: isVertexColoredCrown ? new THREE.Color(0.22, 0.14, 0.20) : new THREE.Color(0.42, 0.28, 0.36),
      indirectShadowTint: isVertexColoredCrown ? new THREE.Color(0.94, 0.84, 0.96) : new THREE.Color(0.98, 0.88, 0.96),
      specStrength: 0.0,
      rimStrength: 0.45,
      rimColor: new THREE.Color(1.0, 0.92, 0.96),
      cacheKey: isVertexColoredCrown ? 'liuzhou_anime_blossom_crown_v8' : 'liuzhou_anime_blossom_petal_v8',
    },
    lib?.pbrUniforms || null,
    lib
  );

  attachClayAndNightSync(mat, lib, {
    toonColorHex: baseColor.getHex(),
    clayColorHex: new THREE.Color(clayColor).getHex(),
    baseEmissiveHex: baseEmissive.getHex(),
    baseEmissiveIntensity: dayEmissive,
    nightEmissiveIntensity: nightEmissive,
  });

  return mat;
}

// 模块级便捷导出（供 LiuzhouDioramaAssets.js 等独立建模模块直接或经由 materialLib 调用）
export function createAnimeToonMaterial(color, opts = {}) {
  return buildAnimeToonMaterial(color, opts, null);
}

export function createAnimeMetalMaterial(color, opts = {}) {
  return buildAnimeMetalMaterial(color, opts, null);
}

export function createAnimeGlassMaterial(opts = {}) {
  return buildAnimeGlassMaterial(opts, null);
}

export function createAnimeBlossomMaterial(color = 0xffcde2, opts = {}) {
  return buildAnimeBlossomMaterial(color, opts, null);
}

const PALETTES = {
  clay: {
    background: 0xeae6df,
    fog: 0xeae6df,
    sunColor: 0xfff8ec,
    sunIntensity: 1.85,
    hemiSky: 0xcfe1f5,
    hemiGround: 0xd6cdc0,
    hemiIntensity: 0.96,
    rimColor: 0xdbe7f4,
    rimIntensity: 0.42,
    materials: {
      terrainPrimary: { color: 0xede9e1, roughness: 0.92, metalness: 0.0 },
      terrainMountain: { color: 0xe4dfd5, roughness: 0.94, metalness: 0.0 },
      parkTerrace: { color: 0xe5e3d9, roughness: 0.92, metalness: 0.0 },
      plinthWall: { color: 0xd4cec2, roughness: 0.88, metalness: 0.0 },
      plinthRim: { color: 0xe3ddd2, roughness: 0.82, metalness: 0.0 },
      plinthUnder: { color: 0xc2bbb0, roughness: 0.95, metalness: 0.0 },
      waterRiver: { color: 0xc5d5dd, roughness: 0.28, metalness: 0.04, opacity: 0.88, clearcoat: 0.12, clearcoatRoughness: 0.36 },
      waterPond: { color: 0xcbd9e0, roughness: 0.28, metalness: 0.04, opacity: 0.86, clearcoat: 0.12, clearcoatRoughness: 0.36 },
      riverBed: { color: 0xa0b2bb, roughness: 0.94, metalness: 0.0 },
      embankmentWall: { color: 0xd7d1c5, roughness: 0.88, metalness: 0.0 },
      embankmentBase: { color: 0xc6c0b4, roughness: 0.92, metalness: 0.0 },
      embankmentCoping: { color: 0xf6f3ec, roughness: 0.78, metalness: 0.0 },
      embankmentRailing: { color: 0xebe7df, roughness: 0.65, metalness: 0.08 },
      roadAsphalt: { color: 0xc5bfb5, roughness: 0.86, metalness: 0.02 },
      roadMinorAsphalt: { color: 0xd0cac0, roughness: 0.88, metalness: 0.02 },
      roadFootway: { color: 0xe6e1d7, roughness: 0.86, metalness: 0.0 },
      roadSidewalk: { color: 0xf4f0e8, roughness: 0.82, metalness: 0.0 },
      roadCurb: { color: 0xe2ddd2, roughness: 0.80, metalness: 0.0 },
      roadMarkingWhite: { color: 0xfcfaf6, roughness: 0.72, metalness: 0.0 },
      roadMarkingYellow: { color: 0xe2d5b7, roughness: 0.72, metalness: 0.0 },
      roadGrate: { color: 0x7c766e, roughness: 0.65, metalness: 0.25 },
      roadGuardrail: { color: 0xf4f1ea, roughness: 0.58, metalness: 0.12 },
      roadLampPole: { color: 0xc8c2b8, roughness: 0.52, metalness: 0.22 },
      roadLampHead: { color: 0xf8f5ee, roughness: 0.42, metalness: 0.1 },
      buildingPrimary: { color: 0xf2efe8, roughness: 0.84, metalness: 0.0 },
      buildingSecondary: { color: 0xe3dfd6, roughness: 0.86, metalness: 0.0 },
      buildingAccent: { color: 0xd2cdc3, roughness: 0.88, metalness: 0.0 },
      buildingRoof: { color: 0xdad5cb, roughness: 0.88, metalness: 0.0 },
      buildingPitchedRoof: { color: 0xe1dcd2, roughness: 0.84, metalness: 0.0 },
      // 方案 B 顶点色建筑多样性材质族（clay 模式下 uPbrMix=0 自动忽略顶点色，回归博物馆级纯白素模）
      buildingPrimaryVC: { color: 0xf2efe8, roughness: 0.84, metalness: 0.0 },
      buildingFarVC: { color: 0xf2efe8, roughness: 0.84, metalness: 0.0 },
      buildingSecondaryVC: { color: 0xe3ded4, roughness: 0.86, metalness: 0.0 },
      buildingRoofVC: { color: 0xdad4c8, roughness: 0.88, metalness: 0.0 },
      buildingGlassVC: { color: 0xd0dae0, roughness: 0.18, metalness: 0.16, clearcoat: 0.56, clearcoatRoughness: 0.16, envMapIntensity: 1.0 },
      buildingSignageVC: { color: 0xe5e0d6, roughness: 0.76, metalness: 0.02 },
      bridgeConcrete: { color: 0xebe7df, roughness: 0.80, metalness: 0.0 },
      bridgePier: { color: 0xd8d2c7, roughness: 0.88, metalness: 0.0 },
      bridgeArchAccent: { color: 0xf5f2eb, roughness: 0.68, metalness: 0.0 },
      bridgeTowerWhite: { color: 0xf7f4ee, roughness: 0.62, metalness: 0.0 },
      bridgeCable: { color: 0x767068, roughness: 0.38, metalness: 0.35 },
      bridgeSteelTruss: { color: 0x9a948b, roughness: 0.55, metalness: 0.32 },
      bridgeRailing: { color: 0xf2eee6, roughness: 0.62, metalness: 0.12 },
      bridgeOrangeTrim: { color: 0xe8e3da, roughness: 0.68, metalness: 0.0 },
      bridgeCream: { color: 0xefeae1, roughness: 0.78, metalness: 0.0 },
      bridgeRailRed: { color: 0xeae5dc, roughness: 0.66, metalness: 0.08 },
      bridgeCapTeal: { color: 0xd2ccc2, roughness: 0.58, metalness: 0.15 },
      bridgeGoldPlaque: { color: 0xe4dfd5, roughness: 0.42, metalness: 0.35 },
      // 阶段 4.1 风情港全区精雕白膜材质（博物馆级暖瓷白/冷灰/哑光玻璃分阶）
      fqBronzeGlass: { color: 0xc2cfd6, roughness: 0.20, metalness: 0.16, opacity: 0.88 },
      fqBronzeFrame: { color: 0xcbc5ba, roughness: 0.62, metalness: 0.18 },
      fqTowerWhite: { color: 0xf7f4ee, roughness: 0.68, metalness: 0.0 },
      fqTowerGlass: { color: 0xbac7d0, roughness: 0.24, metalness: 0.14, opacity: 0.90 },
      fqStoneLight: { color: 0xf3efe7, roughness: 0.84, metalness: 0.0 },
      fqStoneWarm: { color: 0xe9e4db, roughness: 0.85, metalness: 0.0 },
      fqStoneDark: { color: 0xd9d3c8, roughness: 0.86, metalness: 0.0 },
      fqPortalMasonry: { color: 0xc0bab0, roughness: 0.88, metalness: 0.02 },
      fqPortalUpper: { color: 0xe9e3d8, roughness: 0.82, metalness: 0.0 },
      fqPortalAccentRed: { color: 0xd9d2c7, roughness: 0.72, metalness: 0.04 },
      fqCanopyWhite: { color: 0xf8f6f1, roughness: 0.62, metalness: 0.02 },
      fqCanopyBlue: { color: 0xd6dce0, roughness: 0.72, metalness: 0.02 },
      fqCanopyAmber: { color: 0xe4ddd0, roughness: 0.70, metalness: 0.02 },
      fqMetalDark: { color: 0x8e887f, roughness: 0.50, metalness: 0.28 },
      fqRailingGreen: { color: 0xb8b3aa, roughness: 0.58, metalness: 0.16 },
      fqWood: { color: 0xdad2c4, roughness: 0.80, metalness: 0.0 },
      fqFoliage: { color: 0xdce0d8, roughness: 0.90, metalness: 0.0 },
      fqWaterJet: { color: 0xdde7ec, roughness: 0.18, metalness: 0.05, opacity: 0.42 },
      // 阶段 4.2 城中 CBD 核心地标群（地王/步步高/人民广场/五星步行街）明快清透白膜材质
      cbdDiwangGlass: { color: 0xc4d3dc, roughness: 0.18, metalness: 0.16, opacity: 0.90 },
      cbdDiwangRefuge: { color: 0xaeb4bc, roughness: 0.62, metalness: 0.18 },
      cbdDiwangTrim: { color: 0xf7f5f0, roughness: 0.46, metalness: 0.14 },
      cbdBubugaoCream: { color: 0xf8f5ee, roughness: 0.68, metalness: 0.0 },
      cbdBubugaoStone: { color: 0xebe5da, roughness: 0.80, metalness: 0.0 },
      cbdBubugaoAccent: { color: 0xd9d3c7, roughness: 0.56, metalness: 0.16 },
      cbdBubugaoCrystalGlass: { color: 0xb2c0ca, roughness: 0.16, metalness: 0.18, opacity: 0.92 },
      cbdBubugaoSilver: { color: 0xeae7e0, roughness: 0.48, metalness: 0.20 },
      cbdScreenDark: { color: 0x8f949a, roughness: 0.34, metalness: 0.18 },
      cbdPlazaLight: { color: 0xf4f0e8, roughness: 0.82, metalness: 0.0 },
      cbdPlazaWarm: { color: 0xe7e1d5, roughness: 0.84, metalness: 0.0 },
      cbdPlazaWater: { color: 0xcbe0e8, roughness: 0.14, metalness: 0.06, opacity: 0.82 },
      cbdQilouPlaster: { color: 0xf1ece3, roughness: 0.82, metalness: 0.0 },
      cbdQilouRoof: { color: 0xc7c3bc, roughness: 0.82, metalness: 0.02 },
      cbdWuxingMint: { color: 0xe6eae5, roughness: 0.76, metalness: 0.02 },
      cbdWuxingOchre: { color: 0xe5ddd0, roughness: 0.78, metalness: 0.0 },
      cbdStarPedestal: { color: 0xbdb3ac, roughness: 0.76, metalness: 0.04 },
      cbdPalmFrond: { color: 0xc8d0c5, roughness: 0.86, metalness: 0.0 },
      cbdSignRed: { color: 0xcac3b8, roughness: 0.66, metalness: 0.04 },
      cbdSignGold: { color: 0xe6e0d2, roughness: 0.42, metalness: 0.28 },
      cbdFlower: { color: 0xe4dfe3, roughness: 0.86, metalness: 0.0 },
      // 阶段 4.3 窑埠古镇与蟠龙山实景校色白膜材质（明快雅致古建石膏分阶，绝不发泥色）
      ybTileDark: { color: 0xbcbab5, roughness: 0.80, metalness: 0.02 },
      ybTileMid: { color: 0xcecac1, roughness: 0.82, metalness: 0.02 },
      ybRidgeWhite: { color: 0xfaf8f3, roughness: 0.74, metalness: 0.0 },
      ybPlaster: { color: 0xf2ede4, roughness: 0.84, metalness: 0.0 },
      ybWallCream: { color: 0xf1ece2, roughness: 0.82, metalness: 0.0 },
      ybGreyBrick: { color: 0xd0cbc2, roughness: 0.86, metalness: 0.02 },
      ybTimberRed: { color: 0xd0c6bc, roughness: 0.70, metalness: 0.02 },
      ybTimberDark: { color: 0xc2bbb1, roughness: 0.78, metalness: 0.02 },
      ybStoneLight: { color: 0xf4f0e8, roughness: 0.80, metalness: 0.0 },
      ybStoneWarm: { color: 0xe7e2d8, roughness: 0.84, metalness: 0.0 },
      ybGold: { color: 0xe6e0d2, roughness: 0.42, metalness: 0.28 },
      ybPlaqueBlue: { color: 0x9ea5ae, roughness: 0.56, metalness: 0.08 },
      ybLanternRed: { color: 0xe0d9cf, roughness: 0.58, metalness: 0.02 },
      ybFactoryRed: { color: 0xd5cec4, roughness: 0.82, metalness: 0.0 },
      ybCortenRust: { color: 0xbcb6ad, roughness: 0.76, metalness: 0.16 },
      ybForestDark: { color: 0xc2c8c0, roughness: 0.90, metalness: 0.0 },
      ybForestMid: { color: 0xcfd5cc, roughness: 0.88, metalness: 0.0 },
      // 阶段 4.4 柳州东门城楼 × 明代古城墙实景校色白膜材质
      dmMingBrick: { color: 0xd4cfc6, roughness: 0.88, metalness: 0.02 },
      dmMingBrickDark: { color: 0xbbb6ad, roughness: 0.90, metalness: 0.03 },
      dmRidgeRed: { color: 0xd8c6be, roughness: 0.62, metalness: 0.05 },
      // 阶段 4.5 马鞍山 × 鱼峰山精雕实景校色白膜材质（小龙潭双红亭琉璃瓦/喀斯特石灰岩绝壁/山顶悬挑玻璃平台）
      myGlazedOrange: { color: 0xd9cec0, roughness: 0.48, metalness: 0.08 },
      myKarstCliff: { color: 0xdbd7cf, roughness: 0.90, metalness: 0.02 },
      myGlassDeck: { color: 0xc8dce0, roughness: 0.12, metalness: 0.18, opacity: 0.68 },
      // 阶段 4.7 全城 8 类功能地块（小区/学校/医院/商超/政府/广场/车站/公园）建筑白膜材质
      urbanWallBase: { color: 0xebe6dc, roughness: 0.86, metalness: 0.0 },
      urbanWallCap: { color: 0xf6f3ec, roughness: 0.78, metalness: 0.0 },
      urbanFenceIron: { color: 0x9b958c, roughness: 0.56, metalness: 0.24 },
      urbanGateArch: { color: 0xf2ede3, roughness: 0.78, metalness: 0.02 },
      urbanGateAccent: { color: 0xd1cabf, roughness: 0.72, metalness: 0.06 },
      urbanBarrierRed: { color: 0xc8c1b6, roughness: 0.62, metalness: 0.08 },
      urbanGlassBooth: { color: 0xbfd0d9, roughness: 0.18, metalness: 0.16, opacity: 0.84 },
      urbanTrackRed: { color: 0xd3ccc2, roughness: 0.88, metalness: 0.0 },
      urbanTurfGreen: { color: 0xe2e4da, roughness: 0.92, metalness: 0.0 },
      urbanCourtBlue: { color: 0xd5dce0, roughness: 0.86, metalness: 0.0 },
      urbanCourtLine: { color: 0xfbf9f4, roughness: 0.72, metalness: 0.0 },
      urbanHospitalWhite: { color: 0xf8f6f1, roughness: 0.72, metalness: 0.0 },
      urbanHospitalCross: { color: 0xb9b1a8, roughness: 0.62, metalness: 0.06 },
      urbanPlazaLight: { color: 0xf3efe7, roughness: 0.82, metalness: 0.0 },
      urbanPlazaWarm: { color: 0xe7e2d6, roughness: 0.84, metalness: 0.0 },
      urbanPlazaDark: { color: 0xd6d0c5, roughness: 0.86, metalness: 0.0 },
      urbanCanopyWhite: { color: 0xf7f5f0, roughness: 0.64, metalness: 0.04 },
      urbanCanopySteel: { color: 0xa8a39b, roughness: 0.48, metalness: 0.28 },
      urbanParkPath: { color: 0xede7dc, roughness: 0.86, metalness: 0.0 },
      urbanParkWood: { color: 0xd8cfc1, roughness: 0.80, metalness: 0.0 },
      urbanParkTile: { color: 0xc4bfb6, roughness: 0.80, metalness: 0.02 },
      urbanTreeTrunk: { color: 0xc7bfb2, roughness: 0.90, metalness: 0.0 },
      urbanTreeFoliageLight: { color: 0xdde1d8, roughness: 0.90, metalness: 0.0 },
      urbanTreeFoliageDark: { color: 0xcfd5ca, roughness: 0.90, metalness: 0.0 },
      urbanTreeBauhinia: { color: 0xe6dfe3, roughness: 0.88, metalness: 0.0 },
      // 阶段 5 洋紫荆花瓣与 O2O 透明门店白膜材质（纯白素模保持博物馆级雅致暖瓷调）
      bauhiniaPetalPink: { color: 0xeae5e8, roughness: 0.88, metalness: 0.0 },
      bauhiniaPetalBlush: { color: 0xf4f0f1, roughness: 0.88, metalness: 0.0 },
      bauhiniaPetalMagenta: { color: 0xddd6da, roughness: 0.88, metalness: 0.0 },
      o2oGlassClear: { color: 0xd8e5ec, roughness: 0.08, metalness: 0.06, opacity: 0.28 },
      o2oWarmInterior: { color: 0xf2ede3, roughness: 0.82, metalness: 0.0 },
      glass: { color: 0xc6d6e0, roughness: 0.14, metalness: 0.12, opacity: 0.34 },
      outlineLine: { color: 0x5d554c, opacity: 0.48 },
      outlineSoft: { color: 0x7a7268, opacity: 0.30 },
    },
  },
  toon: {
    // 纯正日式「fwidth 锐利三渲二」明澈春日色彩（对齐 NeutralToneMapping，绝不发灰惨白）
    background: 0x62b0f2,
    fog: 0xd4eafc,
    sunColor: 0xfff0d4,
    sunIntensity: 2.55,
    hemiSky: 0x8cc8ff,
    hemiGround: 0xd6c0a0,
    hemiIntensity: 0.86,
    rimColor: 0xfff0d6,
    rimIntensity: 0.42,
    materials: {
      terrainPrimary: { color: 0xe2d4bc, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.28 },
      terrainMountain: { color: 0x569658, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.26 },
      parkTerrace: { color: 0x6ea864, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.26 },
      plinthWall: { color: 0xccbca4, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.28 },
      plinthRim: { color: 0xe4d4ba, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.30 },
      plinthUnder: { color: 0xb0a08a, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.24 },
      waterRiver: { color: 0x1686a8, roughness: 0.08, metalness: 0.14, opacity: 0.88, clearcoat: 0.92, clearcoatRoughness: 0.06, envMapIntensity: 2.1 },
      waterPond: { color: 0x24a4a6, roughness: 0.10, metalness: 0.12, opacity: 0.86, clearcoat: 0.86, clearcoatRoughness: 0.08, envMapIntensity: 1.95 },
      riverBed: { color: 0x164c66, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.24 },
      embankmentWall: { color: 0xdccaa8, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.28 },
      embankmentBase: { color: 0xbba98c, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.26 },
      embankmentCoping: { color: 0xf2e3c8, roughness: 0.76, metalness: 0.0, envMapIntensity: 0.32 },
      embankmentRailing: { color: 0xeee4d4, roughness: 0.50, metalness: 0.20, envMapIntensity: 0.50 },
      // 沉稳清透日式动漫深炭灰沥青（#3e4249 / #464a52，告别泛蓝塑胶跑道感）+ 温润暖米石板人行道（#d8d1c5）
      roadAsphalt: { color: 0x3e4249, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.22 },
      roadMinorAsphalt: { color: 0x464a52, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.22 },
      roadFootway: { color: 0xd8d0c3, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.28 },
      roadSidewalk: { color: 0xd8d1c5, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.28 },
      roadCurb: { color: 0xd0c8b8, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.28 },
      roadMarkingWhite: { color: 0xffffff, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.26 },
      roadMarkingYellow: { color: 0xf5c242, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.26 },
      roadGrate: { color: 0x3b4454, roughness: 0.48, metalness: 0.42, envMapIntensity: 0.65 },
      roadGuardrail: { color: 0xf5efe4, roughness: 0.44, metalness: 0.22, envMapIntensity: 0.52 },
      roadLampPole: { color: 0x4b586c, roughness: 0.38, metalness: 0.50, envMapIntensity: 0.80 },
      roadLampHead: { color: 0xffefc4, roughness: 0.30, metalness: 0.16, envMapIntensity: 0.60 },
      // 全城建筑群：饱满暖阳奶油/浅杏/沙岩壁面 + 鲜明暖砖红 & 黛青蓝屋顶
      buildingPrimary: { color: 0xf2e4cc, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.32 },
      buildingSecondary: { color: 0xe4d1b6, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.32 },
      buildingAccent: { color: 0xd4bfa2, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.32 },
      buildingRoof: { color: 0x7c90a8, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.34 },
      buildingPitchedRoof: { color: 0xd25d40, roughness: 0.70, metalness: 0.02, envMapIntensity: 0.40 },
      // 方案 B 顶点色建筑多样性材质族（toon 基底 0xffffff 忠实呈现每栋建筑片区专属顶点色）
      buildingPrimaryVC: { color: 0xffffff, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.32 },
      buildingFarVC: { color: 0xffffff, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.32 },
      buildingSecondaryVC: { color: 0xffffff, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.32 },
      buildingRoofVC: { color: 0xffffff, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.34 },
      buildingGlassVC: { color: 0xffffff, roughness: 0.08, metalness: 0.52, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 2.35 },
      buildingSignageVC: { color: 0xffffff, roughness: 0.44, metalness: 0.06, envMapIntensity: 0.48 },
      // 跨江大桥：暖米白桥塔 + 浓郁珊瑚朱红拱肋（#df4636）+ 深黛蓝钢桁架
      bridgeConcrete: { color: 0xeee0ca, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.32 },
      bridgePier: { color: 0xd8c6ac, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.30 },
      bridgeArchAccent: { color: 0xdf4636, roughness: 0.42, metalness: 0.18, envMapIntensity: 0.65 },
      bridgeTowerWhite: { color: 0xf8efe0, roughness: 0.60, metalness: 0.0, envMapIntensity: 0.40 },
      bridgeCable: { color: 0xd8e4f0, roughness: 0.28, metalness: 0.54, envMapIntensity: 1.25 },
      bridgeSteelTruss: { color: 0x3e5c7a, roughness: 0.40, metalness: 0.48, envMapIntensity: 1.05 },
      bridgeRailing: { color: 0xf2e8d8, roughness: 0.46, metalness: 0.22, envMapIntensity: 0.55 },
      bridgeOrangeTrim: { color: 0xe4643c, roughness: 0.48, metalness: 0.08, envMapIntensity: 0.48 },
      bridgeCream: { color: 0xeedcc0, roughness: 0.76, metalness: 0.0, envMapIntensity: 0.32 },
      bridgeRailRed: { color: 0xc84438, roughness: 0.48, metalness: 0.14, envMapIntensity: 0.52 },
      bridgeCapTeal: { color: 0x266c80, roughness: 0.44, metalness: 0.22, envMapIntensity: 0.60 },
      bridgeGoldPlaque: { color: 0xe8b848, roughness: 0.26, metalness: 0.58, envMapIntensity: 1.40 },
      // 阶段 4.1 风情港全区三渲二材质（柔和通透香槟金玻璃幕墙与阳光暖象牙石材）
      fqBronzeGlass: { color: 0xdcb484, roughness: 0.06, metalness: 0.42, opacity: 0.90, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 2.6 },
      fqBronzeFrame: { color: 0x9c846e, roughness: 0.34, metalness: 0.46, envMapIntensity: 1.15 },
      fqTowerWhite: { color: 0xf4e8d6, roughness: 0.64, metalness: 0.0, envMapIntensity: 0.38 },
      fqTowerGlass: { color: 0x4892cc, roughness: 0.08, metalness: 0.50, opacity: 0.92, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 2.3 },
      fqStoneLight: { color: 0xdcd5c8, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.28 },
      fqStoneWarm: { color: 0xd4cab8, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.28 },
      fqStoneDark: { color: 0xc2b6a0, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.26 },
      fqPortalMasonry: { color: 0xb6aea4, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.30 },
      fqPortalUpper: { color: 0xe6d2b4, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.32 },
      fqPortalAccentRed: { color: 0xd84838, roughness: 0.48, metalness: 0.08, envMapIntensity: 0.48 },
      fqCanopyWhite: { color: 0xf6ede0, roughness: 0.60, metalness: 0.0, envMapIntensity: 0.36 },
      fqCanopyBlue: { color: 0x367cb8, roughness: 0.54, metalness: 0.06, envMapIntensity: 0.46 },
      fqCanopyAmber: { color: 0xe8983c, roughness: 0.52, metalness: 0.06, envMapIntensity: 0.46 },
      fqMetalDark: { color: 0x3c4a5e, roughness: 0.36, metalness: 0.52, envMapIntensity: 1.05 },
      fqRailingGreen: { color: 0x26705a, roughness: 0.44, metalness: 0.24, envMapIntensity: 0.58 },
      fqWood: { color: 0xb47848, roughness: 0.74, metalness: 0.0, envMapIntensity: 0.32 },
      fqFoliage: { color: 0x64a462, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.26 },
      fqWaterJet: { color: 0xdaf4ff, roughness: 0.08, metalness: 0.08, opacity: 0.54, envMapIntensity: 1.8 },
      // 阶段 4.2 城中 CBD 核心地标群
      cbdDiwangGlass: { color: 0x3a82c4, roughness: 0.08, metalness: 0.56, opacity: 0.92, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 2.35 },
      cbdDiwangRefuge: { color: 0x385676, roughness: 0.40, metalness: 0.42, envMapIntensity: 1.05 },
      cbdDiwangTrim: { color: 0xf4eadd, roughness: 0.34, metalness: 0.36, envMapIntensity: 1.05 },
      cbdBubugaoCream: { color: 0xf2e4cc, roughness: 0.66, metalness: 0.0, envMapIntensity: 0.36 },
      cbdBubugaoStone: { color: 0xe4cfb0, roughness: 0.76, metalness: 0.0, envMapIntensity: 0.34 },
      cbdBubugaoAccent: { color: 0xe2ae4e, roughness: 0.28, metalness: 0.56, envMapIntensity: 1.35 },
      cbdBubugaoCrystalGlass: { color: 0x28609c, roughness: 0.08, metalness: 0.58, opacity: 0.94, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 2.35 },
      cbdBubugaoSilver: { color: 0xdce2ea, roughness: 0.30, metalness: 0.48, envMapIntensity: 1.25 },
      cbdScreenDark: { color: 0x1c283e, roughness: 0.18, metalness: 0.36, envMapIntensity: 1.40 },
      cbdPlazaLight: { color: 0xdcd5c8, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.28 },
      cbdPlazaWarm: { color: 0xd4cab8, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.28 },
      cbdPlazaWater: { color: 0x2cb2d0, roughness: 0.08, metalness: 0.12, opacity: 0.86, clearcoat: 0.92, clearcoatRoughness: 0.05, envMapIntensity: 2.1 },
      cbdQilouPlaster: { color: 0xf0dfc4, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.34 },
      cbdQilouRoof: { color: 0x3e5c7a, roughness: 0.70, metalness: 0.05, envMapIntensity: 0.40 },
      cbdWuxingMint: { color: 0xc2dfd2, roughness: 0.74, metalness: 0.0, envMapIntensity: 0.34 },
      cbdWuxingOchre: { color: 0xe4c69a, roughness: 0.76, metalness: 0.0, envMapIntensity: 0.34 },
      cbdStarPedestal: { color: 0xa45646, roughness: 0.72, metalness: 0.04, envMapIntensity: 0.36 },
      cbdPalmFrond: { color: 0x589658, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.26 },
      cbdSignRed: { color: 0xdf4636, roughness: 0.46, metalness: 0.08, envMapIntensity: 0.50 },
      cbdSignGold: { color: 0xe8b848, roughness: 0.26, metalness: 0.58, envMapIntensity: 1.40 },
      cbdFlower: { color: 0xf486b4, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.32 },
      // 阶段 4.3 窑埠古镇与蟠龙山
      ybTileDark: { color: 0x615952, roughness: 0.70, metalness: 0.05, envMapIntensity: 0.40 },
      ybTileMid: { color: 0x807872, roughness: 0.72, metalness: 0.04, envMapIntensity: 0.40 },
      ybRidgeWhite: { color: 0xf6ece0, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.36 },
      ybPlaster: { color: 0xf4ece1, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.34 },
      ybWallCream: { color: 0xe8d0ae, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.34 },
      ybGreyBrick: { color: 0xaba39a, roughness: 0.82, metalness: 0.02, envMapIntensity: 0.32 },
      ybTimberRed: { color: 0x9c3e2e, roughness: 0.58, metalness: 0.04, envMapIntensity: 0.38 },
      ybTimberDark: { color: 0x82563c, roughness: 0.70, metalness: 0.02, envMapIntensity: 0.34 },
      ybStoneLight: { color: 0xdcd5c8, roughness: 0.78, metalness: 0.0, envMapIntensity: 0.28 },
      ybStoneWarm: { color: 0xd4cab8, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.28 },
      ybGold: { color: 0xe8b848, roughness: 0.26, metalness: 0.58, envMapIntensity: 1.40 },
      ybPlaqueBlue: { color: 0x223c60, roughness: 0.40, metalness: 0.16, envMapIntensity: 0.58 },
      ybLanternRed: { color: 0xe84836, roughness: 0.44, metalness: 0.04, envMapIntensity: 0.52 },
      ybFactoryRed: { color: 0xcf6044, roughness: 0.74, metalness: 0.02, envMapIntensity: 0.34 },
      ybCortenRust: { color: 0xb65636, roughness: 0.66, metalness: 0.22, envMapIntensity: 0.50 },
      ybForestDark: { color: 0x48864e, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.26 },
      ybForestMid: { color: 0x64a25e, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.26 },
      // 阶段 4.4 柳州东门城楼 × 明代古城墙
      dmMingBrick: { color: 0x9c9890, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.30 },
      dmMingBrickDark: { color: 0x7c7a78, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.28 },
      dmRidgeRed: { color: 0xd44a38, roughness: 0.54, metalness: 0.04, envMapIntensity: 0.44 },
      // 阶段 4.5 马鞍山 × 鱼峰山
      myGlazedOrange: { color: 0xe47438, roughness: 0.34, metalness: 0.08, envMapIntensity: 0.68 },
      myKarstCliff: { color: 0xd6c2a4, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.28 },
      myGlassDeck: { color: 0x42b4cc, roughness: 0.08, metalness: 0.44, opacity: 0.66, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 2.2 },
      // 阶段 4.7 全城 8 类功能地块
      urbanWallBase: { color: 0xecdcc2, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.32 },
      urbanWallCap: { color: 0xf6ece0, roughness: 0.76, metalness: 0.0, envMapIntensity: 0.34 },
      urbanFenceIron: { color: 0x3e4c5e, roughness: 0.42, metalness: 0.44, envMapIntensity: 0.85 },
      urbanGateArch: { color: 0xf2e4cc, roughness: 0.74, metalness: 0.0, envMapIntensity: 0.36 },
      urbanGateAccent: { color: 0xc8503e, roughness: 0.56, metalness: 0.06, envMapIntensity: 0.44 },
      urbanBarrierRed: { color: 0xdf483a, roughness: 0.46, metalness: 0.08, envMapIntensity: 0.50 },
      urbanGlassBooth: { color: 0x4c94cc, roughness: 0.09, metalness: 0.46, opacity: 0.84, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 2.1 },
      urbanTrackRed: { color: 0xd46246, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.28 },
      urbanTurfGreen: { color: 0x72ac66, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.26 },
      urbanCourtBlue: { color: 0x4084ba, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.32 },
      urbanCourtLine: { color: 0xffffff, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.28 },
      urbanHospitalWhite: { color: 0xf5ece0, roughness: 0.68, metalness: 0.0, envMapIntensity: 0.36 },
      urbanHospitalCross: { color: 0xdf4236, roughness: 0.46, metalness: 0.06, envMapIntensity: 0.50 },
      urbanPlazaLight: { color: 0xdcd5c8, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.28 },
      urbanPlazaWarm: { color: 0xd4cab8, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.28 },
      urbanPlazaDark: { color: 0xc2b6a0, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.26 },
      urbanCanopyWhite: { color: 0xf6eee0, roughness: 0.60, metalness: 0.02, envMapIntensity: 0.36 },
      urbanCanopySteel: { color: 0x4a647c, roughness: 0.36, metalness: 0.48, envMapIntensity: 1.05 },
      urbanParkPath: { color: 0xd4cab8, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.28 },
      urbanParkWood: { color: 0xb47848, roughness: 0.74, metalness: 0.0, envMapIntensity: 0.32 },
      urbanParkTile: { color: 0x3e5c7a, roughness: 0.70, metalness: 0.05, envMapIntensity: 0.40 },
      urbanTreeTrunk: { color: 0x826046, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.28 },
      urbanTreeFoliageLight: { color: 0x6ca864, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.26 },
      urbanTreeFoliageDark: { color: 0x4e8c52, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.26 },
      urbanTreeBauhinia: { color: 0xf486b4, roughness: 0.80, metalness: 0.0, envMapIntensity: 0.30 },
      // 阶段 5 洋紫荆飘瓣与 O2O 玻璃
      bauhiniaPetalPink: { color: 0xf486b4, roughness: 0.80, metalness: 0.0 },
      bauhiniaPetalBlush: { color: 0xffd0e4, roughness: 0.80, metalness: 0.0 },
      bauhiniaPetalMagenta: { color: 0xdc5c94, roughness: 0.80, metalness: 0.0 },
      o2oGlassClear: { color: 0xdff4ff, roughness: 0.06, metalness: 0.08, opacity: 0.24, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.6 },
      o2oWarmInterior: { color: 0xf6e2c0, roughness: 0.74, metalness: 0.0, envMapIntensity: 0.34 },
      glass: { color: 0x5aa4d8, roughness: 0.08, metalness: 0.46, opacity: 0.46, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 2.2 },
      // 'toon' 模式下由屏幕空间 AnimeOutlinePass 统一绘制抗锯齿墨线，此处置 0 且设 visible: false 杜绝双层重影
      outlineLine: { color: 0x271d32, opacity: 0.0 },
      outlineSoft: { color: 0x271d32, opacity: 0.0 },
    },
  },
};

// 全城 fwidth 锐利三渲二材质分组
const PBR_PROFILE_GROUPS = {
  asphalt: [
    'roadAsphalt',
    'roadMinorAsphalt',
  ],
  granite: [
    'roadFootway',
    'roadSidewalk',
    'roadCurb',
    'fqStoneLight',
    'fqStoneWarm',
    'fqStoneDark',
    'cbdPlazaLight',
    'cbdPlazaWarm',
    'ybStoneLight',
    'ybStoneWarm',
    'urbanPlazaLight',
    'urbanPlazaWarm',
    'urbanPlazaDark',
    'urbanParkPath',
  ],
  grass: [
    'parkTerrace',
    'terrainMountain',
    'urbanTurfGreen',
    'fqFoliage',
    'ybForestDark',
    'ybForestMid',
    'urbanTreeFoliageLight',
    'urbanTreeFoliageDark',
    'cbdPalmFrond',
  ],
  concrete: [
    'plinthWall',
    'plinthRim',
    'plinthUnder',
    'buildingRoof',
    'bridgeConcrete',
    'bridgeTowerWhite',
    'bridgeCream',
    'fqTowerWhite',
    'fqPortalUpper',
    'cbdBubugaoCream',
    'cbdBubugaoStone',
    'cbdWuxingMint',
    'cbdWuxingOchre',
    'urbanWallBase',
    'urbanWallCap',
    'urbanGateArch',
    'urbanHospitalWhite',
    'urbanCanopyWhite',
    'o2oWarmInterior',
  ],
  facade: [
    'buildingPrimary',
    'buildingSecondary',
    'buildingAccent',
    'cbdQilouPlaster',
    'ybPlaster',
    'ybWallCream',
  ],
  rooftile: [
    'buildingPitchedRoof',
    'cbdQilouRoof',
    'ybTileDark',
    'ybTileMid',
    'myGlazedOrange',
    'urbanParkTile',
  ],
  stone: [
    'embankmentWall',
    'embankmentBase',
    'embankmentCoping',
    'bridgePier',
    'fqPortalMasonry',
    'ybGreyBrick',
    'ybFactoryRed',
    'dmMingBrick',
    'dmMingBrickDark',
    'myKarstCliff',
    'cbdStarPedestal',
    'riverBed',
  ],
  // 金属 / 漆面硬切动漫高光组（钢拱、桁架、拉索、灯杆、护栏、金匾）
  animeCelMetal: [
    'embankmentRailing',
    'roadGrate',
    'roadGuardrail',
    'roadLampPole',
    'roadLampHead',
    'bridgeArchAccent',
    'bridgeCable',
    'bridgeSteelTruss',
    'bridgeRailing',
    'bridgeCapTeal',
    'bridgeGoldPlaque',
    'fqBronzeFrame',
    'fqMetalDark',
    'fqRailingGreen',
    'cbdDiwangRefuge',
    'cbdDiwangTrim',
    'cbdBubugaoAccent',
    'cbdBubugaoSilver',
    'cbdSignGold',
    'ybGold',
    'urbanFenceIron',
    'urbanCanopySteel',
  ],
  // 其余纯色赛璐璐构件组
  animeCelSolid: [
    'bridgeOrangeTrim',
    'bridgeRailRed',
    'fqPortalAccentRed',
    'fqCanopyWhite',
    'fqCanopyBlue',
    'fqCanopyAmber',
    'fqWood',
    'cbdScreenDark',
    'cbdSignRed',
    'cbdFlower',
    'ybRidgeWhite',
    'ybTimberRed',
    'ybTimberDark',
    'ybPlaqueBlue',
    'ybLanternRed',
    'ybCortenRust',
    'dmRidgeRed',
    'urbanGateAccent',
    'urbanBarrierRed',
    'urbanTrackRed',
    'urbanCourtBlue',
    'urbanHospitalCross',
    'urbanParkWood',
    'urbanTreeTrunk',
    'urbanTreeBauhinia',
  ],
  glassOffice: [
    'fqBronzeGlass',
    'fqTowerGlass',
    'cbdDiwangGlass',
    'cbdBubugaoCrystalGlass',
  ],
  // 方案 B 顶点色建筑多样性着色分组（uPbrMix 门控顶点色：toon 彩绘 / clay 零重编译纯白）
  facadeVC: [
    'buildingPrimaryVC',
    'buildingFarVC',
    'buildingSecondaryVC',
  ],
  roofVC: [
    'buildingRoofVC',
  ],
  glassOfficeVC: [
    'buildingGlassVC',
  ],
  signageVC: [
    'buildingSignageVC',
  ],
};

const PBR_PROFILE_CONFIG = {
  asphalt: {
    texKey: 'asphalt',
    bumpKey: 'asphaltBump',
    scale: 0.125,
    strength: 0.78,
    roughMod: 0.10,
    lumaBase: 0.106,
    specStrength: 0.14,
    specThresh: 0.90,
    isVerticalArch: false,
    wetSheenScale: 1.0,
  },
  granite: {
    texKey: 'granite',
    bumpKey: 'graniteBump',
    scale: 0.22,
    strength: 0.80,
    roughMod: 0.08,
    lumaBase: 0.66,
    specStrength: 0.0,
    specThresh: 0.92,
    isVerticalArch: false,
    wetSheenScale: 0.90,
  },
  grass: {
    texKey: 'grass',
    bumpKey: 'grassBump',
    scale: 0.060,
    strength: 0.66,
    roughMod: 0.08,
    lumaBase: 0.31,
    specStrength: 0.0,
    specThresh: 0.92,
    isVerticalArch: false,
    wetSheenScale: 0.0,
  },
  concrete: {
    texKey: 'concrete',
    bumpKey: 'concreteBump',
    scale: 0.072,
    strength: 0.42,
    roughMod: 0.08,
    lumaBase: 0.74,
    specStrength: 0.0,
    specThresh: 0.92,
    isVerticalArch: true,
    wetSheenScale: 0.42,
  },
  facade: {
    texKey: 'facade',
    bumpKey: 'facadeBump',
    scale: 0.064,
    strength: 0.68,
    roughMod: 0.48,
    lumaBase: 0.76,
    specStrength: 0.08,
    specThresh: 0.92,
    isVerticalArch: true,
    wetSheenScale: 0.18,
  },
  rooftile: {
    texKey: 'rooftile',
    bumpKey: 'rooftileBump',
    scale: 0.135,
    strength: 0.60,
    roughMod: 0.10,
    lumaBase: 0.46,
    specStrength: 0.12,
    specThresh: 0.90,
    isVerticalArch: true,
    wetSheenScale: 0.45,
  },
  stone: {
    texKey: 'stone',
    bumpKey: 'stoneBump',
    scale: 0.105,
    strength: 0.54,
    roughMod: 0.10,
    lumaBase: 0.62,
    specStrength: 0.0,
    specThresh: 0.92,
    isVerticalArch: true,
    wetSheenScale: 0.48,
  },
};

// 公共 GLSL 顶点与片元辅助块（严格兼容 Three.js r160–r180 WebGL2，支持 InstancedMesh 与 BatchedMesh）
const GLSL_VERTEX_DECLS = /* glsl */ `
varying vec3 vPbrWorldPos;
varying vec3 vPbrWorldNormal;
`;

const GLSL_VERTEX_WORLD_CALC = /* glsl */ `
vec4 pbrWp = vec4( transformed, 1.0 );
vec3 pbrWn = objectNormal;
#ifdef USE_BATCHING
  pbrWp = batchingMatrix * pbrWp;
  pbrWn = mat3( batchingMatrix ) * pbrWn;
#endif
#ifdef USE_INSTANCING
  pbrWp = instanceMatrix * pbrWp;
  pbrWn = mat3( instanceMatrix ) * pbrWn;
#endif
pbrWp = modelMatrix * pbrWp;
vPbrWorldPos = pbrWp.xyz;
vec3 pbrWnWorld = mat3( modelMatrix ) * pbrWn;
float pbrWnLen = length( pbrWnWorld );
vPbrWorldNormal = pbrWnLen > 1e-5 ? ( pbrWnWorld / pbrWnLen ) : vec3( 0.0, 1.0, 0.0 );
`;

// 顶点色 uPbrMix 门控片元块：clay 模式（uPbrMix == 0）自动忽略顶点色，保持 100% 纯净建筑白膜且零重编译！
const GLSL_VC_COLOR_FRAGMENT = /* glsl */ `
#if defined( USE_COLOR_ALPHA )
  diffuseColor *= mix( vec4( 1.0 ), vColor, clamp( uPbrMix, 0.0, 1.0 ) );
#elif defined( USE_COLOR )
  diffuseColor.rgb *= mix( vec3( 1.0 ), vColor, clamp( uPbrMix, 0.0, 1.0 ) );
#endif
`;

const GLSL_FRAGMENT_HELPERS = /* glsl */ `
uniform float uPbrMix;
uniform float uNightFactor;
uniform float uNightGlow;
uniform float uRainWetness;
uniform float uRainIntensity;
uniform float uWeatherTime;
uniform vec3 uSunDir;
uniform vec3 uShadowTint;
uniform float uNightAlbedoDim;
uniform float uOccupiedWindows;
uniform float uNightFloor;
#ifndef CITY_LIGHT_N
#define CITY_LIGHT_N 24
#endif
uniform vec4 uCityLightPos[ CITY_LIGHT_N ];
uniform vec4 uCityLightCol[ CITY_LIGHT_N ];
uniform float uCityLightOn;
varying vec3 vPbrWorldPos;
varying vec3 vPbrWorldNormal;

vec3 pbr_safeNormalize( vec3 v ) {
  float l = length( v );
  return l > 1e-5 ? ( v / l ) : vec3( 0.0, 1.0, 0.0 );
}

float pbr_cityLight_band( float f ) {
  // 日漫式分层光圈：三圈带软边的亮度台阶，叠一点平滑衰减
  float b = smoothstep( 0.015, 0.05, f ) * 0.30 + smoothstep( 0.16, 0.22, f ) * 0.32 + smoothstep( 0.48, 0.56, f ) * 0.38;
  return mix( f, b, 0.38 );
}
vec3 pbr_cityLight( vec3 p, vec3 n ) {
  vec3 acc = vec3( 0.0 );
  if ( uCityLightOn < 0.001 ) return acc;
  for ( int i = 0; i < CITY_LIGHT_N; i++ ) {
    vec4 L = uCityLightPos[ i ];
    if ( L.w <= 0.0 ) continue;
    vec3 d = L.xyz - p;
    float distSq = dot( d, d );
    if ( distSq >= L.w * L.w ) continue;
    float dist = sqrt( distSq );
    vec3 l = d / max( dist, 1e-3 );
    float ndl = dot( n, l );
    float wrap = clamp( ( ndl + 0.30 ) / 1.30, 0.0, 1.0 );
    float x = dist / L.w;
    float f = 1.0 - x * x;
    f *= f;
    acc += uCityLightCol[ i ].rgb * pbr_cityLight_band( f ) * mix( 0.18, 1.0, wrap );
  }
  return acc * uCityLightOn;
}

float pbr_hash21( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}

float pbr_vnoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = pbr_hash21( i );
  float b = pbr_hash21( i + vec2( 1.0, 0.0 ) );
  float c = pbr_hash21( i + vec2( 0.0, 1.0 ) );
  float d = pbr_hash21( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

vec3 pbr_triplanarWeights( vec3 wn ) {
  vec3 w = pow( abs( wn ), vec3( 4.0 ) );
  return w / max( w.x + w.y + w.z, 0.0001 );
}

#ifdef LZ_LOW_QUALITY
vec2 pbr_dominantUv( vec3 wp, vec3 w, float sc ) {
  if ( w.y >= w.x && w.y >= w.z ) return wp.xz * sc;
  if ( w.x >= w.z ) return wp.zy * sc;
  return wp.xy * sc;
}

vec3 pbr_triplanarRGB( sampler2D tex, vec3 wp, vec3 w, float sc ) {
  return texture2D( tex, pbr_dominantUv( wp, w, sc ) ).rgb;
}

float pbr_triplanarR( sampler2D tex, vec3 wp, vec3 w, float sc ) {
  return texture2D( tex, pbr_dominantUv( wp, w, sc ) ).r;
}
#else
vec3 pbr_triplanarRGB( sampler2D tex, vec3 wp, vec3 w, float sc ) {
  vec3 cx = texture2D( tex, wp.zy * sc ).rgb;
  vec3 cy = texture2D( tex, wp.xz * sc ).rgb;
  vec3 cz = texture2D( tex, wp.xy * sc ).rgb;
  return cx * w.x + cy * w.y + cz * w.z;
}

float pbr_triplanarR( sampler2D tex, vec3 wp, vec3 w, float sc ) {
  float cx = texture2D( tex, wp.zy * sc ).r;
  float cy = texture2D( tex, wp.xz * sc ).r;
  float cz = texture2D( tex, wp.xy * sc ).r;
  return cx * w.x + cy * w.y + cz * w.z;
}
#endif

vec3 pbr_archBaseAOAndWarmGrad( float wy, float wallFactor ) {
  float baseT = smoothstep( -0.6, 4.5, wy );
  vec3 baseAO = mix( vec3( 0.85, 0.83, 0.81 ), vec3( 1.0 ), baseT );
  float topT = smoothstep( 4.5, 44.0, wy );
  vec3 topWarm = mix( vec3( 1.0 ), vec3( 1.07, 1.05, 1.01 ), topT );
  vec3 groundAO = mix( vec3( 0.90, 0.89, 0.88 ), vec3( 1.0 ), smoothstep( -2.2, 0.5, wy ) );
  return mix( groundAO, baseAO, wallFactor ) * topWarm;
}

vec3 pbr_buildingContactAndNuance( vec3 wp, vec3 wn, float wallFactor ) {
  // 1. 清透建筑落地接触阴影（0..2.2m 紧贴街面，柔和延展至 3.4m，稳固接地不发脏）
  float skirtTight = smoothstep( -1.1, 2.2, wp.y );
  float skirtWide = smoothstep( -0.4, 3.4, wp.y );
  vec3 groundContact = mix( vec3( 0.79, 0.79, 0.82 ), vec3( 1.0 ), skirtTight * 0.74 + skirtWide * 0.26 );
  groundContact = mix( vec3( 1.0 ), groundContact, wallFactor );
  // 2. 挑檐/骑楼/凸出阳台底面清透天光暗影 (wn.y < -0.25)
  float undersideMask = smoothstep( -0.22, -0.78, wn.y );
  vec3 undersideAO = mix( vec3( 1.0 ), vec3( 0.76, 0.79, 0.86 ), undersideMask );
  // 3. 逐栋世界坐标低频微色差（±4% 明度与柔和冷暖偏移，保持统一明快日漫色系）
  vec2 bCell = floor( wp.xz * 0.048 );
  float bVal = pbr_hash21( bCell + vec2( 3.1, 7.7 ) );
  float bWarm = pbr_hash21( bCell * 1.73 + vec2( 11.4, 2.9 ) );
  float valShift = mix( 0.96, 1.04, bVal );
  float wt = ( bWarm - 0.5 ) * 2.0;
  vec3 warmShift = vec3( 1.0 + wt * 0.022, 1.0 + wt * 0.006, 1.0 - wt * 0.020 );
  return groundContact * undersideAO * warmShift * valShift;
}

void pbr_cityLightAsphaltCombined(
  vec3 wp, vec3 wn, vec3 wetN, vec3 viewDir, float dampMask, bool doSpec,
  out vec3 outDiff, out vec3 outSpec
) {
  outDiff = vec3( 0.0 );
  outSpec = vec3( 0.0 );
  if ( uCityLightOn < 0.001 ) return;
  float specExp = mix( 28.0, 76.0, dampMask );
  float specGain = mix( 0.28, 1.05, dampMask );
  for ( int i = 0; i < CITY_LIGHT_N; i++ ) {
    vec4 L = uCityLightPos[ i ];
    if ( L.w <= 0.0 ) continue;
    vec3 d = L.xyz - wp;
    float maxR = doSpec ? ( L.w * 1.55 ) : L.w;
    float distSq = dot( d, d );
    if ( distSq >= maxR * maxR ) continue;
    float dist = sqrt( distSq );
    vec3 lDir = d / max( dist, 1e-3 );
    vec3 lCol = uCityLightCol[ i ].rgb;
    if ( dist < L.w ) {
      float ndl = dot( wn, lDir );
      float wrap = clamp( ( ndl + 0.30 ) / 1.30, 0.0, 1.0 );
      float x = dist / L.w;
      float f = 1.0 - x * x;
      f *= f;
      outDiff += lCol * pbr_cityLight_band( f ) * mix( 0.18, 1.0, wrap );
    }
    if ( doSpec ) {
      vec3 hVec = pbr_safeNormalize( lDir + viewDir );
      // 沿道路平面优雅拉长路灯与临街橱窗湿润高光条纹（零额外灯光）
      vec3 hAniso = pbr_safeNormalize( vec3( hVec.x * 1.24, hVec.y * 0.82, hVec.z * 1.24 ) );
      float nh = max( dot( wetN, hAniso ), 0.0 );
      float spec = pow( nh, specExp );
      float xS = dist / maxR;
      float atten = 1.0 - xS * xS;
      atten *= atten;
      outSpec += lCol * spec * atten * specGain;
    }
  }
  outDiff *= uCityLightOn;
  outSpec *= uCityLightOn;
}

float pbr_puddleRipples( vec2 xz, float t, float camDist ) {
  float distFade = 1.0 - smoothstep( 16.0, 64.0, camDist );
  if ( distFade <= 0.001 ) return 0.0;
  float acc = 0.0;

  // Layer 1: organic jittered raindrop ripples (sparse duty cycle + pow(1-phase, 2.2) delicate decay)
  vec2 g1 = xz * 1.12;
  vec2 id1 = floor( g1 );
  vec2 lv1 = fract( g1 ) - 0.5;
  float h1 = pbr_hash21( id1 );
  float h1b = pbr_hash21( id1 + vec2( 17.3, 41.9 ) );
  float h1c = pbr_hash21( id1 + vec2( 31.1, 7.7 ) );
  vec2 ctr1 = ( vec2( h1, h1b ) - 0.5 ) * 0.56;
  float rawCyc1 = fract( t * ( 0.72 + h1 * 0.48 ) + h1c );
  float phase1 = rawCyc1 / 0.62;
  if ( phase1 < 1.0 ) {
    float r1 = length( lv1 - ctr1 );
    float rad1 = phase1 * 0.24;
    float fade1 = pow( 1.0 - phase1, 2.2 ) * smoothstep( 0.0, 0.14, phase1 );
    float ring1 = exp( -pow( ( r1 - rad1 ) * 30.0, 2.0 ) ) * fade1 * mix( 0.55, 1.0, h1c );
    acc += ring1;
  }

  // Layer 2: rotated domain eliminates any square-lattice regularity
  vec2 rotXZ = vec2( xz.x * 0.80 - xz.y * 0.60, xz.x * 0.60 + xz.y * 0.80 );
  vec2 g2 = rotXZ * 1.62 + vec2( 13.7, 7.1 );
  vec2 id2 = floor( g2 );
  vec2 lv2 = fract( g2 ) - 0.5;
  float h2 = pbr_hash21( id2 + vec2( 5.3, 19.1 ) );
  float h2b = pbr_hash21( id2 + vec2( 29.7, 3.4 ) );
  float h2c = pbr_hash21( id2 + vec2( 11.9, 43.2 ) );
  vec2 ctr2 = ( vec2( h2, h2b ) - 0.5 ) * 0.56;
  float rawCyc2 = fract( t * ( 0.90 + h2 * 0.54 ) + h2c );
  float phase2 = rawCyc2 / 0.58;
  if ( phase2 < 1.0 ) {
    float r2 = length( lv2 - ctr2 );
    float rad2 = phase2 * 0.22;
    float fade2 = pow( 1.0 - phase2, 2.2 ) * smoothstep( 0.0, 0.14, phase2 );
    float ring2 = exp( -pow( ( r2 - rad2 ) * 32.0, 2.0 ) ) * fade2 * mix( 0.50, 1.0, h2b );
    acc += ring2 * 0.68;
  }

  return clamp( acc, 0.0, 1.1 ) * distFade;
}
`;

/**
 * 构建 `fwidth` 锐利 2–3 阶日式赛璐璐光照注入块：
 * - `fwidth(dotNL)` 抗锯齿锐利明暗交界线，将物体暗面与地面投影无缝统一为明澈动漫蓝紫影 `vec3(0.75, 0.82, 1.06)`
 * - 暖金亮部 `vec3(1.08, 1.03, 0.94)`
 * - 金属/沥青硬切动漫高光 + 受光菲涅尔轮廓亮边
 * - 蓝调夜晚保留深靛蓝建筑轮廓体量（绝不死黑）
 * - `uPbrMix == 0`（'clay' 白膜）时 100% 旁路！
 */
function buildFwidthAnimeCelLightingChunk(opts = {}) {
  const {
    specStrength = 0.0,
    specThresh = 0.90,
    rimStrength = 0.24,
    isMetal = false,
    isAsphalt = false,
    isArchFacade = false,
    streetWashScale = 0.85,
    wetSheenScale = 0.0,
    useTerrainFlatMask = false,
  } = opts;

  const specStr = specStrength.toFixed(3);
  const specThr = specThresh.toFixed(3);
  const rimStr = rimStrength.toFixed(3);
  const washStr = streetWashScale.toFixed(3);
  const wetStr = wetSheenScale.toFixed(3);
  const wetFlatExpr = useTerrainFlatMask ? ' * pbrTerrainFlatMask' : '';
  const indirectTint = isMetal
    ? 'vec3( 0.74, 0.81, 1.02 )'
    : isAsphalt
      ? 'vec3( 0.89, 0.90, 0.96 )'
      : isArchFacade
        ? 'vec3( 0.80, 0.86, 1.07 )'
        : 'vec3( 0.82, 0.87, 1.06 )';
  const nightShadowTint = isAsphalt ? 'vec3( 0.34, 0.40, 0.56 )' : 'vec3( 0.27, 0.37, 0.66 )';
  const litTint = isMetal
    ? 'vec3( 1.10, 1.08, 1.04 )'
    : isAsphalt
      ? 'vec3( 1.04, 1.02, 0.98 )'
      : isArchFacade
        ? 'vec3( 1.07, 1.03, 0.94 )'
        : 'vec3( 1.06, 1.02, 0.95 )';
  const rimCol = isMetal ? 'vec3( 0.92, 0.97, 1.00 )' : 'vec3( 1.00, 0.96, 0.88 )';
  const cityLightAndAsphaltBlock = isAsphalt
    ? /* glsl */ `
  // 5b + 6. 沥青合并单次 24 盏城市局部灯光循环（同时计算漫反射与黄昏/蓝调夜晚路灯高光条纹，数学完全等价、ALU 减半）
  float asphDusk = smoothstep( 0.18, 0.88, pbrNight );
  bool doAsphSpec = asphDusk > 0.01 && pbrUpward > 0.55;
  float dampMask = doAsphSpec ? clamp( max( pbrAsphaltPatch, uRainWetness * 0.85 ), 0.0, 1.0 ) : 0.0;
  vec3 wetN = doAsphSpec
    ? pbr_safeNormalize( pbrWn + vec3( ( pbrBumpVal - 0.5 ) * 0.10, 0.0, ( pbr_vnoise( vPbrWorldPos.xz * 1.20 ) - 0.5 ) * 0.08 ) )
    : pbrWn;
  vec3 asphCityDiff;
  vec3 lampSpec;
  pbr_cityLightAsphaltCombined( vPbrWorldPos, pbrWn, wetN, pbrViewDir, dampMask, doAsphSpec, asphCityDiff, lampSpec );
  if ( doAsphSpec ) {
    float wetNdv = max( dot( wetN, pbrViewDir ), 0.0 );
    float wetFres = pow( 1.0 - wetNdv, 3.4 );
    float sunsetBand = smoothstep( 0.16, 0.48, pbrNight ) * ( 1.0 - smoothstep( 0.55, 0.90, pbrNight ) );
    float neonPatch = smoothstep( 0.42, 0.80, pbr_vnoise( vPbrWorldPos.xz * 0.082 + vec2( 5.4, 9.1 ) ) );
    vec3 duskSkyRefl = vec3( 0.84, 0.52, 0.40 ) * 0.36;
    vec3 nightSkyRefl = mix( vec3( 0.06, 0.13, 0.26 ) * 0.36, vec3( 0.92, 0.58, 0.22 ) * 0.42, neonPatch * 0.52 );
    vec3 horizonSheen = mix( nightSkyRefl, duskSkyRefl, sunsetBand * 0.85 ) * wetFres * mix( 0.20, 0.62, dampMask );
    reflectedLight.directSpecular += ( lampSpec * ( 0.36 + 0.64 * wetFres ) + horizonSheen ) * asphDusk * pbrUpward * pbrMix;
  }
  reflectedLight.directDiffuse += asphCityDiff * diffuseColor.rgb * pbrMix;
`
    : /* glsl */ `
  // 6. 城市局部灯光（路灯 / 橱窗）：独立于月光重塑，直接按材质本色受光
  reflectedLight.directDiffuse += pbr_cityLight( vPbrWorldPos, pbrWn ) * diffuseColor.rgb * pbrMix;
`;

  return /* glsl */ `
if ( pbrMix > 0.001 ) {
  vec3 pbrSun = pbr_safeNormalize( uSunDir );
  vec3 pbrViewDir = pbr_safeNormalize( cameraPosition - vPbrWorldPos );
  float pbrNdotL = dot( pbrWn, pbrSun );
  float pbrUpward = smoothstep( 0.65, 0.92, pbrWn.y );
  float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );

  // 1. 柔和抗锯齿 2–3 阶剧场动画赛璐璐明暗交界线（拒绝生硬塑料感）
  float celFw = clamp( fwidth( pbrNdotL ) * 1.35, 0.025, 0.075 );
  float celLitBand = smoothstep( 0.08 - celFw, 0.08 + celFw, pbrNdotL );
  float celHighBand = smoothstep( 0.62 - celFw, 0.62 + celFw, pbrNdotL );

  // 检测 Three.js 真实阴影贴图投影可见度，使物体背光暗面与地面投影无缝统一为通透长春花蓝影！
  float diffLum = max( dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) ), 0.04 );
  float directLum = dot( reflectedLight.directDiffuse, vec3( 0.299, 0.587, 0.114 ) );
  float castVis = smoothstep( 0.02, 0.16, directLum / diffLum );
  float litMask = celLitBand * castVis;

  // 暖奶油亮部 vec3(1.06, 1.02, 0.95) + 清晰中调 0.88 + 暗面柔和过渡入通透天蓝冷影
  vec3 celTone = mix( vec3( 0.0 ), vec3( 0.88 ), celLitBand );
  celTone = mix( celTone, ${litTint}, celHighBand );
  // 直射包含轮廓光。太阳掠过墙面时，除以很小的余弦会把侧面的白墙抬成一整片纯白。
  float denom = max( pbrNdotL, 0.226 );
  vec3 reshapedDirect = ( reflectedLight.directDiffuse / denom ) * celTone * 0.96;
  reflectedLight.directDiffuse = mix( reflectedLight.directDiffuse, reshapedDirect, ( 1.0 - deepNight * 0.65 ) * pbrMix );
  // 夜晚压低直射月光残留灰感并带入清澈蓝靛月色
  reflectedLight.directDiffuse *= mix( vec3( 1.0 ), vec3( 0.55, 0.69, 0.98 ), deepNight * pbrMix );

  // 2. 通透诗意动漫冷蓝紫阴影（沥青路面收敛 ~35% 冷蓝溢出，呈现沉稳炭灰而非蓝色跑道）
  vec3 baseShadowTint = mix( ${indirectTint}, ${nightShadowTint}, deepNight );
  float inShadow = 1.0 - litMask;
  reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), baseShadowTint, mix( ${isAsphalt ? '0.28' : '0.45'}, ${isAsphalt ? '0.68' : '1.0'}, max( inShadow, deepNight * uNightAlbedoDim ) ) * pbrMix );

  // 蓝调夜晚深靛蓝轮廓托底（近街面保持约 +15% 清透宝蓝暖色平衡，梦幻不浑浊）
  if ( deepNight > 0.01 ) {
    float skyFacing = clamp( pbrWn.y * 0.5 + 0.5, 0.0, 1.0 );
    float heightSil = smoothstep( 6.0, 120.0, vPbrWorldPos.y );
    float nearSurface = 1.0 - smoothstep(22.0, 125.0, length(cameraPosition - vPbrWorldPos));
    vec3 blueHourSil = mix( vec3( 0.012, 0.022, 0.050 ), vec3( 0.028, 0.050, 0.106 ), skyFacing * 0.55 + heightSil * 0.45 );
    // 近景保留清透材质本色与温润蓝调微光；远处保持浪漫蓝调天际线剪影。
    vec3 streetFill = (vec3(0.023, 0.028, 0.042) + diffuseColor.rgb * vec3(0.16, 0.17, 0.195)) * mix(0.78, 1.22, skyFacing);
    blueHourSil = mix(blueHourSil, streetFill, nearSurface);
    reflectedLight.indirectDiffuse = max( reflectedLight.indirectDiffuse, blueHourSil * uNightFloor * ( 0.72 + 0.28 * ( 1.0 - pbrUpward ) ) * deepNight * pbrMix );

    // 底层路灯暖金洗墙光（y < 14m）：自下而上的温暖琥珀路灯漫反射泛光，呈现“下暖上深”高级都市夜景！
    if ( ${washStr} > 0.001 ) {
      // 远景保留烘托轮廓的暖光，走近后由实际灯位为表面着色。
      float distantWash = 1.0 - 0.88 * nearSurface;
      float washH = distantWash * (1.0 - smoothstep(0.5, 14.0, vPbrWorldPos.y)) * smoothstep( -3.0, -0.2, vPbrWorldPos.y );
      float lampPool = 0.72 + 0.28 * pbr_vnoise( vPbrWorldPos.xz * 0.045 );
      float wallOrCurb = mix( 0.48, 1.0, 1.0 - pbrUpward );
      vec3 streetWash = vec3( 0.40, 0.22, 0.08 ) * ( washH * lampPool * wallOrCurb * deepNight * ${washStr} );
      reflectedLight.indirectDiffuse += streetWash * mix( vec3( 0.46 ), diffuseColor.rgb * 1.90, 0.45 ) * pbrMix;
    }
  }

  // 3. 金属 / 沥青 / 屋顶硬切动漫高光带
  if ( ${specStr} > 0.001 ) {
    vec3 pbrHalf = pbr_safeNormalize( pbrSun + pbrViewDir );
    float pbrNH = max( dot( pbrWn, pbrHalf ), 0.0 );
    float celSpecBand = smoothstep( ${specThr} - 0.016, ${specThr} + 0.016, pbrNH ) * litMask;
    reflectedLight.directSpecular = mix(
      reflectedLight.directSpecular,
      vec3( 1.0, 0.98, 0.94 ) * ( celSpecBand * ${specStr} * ( 1.0 - deepNight * 0.78 ) ),
      0.85 * pbrMix
    );
  }

  // 4. 受光动漫菲涅尔轮廓亮边（pow(1 - NdotV, 3)）
  float pbrNdv = max( dot( pbrWn, pbrViewDir ), 0.0 );
  float pbrFresnel = pow( 1.0 - pbrNdv, 3.0 );
  float celRimBand = smoothstep( 0.36, 0.44, pbrFresnel ) * litMask * ( 1.0 - pbrUpward * 0.68 );
  vec3 dayRim = ${rimCol} * ( celRimBand * ${rimStr} * ( 1.0 - deepNight * 0.80 ) );
  vec3 nightRim = vec3( 0.26, 0.46, 0.84 ) * ( smoothstep( 0.46, 0.70, pbrFresnel ) * ( 1.0 - pbrUpward * 0.55 ) * 0.08 * deepNight );
  reflectedLight.directSpecular += ( dayRim + nightRim ) * pbrMix;

  // 5. 零额外 Draw Call 雨后湿润路面/广场水洼倒影与雨滴涟漪（深邃吸光沥青 + 有机水洼 + 陡峭掠射菲涅尔，彻底根除发白！）
  if ( ${wetStr} > 0.001 && uRainWetness > 0.01 && pbrUpward > 0.01 ) {
    float wet = clamp( uRainWetness, 0.0, 1.0 ) * ${wetStr} * pbrUpward${wetFlatExpr};
    float wetDarken = mix( 1.0, ${isAsphalt ? '0.56' : '0.74'}, wet );
    reflectedLight.directDiffuse *= wetDarken;
    reflectedLight.indirectDiffuse *= wetDarken;

    float puddleNoise = pbr_vnoise( vPbrWorldPos.xz * 0.13 ) * 0.65 + pbr_vnoise( vPbrWorldPos.xz * 0.31 + vec2( 7.3, 13.9 ) ) * 0.35;
    float puddleMask = smoothstep( 0.36, 0.78, puddleNoise );
    float wetFres = pow( 1.0 - pbrNdv, 3.6 );
    float wetGlint = wetFres * wet * puddleMask;

    float amberPatch = smoothstep( 0.42, 0.80, pbr_vnoise( vPbrWorldPos.xz * 0.075 + vec2( 4.2, 8.7 ) ) );
    vec3 dayStormRefl = vec3( 0.22, 0.33, 0.46 ) * 0.50;
    vec3 nightObsidianRefl = vec3( 0.05, 0.12, 0.25 ) * 0.44;
    vec3 nightAmberRefl = vec3( 0.95, 0.56, 0.18 ) * 0.56;
    vec3 nightWetRefl = mix( nightObsidianRefl, nightAmberRefl, amberPatch * 0.58 );
    vec3 wetReflCol = mix( dayStormRefl, nightWetRefl, deepNight );
    float sunsetBand = smoothstep( 0.15, 0.48, pbrNight ) * ( 1.0 - smoothstep( 0.55, 0.88, pbrNight ) );
    vec3 sunsetWetRefl = mix( vec3( 0.36, 0.32, 0.48 ) * 0.52, vec3( 0.78, 0.46, 0.38 ) * 0.54, amberPatch * 0.55 );
    wetReflCol = mix( wetReflCol, sunsetWetRefl, sunsetBand * 0.70 );

    vec3 rippleGlint = vec3( 0.0 );
    float ripplePuddleMask = smoothstep( 0.46, 0.80, puddleNoise );
    if ( uRainIntensity > 0.06 && ripplePuddleMask > 0.02 ) {
      float camDist = length( cameraPosition - vPbrWorldPos );
      float rip = pbr_puddleRipples( vPbrWorldPos.xz, uWeatherTime, camDist );
      float ripWeight = clamp( uRainIntensity, 0.0, 1.0 ) * ripplePuddleMask * wet * ( 0.18 + 0.82 * pow( 1.0 - pbrNdv, 2.2 ) );
      vec3 ripCol = mix(
        vec3( 0.52, 0.66, 0.82 ),
        mix( vec3( 0.36, 0.54, 0.82 ), vec3( 0.96, 0.64, 0.28 ), amberPatch * 0.52 ),
        deepNight
      );
      rippleGlint = ripCol * ( rip * ripWeight * 0.16 );
    }

    reflectedLight.directSpecular += ( wetReflCol * wetGlint + rippleGlint ) * pbrMix;
  }
  ${cityLightAndAsphaltBlock}
}
`;
}

export class ClayToonMaterialLibrary {
  constructor(options = {}) {
    const rawTier =
      typeof options?.qualityTier === 'string' ? options.qualityTier.trim().toLowerCase() : 'high';
    this.qualityTier = rawTier === 'mobile' || rawTier === 'balanced' ? rawTier : 'high';
    this._isLowQualityShader = this.qualityTier === 'mobile';
    this._patchedMaterials = new Set();

    this.mode = 'toon';
    this._timeOfDay = 'day';
    this.materials = {};
    this._listeners = new Set();
    this._nightListeners = new Set();

    // 共享三渲二着色器 Uniform（uNightFactor 与 uNightGlow 双向同步）
    this.pbrUniforms = {
      uPbrMix: { value: this.mode === 'toon' ? 1.0 : 0.0 },
      uNightFactor: { value: 0.0 },
      uNightGlow: { value: 0.0 },
      uRainWetness: { value: 0.0 },
      uRainIntensity: { value: 0.0 },
      uWeatherTime: { value: 0.0 },
      uSunDir: { value: new THREE.Vector3(-0.62, 0.48, 0.62).normalize() },
      uShadowTint: { value: new THREE.Color(0x4f6ca8) },
      // 夜间材质压暗强度：1 = 旧版统一蓝灰滤镜，越小越保留材质本色，暗部改由光照不足体现
      uNightAlbedoDim: { value: 1.0 },
      uOccupiedWindows: { value: 1.0 },
      uParkLawn: { value: null },
      uParkExtent: { value: new THREE.Vector4() },
      // 夜间建筑轮廓保底亮度倍率（防止死黑，但过高会给全城铺一层均匀蓝灰）
      uNightFloor: { value: 1.0 },
      // 城市局部灯光场（固定 24 槽位，xyz = 位置，w = 照射半径；颜色 rgb 已乘强度）
      uCityLightPos: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
      uCityLightPosV: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
      uCityLightCol: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
      uCityLightOn: { value: 0.0 },
    };

    const tierAniso = this.qualityTier === 'mobile' ? 2 : this.qualityTier === 'balanced' ? 4 : 8;
    this._hwMaxAnisotropy = 8;
    this._maxAnisotropy = tierAniso;

    // 按画质档位生成日式三渲二程序纹理（PC high/balanced: 1024²/512²，mobile: 512²/256²）
    const pbrSet = createUrbanPBRTextureSet({
      qualityTier: this.qualityTier,
      anisotropy: tierAniso,
    });
    this.pbrTextures = pbrSet.textures;
    this._pbrReady = pbrSet.ready;
    this._ensurePbrPopulated = pbrSet.ensurePopulated;
    this._rebuildPbrTextures = pbrSet.rebuild;
    this.applyMaxAnisotropy(tierAniso);
    this.whenTexturesReady = () => pbrSet.whenTexturesReady();
    if (typeof pbrSet.whenTexturesReady === 'function') {
      pbrSet.whenTexturesReady().then(() => this.applyMaxAnisotropy(this._maxAnisotropy)).catch(() => {});
    }
    this._disposePbrTextures = pbrSet.dispose;

    this._initMaterials();
    this._applyUrbanPBRShaders();
  }

  _trackPatchedMaterial(mat) {
    if (!mat) return () => {};
    this._patchedMaterials.add(mat);
    return () => {
      this._patchedMaterials.delete(mat);
    };
  }

  _getQualityDefinePrefix() {
    return this._isLowQualityShader ? '#define LZ_LOW_QUALITY 1\n#define CITY_LIGHT_N 8\n' : '';
  }

  setQualityTier(tier, hwMaxAnisotropy = null, opts = {}) {
    const next = tier === 'mobile' ? 'mobile' : tier === 'balanced' ? 'balanced' : 'high';
    const isAutoDowngrade = Boolean(opts?.isAutoDowngrade || opts?.skipRecompile);
    if (Number.isFinite(hwMaxAnisotropy) && hwMaxAnisotropy > 0) {
      this._hwMaxAnisotropy = Math.max(1, Math.min(8, Number(hwMaxAnisotropy)));
    }
    const tierAniso = next === 'mobile' ? 2 : next === 'balanced' ? 4 : 8;
    this.qualityTier = next;

    // 自动降级模式严禁同步重绘已释放的 15 张 PBR Canvas 纹理，也严禁对全城 _patchedMaterials 置 needsUpdate=true 引发数秒编译卡死
    if (isAutoDowngrade) {
      return this.qualityTier;
    }

    this.applyMaxAnisotropy(Math.min(tierAniso, this._hwMaxAnisotropy));

    const prevLow = this._isLowQualityShader;
    const nextLow = next === 'mobile';
    this._isLowQualityShader = nextLow;
    if (prevLow !== nextLow) {
      for (const mat of this._patchedMaterials) {
        if (mat) mat.needsUpdate = true;
      }
    }
    return this.qualityTier;
  }

  restoreAfterContextLoss() {
    if (typeof this._rebuildPbrTextures === 'function') {
      this._rebuildPbrTextures();
    }
    for (const tex of _toonGradientCache.values()) {
      if (tex) tex.needsUpdate = true;
    }
  }

  applyMaxAnisotropy(maxAnisotropy = 8, opts = {}) {
    const cap = Math.max(1, Math.min(8, Number(maxAnisotropy) || 8));
    this._maxAnisotropy = cap;
    if (this.pbrTextures) {
      let needsAnisoChange = false;
      let anyCanvasReleased = false;
      const inspectTex = (tex) => {
        if (!tex || !tex.isTexture) return;
        if (tex.userData?.__canvasReleased || (tex.image && (tex.image.width === 0 || tex.image.height === 0))) {
          anyCanvasReleased = true;
        }
        if (tex.anisotropy !== cap) {
          needsAnisoChange = true;
        }
      };
      for (const entry of Object.values(this.pbrTextures)) {
        if (!entry) continue;
        if (entry.isTexture) {
          inspectTex(entry);
        } else if (typeof entry === 'object') {
          for (const tex of Object.values(entry)) inspectTex(tex);
        }
      }
      if (needsAnisoChange) {
        // 源 Canvas 在首帧上传 GPU 后已释放（__canvasReleased=true）：切勿在运行期同步重绘 15 张全分辨率程序纹理导致主线程冻结！
        if (anyCanvasReleased && !opts?.forceRepaint) {
          return cap;
        }
        if (typeof this._ensurePbrPopulated === 'function') {
          this._ensurePbrPopulated(false, { skipIfReleased: !opts?.forceRepaint });
        }
        for (const entry of Object.values(this.pbrTextures)) {
          if (!entry) continue;
          if (entry.isTexture) {
            if (entry.anisotropy !== cap) entry.anisotropy = cap;
          } else if (typeof entry === 'object') {
            for (const tex of Object.values(entry)) {
              if (tex && tex.isTexture && tex.anisotropy !== cap) {
                tex.anisotropy = cap;
              }
            }
          }
        }
      }
    }
    return cap;
  }

  _onNightSync(listener) {
    this._nightListeners.add(listener);
    return () => this._nightListeners.delete(listener);
  }

  _notifyNightSync() {
    for (const fn of this._nightListeners) fn();
  }

  // 4 大标准动漫精模材质工厂（实例版：自动绑定本材质库的昼夜与白膜切换状态）
  createAnimeToonMaterial(color, opts = {}) {
    return buildAnimeToonMaterial(color, opts, this);
  }

  createAnimeMetalMaterial(color, opts = {}) {
    return buildAnimeMetalMaterial(color, opts, this);
  }

  createAnimeGlassMaterial(opts = {}) {
    return buildAnimeGlassMaterial(opts, this);
  }

  createAnimeBlossomMaterial(color = 0xffcde2, opts = {}) {
    return buildAnimeBlossomMaterial(color, opts, this);
  }

  _initMaterials() {
    const base = PALETTES[this.mode].materials;

    // 地形主材质
    this.materials.terrainPrimary = new THREE.MeshStandardMaterial({
      color: base.terrainPrimary.color,
      roughness: base.terrainPrimary.roughness,
      metalness: base.terrainPrimary.metalness,
      envMapIntensity: base.terrainPrimary.envMapIntensity ?? 1.0,
      vertexColors: true,
    });

    // 公园绿地台地
    this.materials.parkTerrace = new THREE.MeshStandardMaterial({
      color: base.parkTerrace.color,
      roughness: base.parkTerrace.roughness,
      metalness: 0.0,
      envMapIntensity: base.parkTerrace.envMapIntensity ?? 1.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // 其余标准建筑/道路/地标材质
    const standardKeys = [
      'terrainMountain',
      'plinthWall',
      'plinthRim',
      'plinthUnder',
      'riverBed',
      'embankmentWall',
      'embankmentBase',
      'embankmentCoping',
      'embankmentRailing',
      'roadAsphalt',
      'roadMinorAsphalt',
      'roadFootway',
      'roadSidewalk',
      'roadCurb',
      'roadGrate',
      'roadGuardrail',
      'roadLampPole',
      'roadLampHead',
      'buildingPrimary',
      'buildingSecondary',
      'buildingAccent',
      'buildingRoof',
      'buildingPitchedRoof',
      'bridgeConcrete',
      'bridgePier',
      'bridgeArchAccent',
      'bridgeTowerWhite',
      'bridgeCable',
      'bridgeSteelTruss',
      'bridgeRailing',
      'bridgeOrangeTrim',
      'bridgeCream',
      'bridgeRailRed',
      'bridgeCapTeal',
      'bridgeGoldPlaque',
      'fqBronzeFrame',
      'fqTowerWhite',
      'fqStoneLight',
      'fqStoneWarm',
      'fqStoneDark',
      'fqPortalMasonry',
      'fqPortalUpper',
      'fqPortalAccentRed',
      'fqCanopyWhite',
      'fqCanopyBlue',
      'fqCanopyAmber',
      'fqMetalDark',
      'fqRailingGreen',
      'fqWood',
      'fqFoliage',
      'cbdDiwangRefuge',
      'cbdDiwangTrim',
      'cbdBubugaoCream',
      'cbdBubugaoStone',
      'cbdBubugaoAccent',
      'cbdBubugaoSilver',
      'cbdScreenDark',
      'cbdPlazaLight',
      'cbdPlazaWarm',
      'cbdQilouPlaster',
      'cbdQilouRoof',
      'cbdWuxingMint',
      'cbdWuxingOchre',
      'cbdStarPedestal',
      'cbdPalmFrond',
      'cbdSignRed',
      'cbdSignGold',
      'cbdFlower',
      'ybTileDark',
      'ybTileMid',
      'ybRidgeWhite',
      'ybPlaster',
      'ybWallCream',
      'ybGreyBrick',
      'ybTimberRed',
      'ybTimberDark',
      'ybStoneLight',
      'ybStoneWarm',
      'ybGold',
      'ybPlaqueBlue',
      'ybLanternRed',
      'ybFactoryRed',
      'ybCortenRust',
      'ybForestDark',
      'ybForestMid',
      'dmMingBrick',
      'dmMingBrickDark',
      'dmRidgeRed',
      'myGlazedOrange',
      'myKarstCliff',
      'urbanWallBase',
      'urbanWallCap',
      'urbanFenceIron',
      'urbanGateArch',
      'urbanGateAccent',
      'urbanBarrierRed',
      'urbanTrackRed',
      'urbanTurfGreen',
      'urbanCourtBlue',
      'urbanHospitalWhite',
      'urbanHospitalCross',
      'urbanPlazaLight',
      'urbanPlazaWarm',
      'urbanPlazaDark',
      'urbanCanopyWhite',
      'urbanCanopySteel',
      'urbanParkPath',
      'urbanParkWood',
      'urbanParkTile',
      'urbanTreeTrunk',
      'urbanTreeFoliageLight',
      'urbanTreeFoliageDark',
      'urbanTreeBauhinia',
      'o2oWarmInterior',
    ];

    const urbanGroundOffsetKeys = new Set([
      'urbanTrackRed',
      'urbanTurfGreen',
      'urbanCourtBlue',
      'urbanPlazaLight',
      'urbanPlazaWarm',
      'urbanPlazaDark',
      'urbanParkPath',
    ]);

    for (const key of standardKeys) {
      const cfg = base[key];
      const mat = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: cfg.roughness,
        metalness: cfg.metalness,
        envMapIntensity: cfg.envMapIntensity ?? 1.0,
      });
      if (key === 'roadAsphalt' || key === 'roadMinorAsphalt' || key === 'roadFootway') {
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -1;
        mat.polygonOffsetUnits = -2;
      } else if (urbanGroundOffsetKeys.has(key)) {
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -1;
        mat.polygonOffsetUnits = -1;
      }
      this.materials[key] = mat;
    }

    // 标线材质
    for (const key of ['roadMarkingWhite', 'roadMarkingYellow', 'urbanCourtLine']) {
      const cfg = base[key];
      this.materials[key] = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: cfg.roughness,
        metalness: 0.0,
        envMapIntensity: cfg.envMapIntensity ?? 1.0,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -4,
      });
    }

    // 柳江与内湖水体材质
    for (const key of ['waterRiver', 'waterPond']) {
      const cfg = base[key];
      this.materials[key] = new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        roughness: cfg.roughness,
        metalness: cfg.metalness,
        transmission: 0.0,
        transparent: true,
        opacity: cfg.opacity,
        clearcoat: cfg.clearcoat ?? 0.12,
        clearcoatRoughness: cfg.clearcoatRoughness ?? 0.36,
        envMapIntensity: cfg.envMapIntensity ?? 1.0,
      });
    }

    // 阶段 5 洋紫荆飘落花瓣三色双面柔和材质
    for (const key of ['bauhiniaPetalPink', 'bauhiniaPetalBlush', 'bauhiniaPetalMagenta']) {
      const cfg = base[key];
      this.materials[key] = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: cfg.roughness,
        metalness: cfg.metalness,
        side: THREE.DoubleSide,
      });
    }

    // 阶段 5 O2O 透明门店清透玻璃（标记 isAnimeGlass 让 AnimeOutlinePass 自动跳过）
    this.materials.o2oGlassClear = new THREE.MeshPhysicalMaterial({
      color: base.o2oGlassClear.color,
      roughness: base.o2oGlassClear.roughness,
      metalness: base.o2oGlassClear.metalness,
      clearcoat: base.o2oGlassClear.clearcoat ?? 1.0,
      clearcoatRoughness: base.o2oGlassClear.clearcoatRoughness ?? 0.05,
      envMapIntensity: base.o2oGlassClear.envMapIntensity ?? 1.6,
      transparent: true,
      opacity: base.o2oGlassClear.opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.materials.o2oGlassClear.userData.isAnimeGlass = true;
    this.materials.o2oGlassClear.userData.skipAnimeOutline = true;

    // 建筑半透明高反光幕墙玻璃
    this.materials.glass = new THREE.MeshPhysicalMaterial({
      color: base.glass.color,
      roughness: base.glass.roughness,
      metalness: base.glass.metalness,
      clearcoat: base.glass.clearcoat ?? 1.0,
      clearcoatRoughness: base.glass.clearcoatRoughness ?? 0.05,
      envMapIntensity: base.glass.envMapIntensity ?? 2.2,
      transparent: true,
      opacity: base.glass.opacity,
      depthWrite: false,
    });
    this.materials.glass.userData.isAnimeGlass = true;

    // 风情港金铜幕墙 / 北塔窗带 / 地王蔚蓝幕墙 / 步步高深蓝晶玻 / 门禁岗亭玻璃
    for (const key of [
      'fqBronzeGlass',
      'fqTowerGlass',
      'cbdDiwangGlass',
      'cbdBubugaoCrystalGlass',
      'urbanGlassBooth',
    ]) {
      const cfg = base[key];
      this.materials[key] = new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        roughness: cfg.roughness,
        metalness: cfg.metalness,
        clearcoat: cfg.clearcoat ?? 1.0,
        clearcoatRoughness: cfg.clearcoatRoughness ?? 0.05,
        envMapIntensity: cfg.envMapIntensity ?? 2.3,
        transparent: true,
        opacity: cfg.opacity,
        depthWrite: true,
      });
    }

    // 人民广场 112m 音乐旱喷池清澈镜面水体
    this.materials.cbdPlazaWater = new THREE.MeshPhysicalMaterial({
      color: base.cbdPlazaWater.color,
      roughness: base.cbdPlazaWater.roughness,
      metalness: base.cbdPlazaWater.metalness,
      transmission: 0.0,
      transparent: true,
      opacity: base.cbdPlazaWater.opacity,
      clearcoat: base.cbdPlazaWater.clearcoat ?? 0.92,
      clearcoatRoughness: base.cbdPlazaWater.clearcoatRoughness ?? 0.05,
      envMapIntensity: base.cbdPlazaWater.envMapIntensity ?? 2.1,
    });

    // 马鞍山山顶悬挑玻璃观景台
    this.materials.myGlassDeck = new THREE.MeshPhysicalMaterial({
      color: base.myGlassDeck.color,
      roughness: base.myGlassDeck.roughness,
      metalness: base.myGlassDeck.metalness,
      clearcoat: base.myGlassDeck.clearcoat ?? 1.0,
      clearcoatRoughness: base.myGlassDeck.clearcoatRoughness ?? 0.05,
      envMapIntensity: base.myGlassDeck.envMapIntensity ?? 2.2,
      transparent: true,
      opacity: base.myGlassDeck.opacity,
      depthWrite: true,
    });

    // 风情港音乐喷泉半透明水雾材质
    this.materials.fqWaterJet = new THREE.MeshPhysicalMaterial({
      color: base.fqWaterJet.color,
      roughness: base.fqWaterJet.roughness,
      metalness: base.fqWaterJet.metalness,
      envMapIntensity: base.fqWaterJet.envMapIntensity ?? 1.8,
      transparent: true,
      opacity: base.fqWaterJet.opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // 方案 B 全城顶点色建筑多样性材质族（近景与远景分槽，全部 vertexColors: true，uPbrMix 门控保证白膜纯净零重编译）
    for (const key of ['buildingPrimaryVC', 'buildingFarVC', 'buildingSecondaryVC', 'buildingRoofVC', 'buildingSignageVC']) {
      const cfg = base[key];
      this.materials[key] = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: cfg.roughness,
        metalness: cfg.metalness,
        envMapIntensity: cfg.envMapIntensity ?? 1.0,
        vertexColors: true,
      });
    }

    this.materials.buildingGlassVC = new THREE.MeshPhysicalMaterial({
      color: base.buildingGlassVC.color,
      roughness: base.buildingGlassVC.roughness,
      metalness: base.buildingGlassVC.metalness,
      clearcoat: base.buildingGlassVC.clearcoat ?? 1.0,
      clearcoatRoughness: base.buildingGlassVC.clearcoatRoughness ?? 0.05,
      envMapIntensity: base.buildingGlassVC.envMapIntensity ?? 2.35,
      vertexColors: true,
    });

    // 浮雕贴图材质缓存
    this._reliefMaterials = new Map();

    // 旧几何折痕线：'toon' 模式下隐藏（由屏幕空间 AnimeOutlinePass 接管，杜绝双层重影！），'clay' 完整恢复
    this.materials.outlineLine = new THREE.LineBasicMaterial({
      color: base.outlineLine.color,
      transparent: true,
      opacity: base.outlineLine.opacity,
      visible: this.mode === 'clay',
    });
    this.materials.outlineLine.userData.isOutline = true;

    this.materials.outlineSoft = new THREE.LineBasicMaterial({
      color: base.outlineSoft.color,
      transparent: true,
      opacity: base.outlineSoft.opacity,
      visible: this.mode === 'clay',
    });
    this.materials.outlineSoft.userData.isOutline = true;
  }

  _syncOutlinesForCurrentState() {
    const lineMat = this.materials.outlineLine;
    const softMat = this.materials.outlineSoft;
    if (!lineMat || !softMat) return;
    if (this.mode === 'clay') {
      const clayMats = PALETTES.clay.materials;
      const lineChanged =
        !lineMat.visible ||
        lineMat.opacity !== clayMats.outlineLine.opacity ||
        lineMat.color.getHex() !== clayMats.outlineLine.color;
      const softChanged =
        !softMat.visible ||
        softMat.opacity !== clayMats.outlineSoft.opacity ||
        softMat.color.getHex() !== clayMats.outlineSoft.color;
      if (lineChanged) {
        lineMat.color.setHex(clayMats.outlineLine.color);
        lineMat.opacity = clayMats.outlineLine.opacity;
        lineMat.visible = true;
        lineMat.needsUpdate = true;
      }
      if (softChanged) {
        softMat.color.setHex(clayMats.outlineSoft.color);
        softMat.opacity = clayMats.outlineSoft.opacity;
        softMat.visible = true;
        softMat.needsUpdate = true;
      }
    } else {
      // 'toon' 模式下由屏幕空间 AnimeOutlinePass 统一绘制墨线；仅在状态变化时置 needsUpdate，避免 setNightGlow 反复触发无效更新
      if (lineMat.visible || lineMat.opacity !== 0.0) {
        lineMat.opacity = 0.0;
        lineMat.visible = false;
        lineMat.needsUpdate = true;
      }
      if (softMat.visible || softMat.opacity !== 0.0) {
        softMat.opacity = 0.0;
        softMat.visible = false;
        softMat.needsUpdate = true;
      }
    }
  }

  /**
   * 为全城建筑、地面、桥梁、地标注入 `fwidth` 锐利 2–3 阶日式赛璐璐三渲二着色器与蓝调夜景万家灯火。
   * 当 uPbrMix === 0.0（'clay' 白膜模式）时 100% 旁路！
   */
  _applyUrbanPBRShaders() {
    const tex = this.pbrTextures;
    if (!tex || !tex.concrete) return;

    if (this.materials.terrainPrimary) {
      this._patchTerrainMaterial(this.materials.terrainPrimary, tex);
    }

    for (const [profile, keys] of Object.entries(PBR_PROFILE_GROUPS)) {
      if (profile === 'animeCelMetal') {
        for (const key of keys) {
          const mat = this.materials[key];
          if (mat) this._patchAnimeCelSolidMaterial(mat, true);
        }
        continue;
      }

      if (profile === 'animeCelSolid') {
        for (const key of keys) {
          const mat = this.materials[key];
          if (mat) this._patchAnimeCelSolidMaterial(mat, false);
        }
        continue;
      }

      if (profile === 'glassOffice') {
        for (const key of keys) {
          const mat = this.materials[key];
          if (mat) this._patchOfficeGlassMaterial(mat, tex, false);
        }
        continue;
      }

      if (profile === 'facadeVC') {
        for (const key of keys) {
          const mat = this.materials[key];
          if (mat) this._patchFacadeVCMaterial(mat, tex, {
            allowFarLodTwinkle: key !== 'buildingSecondaryVC',
            distant: key === 'buildingFarVC',
          });
        }
        continue;
      }

      if (profile === 'roofVC') {
        for (const key of keys) {
          const mat = this.materials[key];
          if (mat) this._patchRoofVCMaterial(mat, tex);
        }
        continue;
      }

      if (profile === 'glassOfficeVC') {
        for (const key of keys) {
          const mat = this.materials[key];
          if (mat) this._patchOfficeGlassMaterial(mat, tex, true);
        }
        continue;
      }

      if (profile === 'signageVC') {
        for (const key of keys) {
          const mat = this.materials[key];
          if (mat) this._patchSignageVCMaterial(mat);
        }
        continue;
      }

      const cfg = PBR_PROFILE_CONFIG[profile];
      if (!cfg) continue;
      for (const key of keys) {
        const mat = this.materials[key];
        if (mat) {
          this._patchAnimeTriplanarMaterial(mat, profile, cfg, tex, key);
        }
      }
    }
  }

  _patchTerrainMaterial(mat, tex) {
    const shared = this.pbrUniforms;
    const lightingChunk = buildFwidthAnimeCelLightingChunk({
      specStrength: 0.0,
      rimStrength: 0.14,
      streetWashScale: 0.32,
      wetSheenScale: 0.82,
      useTerrainFlatMask: true,
    });
    mat.customProgramCacheKey = () =>
      this._isLowQualityShader ? 'liuzhou_fwidth_terrain_v11_lq' : 'liuzhou_fwidth_terrain_v11';
    this._trackPatchedMaterial(mat);
    mat.onBeforeCompile = (shader) => {
      const lqPrefix = this._getQualityDefinePrefix();
      shader.uniforms.uPbrMix = shared.uPbrMix;
      shader.uniforms.uNightFactor = shared.uNightFactor;
      shader.uniforms.uNightGlow = shared.uNightGlow;
      shader.uniforms.uOccupiedWindows = shared.uOccupiedWindows;
      shader.uniforms.uRainWetness = shared.uRainWetness;
      shader.uniforms.uRainIntensity = shared.uRainIntensity;
      shader.uniforms.uWeatherTime = shared.uWeatherTime;
      shader.uniforms.uSunDir = shared.uSunDir;
      shader.uniforms.uNightAlbedoDim = shared.uNightAlbedoDim;
      shader.uniforms.uNightFloor = shared.uNightFloor;
      shader.uniforms.uCityLightPos = shared.uCityLightPos;
      shader.uniforms.uCityLightCol = shared.uCityLightCol;
      shader.uniforms.uCityLightOn = shared.uCityLightOn;
      shader.uniforms.uShadowTint = shared.uShadowTint;
      shader.uniforms.uParkLawn = shared.uParkLawn;
      shader.uniforms.uParkExtent = shared.uParkExtent;
      shader.uniforms.uPbrGroundTex = { value: tex.concrete };
      shader.uniforms.uPbrGrassTex = { value: tex.grass };
      shader.uniforms.uPbrCliffTex = { value: tex.stone };

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_VERTEX_DECLS}`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${GLSL_VERTEX_WORLD_CALC}`);

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${lqPrefix}${GLSL_FRAGMENT_HELPERS}
uniform sampler2D uParkLawn;
uniform vec4 uParkExtent;
uniform sampler2D uPbrGroundTex;
uniform sampler2D uPbrGrassTex;
uniform sampler2D uPbrCliffTex;
`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float pbrMix = clamp( uPbrMix, 0.0, 1.0 );
vec3 pbrWn = pbr_safeNormalize( vPbrWorldNormal );
float pbrTerrainFlatMask = 1.0;
if ( pbrMix > 0.001 ) {
  vec3 pbrW = pbr_triplanarWeights( pbrWn );
  float hillMask = smoothstep( 4.0, 14.0, vPbrWorldPos.y );
  vec2 parkUV = (vPbrWorldPos.xz - uParkExtent.xy) * uParkExtent.zw;
  vec2 shade = vec2(0.);
  if (all(greaterThan(parkUV, vec2(0.))) && all(lessThan(parkUV, vec2(1.)))) {
    shade = texture2D(uParkLawn, parkUV).rg;
  }
  float lawn = smoothstep(0.32, 0.67, shade.r);
  hillMask = max(hillMask, lawn);
  pbrTerrainFlatMask = 1.0 - hillMask;
  float cliffMask = hillMask * ( 1.0 - smoothstep( 0.50, 0.78, abs( pbrWn.y ) ) );

#ifdef LZ_LOW_QUALITY
  vec3 groundTex = hillMask < 0.99 ? pbr_triplanarRGB( uPbrGroundTex, vPbrWorldPos, pbrW, 0.050 ) : vec3( 0.74 );
  vec3 grassTex = hillMask > 0.01 ? pbr_triplanarRGB( uPbrGrassTex, vPbrWorldPos, pbrW, 0.054 ) : vec3( 0.31 );
  vec3 cliffTex = cliffMask > 0.01 ? pbr_triplanarRGB( uPbrCliffTex, vPbrWorldPos, pbrW, 0.068 ) : vec3( 0.62 );
#else
  vec3 groundTex = pbr_triplanarRGB( uPbrGroundTex, vPbrWorldPos, pbrW, 0.050 );
  vec3 grassTex = pbr_triplanarRGB( uPbrGrassTex, vPbrWorldPos, pbrW, 0.054 );
  vec3 cliffTex = pbr_triplanarRGB( uPbrCliffTex, vPbrWorldPos, pbrW, 0.068 );
#endif

  float macro1 = pbr_vnoise( vPbrWorldPos.xz * 0.012 );
  float macro2 = pbr_vnoise( vPbrWorldPos.xz * 0.0036 + vec2( 17.3, 9.1 ) );
  float macroVar = mix( 0.95, 1.05, macro1 * 0.6 + macro2 * 0.4 );

  float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );
  // 城市平地铺装：洁净阳光花岗岩大板 / 暖象牙砂岩板 / 柔粉红砖，轻柔细缝、零脏污黑斑
  vec2 paveXZ = vPbrWorldPos.xz;
  float zoneN = pbr_vnoise( paveXZ * 0.0105 + vec2( 3.7, 11.2 ) ) * 0.75 + pbr_vnoise( paveXZ * 0.031 + vec2( 9.1, 2.3 ) ) * 0.25;
  float zoneBrick = smoothstep( 0.66, 0.70, zoneN );
  float zoneSand = smoothstep( 0.40, 0.44, zoneN ) * ( 1.0 - zoneBrick );
  vec2 slab = mix( vec2( 1.6, 1.6 ), vec2( 0.9, 0.9 ), zoneSand );
  slab = mix( slab, vec2( 0.50, 0.25 ), zoneBrick );
  vec2 pg = paveXZ / slab;
  pg.x += step( 1.0, mod( floor( pg.y ), 2.0 ) ) * 0.5 * max( zoneBrick, zoneSand * 0.5 );
  vec2 pCell = floor( pg );
  vec2 pf = fract( pg );
  vec2 pfw = max( fwidth( pg ), vec2( 1e-4 ) );
  vec2 jointW = vec2( 0.014 ) / slab;
  vec2 edgeD = min( pf, 1.0 - pf );
  float jx = 1.0 - smoothstep( jointW.x, jointW.x + pfw.x * 1.5, edgeD.x );
  float jy = 1.0 - smoothstep( jointW.y, jointW.y + pfw.y * 1.5, edgeD.y );
  float joint = max( jx, jy ) * ( 1.0 - smoothstep( 0.12, 0.40, max( pfw.x, pfw.y ) ) );
  float ph = pbr_hash21( pCell + vec2( zoneBrick * 31.0, zoneSand * 17.0 ) );
  float ph2 = pbr_hash21( pCell * 1.37 + vec2( 5.1, 8.3 ) );
  vec3 paveGranite = vec3( 0.78, 0.76, 0.72 );
  vec3 paveSand = vec3( 0.84, 0.79, 0.70 );
  vec3 paveBrick = vec3( 0.80, 0.62, 0.52 );
  vec3 paveBase = mix( paveGranite, paveSand, zoneSand );
  paveBase = mix( paveBase, paveBrick, zoneBrick );
  paveBase *= mix( 0.94, 1.05, ph );
  paveBase += vec3( 0.014, 0.008, -0.008 ) * ( ph2 - 0.5 );
  vec3 paveCol = paveBase * clamp( groundTex / vec3( 0.74 ), 0.93, 1.07 ) * ( 1.0 - joint * 0.22 );
  float baseLum = dot( diffuseColor.rgb, vec3( 0.3333 ) );
  paveCol *= clamp( baseLum / 0.74, 0.80, 1.14 );
  vec3 flatCol = paveCol * mix( vec3( 1.0 ), vec3( 0.25, 0.29, 0.38 ), deepNight * uNightAlbedoDim );
  vec3 hillDay = mix( vec3( 0.12, 0.29, 0.16 ), vec3( 0.21, 0.41, 0.22 ), macro2 );
  vec3 hillCol = mix( hillDay, grassTex * 1.02, 0.64 ) * mix( vec3( 1.0 ), vec3( 0.18, 0.25, 0.36 ), deepNight * uNightAlbedoDim );
  vec3 cliffCol = cliffTex * vec3( 0.96, 0.91, 0.82 ) * mix( vec3( 1.0 ), vec3( 0.24, 0.28, 0.38 ), deepNight * uNightAlbedoDim );

  vec3 lawnTone = mix(vec3(0.46,0.64,0.61), vec3(1.08,1.14,0.80), shade.g * 0.81 + 0.19 * macro1);
  vec3 terrainCol = mix( flatCol, hillCol * mix(vec3(1.), lawnTone, lawn), hillMask );
  terrainCol = mix( terrainCol, cliffCol, cliffMask );

  float baseAO = mix( 0.90, 1.0, smoothstep( -2.4, 0.5, vPbrWorldPos.y ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, terrainCol * macroVar * baseAO, pbrMix );
}
`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>\n${lightingChunk}`
        );
    };
    mat.needsUpdate = true;
  }

  /**
   * 纯色地标与金属构件（红桥钢拱、桁架、拉索、灯杆、木构等）：统一接入 fwidth 柔和赛璐璐 + 硬切动漫高光 + 蓝紫冷影
   */
  _patchAnimeCelSolidMaterial(mat, isMetal = false) {
    const shared = this.pbrUniforms;
    const lightingChunk = buildFwidthAnimeCelLightingChunk({
      specStrength: isMetal ? 0.38 : 0.0,
      specThresh: isMetal ? 0.87 : 0.92,
      rimStrength: isMetal ? 0.36 : 0.22,
      isMetal,
      streetWashScale: 0.92,
      wetSheenScale: 0.20,
    });
    const baseSolidKey = isMetal ? 'liuzhou_fwidth_metal_v10' : 'liuzhou_fwidth_solid_v10';
    mat.customProgramCacheKey = () => (this._isLowQualityShader ? `${baseSolidKey}_lq` : baseSolidKey);
    this._trackPatchedMaterial(mat);
    mat.onBeforeCompile = (shader) => {
      const lqPrefix = this._getQualityDefinePrefix();
      shader.uniforms.uPbrMix = shared.uPbrMix;
      shader.uniforms.uNightFactor = shared.uNightFactor;
      shader.uniforms.uNightGlow = shared.uNightGlow;
      shader.uniforms.uOccupiedWindows = shared.uOccupiedWindows;
      shader.uniforms.uRainWetness = shared.uRainWetness;
      shader.uniforms.uRainIntensity = shared.uRainIntensity;
      shader.uniforms.uWeatherTime = shared.uWeatherTime;
      shader.uniforms.uSunDir = shared.uSunDir;
      shader.uniforms.uNightAlbedoDim = shared.uNightAlbedoDim;
      shader.uniforms.uNightFloor = shared.uNightFloor;
      shader.uniforms.uCityLightPos = shared.uCityLightPos;
      shader.uniforms.uCityLightCol = shared.uCityLightCol;
      shader.uniforms.uCityLightOn = shared.uCityLightOn;
      shader.uniforms.uShadowTint = shared.uShadowTint;

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_VERTEX_DECLS}`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${GLSL_VERTEX_WORLD_CALC}`);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${lqPrefix}${GLSL_FRAGMENT_HELPERS}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float pbrMix = clamp( uPbrMix, 0.0, 1.0 );
vec3 pbrWn = pbr_safeNormalize( vPbrWorldNormal );
if ( pbrMix > 0.001 ) {
  float wallFactor = 1.0 - smoothstep( 0.50, 0.80, abs( pbrWn.y ) );
  float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );
  vec3 aoGrad = pbr_archBaseAOAndWarmGrad( vPbrWorldPos.y, wallFactor );
  vec3 nightSolidTint = mix( vec3( 1.0 ), vec3( 0.25, 0.29, 0.38 ), deepNight * uNightAlbedoDim );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * aoGrad * nightSolidTint, pbrMix );
}
`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>\n${lightingChunk}`
        );
    };
    mat.needsUpdate = true;
  }

  _patchAnimeTriplanarMaterial(mat, profile, cfg, tex, materialKey = '') {
    const shared = this.pbrUniforms;
    const isFacade = profile === 'facade';
    const allowFacadeFarTwinkle = isFacade && materialKey !== 'buildingSecondary' && materialKey !== 'buildingAccent';
    const isGrass = profile === 'grass';
    const isAsphalt = profile === 'asphalt';
    const isGranite = profile === 'granite';
    const albedoTex = tex[cfg.texKey];
    const bumpTex = tex[cfg.bumpKey];
    const lightingChunk = buildFwidthAnimeCelLightingChunk({
      specStrength: cfg.specStrength || 0.0,
      specThresh: cfg.specThresh || 0.90,
      rimStrength: isFacade ? 0.24 : cfg.isVerticalArch ? 0.22 : 0.12,
      isMetal: false,
      isAsphalt,
      isArchFacade: isFacade,
      streetWashScale: isFacade || profile === 'concrete' || profile === 'stone' ? 1.0 : isGrass ? 0.30 : 0.68,
      wetSheenScale: cfg.wetSheenScale ?? 0.0,
    });

    const baseTriKey = isFacade
      ? (allowFacadeFarTwinkle ? 'liuzhou_fwidth_facade_far_v14' : 'liuzhou_fwidth_facade_solid_v14')
      : isAsphalt
        ? 'liuzhou_fwidth_asphalt_charcoal_v15'
        : `liuzhou_fwidth_${profile}_v13`;
    mat.customProgramCacheKey = () => (this._isLowQualityShader ? `${baseTriKey}_lq` : baseTriKey);
    this._trackPatchedMaterial(mat);
    mat.onBeforeCompile = (shader) => {
      const lqPrefix = this._getQualityDefinePrefix();
      shader.uniforms.uPbrMix = shared.uPbrMix;
      shader.uniforms.uNightFactor = shared.uNightFactor;
      shader.uniforms.uNightGlow = shared.uNightGlow;
      shader.uniforms.uOccupiedWindows = shared.uOccupiedWindows;
      shader.uniforms.uRainWetness = shared.uRainWetness;
      shader.uniforms.uRainIntensity = shared.uRainIntensity;
      shader.uniforms.uWeatherTime = shared.uWeatherTime;
      shader.uniforms.uSunDir = shared.uSunDir;
      shader.uniforms.uNightAlbedoDim = shared.uNightAlbedoDim;
      shader.uniforms.uNightFloor = shared.uNightFloor;
      shader.uniforms.uCityLightPos = shared.uCityLightPos;
      shader.uniforms.uCityLightCol = shared.uCityLightCol;
      shader.uniforms.uCityLightOn = shared.uCityLightOn;
      shader.uniforms.uShadowTint = shared.uShadowTint;
      shader.uniforms.uPbrTex = { value: albedoTex };
      shader.uniforms.uPbrBump = { value: bumpTex };
      shader.uniforms.uPbrScale = { value: cfg.scale };
      shader.uniforms.uPbrStrength = { value: cfg.strength };
      shader.uniforms.uPbrRoughMod = { value: cfg.roughMod };
      shader.uniforms.uPbrLumaBase = { value: cfg.lumaBase };
      if (isFacade) {
        shader.uniforms.uPbrRoofTex = { value: tex.concrete };
        shader.uniforms.uPbrNightMask = { value: tex.nightWindowMask };
      }

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_VERTEX_DECLS}`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${GLSL_VERTEX_WORLD_CALC}`);

      const extraUniforms = `
uniform sampler2D uPbrTex;
uniform sampler2D uPbrBump;
uniform float uPbrScale;
uniform float uPbrStrength;
uniform float uPbrRoughMod;
uniform float uPbrLumaBase;
${isFacade ? 'uniform sampler2D uPbrRoofTex;\nuniform sampler2D uPbrNightMask;\n' : ''}`;

      const grassBreezeSnippet = isGrass
        ? /* glsl */ `
  float grassWave = sin( vPbrWorldPos.x * 0.095 + vPbrWorldPos.z * 0.072 + macro1 * 2.4 ) * 0.5 + 0.5;
  vec3 meadowSun = mix( vec3( 0.92, 0.97, 0.96 ), vec3( 1.09, 1.05, 0.88 ), smoothstep( 0.22, 0.80, grassWave ) );
  modulated = mix( modulated, texCol * 1.02, 0.44 ) * meadowSun;
`
        : '';

      const asphaltWearSnippet = isAsphalt
        ? /* glsl */ `
  // 洁净轻柔路面微光泽变化 + 黄昏/蓝调夜晚湿润抛光斑块（为街灯与橱窗反光提供平滑镜面对比）
  float roadMicro = pbr_vnoise( vPbrWorldPos.xz * 0.18 );
  float roadEdgeShade = mix( 0.95, 1.02, smoothstep( 0.04, 0.24, vPbrWorldPos.y ) );
  pbrAsphaltPatch = smoothstep( 0.28, 0.78, pbr_vnoise( vPbrWorldPos.xz * 0.068 ) * 0.62 + pbr_vnoise( vPbrWorldPos.xz * 0.22 + vec2( 7.3, 4.1 ) ) * 0.38 );
  float asphDusk = smoothstep( 0.18, 0.88, clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 ) );
  modulated *= mix( 0.97, 1.03, roadMicro ) * roadEdgeShade * mix( 1.0, 0.86, pbrAsphaltPatch * asphDusk );
`
        : '';

      const nonFacadeNightTint = isGrass ? 'vec3( 0.18, 0.24, 0.34 )' : 'vec3( 0.24, 0.28, 0.36 )';

      const colorChunk = isFacade
        ? /* glsl */ `
float pbrMix = clamp( uPbrMix, 0.0, 1.0 );
vec3 pbrWn = pbr_safeNormalize( vPbrWorldNormal );
float pbrBumpVal = 0.5;
float pbrWallMask = 1.0 - smoothstep( 0.45, 0.72, abs( pbrWn.y ) );
vec3 pbrTriW = vec3( 0.0, 1.0, 0.0 );
if ( pbrMix > 0.001 ) {
  pbrTriW = pbr_triplanarWeights( pbrWn );
  vec2 wallUvX = vec2( vPbrWorldPos.z, vPbrWorldPos.y ) * uPbrScale;
  vec2 wallUvZ = vec2( vPbrWorldPos.x, vPbrWorldPos.y ) * uPbrScale;
#ifdef LZ_LOW_QUALITY
  vec2 wallUvMain = pbrTriW.x >= pbrTriW.z ? wallUvX : wallUvZ;
  vec3 wallTex = texture2D( uPbrTex, wallUvMain ).rgb;
  float wallBump = texture2D( uPbrBump, wallUvMain ).r;
#else
  float wxz = max( pbrTriW.x + pbrTriW.z, 0.0001 );
  vec3 wallTex = ( texture2D( uPbrTex, wallUvX ).rgb * pbrTriW.x + texture2D( uPbrTex, wallUvZ ).rgb * pbrTriW.z ) / wxz;
  float wallBump = ( texture2D( uPbrBump, wallUvX ).r * pbrTriW.x + texture2D( uPbrBump, wallUvZ ).r * pbrTriW.z ) / wxz;
#endif
  vec3 capTex = texture2D( uPbrRoofTex, vPbrWorldPos.xz * 0.070 ).rgb;

  pbrBumpVal = mix( 0.65, wallBump, pbrWallMask );
  float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );

  float bSeed = pbr_hash21( floor( vPbrWorldPos.xz * 0.042 ) );
  vec3 swatchTint = bSeed < 0.25
    ? vec3( 1.02, 0.99, 0.94 )
    : ( bSeed < 0.50
      ? vec3( 1.00, 0.95, 0.87 )
      : ( bSeed < 0.75 ? vec3( 1.03, 0.92, 0.84 ) : vec3( 0.95, 0.96, 0.98 ) ) );

  float glassMask = pbrWallMask * ( 1.0 - smoothstep( 0.14, 0.32, wallBump ) );
  vec3 wallDetail = clamp( wallTex / vec3( uPbrLumaBase ), 0.76, 1.18 );
  vec3 plasterCol = diffuseColor.rgb * swatchTint * mix( vec3( 1.0 ), wallDetail, uPbrStrength );
  vec3 glassCol = mix( wallTex * 1.14, vec3( 0.05, 0.09, 0.18 ), deepNight );
  vec3 wallCol = mix( plasterCol, glassCol, glassMask * 0.88 );
  vec3 capCol = diffuseColor.rgb * swatchTint * clamp( capTex / vec3( 0.70 ), 0.84, 1.14 );

  // 蓝调夜景建筑本体压深 + 洁净 Ground Contact AO + 逐栋微色差
  vec3 nightBodyTint = mix( vec3( 1.0 ), vec3( 0.24, 0.28, 0.38 ), deepNight * uNightAlbedoDim );
  vec3 aoGrad = pbr_archBaseAOAndWarmGrad( vPbrWorldPos.y, pbrWallMask );
  vec3 contactNuance = pbr_buildingContactAndNuance( vPbrWorldPos, pbrWn, pbrWallMask );
  vec3 finalCol = mix( capCol, wallCol, pbrWallMask ) * aoGrad * contactNuance * nightBodyTint;
  diffuseColor.rgb = mix( diffuseColor.rgb, finalCol, pbrMix );
}
`
        : /* glsl */ `
float pbrMix = clamp( uPbrMix, 0.0, 1.0 );
vec3 pbrWn = pbr_safeNormalize( vPbrWorldNormal );
float pbrBumpVal = 0.5;
float pbrAsphaltPatch = 0.0;
if ( pbrMix > 0.001 ) {
  vec3 pbrW = pbr_triplanarWeights( pbrWn );
  vec3 texCol = pbr_triplanarRGB( uPbrTex, vPbrWorldPos, pbrW, uPbrScale );
  pbrBumpVal = pbr_triplanarR( uPbrBump, vPbrWorldPos, pbrW, uPbrScale );

  float macro1 = pbr_vnoise( vPbrWorldPos.xz * 0.015 );
  float macro2 = pbr_vnoise( vPbrWorldPos.xz * 0.0042 + vec2( 11.7, 23.4 ) );
  float macroVar = mix( 0.94, 1.06, macro1 * 0.62 + macro2 * 0.38 );

  vec3 detailRatio = clamp( texCol / vec3( max( uPbrLumaBase, 0.05 ) ), 0.64, 1.28 );
  float pbrFootprint = max( fwidth( vPbrWorldPos.x ), fwidth( vPbrWorldPos.z ) ) * uPbrScale;
  float grazingFade = ${profile === 'granite' || profile === 'stone' ? '1.0 - 0.70 * smoothstep( 0.14, 0.42, pbrFootprint )' : '1.0'};
  vec3 modulated = diffuseColor.rgb * mix( vec3( 1.0 ), detailRatio, uPbrStrength * grazingFade );
  ${grassBreezeSnippet}
  ${asphaltWearSnippet}

  float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );
  vec3 nightSurfaceTint = mix( vec3( 1.0 ), ${nonFacadeNightTint}, deepNight * uNightAlbedoDim );

  float wallFactor = ${cfg.isVerticalArch ? '1.0 - smoothstep( 0.50, 0.80, abs( pbrWn.y ) )' : '0.0'};
  vec3 aoGrad = pbr_archBaseAOAndWarmGrad( vPbrWorldPos.y, wallFactor );
  diffuseColor.rgb = mix( diffuseColor.rgb, modulated * macroVar * aoGrad * nightSurfaceTint, pbrMix );
}
`;

      const roughnessChunk = isFacade
        ? /* glsl */ `
if ( pbrMix > 0.001 ) {
  float winSmooth = pbrWallMask * ( 1.0 - smoothstep( 0.14, 0.32, pbrBumpVal ) );
  float wallRough = clamp( roughnessFactor + ( pbrBumpVal - 0.5 ) * 0.08, 0.66, 0.94 );
  roughnessFactor = mix( roughnessFactor, mix( wallRough, 0.12, winSmooth ), pbrMix );
}
`
        : isAsphalt || isGranite
          ? /* glsl */ `
if ( pbrMix > 0.001 ) {
  float rBase = clamp( roughnessFactor + ( pbrBumpVal - 0.5 ) * uPbrRoughMod * pbrMix, 0.36, 0.92 );
  float rWetUp = smoothstep( 0.65, 0.92, pbrWn.y );
  float rWet = clamp( uRainWetness, 0.0, 1.0 ) * rWetUp * pbrMix;
  ${isAsphalt ? 'float rDusk = smoothstep( 0.18, 0.88, clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 ) );\n  rBase = mix( rBase, 0.36, pbrAsphaltPatch * rDusk * 0.52 * rWetUp * pbrMix );' : ''}
  roughnessFactor = mix( rBase, max( 0.36, rBase * 0.64 ), rWet );
}
`
          : /* glsl */ `
if ( pbrMix > 0.001 ) {
  roughnessFactor = clamp( roughnessFactor + ( pbrBumpVal - 0.5 ) * uPbrRoughMod * pbrMix, 0.24, 0.96 );
}
`;

      // 蓝调夜晚远景万家灯火：仅对远景天际线 (>750m 且 y>=6.5m) 柔和微亮，杜绝近景墙体/梁柱/路缘出现假窗格棋盘格！
      const emissiveChunk = allowFacadeFarTwinkle
        ? /* glsl */ `
float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
float farMask = smoothstep( 750.0, 1050.0, length( cameraPosition - vPbrWorldPos ) ) * step( 6.5, vPbrWorldPos.y );
if ( pbrMix > 0.001 && pbrNight > 0.001 && pbrWallMask > 0.05 && farMask > 0.001 ) {
  vec2 wUvX = vec2( vPbrWorldPos.z, vPbrWorldPos.y ) * uPbrScale;
  vec2 wUvZ = vec2( vPbrWorldPos.x, vPbrWorldPos.y ) * uPbrScale;
  vec2 activeUv = pbrTriW.x >= pbrTriW.z ? wUvX : wUvZ;
  vec3 wMask = texture2D( uPbrNightMask, activeUv ).rgb;

  if ( wMask.r > 0.12 ) {
    vec2 winCell = floor( activeUv * vec2( 8.0, 4.0 ) );
    vec2 roomPair = vec2( floor( winCell.x * 0.5 ), winCell.y );
    vec2 bldgCell = floor( vPbrWorldPos.xz * 0.046 );
    float bldgAct = pbr_hash21( bldgCell * 7.31 );
    float pairRnd = pbr_hash21( roomPair + bldgCell * 13.7 );
    float paneRnd = pbr_hash21( winCell + bldgCell * 29.1 );

    float occ = pairRnd * 0.44 + paneRnd * 0.38 + wMask.g * 0.18;
    float litProb = mix( 0.24, 0.58, pbrNight ) * mix( 0.72, 1.24, bldgAct );
    litProb *= uOccupiedWindows;
    float isLit = smoothstep(1.0 - litProb - 0.035, 1.0 - litProb + 0.035, occ);

    float tempPick = pbr_hash21( winCell * 2.7 + bldgCell * 5.9 );
    vec3 colAmber = vec3( 1.24, 0.80, 0.24 ); // #ffb642 暖琥珀
    vec3 colGold  = vec3( 1.26, 1.02, 0.48 ); // #ffd878 璀璨暖金
    vec3 colPeach = vec3( 1.20, 0.62, 0.30 ); // #ff9658 蜜桃暖橙
    vec3 colWarmW = vec3( 1.16, 1.06, 0.78 ); // #fff0c4 柔白
    vec3 glowCol = tempPick < 0.30
      ? colAmber
      : ( tempPick < 0.60 ? colGold : ( tempPick < 0.82 ? colPeach : colWarmW ) );
    float lumVar = mix( 0.76, 1.16, pbr_hash21( winCell * 1.9 + bldgCell * 9.3 ) );

    totalEmissiveRadiance += glowCol * ( wMask.r * isLit * pbrWallMask * pbrNight * pbrMix * lumVar * farMask );
  }
}
`
        : '';

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${lqPrefix}${GLSL_FRAGMENT_HELPERS}${extraUniforms}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${colorChunk}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${roughnessChunk}`)
        .replace(
          '#include <emissivemap_fragment>',
          emissiveChunk ? `#include <emissivemap_fragment>\n${emissiveChunk}` : '#include <emissivemap_fragment>'
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>\n${lightingChunk}`
        );
    };
    mat.needsUpdate = true;
  }

  /**
   * 方案 B 顶点色建筑立面材质（buildingPrimaryVC / buildingSecondaryVC）：
   * - uPbrMix 门控顶点色（clay 模式完全忽略 vColor 回归纯白素模）
   * - 洁净 1024 拉丝石材微肌理 + 落地接触阴影 Ground Contact AO + 逐栋微色差
   * - buildingSecondaryVC（骑楼立柱/商铺门楣/路缘/护栏/构件）彻底关闭 uPbrNightMask，绝不出现假窗格棋盘格
   * - buildingPrimaryVC 仅对 >750m FarLOD 远景天际线（y >= 6.5m）开启柔和万家灯火，近景 0..750m 100% 交给真实 3D 视差窗格
   */
  _patchFacadeVCMaterial(mat, tex, { allowFarLodTwinkle = false, distant = false } = {}) {
    const shared = this.pbrUniforms;
    const lightingChunk = buildFwidthAnimeCelLightingChunk({
      specStrength: 0.06,
      specThresh: 0.92,
      rimStrength: 0.24,
      isMetal: false,
      isArchFacade: true,
      streetWashScale: 1.0,
      wetSheenScale: 0.18,
    });
    const baseFacadeVcKey = distant ? 'liuzhou_distant_facade_v2' : allowFarLodTwinkle
      ? 'liuzhou_fwidth_facade_vc_v14_primary'
      : 'liuzhou_fwidth_facade_vc_v14_secondary';
    mat.customProgramCacheKey = () => (this._isLowQualityShader ? `${baseFacadeVcKey}_lq` : baseFacadeVcKey);
    this._trackPatchedMaterial(mat);
    mat.onBeforeCompile = (shader) => {
      const lqPrefix = this._getQualityDefinePrefix();
      shader.uniforms.uPbrMix = shared.uPbrMix;
      shader.uniforms.uNightFactor = shared.uNightFactor;
      shader.uniforms.uNightGlow = shared.uNightGlow;
      shader.uniforms.uOccupiedWindows = shared.uOccupiedWindows;
      shader.uniforms.uRainWetness = shared.uRainWetness;
      shader.uniforms.uRainIntensity = shared.uRainIntensity;
      shader.uniforms.uWeatherTime = shared.uWeatherTime;
      shader.uniforms.uSunDir = shared.uSunDir;
      shader.uniforms.uNightAlbedoDim = shared.uNightAlbedoDim;
      shader.uniforms.uNightFloor = shared.uNightFloor;
      shader.uniforms.uCityLightPos = shared.uCityLightPos;
      shader.uniforms.uCityLightCol = shared.uCityLightCol;
      shader.uniforms.uCityLightOn = shared.uCityLightOn;
      shader.uniforms.uShadowTint = shared.uShadowTint;
      shader.uniforms.uPbrTex = { value: distant ? tex.facade : tex.concrete };
      shader.uniforms.uPbrBump = { value: tex.concreteBump };
      if (allowFarLodTwinkle) {
        shader.uniforms.uPbrNightMask = { value: tex.nightWindowMask };
      }

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_VERTEX_DECLS}`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${GLSL_VERTEX_WORLD_CALC}`);

      if (distant) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', DISTANT_FOG);
      }
      const farLodEmissiveChunk = distant ? DISTANT_ROOMS : allowFarLodTwinkle
        ? /* glsl */ `
float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
float farMask = smoothstep( 750.0, 1050.0, length( cameraPosition - vPbrWorldPos ) ) * step( 6.5, vPbrWorldPos.y );
if ( pbrMix > 0.001 && pbrNight > 0.001 && pbrWallMask > 0.05 && farMask > 0.001 ) {
  vec2 wUvX = vec2( vPbrWorldPos.z, vPbrWorldPos.y ) * 0.064;
  vec2 wUvZ = vec2( vPbrWorldPos.x, vPbrWorldPos.y ) * 0.064;
  vec2 activeUv = pbrTriW.x >= pbrTriW.z ? wUvX : wUvZ;
  vec3 wMask = texture2D( uPbrNightMask, activeUv ).rgb;
  if ( wMask.r > 0.14 ) {
    vec2 winCell = floor( activeUv * vec2( 8.0, 4.0 ) );
    vec2 roomPair = vec2( floor( winCell.x * 0.5 ), winCell.y );
    vec2 bldgCell = floor( vPbrWorldPos.xz * 0.046 );
    float bldgAct = pbr_hash21( bldgCell * 7.31 );
    float pairRnd = pbr_hash21( roomPair + bldgCell * 13.7 );
    float paneRnd = pbr_hash21( winCell + bldgCell * 29.1 );
    float occ = pairRnd * 0.44 + paneRnd * 0.38 + wMask.g * 0.18;
    float litProb = mix( 0.20, 0.48, pbrNight ) * mix( 0.72, 1.24, bldgAct );
    litProb *= uOccupiedWindows;
    float isLit = smoothstep(1.0 - litProb - 0.035, 1.0 - litProb + 0.035, occ);

    float tempPick = pbr_hash21( winCell * 2.7 + bldgCell * 5.9 );
    vec3 colAmber = vec3( 1.24, 0.80, 0.24 );
    vec3 colGold  = vec3( 1.26, 1.02, 0.48 );
    vec3 colPeach = vec3( 1.20, 0.62, 0.30 );
    vec3 colWarmW = vec3( 1.16, 1.06, 0.78 );
    vec3 glowCol = tempPick < 0.30
      ? colAmber
      : ( tempPick < 0.60 ? colGold : ( tempPick < 0.82 ? colPeach : colWarmW ) );
    float lumVar = mix( 0.72, 1.12, pbr_hash21( winCell * 1.9 + bldgCell * 9.3 ) );
    totalEmissiveRadiance += glowCol * ( wMask.r * isLit * pbrWallMask * pbrNight * pbrMix * lumVar * farMask * 0.72 );
  }
}
`
        : '';

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${lqPrefix}${GLSL_FRAGMENT_HELPERS}
uniform sampler2D uPbrTex;
uniform sampler2D uPbrBump;
${allowFarLodTwinkle ? 'uniform sampler2D uPbrNightMask;\n' : ''}`
        )
        .replace(
          '#include <color_fragment>',
          distant ? `${GLSL_VC_COLOR_FRAGMENT}\n${DISTANT_FACADE_COLOR}` :
          `${GLSL_VC_COLOR_FRAGMENT}
float pbrMix = clamp( uPbrMix, 0.0, 1.0 );
vec3 pbrWn = pbr_safeNormalize( vPbrWorldNormal );
float pbrBumpVal = 0.5;
float pbrWallMask = 1.0 - smoothstep( 0.45, 0.72, abs( pbrWn.y ) );
vec3 pbrTriW = vec3( 0.0, 1.0, 0.0 );
if ( pbrMix > 0.001 ) {
  pbrTriW = pbr_triplanarWeights( pbrWn );
  vec3 texCol = pbr_triplanarRGB( uPbrTex, vPbrWorldPos, pbrTriW, 0.072 );
  pbrBumpVal = pbr_triplanarR( uPbrBump, vPbrWorldPos, pbrTriW, 0.072 );

  // 洁净 1024 拉丝建筑石材三平面微肌理 + 落地接触阴影 Ground Contact AO + 逐栋微色差（±4% 明快统一日漫色系）
  vec3 subtleTex = clamp( texCol / vec3( 0.72 ), 0.90, 1.08 );
  float macroVar = mix( 0.97, 1.03, pbr_vnoise( vPbrWorldPos.xz * 0.018 ) );

  float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );
  vec3 nightBodyTint = mix( vec3( 1.0 ), vec3( 0.24, 0.28, 0.38 ), deepNight * uNightAlbedoDim );
  vec3 aoGrad = pbr_archBaseAOAndWarmGrad( vPbrWorldPos.y, pbrWallMask );
  vec3 contactNuance = pbr_buildingContactAndNuance( vPbrWorldPos, pbrWn, pbrWallMask );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * subtleTex * macroVar * aoGrad * contactNuance * nightBodyTint, pbrMix );
}
`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          distant ? '#include <roughnessmap_fragment>' : `#include <roughnessmap_fragment>
if ( pbrMix > 0.001 ) {
  roughnessFactor = clamp( roughnessFactor + ( pbrBumpVal - 0.5 ) * 0.08 * pbrMix, 0.42, 0.94 );
}
`
        )
        .replace(
          '#include <emissivemap_fragment>',
          farLodEmissiveChunk ? `#include <emissivemap_fragment>\n${farLodEmissiveChunk}` : '#include <emissivemap_fragment>'
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>\n${lightingChunk}`
        );
    };
    mat.needsUpdate = true;
  }

  /**
   * 方案 B 顶点色屋顶与空中花园材质（buildingRoofVC）：
   * - uPbrMix 门控顶点色（toon 下屋顶花园绿床 roofGreenHex 鲜翠饱满，clay 模式下 100% 纯白 0xdad4c8）
   */
  _patchRoofVCMaterial(mat, tex) {
    const shared = this.pbrUniforms;
    const lightingChunk = buildFwidthAnimeCelLightingChunk({
      specStrength: 0.0,
      specThresh: 0.92,
      rimStrength: 0.16,
      isMetal: false,
      streetWashScale: 0.55,
      wetSheenScale: 0.38,
    });
    mat.customProgramCacheKey = () =>
      this._isLowQualityShader ? 'liuzhou_fwidth_roof_vc_v11_lq' : 'liuzhou_fwidth_roof_vc_v11';
    this._trackPatchedMaterial(mat);
    mat.onBeforeCompile = (shader) => {
      const lqPrefix = this._getQualityDefinePrefix();
      shader.uniforms.uPbrMix = shared.uPbrMix;
      shader.uniforms.uNightFactor = shared.uNightFactor;
      shader.uniforms.uNightGlow = shared.uNightGlow;
      shader.uniforms.uOccupiedWindows = shared.uOccupiedWindows;
      shader.uniforms.uRainWetness = shared.uRainWetness;
      shader.uniforms.uRainIntensity = shared.uRainIntensity;
      shader.uniforms.uWeatherTime = shared.uWeatherTime;
      shader.uniforms.uSunDir = shared.uSunDir;
      shader.uniforms.uNightAlbedoDim = shared.uNightAlbedoDim;
      shader.uniforms.uNightFloor = shared.uNightFloor;
      shader.uniforms.uCityLightPos = shared.uCityLightPos;
      shader.uniforms.uCityLightCol = shared.uCityLightCol;
      shader.uniforms.uCityLightOn = shared.uCityLightOn;
      shader.uniforms.uShadowTint = shared.uShadowTint;
      shader.uniforms.uPbrTex = { value: tex.concrete };
      shader.uniforms.uPbrBump = { value: tex.concreteBump };

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_VERTEX_DECLS}`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${GLSL_VERTEX_WORLD_CALC}`);

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${lqPrefix}${GLSL_FRAGMENT_HELPERS}
uniform sampler2D uPbrTex;
uniform sampler2D uPbrBump;
`
        )
        .replace(
          '#include <color_fragment>',
          `${GLSL_VC_COLOR_FRAGMENT}
float pbrMix = clamp( uPbrMix, 0.0, 1.0 );
vec3 pbrWn = pbr_safeNormalize( vPbrWorldNormal );
float pbrBumpVal = 0.5;
if ( pbrMix > 0.001 ) {
  vec3 pbrW = pbr_triplanarWeights( pbrWn );
  vec3 texCol = pbr_triplanarRGB( uPbrTex, vPbrWorldPos, pbrW, 0.078 );
  pbrBumpVal = pbr_triplanarR( uPbrBump, vPbrWorldPos, pbrW, 0.078 );
  vec3 subtleTex = clamp( texCol / vec3( 0.70 ), 0.90, 1.08 );
  float macroVar = mix( 0.96, 1.04, pbr_vnoise( vPbrWorldPos.xz * 0.022 ) );
  float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );
  vec3 nightRoofTint = mix( vec3( 1.0 ), vec3( 0.24, 0.28, 0.36 ), deepNight * uNightAlbedoDim );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * subtleTex * macroVar * nightRoofTint, pbrMix );
}
`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
if ( pbrMix > 0.001 ) {
  roughnessFactor = clamp( roughnessFactor + ( pbrBumpVal - 0.5 ) * 0.08 * pbrMix, 0.40, 0.95 );
}
`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>\n${lightingChunk}`
        );
    };
    mat.needsUpdate = true;
  }

  /**
   * 方案 B 顶点色临街商铺招牌、双色雨棚与 2F 竖向灯箱材质（buildingSignageVC）：
   * - 晴昼：清脆日式动漫赛璐璐着色 + uPbrMix 门控顶点色
   * - 日落 / 夜晚：生动柔和霓虹灯箱自发光（vColor * uNightGlow * 0.85 * uPbrMix）
   * - 白膜（clay）：uPbrMix == 0，零自发光、零顶点色，纯净 0xe5e0d6 石膏白！
   */
  _patchSignageVCMaterial(mat) {
    const shared = this.pbrUniforms;
    const lightingChunk = buildFwidthAnimeCelLightingChunk({
      specStrength: 0.14,
      specThresh: 0.90,
      rimStrength: 0.20,
      isMetal: false,
      streetWashScale: 0.75,
      wetSheenScale: 0.20,
    });
    mat.customProgramCacheKey = () =>
      this._isLowQualityShader ? 'liuzhou_fwidth_signage_vc_v11_lq' : 'liuzhou_fwidth_signage_vc_v11';
    this._trackPatchedMaterial(mat);
    mat.onBeforeCompile = (shader) => {
      const lqPrefix = this._getQualityDefinePrefix();
      shader.uniforms.uPbrMix = shared.uPbrMix;
      shader.uniforms.uNightFactor = shared.uNightFactor;
      shader.uniforms.uNightGlow = shared.uNightGlow;
      shader.uniforms.uOccupiedWindows = shared.uOccupiedWindows;
      shader.uniforms.uRainWetness = shared.uRainWetness;
      shader.uniforms.uRainIntensity = shared.uRainIntensity;
      shader.uniforms.uWeatherTime = shared.uWeatherTime;
      shader.uniforms.uSunDir = shared.uSunDir;
      shader.uniforms.uNightAlbedoDim = shared.uNightAlbedoDim;
      shader.uniforms.uNightFloor = shared.uNightFloor;
      shader.uniforms.uCityLightPos = shared.uCityLightPos;
      shader.uniforms.uCityLightCol = shared.uCityLightCol;
      shader.uniforms.uCityLightOn = shared.uCityLightOn;
      shader.uniforms.uShadowTint = shared.uShadowTint;

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_VERTEX_DECLS}`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${GLSL_VERTEX_WORLD_CALC}`);

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${lqPrefix}${GLSL_FRAGMENT_HELPERS}`)
        .replace(
          '#include <color_fragment>',
          `${GLSL_VC_COLOR_FRAGMENT}
float pbrMix = clamp( uPbrMix, 0.0, 1.0 );
vec3 pbrWn = pbr_safeNormalize( vPbrWorldNormal );
if ( pbrMix > 0.001 ) {
  float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * mix( vec3( 1.0 ), vec3( 0.36, 0.38, 0.46 ), deepNight * uNightAlbedoDim ), pbrMix );
}
`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
#if defined( USE_COLOR_ALPHA )
  vec3 signEmissiveCol = vColor.rgb;
#elif defined( USE_COLOR )
  vec3 signEmissiveCol = vColor;
#else
  vec3 signEmissiveCol = diffuseColor.rgb;
#endif
float signNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
if ( pbrMix > 0.001 && signNight > 0.001 ) {
  totalEmissiveRadiance += signEmissiveCol * ( signNight * 0.85 * pbrMix );
}
`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>\n${lightingChunk}`
        );
    };
    mat.needsUpdate = true;
  }

  /**
   * 地王 / 步步高 / 风情港幕墙玻璃 & 方案 B 顶点色写字楼幕墙玻璃（晴昼天空镜面 + 蓝调夜晚深靛蓝幕墙 × 暖金/15%青白办公灯火）
   */
  _patchOfficeGlassMaterial(mat, tex, vcMode = false) {
    const shared = this.pbrUniforms;
    const baseGlassKey = vcMode ? 'liuzhou_fwidth_office_glass_vc_v11' : 'liuzhou_fwidth_office_glass_v10';
    mat.customProgramCacheKey = () => (this._isLowQualityShader ? `${baseGlassKey}_lq` : baseGlassKey);
    this._trackPatchedMaterial(mat);
    mat.onBeforeCompile = (shader) => {
      const lqPrefix = this._getQualityDefinePrefix();
      shader.uniforms.uPbrMix = shared.uPbrMix;
      shader.uniforms.uNightFactor = shared.uNightFactor;
      shader.uniforms.uNightGlow = shared.uNightGlow;
      shader.uniforms.uOccupiedWindows = shared.uOccupiedWindows;
      shader.uniforms.uRainWetness = shared.uRainWetness;
      shader.uniforms.uRainIntensity = shared.uRainIntensity;
      shader.uniforms.uWeatherTime = shared.uWeatherTime;
      shader.uniforms.uSunDir = shared.uSunDir;
      shader.uniforms.uNightAlbedoDim = shared.uNightAlbedoDim;
      shader.uniforms.uNightFloor = shared.uNightFloor;
      shader.uniforms.uCityLightPos = shared.uCityLightPos;
      shader.uniforms.uCityLightCol = shared.uCityLightCol;
      shader.uniforms.uCityLightOn = shared.uCityLightOn;
      shader.uniforms.uShadowTint = shared.uShadowTint;
      shader.uniforms.uPbrNightMask = { value: tex.nightWindowMask };

      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${GLSL_VERTEX_DECLS}`)
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${GLSL_VERTEX_WORLD_CALC}`);

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\n${lqPrefix}${GLSL_FRAGMENT_HELPERS}
uniform sampler2D uPbrNightMask;
`
        )
        .replace(
          '#include <color_fragment>',
          `${vcMode ? GLSL_VC_COLOR_FRAGMENT : '#include <color_fragment>'}
float pbrMix = clamp( uPbrMix, 0.0, 1.0 );
if ( pbrMix > 0.001 ) {
  float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );
  float heightLift = mix( 0.86, 1.12, smoothstep( 0.0, 130.0, vPbrWorldPos.y ) );
  // 夜晚压深玻璃幕墙至 ~0.38 深邃午夜靛蓝镜面基调
  vec3 darkGlassTint = mix( vec3( 1.0 ), vec3( 0.30, 0.37, 0.50 ), deepNight * uNightAlbedoDim );
  vec3 nightGlassBase = mix( diffuseColor.rgb * heightLift * darkGlassTint, vec3( 0.04, 0.08, 0.18 ) * heightLift, deepNight * 0.52 );
  diffuseColor.rgb = mix( diffuseColor.rgb, nightGlassBase, pbrMix );
}
`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float pbrNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
if ( pbrMix > 0.001 && pbrNight > 0.001 ) {
  vec3 pbrWn = pbr_safeNormalize( vPbrWorldNormal );
  float wallMask = 1.0 - smoothstep( 0.42, 0.70, abs( pbrWn.y ) );
  float deepNight = smoothstep( 0.48, 0.95, pbrNight );
  if ( wallMask > 0.05 ) {
    vec3 pbrW = pbr_triplanarWeights( pbrWn );
    vec2 activeUv = ( pbrW.x >= pbrW.z ? vec2( vPbrWorldPos.z, vPbrWorldPos.y ) : vec2( vPbrWorldPos.x, vPbrWorldPos.y ) ) * 0.058;
    vec3 wMask = texture2D( uPbrNightMask, activeUv ).rgb;
    vec2 cell = floor( activeUv * vec2( 8.0, 4.0 ) );
    vec2 suite = vec2( floor( cell.x * 0.35 ), cell.y );
    float floorBand = pbr_hash21( vec2( floor( vPbrWorldPos.y * 0.24 ), floor( vPbrWorldPos.x * 0.02 ) ) );
    float suiteRnd = pbr_hash21( suite + floor( vPbrWorldPos.xz * 0.03 ) * 11.3 );
    float nearOffice = 1.0 - smoothstep(35.0, 160.0, length(cameraPosition - vPbrWorldPos));
    float isLit = smoothstep(0.888 - 0.368*uOccupiedWindows, 0.928 - 0.368*uOccupiedWindows, suiteRnd * 0.58 + floorBand * 0.42 - 0.06 * nearOffice);

    // 写字楼幕墙：85% 暖琥珀/暖金/蜜桃橙/柔白 + 15% 清冷青白办公灯 #86d4ff
    float huePick = pbr_hash21( suite * 3.1 + floor( vPbrWorldPos.xz * 0.02 ) * 7.7 );
    vec3 colAmber = vec3( 1.22, 0.80, 0.24 ); // #ffb642
    vec3 colGold  = vec3( 1.24, 1.00, 0.48 ); // #ffd878
    vec3 colPeach = vec3( 1.18, 0.62, 0.32 ); // #ff9658
    vec3 colWarmW = vec3( 1.14, 1.04, 0.78 ); // #fff0c4
    vec3 colCyan  = vec3( 0.54, 0.92, 1.24 ); // #86d4ff 清冷青白办公灯 (~15%)
    vec3 officeCol = huePick < 0.15
      ? colCyan
      : ( huePick < 0.42 ? colAmber : ( huePick < 0.68 ? colGold : ( huePick < 0.84 ? colPeach : colWarmW ) ) );

    totalEmissiveRadiance += officeCol * ( wMask.r * isLit * wallMask * pbrNight * pbrMix * (0.88 - 0.40 * nearOffice) );

    // 底层裙楼路灯暖金倒影洗墙（y < 14m）
    if ( deepNight > 0.01 ) {
      float podiumWash = smoothstep(22.0, 125.0, length(cameraPosition - vPbrWorldPos)) * (1.0 - smoothstep(0.5, 14.0, vPbrWorldPos.y)) * smoothstep( -2.0, 0.0, vPbrWorldPos.y );
      totalEmissiveRadiance += vec3( 0.24, 0.13, 0.045 ) * ( podiumWash * wallMask * deepNight * pbrMix );
    }
  }
}
`
        );
    };
    mat.needsUpdate = true;
  }

  get(name) {
    const mat = this.materials[name];
    if (!mat) {
      throw new Error(`[ClayToonMaterialLibrary] Unknown material: ${name}`);
    }
    return mat;
  }

  getPalette(mode = this.mode) {
    return PALETTES[mode] || PALETTES.clay;
  }

  /**
   * 兼容工厂方法：创建挂接 fwidth 三渲二微肌理着色器的自定义表面材质（供 FengqingSampleFurniture 等复用）
   */
  createSurfaceMaterial(profile = 'concrete', parameters = {}) {
    const opts = { ...parameters };
    const mat = new THREE.MeshStandardMaterial(opts);
    const key = String(profile || 'concrete').toLowerCase();
    const mappedProfile =
      key === 'wood' || key === 'timber' || key === 'plaster' || key === 'stucco'
        ? 'concrete'
        : key === 'paving' || key === 'plaza'
          ? 'granite'
          : key === 'brick' || key === 'masonry'
            ? 'stone'
            : key;

    const cfg = PBR_PROFILE_CONFIG[mappedProfile];
    const tex = this.pbrTextures;
    if (cfg && tex && tex[cfg.texKey]) {
      this._patchAnimeTriplanarMaterial(mat, mappedProfile, cfg, tex);
    } else {
      this._patchAnimeCelSolidMaterial(mat, key === 'metal');
    }

    const toonColorHex = mat.color.getHex();
    const clayColorHex =
      typeof opts.clayColor === 'number'
        ? opts.clayColor
        : (key === 'wood' || key === 'timber' ? 0xd8cfc1 : 0xe8e3da);

    const syncMode = (mode) => {
      mat.color.setHex(mode === 'clay' ? clayColorHex : toonColorHex);
      mat.needsUpdate = true;
    };
    if (this.mode === 'clay') {
      syncMode('clay');
    }
    const unsub = this.onModeChange(syncMode);
    const untrack = this._trackPatchedMaterial(mat);
    const origDispose = mat.dispose.bind(mat);
    mat.dispose = () => {
      unsub();
      untrack();
      origDispose();
    };
    return mat;
  }

  /**
   * 联动昼夜时段（day / sunset / night）
   */
  setTimeOfDay(tod) {
    const key = tod === 'night' ? 'night' : tod === 'sunset' ? 'sunset' : 'day';
    this._timeOfDay = key;
    const factor = key === 'night' ? 1.0 : key === 'sunset' ? 0.55 : 0.0;
    this.pbrUniforms.uNightFactor.value = factor;
    this.pbrUniforms.uNightGlow.value = factor;
    this._syncOutlinesForCurrentState();
    this._notifyNightSync();
    return factor;
  }

  setNightGlow(level) {
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    this.pbrUniforms.uNightFactor.value = clamped;
    this.pbrUniforms.uNightGlow.value = clamped;
    this._timeOfDay = clamped >= 0.78 ? 'night' : clamped >= 0.25 ? 'sunset' : 'day';
    this._syncOutlinesForCurrentState();
    this._notifyNightSync();
    return clamped;
  }

  setNightFactor(level) {
    return this.setNightGlow(level);
  }

  setRainWetness(level) {
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    this.pbrUniforms.uRainWetness.value = clamped;
    return clamped;
  }

  setRainIntensity(level) {
    const clamped = Math.max(0, Math.min(1, Number(level) || 0));
    this.pbrUniforms.uRainIntensity.value = clamped;
    return clamped;
  }

  setWeatherTime(timeSec) {
    const next = Number.isFinite(timeSec) ? timeSec : 0;
    this.pbrUniforms.uWeatherTime.value = next;
    return next;
  }

  setShadowTint(hexOrColor) {
    if (hexOrColor === undefined || hexOrColor === null) return this.pbrUniforms.uShadowTint.value;
    if (hexOrColor instanceof THREE.Color) {
      this.pbrUniforms.uShadowTint.value.copy(hexOrColor);
    } else if (typeof hexOrColor === 'number' || typeof hexOrColor === 'string') {
      this.pbrUniforms.uShadowTint.value.set(hexOrColor);
    }
    return this.pbrUniforms.uShadowTint.value;
  }

  setSunDir(vec3) {
    if (!vec3) return this.pbrUniforms.uSunDir.value;
    if (Array.isArray(vec3) && vec3.length >= 3) {
      this.pbrUniforms.uSunDir.value.set(vec3[0], vec3[1], vec3[2]).normalize();
    } else if (typeof vec3.x === 'number' && typeof vec3.y === 'number' && typeof vec3.z === 'number') {
      this.pbrUniforms.uSunDir.value.set(vec3.x, vec3.y, vec3.z).normalize();
    }
    return this.pbrUniforms.uSunDir.value;
  }

  setMode(mode) {
    const next = mode === 'toon' ? 'toon' : 'clay';
    if (this.mode === next) return this.mode;
    this.mode = next;
    this.pbrUniforms.uPbrMix.value = next === 'toon' ? 1.0 : 0.0;

    const palette = PALETTES[next];
    for (const [key, cfg] of Object.entries(palette.materials)) {
      const mat = this.materials[key];
      if (!mat) continue;
      mat.color.setHex(cfg.color);
      if (typeof cfg.roughness === 'number' && 'roughness' in mat) mat.roughness = cfg.roughness;
      if (typeof cfg.metalness === 'number' && 'metalness' in mat) mat.metalness = cfg.metalness;
      if (typeof cfg.opacity === 'number' && 'opacity' in mat) mat.opacity = cfg.opacity;
      if ('clearcoat' in mat) {
        if (typeof cfg.clearcoat === 'number') {
          mat.clearcoat = cfg.clearcoat;
        } else if (next === 'clay') {
          mat.clearcoat =
            key === 'o2oGlassClear'
              ? 0.85
              : key === 'myGlassDeck'
                ? 0.62
                : key === 'cbdDiwangGlass' || key === 'cbdBubugaoCrystalGlass'
                  ? 0.56
                  : key === 'fqBronzeGlass' || key === 'fqTowerGlass' || key === 'urbanGlassBooth'
                    ? 0.48
                    : key === 'cbdPlazaWater'
                      ? 0.45
                      : 0.0;
        }
      }
      if ('clearcoatRoughness' in mat) {
        if (typeof cfg.clearcoatRoughness === 'number') {
          mat.clearcoatRoughness = cfg.clearcoatRoughness;
        } else if (next === 'clay') {
          mat.clearcoatRoughness =
            key === 'o2oGlassClear'
              ? 0.08
              : key === 'myGlassDeck'
                ? 0.12
                : key === 'cbdPlazaWater'
                  ? 0.14
                  : key === 'cbdDiwangGlass' || key === 'cbdBubugaoCrystalGlass'
                    ? 0.16
                    : 0.20;
        }
      }
      if ('envMapIntensity' in mat) {
        mat.envMapIntensity = typeof cfg.envMapIntensity === 'number' ? cfg.envMapIntensity : 1.0;
      }
      mat.needsUpdate = true;
    }
    this._syncOutlinesForCurrentState();
    for (const fn of this._listeners) fn(next, palette);
    return this.mode;
  }

  toggleMode() {
    return this.setMode(this.mode === 'clay' ? 'toon' : 'clay');
  }

  onModeChange(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  dispose() {
    if (typeof this._disposePbrTextures === 'function') {
      this._disposePbrTextures();
    }
    this.pbrUniforms.uParkLawn.value?.dispose();
    this.pbrUniforms.uParkLawn.value = null;
    this._patchedMaterials.clear();
    if (this._reliefMaterials) {
      for (const mat of this._reliefMaterials.values()) {
        if (mat && mat.userData && typeof mat.userData.disposeRelief === 'function') {
          mat.userData.disposeRelief();
        }
        if (mat && typeof mat.dispose === 'function') mat.dispose();
      }
      this._reliefMaterials.clear();
    }
    for (const mat of Object.values(this.materials)) {
      if (mat && typeof mat.dispose === 'function') mat.dispose();
    }
  }

  createReliefPanelMaterial(texturePath = '/public/data/fengqing-portal-relief.jpg', opts = {}) {
    const resolvedPath =
      typeof texturePath === 'string' && texturePath.startsWith('/data/')
        ? `/public${texturePath}`
        : (texturePath || '/public/data/fengqing-portal-relief.jpg');
    const cacheKey = opts.noCache ? null : `${resolvedPath}|${opts.clayColor ?? ''}|${opts.toonColor ?? ''}`;
    if (cacheKey && this._reliefMaterials && this._reliefMaterials.has(cacheKey)) {
      return this._reliefMaterials.get(cacheKey);
    }

    const mat = buildStandaloneReliefPanelMaterial(resolvedPath, opts, {
      getMode: () => this.mode,
      maxAnisotropy: Math.min(4, this._maxAnisotropy || 8),
      onModeChange: (fn) => this.onModeChange(fn),
    });

    if (cacheKey && this._reliefMaterials) {
      this._reliefMaterials.set(cacheKey, mat);
    }
    return mat;
  }
}

function buildStandaloneReliefPanelMaterial(resolvedPath, opts = {}, hooks = {}) {
  const getMode = typeof hooks.getMode === 'function' ? hooks.getMode : () => 'toon';
  const maxAnisotropy = Number.isFinite(hooks.maxAnisotropy) ? hooks.maxAnisotropy : 4;
  const clayColor = opts.clayColor ?? 0xe4dfd6;
  const toonColor = opts.toonColor ?? 0xf0dfc4;
  const mat = new THREE.MeshStandardMaterial({
    color: getMode() === 'toon' ? toonColor : clayColor,
    roughness: opts.roughness ?? 0.84,
    metalness: opts.metalness ?? 0.02,
    polygonOffset: opts.polygonOffset !== false,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  let clayTex = null;
  let toonTex = null;
  let disposed = false;

  const syncMode = (mode) => {
    if (disposed) return;
    const isToon = mode === 'toon';
    mat.color.setHex(isToon ? toonColor : clayColor);
    if (toonTex) {
      mat.map = isToon ? toonTex : (clayTex || toonTex);
    }
    mat.needsUpdate = true;
  };

  const unsubscribe = typeof hooks.onModeChange === 'function' ? hooks.onModeChange(syncMode) : () => {};

  if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    const reliefAniso = Math.min(4, maxAnisotropy);
    loader.load(
      assetUrl(resolvedPath),
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.anisotropy = reliefAniso;
        toonTex = tex;

        if (typeof document !== 'undefined' && tex.image && tex.image.width > 0) {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = tex.image.width;
            canvas.height = tex.image.height;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(tex.image, 0, 0);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const d = imgData.data;
              for (let i = 0; i < d.length; i += 4) {
                const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
                const lifted = Math.min(255, Math.round(lum * 0.78 + 52));
                d[i] = lifted;
                d[i + 1] = Math.max(0, lifted - 2);
                d[i + 2] = Math.max(0, lifted - 6);
              }
              ctx.putImageData(imgData, 0, 0);
              clayTex = new THREE.CanvasTexture(canvas);
              clayTex.colorSpace = THREE.SRGBColorSpace;
              clayTex.wrapS = THREE.ClampToEdgeWrapping;
              clayTex.wrapT = THREE.ClampToEdgeWrapping;
              clayTex.anisotropy = reliefAniso;
            }
          } catch {
            clayTex = null;
          }
        }

        syncMode(getMode());
      },
      undefined,
      () => {}
    );
  }

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    unsubscribe();
    if (toonTex) {
      toonTex.dispose();
      toonTex = null;
    }
    if (clayTex) {
      clayTex.dispose();
      clayTex = null;
    }
  };
  mat.userData.disposeRelief = cleanup;
  const origDispose = mat.dispose.bind(mat);
  mat.dispose = () => {
    cleanup();
    origDispose();
  };
  return mat;
}

export function createReliefPanelMaterial(materialLibOrPath, texturePath, opts) {
  if (
    materialLibOrPath &&
    typeof materialLibOrPath === 'object' &&
    typeof materialLibOrPath.createReliefPanelMaterial === 'function'
  ) {
    return materialLibOrPath.createReliefPanelMaterial(texturePath, opts);
  }
  const rawPath =
    typeof materialLibOrPath === 'string'
      ? materialLibOrPath
      : '/public/data/fengqing-portal-relief.jpg';
  const resolvedPath =
    typeof rawPath === 'string' && rawPath.startsWith('/data/')
      ? `/public${rawPath}`
      : (rawPath || '/public/data/fengqing-portal-relief.jpg');
  const options = typeof materialLibOrPath === 'string' ? (texturePath || {}) : (opts || {});
  // 脱离 materialLib 调用时绝不新建整套 ClayToonMaterialLibrary（避免泄漏 98MB 程序纹理）
  return buildStandaloneReliefPanelMaterial(resolvedPath, options);
}

export function createCreaseOutline(geometry, material, thresholdAngle = 24) {
  const edges = createCreaseEdges(geometry, thresholdAngle);
  const lines = new THREE.LineSegments(edges, material);
  lines.renderOrder = 2;
  lines.raycast = () => {};
  return lines;
}
