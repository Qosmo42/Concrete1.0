// HUD 路名与大地图共用原始路段。首次查询再建索引，不增加底图烘焙步骤。
export function buildRoadNameIndex(geo) {
  const spans = [];
  const CELL = 60;
  const grid = new Map();
  for (const r of geo.roads || []) {
    if (!r.name || !r.path) continue;
    const half = (r.width || 6) / 2 + 4;
    for (let i = 0; i < r.path.length - 1; i++) {
      const [x0, z0] = r.path[i];
      const [x1, z1] = r.path[i + 1];
      const seg = { x0, z0, x1, z1, half, name: r.name };
      if (!r.bridge && !r.name.endsWith('桥')) {
        const length = Math.hypot(x1 - x0, z1 - z0);
        if (length >= 14) {
          const rank = r.kind === 'primary' || r.kind === 'motorway' ? 2 : r.kind === 'secondary' ? 1 : 0;
          spans.push({ ...seg, length, rank });
        }
      }
      const gx0 = Math.floor((Math.min(x0, x1) - half) / CELL);
      const gx1 = Math.floor((Math.max(x0, x1) + half) / CELL);
      const gz0 = Math.floor((Math.min(z0, z1) - half) / CELL);
      const gz1 = Math.floor((Math.max(z0, z1) + half) / CELL);
      for (let gx = gx0; gx <= gx1; gx++)
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = gx + '_' + gz;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(seg);
        }
    }
  }
  function at(x, z) {
    const list = grid.get(Math.floor(x / CELL) + '_' + Math.floor(z / CELL));
    if (!list) return null;
    let best = null;
    let bd = Infinity;
    for (const s of list) {
      const dx = s.x1 - s.x0;
      const dz = s.z1 - s.z0;
      const L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / L2));
      const d = Math.hypot(x - (s.x0 + dx * t), z - (s.z0 + dz * t));
      if (d < s.half && d < bd) {
        bd = d;
        best = s.name;
      }
    }
    return best;
  }
  return { at, spans };
}

// 传入绘图像素。按道路等级和视口内位置选取，每条街只出现一次，避让图钉、文字与控件。
export function placeStreetNames(spans, view, width, height, dpr, occupied) {
  const { cx, cz, scale } = view;
  const zoom = scale / dpr;
  if (zoom < 0.36) return [];
  const choices = [];
  const halfW = width / 2, halfH = height / 2;
  for (const { x0, z0, x1, z1, length, rank, name } of spans) {
    if (rank === 0 && zoom < 0.88) continue;
    const size = (rank === 2 ? 12 : 11) * dpr;
    const span = size * (name.length * 1.13 + 1);
    const pixels = length * scale;
    if (pixels < span || Math.min(x0, x1) > cx + halfW / scale || Math.max(x0, x1) < cx - halfW / scale ||
        Math.min(z0, z1) > cz + halfH / scale || Math.max(z0, z1) < cz - halfH / scale) continue;
    const dx = (x1 - x0) * scale, dy = (z1 - z0) * scale;
    const angle = dx < 0 ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx);
    const w = (Math.abs(dx) * span + Math.abs(dy) * size) / pixels + 8 * dpr;
    const h = (Math.abs(dy) * span + Math.abs(dx) * size) / pixels + 8 * dpr;
    // 以路段为基准定锚。长路段保留多个候选位置，移出屏幕或被图钉遮住后才切换。
    const n = Math.max(1, Math.floor(pixels / (176 * dpr)));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const sx = halfW + (x0 - cx) * scale + dx * t;
      const sy = halfH + (z0 - cz) * scale + dy * t;
      if (sx < w / 2 || sx > width - w / 2 || sy < h / 2 || sy > height - h / 2) continue;
      choices.push({ name, rank, sx, sy, angle, size, x: sx - w / 2, y: sy - h / 2, w, h,
        score: (sx - halfW) ** 2 + (sy - halfH) ** 2 });
    }
  }
  choices.sort((a, b) => b.rank - a.rank || a.score - b.score);
  const placed = [], used = new Set();
  const limit = Math.min(18, Math.ceil(width * height / (dpr * dpr * 48000)));
  for (const c of choices) {
    if (used.has(c.name)) continue;
    if (occupied.some((p) => c.x < p.x + p.w && c.x + c.w > p.x && c.y < p.y + p.h && c.y + c.h > p.y)) continue;
    if (placed.some((p) => (p.sx - c.sx) ** 2 + (p.sy - c.sy) ** 2 < (110 * dpr) ** 2)) continue;
    placed.push(c);
    used.add(c.name);
    if (placed.length >= limit) break;
  }
  return placed;
}
