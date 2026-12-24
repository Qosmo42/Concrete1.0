import * as THREE from 'three';
import { streetMaterial } from './StreetLight.js';
import { addPart } from './PromenadeMaterials.js';

// 网格节点采样道路、坡面与铺地的真实交点。一般用作饰面，需铺设整片路面时由调用者显式登记。
// UV 以米计，分缝和嵌条在片元内用屏幕导数抗锯齿，避免远摄时出现高频闪动。
export function paving(
  { lib, surface },
  parent,
  name,
  bounds,
  pattern,
  { step = 1.49, level = null, bias = 0.042, transform = null, uvAt = null, sealEdges = true } = {}
) {
  const [x, z, x1, z1] = bounds;
  const nx = Math.ceil((x1 - x) / step),
    nz = Math.ceil((z1 - z) / step);
  const pos = [],
    uv = [],
    ids = [];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const a = x + ((x1 - x) * i) / nx,
        b = z + ((z1 - z) * j) / nz;
      const [px, pz] = transform ? transform(a, b) : [a, b];
      const y = typeof level === 'function' ? level(px, pz, a, b) : (level ?? surface(px, pz));
      pos.push(px, y + bias, pz);
      if (uvAt) uv.push(...uvAt(px, pz, a, b));
      else uv.push(a, b);
      if (j > 0 && i > 0) {
        const k = j * (nx + 1) + i;
        ids.push(k - nx - 2, k - 1, k, k - nx - 2, k, k - nx - 1);
      }
    }
  // 沿拼接边补盖路沿两侧数厘米的台差。只抬起局部低侧，连续坡面保持原斜率。
  const raw = sealEdges ? pos.slice() : null;
  if (sealEdges)
    for (let j = 1; j < nz; j++)
      for (let i = 1; i < nx; i++) {
        const k = (j * (nx + 1) + i) * 3 + 1;
        let crest = 0;
        for (const d of [3, (nx + 1) * 3]) {
          const diff = (raw[k + d] + raw[k - d]) * 0.5 - raw[k];
          if (diff > 0.015 && diff < 0.33) crest = Math.max(crest, diff);
        }
        pos[k] += Math.min(0.15, crest * 1.49);
      }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(ids);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mat = streetMaterial(lib, { day: 0.204, fill: 0.239, tint: 0xffecd3 });
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -1;
  const compile = mat.onBeforeCompile,
    key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => key() + '_paving_' + name;
  mat.onBeforeCompile = (shader) => {
    compile(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPaving;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaving=uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vPaving;
        float band(float d,float r,float w){
          float aa=max(.012,fwidth(d)*.72);
          return 1.-smoothstep(max(0.,w-aa),w+aa,abs(d-r));
        }
        float rings(vec2 c,float r){
          float d=length(vPaving-c);
          return max(max(band(d,r,.51),band(d,r+.768,.044)),max(band(d,.548*r,.345),band(d,.122*r,.18)));
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 pos=vPaving;
        vec3 stone=vec3(.612,.491,.385);
        ${pattern}
        vec2 grid=vec2(pos.x*1.13+mod(floor(pos.y*1.64),2.)*.5,pos.y*1.64);
        vec2 f=fwidth(grid);
        vec2 gap=1.-smoothstep(vec2(0.),vec2(.013)+f*.62,abs(fract(grid+.5)-.5));
        float joint=max(gap.x,gap.y);
        float slab=fract(sin(dot(floor(grid),vec2(18.2,42.9)))*183.43);
        float close=1.-smoothstep(.06,.46,max(f.x,f.y));
        stone*=1.+close*((slab-.5)*.069-joint*.396);
        diffuseColor.rgb=mix(diffuseColor.rgb,stone,uPbrMix);`
      );
  };
  return addPart(parent, name, geo, mat);
}
