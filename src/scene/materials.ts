import * as THREE from "three";

export interface SceneShaderUniforms {
  uHeightScale: { value: number };
  uHideEstimated: { value: number };
  uLensMode: { value: number };
  uNight: { value: number };
  uTime: { value: number };
  uClarity: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunAlt: { value: number };
  uDawnFactor: { value: number };
  uSunsetFactor: { value: number };
  uHorizonColor: { value: THREE.Color };
  uZenithColor: { value: THREE.Color };
  uSunGlowColor: { value: THREE.Color };
  uPlainDatumM: { value: number };
}

export function createSceneUniforms(plainDatumMeters = 490): SceneShaderUniforms {
  return {
    uHeightScale: { value: 1.0 },
    uHideEstimated: { value: 0.0 },
    uLensMode: { value: 0.0 },
    uNight: { value: 0.0 },
    uTime: { value: 0.0 },
    uClarity: { value: 0.72 },
    uSunDir: { value: new THREE.Vector3(0.85, 0.25, 0.45).normalize() },
    uSunAlt: { value: 0.25 },
    uDawnFactor: { value: 1.0 },
    uSunsetFactor: { value: 0.0 },
    uHorizonColor: { value: new THREE.Color("#e8dfd1") },
    uZenithColor: { value: new THREE.Color("#9dbad1") },
    uSunGlowColor: { value: new THREE.Color("#f5cb86") },
    uPlainDatumM: { value: plainDatumMeters }
  };
}

export function createBuildingMaterial(uniforms: SceneShaderUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#ece6d9"),
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.FrontSide
  });
  mat.customProgramCacheKey = () => "chengdu-building-v3";

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHeightScale = uniforms.uHeightScale;
    shader.uniforms.uHideEstimated = uniforms.uHideEstimated;
    shader.uniforms.uLensMode = uniforms.uLensMode;
    shader.uniforms.uNight = uniforms.uNight;
    shader.uniforms.uTime = uniforms.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aBaseY;
attribute vec4 aMeta;
uniform float uHeightScale;
uniform float uHideEstimated;
varying float vRelH;
varying float vBakedAO;
varying float vTier;
varying float vFacadeSeed;
varying float vHeightUnits;
varying float vLocalY;
varying vec2 vWorldXZ;
varying vec3 vObjNormal;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vRelH = aMeta.x / 255.0;
vBakedAO = aMeta.y / 255.0;
vTier = aMeta.z;
vFacadeSeed = aMeta.w / 255.0;
vObjNormal = normalize(normal);

if (uHideEstimated > 0.5 && aMeta.z > 2.5) {
  transformed = vec3(0.0);
  vHeightUnits = 0.0;
  vLocalY = 0.0;
} else {
  float origSpan = max(0.0, transformed.y - aBaseY);
  float scaledSpan = origSpan * uHeightScale;
  transformed.y = min(transformed.y, aBaseY) + scaledSpan;
  vLocalY = scaledSpan;
  vHeightUnits = origSpan / max(vRelH, 0.04);
}
vWorldXZ = transformed.xz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uHeightScale;
uniform float uHideEstimated;
uniform float uLensMode;
uniform float uNight;
uniform float uTime;
varying float vRelH;
varying float vBakedAO;
varying float vTier;
varying float vFacadeSeed;
varying float vHeightUnits;
varying float vLocalY;
varying vec2 vWorldXZ;
varying vec3 vObjNormal;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float distToSeg(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0);
  return length(p - (a + ab * t));
}

