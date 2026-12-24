// 从柳州大桥与五星街向两侧辨认的江边住宅。只改已有楼体的分色和构造，
// 质心和相对高度同时匹配，重排轮廓序号后仍能复用。地基、碰撞、沿街入口照旧。
const frontages = [
  { x: -668.2, z: 335.3, h: 100, style: 'west', body: 0xa5604f, sill: 0xf2e3cc, jamb: 0x593d39 },
  { x: -406.9, z: 311, h: 88, style: 'east', body: 0xc18a63, sill: 0xf0d9b3, jamb: 0x66463f },
  { x: -379.5, z: 115.9, h: 124, body: 0xf0dec5, sill: 0xbd9371, jamb: 0x564c4b },
  { x: -490.9, z: 114.7, h: 100, body: 0xd3b9a6, sill: 0xe8dbc7, jamb: 0x76574f },
];

export function riverHomeProfile(profile, x, z, height) {
  if (height < 80 || z < 110 || z > 340 || x < -680 || x > -370) return profile;
  const tower = frontages.find((t) => Math.abs(t.h - height) < 3 && Math.hypot(x - t.x, z - t.z) < 1.7);
  if (!tower) return profile;
  return {
    ...profile,
    riverHome: tower.style,
    palette: {
      ...profile.palette,
      primaryHex: tower.body,
      secondaryHex: tower.sill,
      accentHex: tower.jamb,
      glassHex: 0x274255,
      baseHex: 0x564540,
      roofHex: 0x655a55,
    },
  };
}

// 两种连续的临江住宅立面。西边围着弧形轮廓走一圈白色带窗，东边用竖向砖柱分隔阳台。
// 窗洞与墙垛在同一条边上首尾相接，低档只收起远处看不清的线脚和部分出挑楼板。
export function buildRiverWalls(info, y0, floors, { paint, panel, box, balcony }) {
  const { edges, roofY: top, profile, mobileLite: lite, buckets, pal } = info;
  const west = profile.riverHome === 'west',
    step = (top - y0) / floors;
  for (const e of edges) {
    const { tx, tz, nx, nz, len, x0, z0 } = e;
    const strip = (buffer, color, start, end, low, high, reach = 0) =>
      paint(buffer, color, (buf) => panel(buf, e, start, end, low, high, -reach));
    const rib = (color, u, w, y, h, reach) =>
      paint(buckets.secondary, color, (buf) =>
        box(
          buf,
          x0 + tx * u + nx * (reach * 0.5 - 0.025),
          y,
          z0 + tz * u + nz * (reach * 0.5 - 0.025),
          tx,
          tz,
          nx,
          nz,
          w * 0.5,
          reach * 0.5 + 0.025,
          h
        )
      );
    if (len < 3.95) {
      strip(buckets.primary, pal.primaryHex, 0, len, y0, top);
      continue;
    }
    const corner = west && nx > 0.43 && nz < 0.65;
    const bays = Math.max(1, Math.round(len / (corner ? 5.4 : 4.15)));
    const pier = Math.min(0.63, len * 0.073);
    const interval = (len - 2 * pier) / bays;
    const margin = interval * (corner ? 0.061 : west ? 0.167 : 0.107);
    let cursor = 0;
    for (let b = 0; b < bays; b++) {
      const start = pier + b * interval + margin,
        end = pier + (b + 1) * interval - margin;
      const brick = !corner && b % 3 === 0 ? pal.accentHex : pal.primaryHex;
      strip(buckets.primary, brick, cursor, start, y0, top);
      strip(buckets.glass, pal.glassHex, start, end, y0, top);
      if (b > 0 && !lite) rib(brick, start - margin, 0.82 * margin, y0, top - y0, 0.168);
      cursor = end;
    }
    strip(buckets.primary, pal.primaryHex, cursor, len, y0, top);
    rib(corner ? pal.secondaryHex : pal.primaryHex, pier * 0.54, pier * 0.98, y0, top - y0, 0.326);
    const terraces = west && (nz > 0.66 || nx > 0.79 || nx < -0.71);
    const seats = west ? 1 : Math.max(1, Math.round(len / 15.1));
    const lane = len / seats;
    const railW = terraces ? len - 0.91 : Math.min(7.05, lane * 0.48);
    for (let i = 0; i <= floors; i++) {
      const h = y0 + i * step;
      const band = i === floors || i === 0 || i % 7 === 1;
      const white = corner || band || (west && (nz > 0.7 || nx < -0.78));
      const trim = white ? pal.secondaryHex : pal.primaryHex;
      strip(buckets.primary, trim, 0, len, Math.max(y0, h - 0.264), Math.min(top, h + (band ? 0.92 : 0.63)), 0.133);
      if (!lite || band) {
        const y = Math.min(top - 0.27, h + 0.086);
        rib(white ? 0xf6ebd4 : pal.accentHex, len * 0.5, len - 0.13, y, band ? 0.266 : 0.134, band ? 0.456 : 0.241);
      }
      if (i === 0 || i === floors || len < 5.7 || (lite && i % 2 === 0) || (!terraces && west && i % 3 !== 1)) continue;
      for (let j = 0; j < seats; j++) {
        const center = (j + 0.5) * lane;
        const rails = band || corner ? pal.secondaryHex : west ? 0xcebba4 : 0x775545;
        balcony(
          buckets,
          rails,
          pal.secondaryHex,
          x0 + tx * center,
          h,
          z0 + tz * center,
          tx,
          tz,
          nx,
          nz,
          railW,
          terraces ? 1.06 : 0.936,
          band ? 0.875 : 0.66,
          !lite,
          lite
        );
      }
    }
  }
}

// 西侧棕红色高层的白色冠台和青灰小亭。内接圆沿用屋顶设备的安全落点。
export function buildRiverPavilion(info, deck, { paint, box, band, quad }) {
  const {
    interior: { x, z, maxRadius },
    buckets,
    pal,
    mobileLite,
  } = info;
  const r = Math.min(8.48, maxRadius * 0.86);
  const ring = (size) =>
    Array.from({ length: 8 }, (_, i) => {
      const a = ((i + 0.5) * Math.PI) / 4;
      return [x + Math.cos(a) * size * r, z + Math.sin(a) * size * r];
    });
  const shelf = (size, base, h, tint) =>
    paint(buckets.secondary, tint, (buf) => band(buf, ring(size), base, base + h, true, true));
  shelf(0.74, deck, 2.11, 0x715650);
  shelf(0.998, deck + 1.98, 0.38, pal.secondaryHex);
  shelf(0.892, deck + 2.33, 0.37, 0x584f48);
  const eave = deck + 6.02;
  paint(buckets.primary, pal.secondaryHex, (buf) => {
    for (const [a, b] of ring(0.68)) box(buf, a, deck + 2.68, b, 1, 0, 0, 1, 0.213, 0.213, 3.39);
  });
  shelf(0.954, eave - 0.092, 0.319, 0xf2e4c6);
  const hip = ring(0.994),
    crown = ring(0.19),
    rise = r * 0.35;
  const p = ([a, b], h) => [a, h, b];
  paint(buckets.roof, 0x3e5465, (buf) => {
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      quad(
        buf,
        p(hip[i], eave + 0.167),
        p(hip[j], eave + 0.167),
        p(crown[j], eave + rise),
        p(crown[i], eave + rise),
        0,
        1,
        0
      );
    }
  });
  shelf(0.212, eave + rise - 0.068, 0.22, pal.secondaryHex);
  if (!mobileLite) shelf(0.062, eave + rise + 0.14, 0.678, 0xb78a48);
  return eave + rise + 0.15;
}
