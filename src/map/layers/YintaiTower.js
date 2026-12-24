// 柳州大桥南端的弧面塔楼和折线形商场。沿用轮廓数据给出的高度与中心，
// 只替换原楼二层以上的立面。四根银翼由幕墙转向冠部，临江一侧开口较深。
export function isYintaiTower({ cx, cz, ring, height }) {
  return ring.length === 15 && Math.abs(height - 132) < 2 && Math.hypot(cx + 584.5, cz - 1031.9) < 2;
}

export function isYintaiMall({ cx, cz, ring, height }) {
  return ring.length === 25 && Math.abs(height - 28) < 1.5 && Math.hypot(cx + 587.2, cz - 1004) < 2;
}

export function buildYintaiTower(info, y0, { paint, quad, cap }) {
  const { cx, cz, roofY, buckets: b, mobileLite: lite } = info;
  const segments = lite ? 32 : 48;
  const delta = (Math.PI * 2) / segments;
  const deck = roofY - 12.1;
  // 局部正面与临江的最长幕墙边对齐。塔身内收，留出裙楼的露台。
  const angle = Math.atan2(4.4, 16.3);
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  function point(a, y, out = 0) {
    const s = Math.sin(a),
      c = Math.cos(a);
    const u = (17.12 + out) * s;
    const v = (17.94 + out) * c * (1 + 0.186 * s * s);
    return [cx + cos * u + sin * v, y, cz + sin * u - cos * v];
  }
  const upper = (a) => {
    const c = Math.cos(a);
    return roofY + 4.7 + 1.48 * Math.sin(a) - Math.pow(Math.abs(c), 5) * (c > 0 ? 11.8 : 6.4);
  };
  const face = (buffer, color, points, inward = false) => {
    const [x, , z] = points[0];
    paint(buffer, color, (buf) => quad(buf, ...points, inward ? cx - x : x - cx, 0, inward ? cz - z : z - cz));
  };
  const roof = [];
  let top = deck;
  for (let q = 0; q < segments; q++) {
    const a = q * delta,
      d = (q + 1) * delta;
    const h = upper(a),
      j = upper(d);
    top = Math.max(top, h);
    const [x, , z] = point(a, deck);
    roof.push([x, z]);
    function sheet(buffer, color, lo, hi, reach = 0, lo2 = lo, hi2 = hi, inward = false) {
      face(
        buffer,
        color,
        [point(a, lo, reach), point(d, lo2, reach), point(d, hi2, reach), point(a, hi, reach)],
        inward
      );
    }
    sheet(b.glass, 0x1a394a, y0, deck);
    const step = 3.15 * (lite ? 2 : 1);
    for (let base = info.groundFloorY + 3.15 * 5; base < deck - 0.46; base += step) {
      sheet(b.primary, 0x2b4354, base - 0.43, base + 0.073, 0.087);
    }
    if (q % 2 === 0 || !lite)
      face(b.secondary, 0x5c7584, [
        point(a - 0.004, y0, 0.118),
        point(a + 0.004, y0, 0.118),
        point(a + 0.004, deck, 0.118),
        point(a - 0.004, deck, 0.118),
      ]);
    sheet(b.primary, 0x233949, deck, h - 0.92, 0, deck, j - 0.92);
    sheet(b.primary, 0x445561, deck, h - 0.92, -0.51, deck, j - 0.92, true);
    const layers = lite ? 4 : 7;
    for (let n = 1; n < layers; n++) {
      const f = n / layers;
      const y = deck + f * (h - deck - 1.05),
        r = deck + f * (j - deck - 1.05);
      sheet(b.secondary, n % 2 === 0 ? 0x80909a : 0x536c7c, y, y + 0.19, 0.22, r, r + 0.19);
    }
    sheet(b.secondary, 0xd6dfe1, h - 1.17, h, 0.36, j - 1.17, j);
    sheet(b.signage, 0xa1eaff, h - 0.57, h - 0.13, 0.517, j - 0.57, j - 0.13);
    sheet(b.secondary, 0xd6dfe1, h - 1.17, h, -0.56, j - 1.17, j, true);
    paint(b.roof, 0xe2dfd6, (buf) =>
      quad(buf, point(a, h, 0.36), point(d, j, 0.36), point(d, j, -0.56), point(a, h, -0.56), 0, 1, 0)
    );
  }
  info.roofContourRing = roof;
  info.skipNightContour = true;
  paint(b.roof, 0x566678, (buf) => cap(buf, roof, deck, true));
  // 银翼由直立逐渐斜向外卷，沿两条不同曲线展开，夜间只亮内缘。
  for (const turn of [0, Math.PI])
    for (const side of [-1, 1]) {
      const edgeAngle = (t, u) => {
        const inside = 0.383 + 0.6 * t ** 2.9,
          outside = 0.518 + 0.96 * t ** 2.32;
        return turn + side * (inside + u * (outside - inside));
      };
      const rail = (t, u, depth) => {
        const a = edgeAngle(Math.max(t, 0), u);
        const y = t < 0 ? y0 : deck - 16 + t * (upper(a) - 0.45 - deck + 16);
        return point(a, y, depth);
      };
      const steps = lite ? 10 : 16;
      const cuts = lite ? [0, 0.14, 0.44, 0.72, 1] : [0, 0.14, 0.32, 0.52, 0.72, 0.88, 1];
      for (let i = 0; i <= steps; i++) {
        const v = i / steps,
          start = (i - 1) / steps;
        // 双向细分，确保大曲率部位的角点和中部都在百叶之外。
        for (let j = 1; j < cuts.length; j++) {
          const l = cuts[j - 1],
            r = cuts[j];
          const edge = j === 1;
          const color = edge ? 0xaff4ff : j === cuts.length ? 0xc9d3d6 : 0xf3f0e5;
          face(edge ? b.signage : b.secondary, color, [
            rail(start, l, 0.81),
            rail(start, r, 0.81),
            rail(v, r, 0.81),
            rail(v, l, 0.81),
          ]);
          if (i === steps)
            paint(b.secondary, 0xe5e3de, (buf) =>
              quad(buf, rail(v, l, 0.81), rail(v, r, 0.81), rail(v, r, 0), rail(v, l, 0), 0, 1, 0)
            );
        }
        for (const u of [0, 1]) {
          const sign = side * (u === 0 ? -1 : 1);
          const a = edgeAngle(v, u);
          paint(b.primary, u === 0 ? 0xb6cbcc : 0x8297a1, (buf) =>
            quad(
              buf,
              rail(start, u, 0.81),
              rail(start, u, -0.12),
              rail(v, u, -0.12),
              rail(v, u, 0.81),
              sign * Math.cos(angle + a),
              0,
              sign * Math.sin(angle + a)
            )
          );
        }
      }
    }
  return top;
}

