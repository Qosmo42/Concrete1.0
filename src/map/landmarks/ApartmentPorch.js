import * as THREE from 'three';

// 现有门廊的顶灯、深檐、柱脚和门槛都使用原有顶点。光照只投在自家石材上，不污染路面和楼上住户。
const STONE = `
  vec3 p = vPorchPosition;
  if (p.y < 4.51 && p.z > -2.56 && uPorchPaint > .5) {
    float x = abs(p.x);
    float pillar = length(vec2(max(0., x - 3.55), p.z - 1.65));
    float foot = length(vec2(x - 3.55, p.z - 1.65));
    float underRoof = 1. - smoothstep(3.6, 5.1, x);
    float spill = (1. - smoothstep(1.1, 4.8, p.z)) * underRoof;
    float h = smoothstep(-.16, .12, p.y);
    float stone = 1. - .38 * (1. - smoothstep(.27, .83, foot)) * (1. - h);
    float panel = .5 + .5 * cos(p.x * 3.3);
    float wash = max(.0, 1. - .34 * abs(p.y - 2.7));
    float sill = (1. - smoothstep(-.01, .01, p.y)) * (1. - smoothstep(.0, .1, abs(p.z - 3.79)));

    if (p.y < .005 && p.y > -.165) {
      // 顺着踏步边缘铺 90 × 45 cm 细缝浅石，边沿一条青灰石和一条窄铜嵌缝。
      vec2 cell = vec2(p.x, p.z - 2.8) / vec2(.90, .45);
      vec2 d = .5 - abs(fract(cell) - .5);
      vec2 aa = clamp(fwidth(cell), vec2(.002), vec2(.24));
      float seam = 1. - min(smoothstep(.0, .009 + aa.x, d.x), smoothstep(.0, .016 + aa.y, d.y));
      float tone = .93 + .055 * sin(dot(floor(cell),vec2(53.5,28.6)));
      stone *= tone * (1. - .29 * seam);
      float frame = max(abs(p.x) - 3.09, p.z - 2.35);
      float band = 1. - smoothstep(.055, .07, abs(frame));
      float gold = 1. - smoothstep(.012, .024, abs(frame - .146));
      diffuseColor.rgb *= mix(vec3(1.), vec3(.27, .40, .43), band);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.98,.58,.21), gold);
    }
    float frontPost = (1. - smoothstep(.31, .44, foot)) * smoothstep(.03,.2,p.y);
    float pool = (1. - smoothstep(.1, 2.9, pillar)) * (1. - h);
    vec3 light = vec3(.58,.325,.137) * (.32 + .48 * wash + .16 * panel);
    diffuseColor.rgb *= stone;
    totalEmissiveRadiance += diffuseColor.rgb * (
      vec3(.072,.075,.075) * spill * (1. - uPorchNight) +
      uPorchNight * (light * (spill + .48 * pool)
        + vec3(1.,.56,.16) * (.37 * sill + .22 * frontPost)
        + vec3(.115,.125,.135) * (1. - smoothstep(4.2, 9., x))));
  }
`;

// 原客厅挂画的文惠桥局部做成玻璃腰线。只传入默认插画，与玩家更换的相册完全隔离。
const GLASS = `
  vec3 p = vPorchPosition;
  if (p.y < 3.7 && abs(p.z + 2.28) < .09 && abs(p.x) <= 2.91 && uPorchPaint > .5) {
    float height = p.y - 1.47;
    float frost = 1. - smoothstep(.527,.536,abs(height));
    float edge = 1. - smoothstep(.009,.016,abs(abs(height) - .575));
    vec2 uv = vec2(.50 + p.x * .156, .441 + height * .25);
    vec3 art = texture2D(uDoorArtwork,uv).rgb;
    vec3 day = mix(vec3(.14,.28,.34), vec3(.54,.77,.9), smoothstep(.1,3.6,p.y));
    vec3 night = mix(vec3(.42,.235,.10),vec3(1.,.68,.32),smoothstep(.06,3.55,p.y));
    vec3 lit = mix(day,night,uPorchNight);
    float streak = .12 * (1. - smoothstep(.1,.7,abs(mod(p.x - .28 * p.y + 2.,2.6) - 1.9)));
    lit *= .94 + streak;
    lit = mix(lit, art * vec3(1.19,1.08,.93) + vec3(.04), .91 * frost);
    outgoingLight = mix(lit, vec3(.95,.72,.39), .98 * edge);
    diffuseColor.a = .86 + frost * .116;
  }
`;

export function finishApartmentPorch(stone, glass, origin, artwork, paint) {
  const light = { value: 0 };
  function finish(mat, key, marker, pass) {
    mat.customProgramCacheKey = () => 'apartment_porch_' + key;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPorchOrigin = { value: origin };
      shader.uniforms.uPorchNight = light;
      shader.uniforms.uPorchPaint = paint || { value: 1 };
      if (artwork) shader.uniforms.uDoorArtwork = { value: artwork };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uPorchOrigin;
          varying vec3 vPorchPosition;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vPorchPosition = (modelMatrix * vec4(transformed, 1.)).xyz - uPorchOrigin;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vPorchPosition;
          uniform float uPorchNight;
          uniform float uPorchPaint;
          ${key === 'glass' ? 'uniform sampler2D uDoorArtwork;' : ''}`)
        .replace(marker, key === 'glass' ? pass + marker : marker + pass);
    };
  }
  finish(stone, 'stone', '#include <emissivemap_fragment>', STONE);
  if (artwork) finish(glass, 'glass', '#include <opaque_fragment>', GLASS);
  return light;
}