float getAxisCorridor(vec2 worldXZ) {
  float d = distToSeg(worldXZ, vec2(86.71, -382.37), vec2(75.59, -352.40));
  d = min(d, distToSeg(worldXZ, vec2(75.59, -352.40), vec2(63.02, -274.61)));
  d = min(d, distToSeg(worldXZ, vec2(63.02, -274.61), vec2(35.30, -232.15)));
  d = min(d, distToSeg(worldXZ, vec2(35.30, -232.15), vec2(15.87, -179.69)));
  d = min(d, distToSeg(worldXZ, vec2(15.87, -179.69), vec2(8.70, -141.26)));
  d = min(d, distToSeg(worldXZ, vec2(8.70, -141.26), vec2(7.87, -57.64)));
  d = min(d, distToSeg(worldXZ, vec2(7.87, -57.64), vec2(4.83, -27.88)));
  d = min(d, distToSeg(worldXZ, vec2(4.83, -27.88), vec2(-1.46, -11.24)));
  d = min(d, distToSeg(worldXZ, vec2(-1.46, -11.24), vec2(4.79, 234.25)));
  d = min(d, distToSeg(worldXZ, vec2(4.79, 234.25), vec2(4.81, 445.95)));
  return 1.0 - smoothstep(10.0, 22.0, d);
}`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
if (uHideEstimated > 0.5 && vTier > 2.5) {
  discard;
}

vec3 baseStone = mix(vec3(0.89, 0.86, 0.80), vec3(0.95, 0.93, 0.88), vFacadeSeed);
baseStone *= mix(0.95, 1.04, vRelH);

vec3 lensColor = baseStone;
if (uLensMode > 0.5 && uLensMode < 1.5) {
  if (vTier < 0.5) {
    lensColor = vec3(0.239, 0.545, 0.522); // #3d8b85 OSM实测高度
  } else if (vTier < 1.5) {
    lensColor = vec3(0.773, 0.604, 0.318); // #c59a51 OSM楼层推算
  } else if (vTier < 2.5) {
    lensColor = vec3(0.424, 0.549, 0.620); // #6c8c9e GHSL卫星反演
  } else {
    lensColor = vec3(0.651, 0.659, 0.624); // #a6a89f 12m暂估
  }
}

float aoFactor = mix(0.58, 1.0, vBakedAO);
diffuseColor.rgb = lensColor * aoFactor;

if (uLensMode > 1.5 && uLensMode < 3.5) {
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.64, 0.66, 0.65), 0.35) * 0.68;
}

if (uLensMode > 4.5) {
  float inCorridor = getAxisCorridor(vWorldXZ);
  vec3 warmAxial = diffuseColor.rgb * vec3(1.06, 1.02, 0.92);
  vec3 corridorRgb = mix(diffuseColor.rgb, warmAxial, inCorridor * 0.65);
  diffuseColor.rgb = mix(diffuseColor.rgb * 0.56, corridorRgb, inCorridor);
}
`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
float axisCorridorMask = (uLensMode > 4.5 && uNight > 0.05) ? getAxisCorridor(vWorldXZ) : 0.0;
if (uNight > 0.05 && vFacadeSeed > 0.5) {
  float heightMeters = vHeightUnits * 100.0;
  if (heightMeters > 24.0 && abs(vObjNormal.y) < 0.45) {
    float floorStep = 0.036 * uHeightScale;
    float bayStep = 0.045;
    float floorIdx = floor(vLocalY / floorStep);
    float bayCoord = (vWorldXZ.x * 0.89 + vWorldXZ.y * 0.46) / bayStep;
    float bayIdx = floor(bayCoord);

    float fx = fract(bayCoord);
    float fy = fract(vLocalY / floorStep);
    float inPane = step(0.18, fx) * step(fx, 0.82) * step(0.22, fy) * step(fy, 0.78);

    float cellRand = hash21(vec2(floorIdx + floor(vFacadeSeed * 37.0), bayIdx + floor(vFacadeSeed * 83.0)));
    float lit = step(0.79, cellRand) * inPane;
    vec3 warmAmber = mix(vec3(0.88, 0.72, 0.48), vec3(0.95, 0.83, 0.61), fract(cellRand * 13.7));
    float axisGain = uLensMode > 4.5 ? mix(0.58, 1.32, axisCorridorMask) : 1.0;
    totalEmissiveRadiance += warmAmber * lit * uNight * 0.72 * axisGain;
  }
}
if (uLensMode > 4.5 && uNight > 0.05 && axisCorridorMask > 0.01) {
  vec3 corridorGlow = vec3(0.902, 0.725, 0.365) * (0.05 + 0.08 * vRelH);
  totalEmissiveRadiance += corridorGlow * axisCorridorMask * uNight;
}
`
      );
  };

  return mat;
}

export function createBuildingHighlightMaterial(uniforms: SceneShaderUniforms): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color("#dfb968"),
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  mat.customProgramCacheKey = () => "chengdu-building-highlight-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHeightScale = uniforms.uHeightScale;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aBaseY;
uniform float uHeightScale;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
transformed.y = min(transformed.y, aBaseY) + max(0.0, transformed.y - aBaseY) * uHeightScale;`
      );
  };
  return mat;
}

