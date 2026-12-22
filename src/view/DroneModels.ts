import type { BufferGeometry } from 'three';
import { HullBuilder, ngon, type HullMat } from '../gfx/HullBuilder';
import { M } from '../gfx/palette';
import type { DroneType } from '../sim/balance';

export interface RotorMount { x: number; y: number; z: number; tilt: number; scale: number; dir: number }
export interface DroneModel { body: BufferGeometry; rotor: BufferGeometry; rotors: RotorMount[]; triangles: number }

const SHELL: HullMat = { color: 0x3a3f47, rough: 0.46, metal: 0.4, wear: 0.4 };
const SHELL_DARK: HullMat = { color: 0x191b20, rough: 0.4, metal: 0.6, wear: 0.35 };
const SIEGE: HullMat = { color: 0x474440, rough: 0.6, metal: 0.35, wear: 0.5 };
const EYE: HullMat = { color: 0xff2410, rough: 0.4, metal: 0, glow: 0.9 };
const PLASMA: HullMat = { color: 0xff5a1a, rough: 0.4, metal: 0, glow: 0.55 };
const THRUST: HullMat = { color: 0x58b6ff, rough: 0.4, metal: 0, glow: 0.32 };

/** Twin-bladed fan spinning in XZ, unit radius. */
function rotorGeometry(blades: number, chord: number): HullBuilder {
  const b = new HullBuilder();
  b.use(M.gunmetal).at([0, 0, 0], () => b.cyl(0.16, 0.22, 10), [Math.PI / 2, 0, 0]);
  for (let i = 0; i < blades; i++) b.use(SHELL_DARK).at([0, 0, 0], () => b.at([0.54, 0.02, 0], () => b.box(0.84, 0.025, chord, 0.008), [0.3, 0, 0]), [0, (i / blades) * Math.PI * 2, 0]);
  return b;
}

/** Wasp: a needle-nosed ramming quadcopter with splayed ducted fans. ~4.4 m across. */
function wasp(): DroneModel {
  const b = new HullBuilder(), rotors: RotorMount[] = [];
  b.use(SHELL).at([0, 0, -0.35], () => b.prism([[-0.42, -0.05], [-0.2, -0.34], [0.2, -0.34], [0.42, -0.05], [0.26, 0.26], [-0.26, 0.26]], 1.7, 0.07, 0.62));
  b.use(SHELL_DARK).at([0, -0.04, -1.6], () => b.prism([[-0.25, -0.04], [-0.12, -0.2], [0.12, -0.2], [0.25, -0.04], [0.15, 0.15], [-0.15, 0.15]], 0.95, 0.03, 0.22));
  b.use(SHELL_DARK).at([0, 0.02, 0.85], () => b.prism(ngon(6, 0.34), 0.8, 0.06, 1.1));
  b.use(THRUST).at([0, 0.02, 1.27], () => b.cyl(0.2, 0.06, 12));
  b.use(EYE).at([0, 0.09, -1.22], () => b.box(0.34, 0.085, 0.34, 0.02), [0.12, 0, 0]);
  b.at([0, -0.24, -1.15], () => b.box(0.09, 0.07, 0.3, 0.02));
  b.use(SHELL).at([0, 0.5, 0.75], () => b.prism([[-0.03, -0.3], [0.03, -0.3], [0.03, 0.3], [-0.03, 0.3]], 0.6, 0.01, 0.6), [-0.5, 0, 0]);
  b.use(M.hazard).at([0, 0.265, -0.1], () => b.box(0.34, 0.02, 0.16, 0.005));
  b.mirror(() => {
    for (const [z, sweep] of [[-0.75, -1], [0.8, 1]] as const) {
      const x = 1.48, y = 0.16, rz = z + sweep * 0.42;
      b.use(SHELL).beam([0.3, 0.02, z * 0.6], [x - 0.5, y - 0.03, rz], 0.26, 0.12);
      b.use(SHELL_DARK).beam([0.3, 0.14, z * 0.45], [x - 0.55, y + 0.06, rz], 0.06);
      b.at([x, y, rz], () => {
        b.use(SHELL).at([0, 0, 0], () => b.ring(0.76, 0.64, 0.3, 22), [Math.PI / 2, 0, 0]);
        b.use(SHELL_DARK).beam([-0.66, -0.08, 0], [0.66, -0.08, 0], 0.06);
        b.use(sweep < 0 ? EYE : THRUST).at([0.74, 0, 0], () => b.box(0.05, 0.07, 0.26, 0.01));
      });
    }
    b.use(SHELL_DARK).at([0.34, -0.36, -0.3], () => b.cyl(0.085, 0.9, 10)); // shaped charges
  });
  for (const sx of [-1, 1]) for (const [z, sw] of [[-0.75, -1], [0.8, 1]] as const)
    rotors.push({ x: sx * 1.48, y: 0.18, z: z + sw * 0.42, tilt: 0, scale: 0.62, dir: sx * sw });
  const r = rotorGeometry(4, 0.2);
  return { body: b.build(), rotor: r.build(), rotors, triangles: b.triangles + r.triangles * 4 };
}

