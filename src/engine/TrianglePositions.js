// 三角形数量无法提前准确得知。小收集器只分配 16 个三角形，
// 大收集器按页写入，封装几何体时仅拷贝一次，不扩容整段 JS 数组。
export class TrianglePositions {
  constructor() {
    this.pages = [];
    this.page = null;
    this.offset = 0;
    this.length = 0;
  }

  push(ax, ay, az, bx, by, bz, cx, cy, cz) {
    if (!this.page || this.offset === this.page.length) {
      const triangles = this.page ? Math.min(4096, 2 * this.page.length / 9) : 16;
      this.page = new Float32Array(triangles * 9);
      this.pages.push(this.page);
      this.offset = 0;
    }
    const at = this.offset, p = this.page;
    p[at] = ax;
    p[at + 1] = ay;
    p[at + 2] = az;
    p[at + 3] = bx;
    p[at + 4] = by;
    p[at + 5] = bz;
    p[at + 6] = cx;
    p[at + 7] = cy;
    p[at + 8] = cz;
    this.offset += 9;
    this.length += 9;
  }

  copyInto(out, offset = 0) {
    for (const page of this.pages) {
      out.set(page === this.page && this.offset < page.length ? page.subarray(0, this.offset) : page, offset);
      offset += page.length;
    }
  }

  toFloat32Array() {
    const out = new Float32Array(this.length);
    this.copyInto(out);
    return out;
  }
}
