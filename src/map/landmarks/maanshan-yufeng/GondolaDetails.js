// One prototype per route. Details join the existing material collectors,
// so a whole convoy still shares the same instanced draws.
export function fitGondola({ dark, fascia, trim, glass, glow, w, l, top, base, sill, ceiling, panoramic = false }) {
  const lintel = top - (panoramic ? 0.09 : 0.12),
    edge = sill - (panoramic ? 0.23 : 0.08);
  const door = panoramic ? 0.491 : 0.398;
  for (const s of [-1, 1]) {
    const side = (mat, x, z0, z1, y, h) => {
      const p = (v, u) => [s * x, v, u];
      mat.pushQuad(p(y, z0), p(y, z1), p(y + h, z1), p(y + h, z0), [s, 0, 0]);
    };
    const end = (mat, z, x0, x1, y, h) => {
      const p = (v, u) => [u, v, s * z];
      mat.pushQuad(p(y, x0), p(y, x1), p(y + h, x1), p(y + h, x0), [0, 0, s]);
    };
    // An outward and an inward pane, including for front-sided materials.
    for (const d of [-1, 1]) {
      const x = s * (w - 0.044 + d * 0.011),
        z = s * (l - 0.044 + d * 0.011);
      const u = w - 0.072,
        v = l - 0.072,
        a = sill + 0.02,
        b = ceiling - 0.02;
      glass.pushQuad([x, a, -v], [x, a, v], [x, b, v], [x, b, -v], [s * d, 0, 0]);
      glass.pushQuad([-u, a, z], [u, a, z], [u, b, z], [-u, b, z], [0, 0, s * d]);
    }
    // Bright trim is flush with the roof, skirt and step. Leave the
    // overhead lighting and footwell emitters in the cabin interior.
    const roofSpan = panoramic ? w - 0.078 : 0.38;
    side(glow, w + 0.024, -l + 0.1, l - 0.1, lintel - 0.033, 0.066);
    end(glow, l + 0.024, -roofSpan, roofSpan, lintel - 0.035, 0.07);
    side(glow, w + 0.026, -l + 0.063, l - 0.063, edge - 0.025, 0.05);
    end(glow, l + 0.026, -w + 0.063, w - 0.063, edge - 0.025, 0.05);
    side(glow, w + 0.017, -l + 0.1, l - 0.1, base + 0.115, 0.05);
    end(glow, l + 0.017, -w + 0.1, w - 0.1, base + 0.115, 0.05);
    side(dark, w + 0.004, -l + 0.018, l - 0.018, ceiling - 0.02, 0.055);
    end(dark, l + 0.004, -w + 0.018, w - 0.018, ceiling - 0.02, 0.055);
    side(dark, w + 0.005, -l + 0.022, l - 0.022, base + 0.048, 0.059);
    end(dark, l + 0.005, -w + 0.022, w - 0.022, base + 0.048, 0.059);
    // Sliding leaf rails, recessed pull, kickplate and an enamel lozenge
    // on each end. The clear centre of the window stays open to the view.
    for (const z of [-door, 0, door]) {
      side(dark, w + 0.026, z - 0.012, z + 0.012, base + 0.117, sill - base - 0.117);
      if (z) side(dark, w - 0.011, z - 0.018, z + 0.018, sill, ceiling - sill);
    }
    side(dark, w + 0.016, -door, door, base + 0.19, 0.103);
    for (const z of [-0.08, 0.046]) side(trim, w + 0.033, z, z + 0.033, sill - 0.232, 0.142);
    for (let i = 0; i < 3; i++) {
      const x = 0.318 + i * 0.107;
      end(dark, l + 0.007, x, x + 0.061, base + 0.245, 0.125);
      end(dark, l + 0.007, -x - 0.061, -x, base + 0.245, 0.125);
    }
    const diamond = (mat, r, y, z) =>
      mat.pushQuad([0, y - r, s * z], [r * 1.38, y, s * z], [0, y + r, s * z], [-r * 1.38, y, s * z], [0, 0, s]);
    diamond(dark, 0.126, base + 0.321, l + 0.013);
    diamond(fascia, 0.083, base + 0.321, l + 0.018);
    diamond(glow, 0.036, base + 0.321, l + 0.023);
    // Two rollers on each side of the top clamp with a contrasting boss.
    for (const z of [-0.171, 0.171]) {
      const x = panoramic ? 0.163 : 0.122;
      for (const [mat, r, d] of [
        [trim, 0.081, 0.008],
        [dark, 0.049, 0.012],
        [fascia, 0.026, 0.015],
      ]) {
        const point = (i) => [s * (x + d), r * Math.sin((i * Math.PI) / 4), z + r * Math.cos((i * Math.PI) / 4)];
        for (let i = 1; i < 7; i++) mat.pushTri(point(0), point(i), point(i + 1), [s, 0, 0]);
      }
    }
  }
}