export function createBuildingDepthMaterial(uniforms: SceneShaderUniforms): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.FrontSide
  });
  mat.customProgramCacheKey = () => "chengdu-building-depth-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHeightScale = uniforms.uHeightScale;
    shader.uniforms.uHideEstimated = uniforms.uHideEstimated;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aBaseY;
attribute vec4 aMeta;
uniform float uHeightScale;
uniform float uHideEstimated;
varying float vDepthTier;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vDepthTier = aMeta.z;
if (uHideEstimated > 0.5 && aMeta.z > 2.5) {
  transformed = vec3(0.0);
} else {
  transformed.y = min(transformed.y, aBaseY) + max(0.0, transformed.y - aBaseY) * uHeightScale;
}`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uHideEstimated;
varying float vDepthTier;`
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
if (uHideEstimated > 0.5 && vDepthTier > 2.5) {
  discard;
}`
      );
  };
  return mat;
}

export function createTerrainMaterial(uniforms: SceneShaderUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#ebe7dc"),
    roughness: 0.94,
    metalness: 0.0,
    side: THREE.FrontSide
  });
  mat.customProgramCacheKey = () => "chengdu-terrain-v3";

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLensMode = uniforms.uLensMode;
    shader.uniforms.uPlainDatumM = uniforms.uPlainDatumM;
    shader.uniforms.uNight = uniforms.uNight;
    shader.uniforms.uDawnFactor = uniforms.uDawnFactor;
    shader.uniforms.uSunDir = uniforms.uSunDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float aElevM;
varying float vElevM;
varying vec3 vTerrainNormalW;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vElevM = aElevM;
vTerrainNormalW = normalize(mat3(modelMatrix) * normal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uLensMode;
uniform float uPlainDatumM;
uniform float uNight;
uniform float uDawnFactor;
uniform vec3 uSunDir;
varying float vElevM;
varying vec3 vTerrainNormalW;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec3 plainLimestone = vec3(0.922, 0.906, 0.863); // #ebe7dc (410-650m)
vec3 foothillSage   = vec3(0.792, 0.839, 0.749); // #cad6bf (650-1000m)
vec3 ridgeSage      = vec3(0.624, 0.710, 0.604); // #9fb59a (1000-1400m)
vec3 alpinePine     = vec3(0.424, 0.510, 0.475); // #6c8279 (1400-2400m)
vec3 alpineSlate    = vec3(0.357, 0.439, 0.471); // #5b7078 (2400-3500m)
vec3 snowIvory      = vec3(0.992, 0.990, 0.980); // crisp sunlit snow cap (2800-5364m)
vec3 alpenglow      = vec3(1.000, 0.800, 0.560); // 日照金山

vec3 sandColor = mix(plainLimestone, foothillSage, smoothstep(580.0, 740.0, vElevM));
sandColor = mix(sandColor, ridgeSage, smoothstep(820.0, 1400.0, vElevM));
sandColor = mix(sandColor, alpinePine, smoothstep(1400.0, 2350.0, vElevM));
sandColor = mix(sandColor, alpineSlate, smoothstep(2250.0, 3150.0, vElevM));

float snowMask = smoothstep(2850.0, 3650.0, vElevM);
float ndlTerrain = max(dot(normalize(vTerrainNormalW), normalize(uSunDir)), 0.0);
vec3 snowLit = mix(snowIvory * 0.92, snowIvory * 1.04, 0.35 + 0.65 * ndlTerrain);
snowLit = mix(snowLit, alpenglow, uDawnFactor * (0.45 + 0.50 * ndlTerrain));
sandColor = mix(sandColor, snowLit, snowMask);

if (uLensMode > 3.5 && uLensMode < 4.5) {
  vec3 basinTone = vec3(0.898, 0.878, 0.824);
  vec3 piedmontTone = vec3(0.792, 0.741, 0.608);
  vec3 montaneTone = vec3(0.510, 0.608, 0.545);
  vec3 subalpineTone = vec3(0.415, 0.495, 0.525);
  vec3 nivalTone = vec3(0.945, 0.945, 0.925);

  vec3 geoColor = mix(basinTone, piedmontTone, smoothstep(520.0, 950.0, vElevM));
  geoColor = mix(geoColor, montaneTone, smoothstep(950.0, 2200.0, vElevM));
  geoColor = mix(geoColor, subalpineTone, smoothstep(2200.0, 3600.0, vElevM));
  geoColor = mix(geoColor, nivalTone, smoothstep(3600.0, 4400.0, vElevM));

  float elevDeriv = max(fwidth(vElevM), 0.5);
  float step50 = abs(fract(vElevM / 50.0 - 0.5) - 0.5) / (elevDeriv / 50.0);
  float step250 = abs(fract(vElevM / 250.0 - 0.5) - 0.5) / (elevDeriv / 250.0);
  float step1000 = abs(fract(vElevM / 1000.0 - 0.5) - 0.5) / (elevDeriv / 1000.0);

  float line50 = (1.0 - smoothstep(0.0, 1.25, step50)) * (1.0 - smoothstep(1100.0, 1800.0, vElevM));
  float line250 = 1.0 - smoothstep(0.0, 1.45, step250);
  float line1000 = 1.0 - smoothstep(0.0, 1.75, step1000);

  geoColor = mix(geoColor, vec3(0.44, 0.47, 0.42), line50 * 0.24);
  geoColor = mix(geoColor, vec3(0.30, 0.34, 0.31), line250 * 0.46);
  geoColor = mix(geoColor, vec3(0.20, 0.23, 0.22), line1000 * 0.72);
  sandColor = geoColor;
}

if (uNight > 0.05) {
  vec3 nightPlain = vec3(0.135, 0.195, 0.225);
  vec3 nightSnow = vec3(0.26, 0.33, 0.40);
  vec3 nightTarget = mix(nightPlain, nightSnow, smoothstep(3400.0, 4200.0, vElevM));
  sandColor = mix(sandColor, nightTarget, uNight * 0.86);
}
diffuseColor.rgb = sandColor;`
      );
  };

  return mat;
}