// 商场朝桥头的香槟色金属立面。弯折的翼楼沿原轮廓收口，避免在凹口盖一块悬空的屋顶。
export function buildYintaiMall(info, base, { paint, box, panel, cap, quad }) {
  const { buckets: b, roofY: y, ring, edges, mobileLite: lite } = info;
  info.skipNightContour = true;
  for (const e of edges) {
    const { nx, nz, tx, tz, len: w, x0, z0 } = e;
    const pane = (bucket, color, start, end, low, high, out = 0) =>
      paint(bucket, color, (buf) => panel(buf, e, start, end, low, high, -out));
    const rib = (bucket, color, center, width, low, high, out) =>
      paint(bucket, color, (buf) =>
        box(
          buf,
          x0 + tx * center + nx * out * 0.44,
          low,
          z0 + tz * center + nz * out * 0.44,
          tx,
          tz,
          nx,
          nz,
          width / 2,
          out * 0.56,
          high - low
        )
      );
    const front = nz < -0.93 && w > 34;
    pane(b.glass, 0x23546a, 0, w, base, y);
    if (w > 4) {
      const count = Math.max(1, Math.round(w / (lite ? 4.5 : 2.75)));
      for (let i = 0; i < count; i++) {
        rib(b.secondary, 0x344657, ((i + 0.5) * w) / count, 0.166, base, base + 3.71, 0.24);
      }
    }
    rib(b.secondary, 0xb0b6ba, w * 0.5, w, base + 3.65, y + 0.95, 0.24);
    const cols = Math.max(1, Math.round(w / (lite ? 4.3 : 2.56)));
    for (let i = 0; i < cols; i++) {
      const c = (i + 0.5) / cols;
      const entrance = front && c > 0.13 && c < 0.87;
      const up = entrance ? base + 12.41 : base + 4.05;
      pane(
        b.primary,
        i % 4 === 1 ? 0xe4dfd5 : 0xf5ecdc,
        (i * w) / cols + 0.032,
        ((i + 1) * w) / cols - 0.032,
        up,
        y + 0.93,
        0.281
      );
    }
    rib(b.secondary, 0x9b856a, w * 0.5, w, base + 3.67, base + 4.15, 0.53);
    rib(b.secondary, 0xb99564, w * 0.5, w, y + 0.95, y + 1.31, 0.42);
    if (w < 10) continue;
    pane(b.signage, 0xeab979, 0, w, y - 0.57, y - 0.23, 0.386);
    if (front) {
      // 临江正面上窄下宽的玻璃入口，冠上用三枚沿江展开的银叶。
      const p = (s, h, d) => [x0 + tx * s + nx * d, h, z0 + tz * s + nz * d];
      const start = base + 4.07,
        end = base + 12.43;
      for (let k = 0; k < 11; k++) {
        const u = k / 11 - 0.5,
          v = (k + 1) / 11 - 0.5;
        const low = (t, d = 0.586) => p(w * (0.5 + t * 0.78), start, d);
        const high = (t, d = 0.586) => p(w * (0.5 + t * 0.64), end, d);
        paint(b.glass, 0x18394e, (buf) => quad(buf, low(u), low(v), high(v), high(u), nx, 0, nz));
        paint(b.secondary, 0xacbbbc, (buf) =>
          quad(buf, low(u, 0.68), low(u + 0.005, 0.68), high(u + 0.005, 0.68), high(u, 0.68), nx, 0, nz)
        );
      }
      for (const h of [start, end])
        rib(b.secondary, 0xf3eedc, w * 0.5, w * (h === end ? 0.646 : 0.804), h - 0.18, h + 0.27, 0.832);
      for (let i = -1; i < 2; i++) {
        const x = w * 0.5 + i * 2.56;
        const h = y - 4.13 + (i === 0 ? 0.31 : 0);
        paint(b.signage, 0xe4ae61, (buf) =>
          quad(
            buf,
            p(x - 1.3, h - 0.84, 0.59),
            p(x + 0.59, h - 0.43, 0.59),
            p(x + 1.33, h + 1.42, 0.59),
            p(x - 0.53, h + 0.92, 0.59),
            nx,
            0,
            nz
          )
        );
      }
    } else if (nx > 0.89 || nx < -0.76 || nz > 0.75) {
      const bays = Math.min(7, Math.round(w / 13.3));
      for (let k = 0; k < bays; k++) {
        const s = ((k + 0.5) * w) / bays,
          width = Math.min((w / bays) * 0.584, 9.4);
        const color = k % 2 ? 0x658e8a : 0xb6745c;
        rib(b.primary, 0xb2a388, s, width + 0.42, base + 6.26, y - 1.68, 0.49);
        pane(b.secondary, color, s - width / 2, s + width / 2, base + 6.47, y - 1.87, 0.526);
        for (let t = -2; t <= 2; t++) {
          const u = s + width * t * 0.179,
            h = base + 10.4 + 1.62 * Math.cos(t * 1.3 + k);
          pane(b.signage, 0xffdfac, u - width * 0.058, u + width * 0.058, h, h + 2.6, 0.575);
        }
      }
    }
  }
  paint(b.roof, 0x858481, (buf) => cap(buf, ring, y + 1.026, true));
  const unit = (x, z, w, d, h, c, base = 1.02) =>
    paint(b.secondary, c, (buf) => box(buf, x, y + base, z, 1, 0, 0, 1, w / 2, d / 2, h));
  unit(-575, 976.4, 18, 7, 2.75, 0xcacac3);
  unit(-575, 976.4, 18.57, 7.45, 0.25, 0xadafa7, 3.77);
  for (let i = 0; i < 4; i++) unit(-579 + 4.51 * i, 984.8, 3.34, 3.8, 1.882, 0xdfd4c2);
  return y + 4.02;
}
