import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/**
 * 电影级 GPU 径向速度模糊后处理 Pass（SpeedBlurPass）
 *
 * 特性：
 * - 10-tap 径向缩放动态模糊（Radial Zoom Motion Blur），带细微抖动抑制条纹
 * - 中心安全锐利区（半径 < 0.24 严格 0 模糊，保证车辆主体、前路与第一人称仪表 100% 锐利）
 * - 0.24 → 0.88 平滑三次曲线向四周屏幕边缘递增径向拉丝模糊
 * - 克制的边缘径向 RGB 微色散（~0.0022 * uIntensity）与冲刺聚光微暗角
 * - uIntensity <= 0.004 时自动关闭（this.enabled = false），零 GPU 开销
 */

const SpeedBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uIntensity: { value: 0.0 },
    uCenter: { value: new THREE.Vector2(0.5, 0.48) },
    uBoost: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uIntensity;
    uniform vec2 uCenter;
    uniform float uBoost;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 delta = vUv - uCenter;
      float dist = length(delta);

      // 中心安全锐利区：半径 < 0.24 严格 0 模糊；0.24 -> 0.88 平滑三次曲线递增
      float radial = smoothstep(0.24, 0.88, dist);
      float weight = radial * radial * (3.0 - 2.0 * radial);

      if (uIntensity <= 0.004 || weight <= 0.0005) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      // 10-tap 径向缩放动态模糊（沿指向消失点方向拉丝采样，带微抖动消除阶梯）
      float strength = uIntensity * (0.052 + 0.026 * uBoost) * weight;
      vec2 dir = -delta * strength;
      float jitter = (hash12(vUv * 512.0) - 0.5) * 0.065;

      vec4 accum = vec4(0.0);
      float wSum = 0.0;
      const int TAPS = 10;
      for (int i = 0; i < TAPS; i++) {
        float t = (float(i) / float(TAPS - 1)) + jitter * (1.0 / float(TAPS));
        t = clamp(t, 0.0, 1.0);
        float w = 1.0 - 0.62 * t;
        vec2 sampleUv = clamp(vUv + dir * t, vec2(0.001), vec2(0.999));
        accum += texture2D(tDiffuse, sampleUv) * w;
        wSum += w;
      }
      vec4 col = accum / max(wSum, 0.0001);

      // 克制的边缘径向 RGB 微色散（~0.0022 * uIntensity，冲刺略增强）
      float chromaAmp = 0.0022 * uIntensity * (1.0 + 0.45 * uBoost) * weight;
      if (chromaAmp > 0.00005) {
        vec2 radUnit = delta / max(dist, 0.0001);
        vec2 uvR = clamp(vUv + radUnit * chromaAmp, vec2(0.001), vec2(0.999));
        vec2 uvB = clamp(vUv - radUnit * chromaAmp, vec2(0.001), vec2(0.999));
        float rEdge = texture2D(tDiffuse, uvR).r;
        float bEdge = texture2D(tDiffuse, uvB).b;
        col.r = mix(col.r, rEdge, 0.42);
        col.b = mix(col.b, bEdge, 0.42);
      }

      // 极轻边缘暗角聚光感（冲刺时强化视觉聚焦，绝不脏画面）
      float vig = 1.0 - weight * (0.045 * uIntensity + 0.065 * uIntensity * uBoost);
      col.rgb *= vig;

      gl_FragColor = col;
    }
  `,
};

export class SpeedBlurPass extends Pass {
  constructor() {
    super();
    this.uniforms = THREE.UniformsUtils.clone(SpeedBlurShader.uniforms);
    this.material = new THREE.ShaderMaterial({
      name: 'SpeedBlurShader',
      uniforms: this.uniforms,
      vertexShader: SpeedBlurShader.vertexShader,
      fragmentShader: SpeedBlurShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
    this.needsSwap = true;
    this.enabled = false;
  }

  setParams(intensity, centerXOffset = 0, boost = 0) {
    const clampedI = THREE.MathUtils.clamp(Number(intensity) || 0, 0, 1);
    const clampedX = THREE.MathUtils.clamp(Number(centerXOffset) || 0, -0.14, 0.14);
    const clampedB = THREE.MathUtils.clamp(Number(boost) || 0, 0, 1);
    this.uniforms.uIntensity.value = clampedI;
    this.uniforms.uCenter.value.set(0.5 + clampedX, 0.48);
    this.uniforms.uBoost.value = clampedB;
    this.enabled = clampedI > 0.004;
  }

  getIntensity() {
    return this.uniforms.uIntensity.value;
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tDiffuse.value = readBuffer.texture;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.fsQuad.render(renderer);
  }

  dispose() {
    if (this.material) this.material.dispose();
    if (this.fsQuad) this.fsQuad.dispose();
  }
}
