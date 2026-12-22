import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';

/** PBR parameters baked per vertex, so one material covers every machine in the game. */
export interface HullMat { color: number; rough: number; metal: number; glow?: number; wear?: number }

type P2 = readonly [number, number];
type P3 = readonly [number, number, number];

/**
 * Immediate-mode modeller for hard-surface parts. Forward is -Z.
 * Prisms are chamfered on every edge and the chamfers are tinted as worn bare metal.
 */
export class HullBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private srf: number[] = [];
  private stack: Matrix4[] = [];
  private m = new Matrix4();
  private c = new Color();
  private mat: HullMat = { color: 0x888888, rough: 0.6, metal: 0.5 };

  use(mat: HullMat): this { this.mat = mat; return this; }

  /** Runs `fn` in a local frame. Rotation order is YXZ, applied after translation. */
  at(p: P3, fn: () => void, r: P3 = [0, 0, 0], s: P3 = [1, 1, 1]): this {
    this.stack.push(this.m.clone());
    const t = new Matrix4();
    this.m.multiply(t.makeTranslation(p[0], p[1], p[2]));
    if (r[1]) this.m.multiply(t.makeRotationY(r[1]));
    if (r[0]) this.m.multiply(t.makeRotationX(r[0]));
    if (r[2]) this.m.multiply(t.makeRotationZ(r[2]));
    if (s[0] !== 1 || s[1] !== 1 || s[2] !== 1) this.m.multiply(t.makeScale(s[0], s[1], s[2]));
    fn();
    this.m = this.stack.pop()!;
    return this;
  }
  /** Builds a part and its mirror image across X=0. */
  mirror(fn: (side: 1 | -1) => void): this {
    fn(1);
    return this.at([0, 0, 0], () => fn(-1), [0, 0, 0], [-1, 1, 1]);
  }

  private tri(a: Vector3, b: Vector3, c: Vector3, na?: Vector3, nb?: Vector3, nc?: Vector3, worn = false): void {
    const flip = this.m.determinant() < 0;
    const A = a.clone().applyMatrix4(this.m), B = b.clone().applyMatrix4(this.m), C = c.clone().applyMatrix4(this.m);
    const tn = (n: Vector3): Vector3 => n.clone().transformDirection(this.m);
    let NA: Vector3, NB: Vector3, NC: Vector3;
    if (na && nb && nc) { NA = tn(na); NB = tn(nb); NC = tn(nc); } else {
      NA = B.clone().sub(A).cross(C.clone().sub(A)).normalize();
      if (flip) NA.negate();
      if (NA.lengthSq() < 0.5) return; // degenerate
      NB = NC = NA;
    }
    this.c.setHex(this.mat.color);
    let { rough, metal } = this.mat;
    if (worn) {
      const w = this.mat.wear ?? 0.35;
      this.c.lerp(new Color(0.42, 0.42, 0.43), w);
      rough += (0.36 - rough) * w;
      metal += (0.95 - metal) * w;
    }
    const push = (p: Vector3, n: Vector3): void => {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.srf.push(rough * 255, metal * 255, (this.mat.glow ?? 0) * 255, 255);
    };
    push(A, NA);
    if (flip) { push(C, NC); push(B, NB); } else { push(B, NB); push(C, NC); }
  }
  private quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, worn = false): void {
    this.tri(a, b, c, undefined, undefined, undefined, worn);
    this.tri(a, c, d, undefined, undefined, undefined, worn);
  }

  /** Convex CCW outline in XY, extruded along Z (centred) with chamfered caps. `taper` scales the -Z end. */
  prism(outline: readonly P2[], depth: number, bevel = 0, taper = 1): this {
    const n = outline.length, h = depth / 2;
    const inset: P2[] = outline.map((p, i) => {
      if (!bevel) return p;
      const a = outline[(i + n - 1) % n]!, b = outline[(i + 1) % n]!;
      const u1 = norm(p[0] - a[0], p[1] - a[1]), u2 = norm(b[0] - p[0], b[1] - p[1]);
      const n1: P2 = [-u1[1], u1[0]], n2: P2 = [-u2[1], u2[0]]; // inward normals for CCW
      const k = bevel / Math.max(0.3, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
      return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
    });
    const V = (p: P2, z: number): Vector3 => {
      const s = z < 0 ? taper : 1;
      return new Vector3(p[0] * s, p[1] * s, z);
    };
    for (let i = 1; i < n - 1; i++) {
      this.tri(V(inset[0]!, h), V(inset[i]!, h), V(inset[i + 1]!, h));
      this.tri(V(inset[0]!, -h), V(inset[i + 1]!, -h), V(inset[i]!, -h));
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = outline[i]!, b = outline[j]!;
      this.quad(V(a, -h + bevel), V(b, -h + bevel), V(b, h - bevel), V(a, h - bevel));
      if (bevel) {
        this.quad(V(a, h - bevel), V(b, h - bevel), V(inset[j]!, h), V(inset[i]!, h), true);
        this.quad(V(b, -h + bevel), V(a, -h + bevel), V(inset[i]!, -h), V(inset[j]!, -h), true);
      }
    }
    return this;
  }

  /** Box with all twelve edges chamfered. */
  box(w: number, h: number, d: number, bevel = Math.min(w, h, d) * 0.12, taper = 1): this {
    const x = w / 2, y = h / 2, b = bevel;
    const o: P2[] = b
      ? [[-x + b, -y], [x - b, -y], [x, -y + b], [x, y - b], [x - b, y], [-x + b, y], [-x, y - b], [-x, -y + b]]
      : [[-x, -y], [x, -y], [x, y], [-x, y]];
    return this.prism(o, d, b, taper);
  }

  /** Revolves [z, radius] points (increasing z) about the Z axis. */
  lathe(profile: readonly P2[], seg = 16): this {
    for (let i = 0; i < profile.length - 1; i++) {
      const [z0, r0] = profile[i]!, [z1, r1] = profile[i + 1]!;
      const l = Math.hypot(z1 - z0, r1 - r0) || 1;
      const nr = (z1 - z0) / l, nz = -(r1 - r0) / l;
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2, b = ((s + 1) / seg) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        const p0 = new Vector3(ca * r0, sa * r0, z0), p1 = new Vector3(cb * r0, sb * r0, z0);
        const p2 = new Vector3(cb * r1, sb * r1, z1), p3 = new Vector3(ca * r1, sa * r1, z1);
        const na = new Vector3(ca * nr, sa * nr, nz), nb = new Vector3(cb * nr, sb * nr, nz);
        if (r0 > 0) this.tri(p0, p1, p2, na, nb, nb);
        if (r1 > 0) this.tri(p0, p2, p3, na, nb, na);
      }
    }
    return this;
  }
  /** Solid chamfered cylinder along Z, centred. */
  cyl(r: number, len: number, seg = 16, bevel = Math.min(r, len) * 0.1): this {
    const h = len / 2, b = bevel;
    return this.lathe([[-h, 0], [-h, r - b], [-h + b, r], [h - b, r], [h, r - b], [h, 0]], seg);
  }
  /** Hollow ring along Z: ducts, muzzles, flanges. */
  ring(rOut: number, rIn: number, len: number, seg = 24): this {
    const h = len / 2, b = Math.min((rOut - rIn) * 0.3, len * 0.2);
    return this.lathe([[h, rIn + b], [h - b, rIn], [-h + b, rIn], [-h, rIn + b], [-h, rOut - b], [-h + b, rOut], [h - b, rOut], [h, rOut - b], [h, rIn + b]], seg);
  }
  /** Beam of square section between two points. */
  beam(a: P3, b: P3, w: number, h = w, bevel = Math.min(w, h) * 0.15): this {
    const A = new Vector3(...a), B = new Vector3(...b);
    const len = A.distanceTo(B);
    const up = Math.abs(B.y - A.y) / len > 0.98 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
    this.stack.push(this.m.clone());
    this.m.multiply(new Matrix4().lookAt(A, B, up).setPosition(A.clone().add(B).multiplyScalar(0.5)));
    this.box(w, h, len, bevel);
    this.m = this.stack.pop()!;
    return this;
  }
  /** Round hose/pipe through points. */
  pipe(points: readonly P3[], r: number, seg = 8): this {
    for (let i = 0; i < points.length - 1; i++) {
      const A = new Vector3(...points[i]!), B = new Vector3(...points[i + 1]!);
      const len = A.distanceTo(B);
      const up = Math.abs(B.y - A.y) / len > 0.98 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
      this.stack.push(this.m.clone());
      this.m.multiply(new Matrix4().lookAt(A, B, up).setPosition(A.clone().add(B).multiplyScalar(0.5)));
      this.lathe([[-len / 2 - r * 0.3, 0], [-len / 2 - r * 0.3, r], [len / 2 + r * 0.3, r], [len / 2 + r * 0.3, 0]], seg);
      this.m = this.stack.pop()!;
    }
    return this;
  }

  get triangles(): number { return this.pos.length / 9; }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(this.nor.map((v) => Math.round(v * 127))), 3, true));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aSurf', new BufferAttribute(new Uint8Array(this.srf.map((v) => Math.max(0, Math.min(255, v)))), 4, true));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

function norm(x: number, y: number): P2 {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

/** Regular polygon outline, CCW. */
export function ngon(n: number, r: number, phase = 0): P2[] {
  return Array.from({ length: n }, (_, i) => {
    const a = phase + (i / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  });
}