/** Lancer: forward-swept gunship slung between two tilting fan nacelles. ~11 m across. */
function lancer(): DroneModel {
  const b = new HullBuilder(), rotors: RotorMount[] = [];
  b.use(SHELL).at([0, 0.1, -0.2], () => b.prism([[-0.95, -0.1], [-0.55, -0.72], [0.55, -0.72], [0.95, -0.1], [0.5, 0.62], [-0.5, 0.62]], 4.2, 0.14, 0.66));
  b.use(SHELL_DARK).at([0, -0.08, -2.95], () => b.prism([[-0.56, -0.05], [-0.34, -0.42], [0.34, -0.42], [0.56, -0.05], [0.28, 0.36], [-0.28, 0.36]], 1.4, 0.07, 0.4));
  b.use(SHELL_DARK).at([0, 0.72, 0.5], () => b.prism([[-0.4, -0.2], [0.4, -0.2], [0.22, 0.24], [-0.22, 0.24]], 2.6, 0.06, 0.5));
  b.use(EYE).at([0, 0.16, -2.62], () => b.box(0.82, 0.1, 0.5, 0.03), [0.2, 0, 0]);
  for (const x of [-0.2, 0, 0.2]) b.at([x, -0.18, -3.62], () => b.box(0.09, 0.07, 0.08, 0.02));
  b.use(THRUST).at([0, 0.1, 1.95], () => b.prism([[-0.5, -0.16], [0.5, -0.16], [0.36, 0.2], [-0.36, 0.2]], 0.08, 0.01));
  b.use(M.gunmetal).at([0, 0.1, 1.9], () => { for (const x of [-0.3, 0, 0.3]) b.at([x, 0, 0.08], () => b.box(0.05, 0.4, 0.2, 0.01)); });
  b.mirror(() => {
    // Wing: inner and swept outer sections with a spar and stores
    b.use(SHELL).beam([0.7, 0.18, 0.5], [2.9, 0.42, -0.1], 1.5, 0.2, 0.05);
    b.use(SHELL_DARK).beam([0.8, 0.34, 0.35], [2.9, 0.56, -0.15], 0.3, 0.14, 0.03);
    b.use(M.hazard).beam([2.2, 0.47, 0.35], [2.5, 0.5, 0.27], 0.2, 0.05, 0.01);
    // Nacelle
    b.at([4.1, 0.45, 0.1], () => {
      b.use(SHELL).at([0, 0, 0], () => b.ring(1.36, 1.14, 0.8, 28), [Math.PI / 2, 0, 0]);
      b.use(SHELL_DARK).at([0, -0.1, 0], () => b.ring(1.43, 1.3, 0.22, 28), [Math.PI / 2, 0, 0]);
      for (let k = 0; k < 3; k++) b.use(M.gunmetal).at([0, -0.2, 0], () => b.beam([0.2, 0, 0], [1.2, 0, 0], 0.09), [0, k * 2.094 + 0.5, 0]);
      b.use(M.gunmetal).at([0, -0.15, 0], () => b.cyl(0.28, 0.6, 12), [Math.PI / 2, 0, 0]);
      b.use(THRUST).at([0, -0.42, 0], () => b.ring(1.22, 1.1, 0.05, 28), [Math.PI / 2, 0, 0]);
      b.use(SHELL).at([1.36, 0.25, 0.25], () => b.prism([[-0.06, -0.5], [0.06, -0.5], [0.03, 0.9], [-0.03, 0.9]], 0.9, 0.02, 0.55), [-0.35, 0, -0.16]);
      b.use(EYE).at([1.44, 0.02, -0.3], () => b.box(0.06, 0.12, 0.36, 0.02));
    });
    // Chin-mounted plasma lances
    b.at([1.35, -0.75, -1.7], () => {
      b.use(M.gunmetal).at([0, 0, 0.6], () => b.box(0.36, 0.4, 1.7, 0.06, 0.8));
      b.use(M.barrel).at([0, 0, -0.95], () => b.cyl(0.1, 1.5, 12));
      for (const z of [-0.5, -0.85, -1.2]) b.use(M.copper).at([0, 0, z], () => b.ring(0.18, 0.1, 0.12, 14));
      b.use(PLASMA).at([0, 0, -1.72], () => b.cyl(0.085, 0.06, 10));
      b.use(SHELL_DARK).beam([-0.1, 0.1, 0.7], [-0.7, 0.55, 0.9], 0.24);
    });
    b.use(SHELL).at([0.5, 0.85, 1.9], () => b.prism([[-0.04, -0.4], [0.04, -0.4], [0.04, 0.7], [-0.04, 0.7]], 0.9, 0.02, 0.5), [-0.5, 0, -0.45]);
  });
  for (const s of [-1, 1]) rotors.push({ x: s * 4.1, y: 0.55, z: 0.1, tilt: 0, scale: 1.12, dir: s });
  const r = rotorGeometry(6, 0.24);
  return { body: b.build(), rotor: r.build(), rotors, triangles: b.triangles + r.triangles * 2 };
}