export function createHorizonMaterial(uniforms: SceneShaderUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: false,
    side: THREE.FrontSide,
    uniforms: {
      uSunDir: uniforms.uSunDir,
      uClarity: uniforms.uClarity,
      uHorizonColor: uniforms.uHorizonColor,
      uNight: uniforms.uNight,
      uDawnFactor: uniforms.uDawnFactor,
      uSunsetFactor: uniforms.uSunsetFactor
    },
    vertexShader: `
attribute float aElevM;
attribute float aDistKm;
varying float vElevM;
varying float vDistKm;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  vElevM = aElevM;
  vDistKm = aDistKm;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`,
    fragmentShader: `
uniform vec3 uSunDir;
uniform float uClarity;
uniform vec3 uHorizonColor;
uniform float uNight;
uniform float uDawnFactor;
uniform float uSunsetFactor;

varying float vElevM;
varying float vDistKm;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);

  vec3 baseSlope = mix(vec3(0.37, 0.46, 0.53), vec3(0.50, 0.59, 0.66), smoothstep(1400.0, 3600.0, vElevM));
  float snowMask = smoothstep(3450.0, 4050.0, vElevM);
  vec3 snowIvory = vec3(0.985, 0.985, 0.975); // crisp sunlit snow cap

  // Morning golden alpenglow on eastern-facing sunlit snow faces
  vec3 alpenglow = vec3(1.0, 0.80, 0.56);
  vec3 snowLit = mix(snowIvory * 0.88, snowIvory * 1.04, 0.35 + 0.65 * ndl);
  snowLit = mix(snowLit, alpenglow, uDawnFactor * (0.48 + 0.48 * ndl));

  vec3 mountainCol = mix(baseSlope * (0.62 + 0.42 * ndl), snowLit, snowMask);

  // Sunset dramatic western backlighting silhouette
  vec3 silhouette = mix(vec3(0.27, 0.32, 0.38), vec3(0.42, 0.45, 0.52), snowMask * 0.45);
  mountainCol = mix(mountainCol, silhouette, uSunsetFactor * 0.72);

  // Night moonlight coolness
  mountainCol = mix(mountainCol, vec3(0.11, 0.14, 0.18) + snowMask * vec3(0.08, 0.10, 0.13), uNight);

  // Beer-Lambert atmospheric extinction driven by clarity slider
  float extinction = mix(0.025, 0.0020, clamp(uClarity, 0.0, 1.0));
  float transmittance = exp(-max(vDistKm, 0.0) * extinction);
  vec3 finalCol = mix(uHorizonColor, mountainCol, clamp(transmittance, 0.0, 1.0));

  gl_FragColor = vec4(finalCol, 1.0);
}
`
  });
}

