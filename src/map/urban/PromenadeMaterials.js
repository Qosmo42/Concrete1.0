import * as THREE from 'three';
import { markShared } from '../../player/ProceduralAssetUtils.js';

// 本地手绘图集只生成一次，不在每个实例或昼夜切换时重画。
export function paintedMap(width, height, draw, name, color = true) {
  if (typeof document === 'undefined') return null;
  const page = document.createElement('canvas');
  page.width = width;
  page.height = height;
  draw(page.getContext('2d'));
  const texture = new THREE.CanvasTexture(page);
  texture.name = name;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return markShared(texture);
}

export function makeRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 复用全城的昼夜、雨天、冷暖光和低画质分支。白模下保留花叶镂空，去除图集与顶点色的染色。
// fill 为局部灯罩反照在食物、叶片等近物上的弱暖色，随表面颜色变化，不创建灯光对象。
export function promenadeMaterial(lib, { vertex = false, fill = 0, bounce = 0, ...options } = {}) {
  const mat = lib.createAnimeToonMaterial(0xffffff, { rimStrength: 0.06, ...options, gradient: 'crisp3' });
  mat.vertexColors = vertex;
  const compile = mat.onBeforeCompile;
  const program = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => `${program()}_fq_promenade_${fill}_${bounce}`;
  mat.onBeforeCompile = (shader) => {
    compile(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuse, diffuseColor.rgb, uPbrMix);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .77, .54)
          * mix(${bounce.toFixed(4)}, ${fill.toFixed(4)}, uNightFactor) * uPbrMix;`);
  };
  return mat;
}

export function addPart(parent, name, geometry, material, { obstacle = false, thin = false, shadow = false } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.userData = { walkable: false, obstacle, isThinBarrier: thin, skipAnimeOutline: true };
  parent.add(mesh);
  return mesh;
}