/** Goliath: an armoured siege platform on four lift fans, reactor slung beneath. ~32 m across. */
function goliath(): DroneModel {
  const b = new HullBuilder(), rotors: RotorMount[] = [];
  // Layered hull
  b.use(SIEGE).at([0, 0.4, 0], () => b.prism([[-6, -0.6], [-4.4, -2], [4.4, -2], [6, -0.6], [5, 1.4], [-5, 1.4]], 17, 0.4, 0.78));
  b.use(SHELL_DARK).at([0, 2.1, 1], () => b.prism([[-4.2, -0.5], [4.2, -0.5], [3.2, 0.9], [-3.2, 0.9]], 12.5, 0.25, 0.72));
  b.use(SIEGE).at([0, 3.3, 3.4], () => b.prism([[-2.2, -0.5], [2.2, -0.5], [1.5, 1.1], [-1.5, 1.1]], 6, 0.2, 0.8));
  b.use(SHELL_DARK).at([0, -2.2, 0.5], () => b.prism([[-3.2, -0.8], [3.2, -0.8], [4.4, 0.8], [-4.4, 0.8]], 12, 0.2, 0.9));
  // Prow plating
  for (const [y, w, t] of [[1.1, 8.4, 0.5], [-0.2, 9.4, 0.1], [-1.4, 7.4, -0.4]] as const)
    b.use(SIEGE).at([0, y, -7.6 - Math.abs(t) * -0.8], () => b.box(w, 1.15, 0.8, 0.15), [t, 0, 0]);
  b.use(EYE).at([0, 0.46, -7.95], () => b.box(5.6, 0.16, 0.3, 0.04));
  for (let i = 0; i < 7; i++) b.use(M.gunmetal).at([-2.4 + i * 0.8, 0.46, -8.04], () => b.box(0.14, 0.4, 0.3, 0.03));
  // Reactor: the readable weak point
  b.at([0, -3.4, -6.8], () => {
    b.use(M.gunmetal).ring(2.5, 1.9, 1.6, 26);
    b.use(M.copper).ring(1.95, 1.6, 1.9, 26);
    b.use(PLASMA).at([0, 0, -0.35], () => b.lathe([[-0.75, 0], [-0.6, 0.8], [-0.2, 1.35], [0.4, 1.6]], 20));
    for (let k = 0; k < 6; k++) b.use(M.gunmetal).at([0, 0, -0.85], () => b.beam([1, 0, 0], [2.3, 0, 0.3], 0.24), [0, 0, (k / 6) * 6.283]);
  });
  b.use(M.gunmetal).beam([0, -2.4, -3], [0, -3.4, -6.3], 2.2, 1.6);
  b.mirror(() => {
    for (const z of [-4, 7]) {
      const x = z < 0 ? 11 : 10;
      b.use(SIEGE).beam([4.6, 0.3, z * 0.7], [x - 3, 0.6, z], 2.6, 1.3, 0.2);
      b.use(M.steel).beam([5, 1.3, z * 0.7 - 0.6], [x - 3.2, 1.4, z - 0.4], 0.3);
      b.use(M.steel).beam([5, 1.3, z * 0.7 + 0.6], [x - 3.2, 1.4, z + 0.4], 0.3);
      b.at([x, 0.6, z], () => {
        b.use(SIEGE).at([0, 0, 0], () => b.ring(4.1, 3.5, 2, 24), [Math.PI / 2, 0, 0]);
        b.use(SHELL_DARK).at([0, -0.4, 0], () => b.ring(4.35, 3.95, 0.5, 24), [Math.PI / 2, 0, 0]);
        b.use(THRUST).at([0, -0.95, 0], () => b.ring(3.75, 3.45, 0.1, 24), [Math.PI / 2, 0, 0]);
        for (let k = 0; k < 4; k++) b.use(M.gunmetal).at([0, -0.5, 0], () => b.beam([0.4, 0, 0], [3.6, 0, 0], 0.3), [0, (k * Math.PI) / 2 + 0.4, 0]);
        b.use(M.gunmetal).at([0, -0.4, 0], () => b.cyl(0.8, 1.5, 12), [Math.PI / 2, 0, 0]);
        b.use(EYE).at([4.25, 0.3, 0], () => b.box(0.15, 0.3, 1.1, 0.04));
        for (let k = 0; k < 5; k++) b.use(SIEGE).at([0, 0.2, 0], () => b.at([4.25, 0, 0], () => b.box(0.4, 1.5, 1.4, 0.1)), [0, -1.1 + k * 0.55 + 0.27, 0]);
      });
    }
    // Vertical launch cells
    b.at([6.2, 1.9, -1], () => {
      b.use(M.armourDark).box(2, 2, 5.4, 0.15);
      for (let k = 0; k < 4; k++) { b.use(M.gunmetal).at([0, 1.02, -1.9 + k * 1.27], () => b.ring(0.52, 0.4, 0.16, 12), [Math.PI / 2, 0, 0]); b.use({ ...PLASMA, glow: 0.2 }).at([0, 1, -1.9 + k * 1.27], () => b.cyl(0.38, 0.06, 12), [Math.PI / 2, 0, 0]); }
    });
    b.use(M.hazard).at([3.4, 1.95, -5.2], () => b.box(1.1, 0.06, 0.5, 0.02));
    b.use(M.copper).pipe([[2, -2.6, -2], [2.7, -3, -4.5], [1.9, -3.3, -6]], 0.22);
  });
  b.use(THRUST).at([0, 0.4, 8.5], () => b.box(6, 0.7, 0.15, 0.04));
  b.use(SHELL_DARK).at([0, 4.5, 4.6], () => b.box(2.2, 0.9, 2.6, 0.14, 0.8)); // sensor cupola
  b.use(M.steel).beam([1, 4.2, 3], [1, 7.6, 3], 0.14);
  b.use(EYE).at([1, 7.6, 3], () => b.box(0.3, 0.3, 0.3, 0.05));
  for (const s of [-1, 1]) for (const z of [-4, 7]) rotors.push({ x: s * (z < 0 ? 11 : 10), y: 0.9, z, tilt: 0, scale: 3.42, dir: s * Math.sign(z) });
  const r = rotorGeometry(7, 0.26);
  return { body: b.build(), rotor: r.build(), rotors, triangles: b.triangles + r.triangles * 4 };
}