export function createSkyDomeMaterial(uniforms: SceneShaderUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: uniforms.uSunDir,
      uHorizonColor: uniforms.uHorizonColor,
      uZenithColor: uniforms.uZenithColor,
      uSunGlowColor: uniforms.uSunGlowColor,
      uClarity: uniforms.uClarity,
      uNight: uniforms.uNight
    },
    vertexShader: `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: `
uniform vec3 uSunDir;
uniform vec3 uHorizonColor;
uniform vec3 uZenithColor;
uniform vec3 uSunGlowColor;
uniform float uClarity;
uniform float uNight;
varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, 0.0, 1.0);
  float grad = pow(h, 0.52);
  vec3 sky = mix(uHorizonColor, uZenithColor, grad);

  float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
  float halo = pow(sunCos, 10.0) * (0.28 + 0.25 * (1.0 - uClarity)) * (1.0 - uNight);
  float disk = smoothstep(0.9992, 0.9997, sunCos) * (1.0 - uNight);
  sky += uSunGlowColor * (halo * 0.65 + disk * 1.15);

  gl_FragColor = vec4(sky, 1.0);
}
`
  });
}

export interface CoreMaterialSet {
  terrain: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  park: THREE.MeshStandardMaterial;
  roadsRing: THREE.MeshStandardMaterial;
  roadsArterial: THREE.MeshStandardMaterial;
  roadsStreet: THREE.MeshStandardMaterial;
  greenway: THREE.MeshStandardMaterial;
  districtBorders: THREE.MeshStandardMaterial;
  horizon: THREE.ShaderMaterial;
  sky: THREE.ShaderMaterial;
  buildings: THREE.MeshStandardMaterial;
  buildingDepth: THREE.MeshDepthMaterial;
  buildingHighlight: THREE.MeshBasicMaterial;
}

export function createCoreMaterialSet(uniforms: SceneShaderUniforms): CoreMaterialSet {
  return {
    terrain: createTerrainMaterial(uniforms),
    water: new THREE.MeshStandardMaterial({
      color: new THREE.Color("#8cb7b6"),
      roughness: 0.34,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    }),
    park: new THREE.MeshStandardMaterial({
      color: new THREE.Color("#c2d2b5"),
      roughness: 0.92,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    }),
    roadsRing: new THREE.MeshStandardMaterial({
      color: new THREE.Color("#c66c4c"),
      roughness: 0.85,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    }),
    roadsArterial: new THREE.MeshStandardMaterial({
      color: new THREE.Color("#c9c2b2"),
      roughness: 0.88,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1.5,
      polygonOffsetUnits: -1.5
    }),
    roadsStreet: new THREE.MeshStandardMaterial({
      color: new THREE.Color("#dcd6c8"),
      roughness: 0.92,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    }),
    greenway: new THREE.MeshStandardMaterial({
      color: new THREE.Color("#9fb89b"),
      roughness: 0.78,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2.2,
      polygonOffsetUnits: -2.2
    }),
    districtBorders: new THREE.MeshStandardMaterial({
      color: new THREE.Color("#7c7058"),
      roughness: 0.78,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -2.4,
      polygonOffsetUnits: -2.4
    }),
    horizon: createHorizonMaterial(uniforms),
    sky: createSkyDomeMaterial(uniforms),
    buildings: createBuildingMaterial(uniforms),
    buildingDepth: createBuildingDepthMaterial(uniforms),
    buildingHighlight: createBuildingHighlightMaterial(uniforms)
  };
}

