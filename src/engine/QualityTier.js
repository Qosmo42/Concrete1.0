// 在启动菜单和 Three.js 加载之前也可读取，避免不同阶段采用不同档位。
export function parseQualityTier(value) {
  const tier = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (tier === 'low') return 'mobile';
  return tier === 'mobile' || tier === 'balanced' || tier === 'high' ? tier : null;
}
