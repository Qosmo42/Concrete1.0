import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';

/**
 * 视角模型层（ViewmodelPass）—— 解决第一人称大视野下的「穿模」
 *
 * 自己的车 / 手 / 身体（以后是汽车驾驶舱）放到独立图层 VIEWMODEL_LAYER：
 * - 主镜头只看图层 0，世界照常渲染（近裁剪面保持 0.25m，远景深度精度不受影响）；
 * - 本 Pass 在世界和描边之后、泛光之前，清空深度，用一台近裁剪面 1cm 的镜头只画视角模型层。
 * 于是车把、后视镜、手永远完整，不会被近裁剪面切掉，也不会被墙、栏杆、路边物体穿过去。
 * 灯光同时开启该图层，视角模型的受光与世界一致。
 */

export const VIEWMODEL_LAYER = 1;

export class ViewmodelPass extends Pass {
  constructor(scene, mainCamera) {
    super();
    this.scene = scene;
    this.mainCamera = mainCamera;
    this.camera = new THREE.PerspectiveCamera(mainCamera.fov, mainCamera.aspect, 0.01, 40);
    this.camera.layers.set(VIEWMODEL_LAYER);
    this.needsSwap = false;
    this.clear = false;
    this.enabled = false;
    this._lightsTagged = 0;
  }

  // 让所有灯光（及阴影相机）也作用于视角模型层
  tagLights() {
    let n = 0;
    this.scene.traverse((o) => {
      if (!o.isLight) return;
      n++;
      o.layers.enable(VIEWMODEL_LAYER);
      if (o.shadow && o.shadow.camera) o.shadow.camera.layers.enable(VIEWMODEL_LAYER);
    });
    this._lightsTagged = n;
  }

  _sync() {
    const c = this.camera;
    const m = this.mainCamera;
    c.position.copy(m.position);
    c.quaternion.copy(m.quaternion);
    if (c.fov !== m.fov || c.aspect !== m.aspect) {
      c.fov = m.fov;
      c.aspect = m.aspect;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  _draw(renderer, target) {
    if (!this._lightsTagged) this.tagLights();
    this._sync();
    const bg = this.scene.background;
    const autoClear = renderer.autoClear;
    this.scene.background = null;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
    this.scene.background = bg;
  }

  render(renderer, writeBuffer, readBuffer) {
    this._draw(renderer, this.renderToScreen ? null : readBuffer);
  }

  // 不走后期合成（低画质）时直接叠加到屏幕
  renderDirect(renderer) {
    if (!this.enabled) return;
    this._draw(renderer, null);
  }
}
