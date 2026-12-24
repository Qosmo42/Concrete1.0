// 第三人称镜头从肩部向后探测。查询世界表面时只改变相机的参考高度，不能改变人物迈步的高度。
export function createCameraGroundSweep(clearance, baseOptions) {
  const raised = { stepUp: baseOptions.stepUp };

  // 下楼时身后台阶可能比脚点高出 1.5 米。将采样范围放到略高于探针，避免漏掉紧贴镜头的踏面。
  function optionsAt(footY, lensY, walking) {
    if (!walking || lensY - footY + .20 <= baseOptions.stepUp) return baseOptions;
    raised.stepUp = lensY - footY + .20;
    return raised;
  }

  function distance(sx, sy, sz, dx, dy, dz, limit, footY, walking, current, dt) {
    let prev = .6, preferred = limit;
    const pivot = sy - footY;
    for (let d = .6; d <= limit; d += .35) {
      const y = sy + dy * d;
      const gap = clearance(sx + dx * d, y, sz + dz * d, footY, optionsAt(footY, y, walking));
      if (gap < .35) {
        // 建筑、地面和隧道继续按真实接触位置回缩。四次二分把 35 cm 的区间细化到 2.2 cm 以内。
        let lo = prev, hi = d;
        for (let b = 0; b < 4; b++) {
          const mid = (lo + hi) * .5;
          const my = sy + dy * mid;
          if (clearance(sx + dx * mid, my, sz + dz * mid, footY, optionsAt(footY, my, walking)) < .35) hi = mid;
          else lo = mid;
        }
        limit = Math.max(.9, lo - .12);
        break;
      }
      // 连续下台阶时，根据已走过的坡度提前收近镜头，避免每到一级台阶才突然跳变。
      // 只使用本轮已有的采样，平地、路缘和头顶的楼板不参与。
      if (walking && d >= .95 && y - gap > footY + .52 && pivot > gap) {
        const approach = (pivot - gap) / d;
        preferred = Math.min(preferred, Math.max(1.4, (pivot - .56) / approach));
      }
      prev = d;
    }
    const safe = limit + (current - limit) * Math.exp(-(limit < current ? 20 : 4.5) * Math.max(0, dt));
    if (preferred >= limit) return safe;
    const smooth = preferred + (current - preferred) * Math.exp(-5 * Math.max(0, dt));
    // 预判最多每秒收近 4 米，遇到真实遮挡仍优先执行原来的安全回缩。
    return Math.min(safe, Math.max(current - 4 * Math.max(0, dt), smooth));
  }

  return { optionsAt, distance };
}
