// 只在风情港平台的原石材上计算入口灯斑与楼梯侧面的嵌灯。
// 保留全部行走面和原有的花岗岩贴图、材质切换及低画质分支。无需重铺地面或添加实时光源。
const LIGHT = `
  vec3 p = vArcadeStone;
  if (uArcadeAmount > .001 && p.y < uArcadeLevels.y - .01 && p.x < -515. && p.x > -535.
      && p.z > 431. && p.z < 462.) {
    vec2 q = abs(p.xz - vec2(-524.5, 453.));
    vec2 spacing = abs(q - vec2(3.5, 1.5));
    float lamp = 1. - smoothstep(.12, 3.8, length(spacing * vec2(.82, 1.)));
    float entry = (1. - smoothstep(5.7, 8.2, q.x)) * (1. - smoothstep(3.2, 7.2, q.y));
    float floorLight = entry * (.12 + lamp * .47) * (1. - smoothstep(.7, 3.5, p.y));
    float signLight = entry * (1. - smoothstep(.0, 3., abs(p.y - 2.1))) * .13;
    vec3 light = vec3(1., .60, .28) * (floorLight + signLight);
    float bank = abs(p.x + 528.);
    if (bank < 3.01 && p.z >= 431.98 && p.z <= 450.02) {
      float run = smoothstep(2., 2.78, bank);
      float h = fract((p.y - uArcadeLevels.x) * 48. / (uArcadeLevels.y - uArcadeLevels.x));
      float cap = smoothstep(2.13, 2.19, bank) * (1. - smoothstep(2.58, 2.64, bank));
      float strip = cap * (1. - smoothstep(.08, .18, abs(h - .59)));
      light += vec3(1., .54, .20) * (.089 + .255 * run + 1.56 * strip);
    }
    totalEmissiveRadiance += uArcadeAmount * light * diffuseColor.rgb;
  }
`;

// 单独的变体只作用于本组，避免改写同名的全局材质。颜色跟随原色板。
export function arcadeStone(lib, source, { courtY, deckY }) {
  if (!lib.createSurfaceMaterial) return source;
  const { color, roughness, metalness, envMapIntensity, side } = source;
  const local = lib.createSurfaceMaterial('granite', { color, roughness, metalness, envMapIntensity, side });
  const sync = () => {
    local.color.copy(source.color);
    local.roughness = source.roughness;
    local.envMapIntensity = source.envMapIntensity;
  };
  sync();
  local.addEventListener('dispose', lib.onModeChange(sync));
  const compile = local.onBeforeCompile;
  const program = local.customProgramCacheKey;
  local.customProgramCacheKey = () => program() + '_fq_arcade';
  local.onBeforeCompile = (shader) => {
    compile(shader);
    shader.uniforms.uArcadeNight = lib.pbrUniforms.uNightFactor;
    shader.uniforms.uArcadePaint = lib.pbrUniforms.uPbrMix;
    shader.uniforms.uArcadeLevels = { value: [courtY, deckY] };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vArcadeStone;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vArcadeStone = (modelMatrix * vec4(transformed, 1.)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vArcadeStone;
        uniform float uArcadeNight;
        uniform float uArcadePaint;
        uniform vec2 uArcadeLevels;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float uArcadeAmount = uArcadePaint * uArcadeNight;
        ${LIGHT}`);
  };
  return local;
}
