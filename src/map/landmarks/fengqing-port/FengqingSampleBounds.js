export const FENGQING_SAMPLE = Object.freeze({ x: -486, z: 444, radius: 100 });

export function isInFengqingSample(x, z) {
  return (x - FENGQING_SAMPLE.x) ** 2 + (z - FENGQING_SAMPLE.z) ** 2 <= FENGQING_SAMPLE.radius ** 2;
}