export const createDroneModels = (): Record<DroneType, DroneModel> => ({ wasp: wasp(), lancer: lancer(), goliath: goliath() });

export function createMissileGeometry(): BufferGeometry {
  const b = new HullBuilder();
  b.use(M.white).lathe([[-1.15, 0], [-1.0, 0.1], [-0.7, 0.19], [0.9, 0.19], [1, 0.14]], 12);
  b.use(THRUST).at([0, 0, 1], () => b.cyl(0.13, 0.05, 10));
  b.use(M.hazard).at([0, 0, -0.45], () => b.ring(0.2, 0.18, 0.14, 12));
  for (let k = 0; k < 4; k++) b.use(SHELL_DARK).at([0, 0, 0], () => b.at([0.34, 0, 0.75], () => b.box(0.36, 0.03, 0.4, 0.008)), [0, 0, (k * Math.PI) / 2]);
  return b.build();
}

/** Torn plate, bent strut and shattered duct, reused at many scales as wreckage. */
export function createDebrisGeometries(): BufferGeometry[] {
  const plate = new HullBuilder();
  plate.use(SHELL).prism([[-0.5, -0.32], [0.1, -0.5], [0.52, -0.1], [0.3, 0.42], [-0.34, 0.36]], 0.1, 0.025);
  plate.use(SHELL_DARK).at([0.1, 0, 0.09], () => plate.box(0.3, 0.4, 0.09, 0.02), [0, 0, 0.4]);
  const strut = new HullBuilder();
  strut.use(M.gunmetal).beam([-0.6, 0, 0], [0.1, 0.08, 0], 0.12).beam([0.1, 0.08, 0], [0.55, -0.16, 0.1], 0.1);
  strut.use(SHELL).at([-0.5, 0.04, 0], () => strut.box(0.24, 0.26, 0.2, 0.03));
  const duct = new HullBuilder();
  for (let i = 0; i < 4; i++) duct.use(i % 2 ? SHELL : SHELL_DARK).at([0, 0, 0], () => duct.at([0.5, 0, 0], () => duct.box(0.09, 0.42, 0.28, 0.02)), [0, 0, i * 0.5]);
  return [plate.build(), strut.build(), duct.build()];
}
