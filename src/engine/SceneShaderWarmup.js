import * as THREE from 'three';

// Three.js r174 的 compile 会遍历所有网格（包括不可见组），并单独从 targetScene
// 收集可见灯光。只选取每种材质和顶点布局的实际代表，不改父子关系或 visible。
export function collectWarmupDraws(root, visibleOnly = false) {
  const seen = new Map();
  const draws = [];
  const collect = (obj) => {
    if (!(obj.isMesh || obj.isLine || obj.isPoints || obj.isSprite) || !obj.material) return;
    const geometry = obj.geometry;
    const { position, normal, color } = geometry?.morphAttributes || {};
    // 多材质、变形、蒙皮和批绘对象保留原始调用，不合并它们的特殊变体。
    if (!geometry || Array.isArray(obj.material) || obj.isSkinnedMesh || obj.isBatchedMesh ||
        obj.isSprite || position || normal || color || obj.morphTexture) {
      draws.push(obj);
      return;
    }
    const attrs = geometry.attributes;
    const layout = (obj.isInstancedMesh ? (obj.instanceColor ? 2 : 1) : 0) |
      (attrs.tangent ? 4 : 0) | (attrs.color?.itemSize === 4 ? 8 : 0) |
      (obj.isPoints ? (attrs.uv ? 16 : 32) : obj.isLine ? 64 : 0);
    let variants = seen.get(obj.material);
    if (!variants) seen.set(obj.material, variants = new Set());
    if (variants.has(layout)) return;
    variants.add(layout);
    draws.push(obj);
  };
  if (visibleOnly) root.traverseVisible(collect);
  else root.traverse(collect);

  // 只供 renderer.compile[Async] 使用的只读遍历视图。灯光由真实场景一次性提供。
  const view = new THREE.Group();
  view.traverse = (visit) => {
    for (const draw of draws) visit(draw);
  };
  return view;
}

// r174 的首次 getUniforms 还会同步读取程序、顶点和片元的三份日志。
// 仅对已确认链接成功的程序跳过日志回读，失败时仍走 Three 原有的完整诊断。
const primedPrograms = new WeakSet();
function primeProgram(renderer, gl, program) {
  const debug = renderer.debug;
  if (debug?.checkShaderErrors === true && gl && program.program &&
      gl.getProgramParameter(program.program, gl.LINK_STATUS) === true) {
    debug.checkShaderErrors = false;
    try {
      program.getUniforms();
    } finally {
      debug.checkShaderErrors = true;
    }
  } else {
    program.getUniforms();
  }
  primedPrograms.add(program);
}

const firstFrameQueue = new WeakSet();
export function primeReadyPrograms(renderer) {
  const gl = renderer?.getContext?.();
  for (const program of renderer?.info?.programs ?? []) {
    if (primedPrograms.has(program) || firstFrameQueue.has(program) || !program.isReady?.() || !program.getUniforms) continue;
    primeProgram(renderer, gl, program);
  }
}

// 移动端只预读这次首帧提交的程序。街景、车辆异步完成时不可抢走这批工作，
// 否则它们的回调会把几百次同步查询重新挤在同一帧。等待期间允许网络和输入继续。
export async function primeFirstFramePrograms(renderer, pause) {
  const gl = renderer?.getContext?.();
  const queue = (renderer?.info?.programs ?? []).filter(
    (p) => p.program && p.getUniforms && !primedPrograms.has(p) && !firstFrameQueue.has(p)
  );
  for (const program of queue) firstFrameQueue.add(program);
  try {
    await pause;
    let start = performance.now();
    for (const program of queue) {
      if (gl?.isContextLost?.()) return;
      if (!program.program) continue;
      primeProgram(renderer, gl, program);
      if (performance.now() - start >= 12) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        start = performance.now();
      }
    }
  } finally {
    for (const program of queue) firstFrameQueue.delete(program);
  }
}

// 不透明通道仍按组、显式顺序和材质排序。同材质内先绘制相同顶点格式，
// 避免每次在普通网格和实例网格之间切换时都重建 Three 的程序参数和缓存键。
function objectLayout(object) {
  return object.isInstancedMesh ? (object.instanceColor ? 2 : 1) : object.isSkinnedMesh ? 3 : 0;
}

export function sortOpaque(a, b) {
  return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder ||
    a.material.id - b.material.id || objectLayout(a.object) - objectLayout(b.object) ||
    a.z - b.z || a.id - b.id;
}

// 法线描边覆盖所有材质，按顶点格式分组，透明通道维持 Three 原有的深度顺序。
export function sortNormals(a, b) {
  return a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder ||
    objectLayout(a.object) - objectLayout(b.object) ||
    a.material.id - b.material.id || a.z - b.z || a.id - b.id;
}
