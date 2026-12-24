import { POOL_X, POOL_Z, POOL_POCKETS } from '../landmarks/luobozhou-sunset-bar/ClubTables.js';
import { box, cyl, ring, ink, brass, cream, walnut, mesh, prototypeFor, finish, join } from './PoolKit.js';

// One full-size cabinet and six individual cushions. The nose of each rubber
// and the centre of every pocket are derived from the simulation, in metres.
export function buildCabinet(kit, table, island = false) {
  const { solids, details, glow } = kit;
  const { lx: x, ly: y, lz: z } = table;
  const wood = island ? 0x314665 : walnut,
    trim = island ? 0xb4cbdd : brass;
  const accent = island ? (table.id === 'pool_1' ? 0x64f4ed : 0xd68aff) : cream;
  const rubber = 0x12504c;
  solids.push(box(1.784, 0.222, 3.107, x, y + 0.73, z, ink), box(1.68, 0.061, 2.995, x, y + 0.87, z, 0x06453d));
  details.push(box(1.821, 0.055, 3.139, x, y + 0.851, z, wood), box(1.752, 0.058, 3.002, x, y + 0.599, z, wood));
  for (const s of [-1, 1]) {
    // Rail cap, inlaid brass band, narrow inner seam and a sunken ball return.
    details.push(
      box(0.118, 0.103, 2.947, x + s * 0.856, y + 0.921, z, wood),
      box(1.532, 0.103, 0.105, x, y + 0.921, z + s * 1.534, wood),
      box(0.055, 0.068, 2.924, x + s * 0.892, y + 0.74, z, wood),
      box(1.6, 0.064, 0.055, x, y + 0.74, z + s * 1.557, wood),
      box(1.305, 0.057, 0.06, x, y + 0.935, z + s * (POOL_Z + 0.03), rubber),
      box(1.58, 0.008, 0.01, x, y + 0.977, z + s * 1.572, trim),
      box(0.01, 0.008, 2.979, x + s * 0.904, y + 0.977, z, trim),
      box(0.525, 0.139, 0.046, x, y + 0.723, z + s * 1.576, trim),
      box(0.495, 0.12, 0.045, x, y + 0.723, z + s * 1.585, ink)
    );
    glow.push(
      box(0.016, 0.016, 2.97, x + s * 0.914, y + 0.786, z, island ? accent : trim),
      box(1.67, 0.016, 0.016, x, y + 0.786, z + s * 1.572, island ? accent : trim)
    );
    for (let j = -1; j <= 1; j++) {
      glow.push(box(0.021, 0.005, 0.034, x + j * 0.375, y + 0.976, z + s * 1.533, cream, [0, Math.PI / 4, 0]));
    }
    for (const t of [-1, 1]) {
      const xx = x + s * 0.67,
        zz = z + t * 1.32;
      solids.push(
        cyl(0.168, 0.107, 0.497, 8, xx, y + 0.348, zz, ink),
        cyl(0.124, 0.147, 0.084, 8, xx, y + 0.059, zz, trim)
      );
      details.push(
        cyl(0.164, 0.16, 0.066, 8, xx, y + 0.481, zz, wood),
        cyl(0.159, 0.159, 0.018, 8, xx, y + 0.431, zz, trim),
        cyl(0.136, 0.132, 0.036, 8, xx, y + 0.118, zz, ink),
        box(0.058, 0.057, 1.211, x + s * (POOL_X + 0.029), y + 0.935, z + t * 0.71, rubber),
        box(0.152, 0.119, 0.159, x + s * 0.829, y + 0.92, z + t * 1.497, trim),
        cyl(0.076, 0.076, 0.117, 10, x + s * 0.844, y + 0.92, z + t * 1.514, trim)
      );
      // Short jaw bevels slope away from the physical rebound plane.
      for (const k of [-1, 1])
        details.push(
          box(0.038, 0.051, 0.048, x + s * 0.782, y + 0.936, z + t * (0.71 + k * 0.612), rubber, [
            0,
            -s * t * k * 0.48,
            0,
          ])
        );
      for (let j = 1; j <= 3; j++) {
        glow.push(box(0.021, 0.006, 0.034, x + s * 0.866, y + 0.976, z + t * j * 0.355, cream, [0, Math.PI / 4, 0]));
      }
    }
  }
  for (const p of POOL_POCKETS) {
    details.push(
      cyl(p.r + 0.002, p.r + 0.011, 0.009, 20, x + p.x, y + 0.912, z + p.z, 0x030713),
      ring(p.r - 0.013, 0.008, 4, 20, x + p.x, y + 0.916, z + p.z, 0x122332, [Math.PI / 2, 0, 0]),
      ring(p.r, 0.011, 6, 20, x + p.x, y + 0.923, z + p.z, ink, [Math.PI / 2, 0, 0])
    );
    glow.push(
      ring(p.r + 0.01, 0.0037, 4, 20, x + p.x, y + 0.927, z + p.z, island ? accent : trim, [Math.PI / 2, 0, 0])
    );
  }
  kit.blocker(x, z, 1.84, 3.17, y, y + 1.01, 0, 'billiard_table');
}

export function cabinetShapes() {
  return prototypeFor('club:tables', () => {
    const parts = [],
      glow = [];
    buildCabinet({ solids: parts, details: parts, glow, blocker() {} }, { lx: 0, ly: 0, lz: 0 });
    return [join(parts, 'PoolCabinet'), join(glow, 'IvorySights')];
  });
}
export function placeCabinets(group, h) {
  const [body, inlay] = cabinetShapes();
  const tables = mesh(group, body, finish('inside'), 'PoolTables', true, h.tables);
  tables.userData.isThinBarrier = true;
  mesh(group, inlay, finish('lamps'), 'PoolSights', false, h.tables);
}
