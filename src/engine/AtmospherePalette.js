import { Color, MathUtils } from 'three';

// 时钟输出 0（白天）→ 1（金色时刻）→ 2（夜晚）。颜色在渲染器的线性空间混合。
export function createPaletteSampler(uniforms, presets, bindings) {
  const entries = Object.entries(bindings).map(([uniformName, property]) => {
    const uniform = uniforms[uniformName];
    const stops = [presets.day[property], presets.sunset[property], presets.night[property]];
    return { uniform, stops: uniform.value.isColor ? stops.map(hex => new Color(hex)) : stops };
  });
  return function applyPalette(position) {
    const index = position < 1 ? 0 : 1;
    const weight = MathUtils.clamp(position - index, 0, 1);
    for (const { uniform, stops } of entries) {
      if (uniform.value.isColor) uniform.value.lerpColors(stops[index], stops[index + 1], weight);
      else uniform.value = MathUtils.lerp(stops[index], stops[index + 1], weight);
    }
  };
}
