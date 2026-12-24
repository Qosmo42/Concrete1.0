import { streetFrame, streetParts } from './StreetKit.js';
import { streetCameraBox } from './StreetCamera.js';
import { shadePatches } from './StreetGarden.js';

// 小车和三厢轿车共用车身截面与轮胎。只给场景里固定的泊位使用，不占用路上车辆或车库名额。
function car(parts, p, tint, mini) {
  const trim = parts(0x1c2630),
    chrome = parts(0xb8bfc0);
  const glass = parts(0x213b4b),
    paint = parts(tint);
  const radius = mini ? 0.281 : 0.313,
    w = mini ? 0.79 : 0.902,
    d = mini ? 1.47 : 2.131;
  const height = mini ? 1.59 : 1.47;
  const profile = (y, half, front, back, bevel) =>
    [
      [-half + bevel, front],
      [half - bevel, front],
      [half, front - bevel],
      [half, -back + bevel],
      [half - bevel, -back],
      [-half + bevel, -back],
      [-half, -back + bevel],
      [-half, front - bevel],
    ].map(([a, b]) => p(a, y, b));
  const wrap = (bucket, bottom, top) => {
    for (let i = 0; i < 8; i++) {
      const k = (i + 1) % 8;
      bucket.pushQuad(bottom[i], bottom[k], top[k], top[i]);
    }
  };
  const sill = profile(0.192, w - 0.104, d - 0.098, d - 0.101, 0.179);
  const bumper = profile(0.438, w, d, d, 0.192);
  const lamps = profile(0.746, w - 0.01, d - 0.023, d - 0.05, 0.224);
  const hood = profile(0.863, w - 0.072, d - 0.195, d - 0.143, 0.194);
  const wind = profile(0.866, w - 0.073, d - (mini ? 0.374 : 0.906), d - (mini ? 0.176 : 0.376), 0.175);
  const roof = profile(height - 0.097, w - 0.177, d - (mini ? 0.682 : 1.576), d - (mini ? 0.284 : 1.034), 0.163);
  const cap = profile(height, w - 0.223, d - (mini ? 0.766 : 1.663), d - (mini ? 0.363 : 1.122), 0.156);
  wrap(trim, sill, bumper);
  wrap(paint, bumper, lamps);
  wrap(paint, lamps, hood);
  wrap(glass, wind, roof);
  wrap(mini ? parts(0xfff4dd) : paint, roof, cap);
  const lid = (loop, bucket, up = 1) => {
    for (let i = 2; i < 8; i += 2) bucket.pushQuad(loop[0], loop[i - 1], loop[i], loop[i + 1], [0, up, 0]);
  };
  lid(hood, paint);
  lid(cap, mini ? parts(0xfff4dd) : paint);
  lid([...sill].reverse(), trim, -1);
  // Reuse the existing colour buckets. Thin details are stamped on the
  // painted shell, including the slight slope of each parking space.
  const rubber = parts(0x12171c), rim=parts(0xd3d9d5), inset=parts(0x384450);
  const dir=(x,y,z)=>{const t=p(x,y,z), o=p(0,0,0);return t.map((v,i)=>v-o[i])};
  for (const side of [-1,1]) {
    const sideNormal=dir(side,0,0);
    const q=(x,y,z)=>p(x*side,y,z);
    const bead=(bucket,z,dy=0)=>{
      const f=w-.065, r=w-.164;
      bucket.pushQuad(q(f,.865,z),q(r,height-.096,z+dy),q(r,height-.096,z+.078+dy),q(f,.865,z+.078),sideNormal);
    };
    const division=mini?-.454:-.154;
    bead(trim,division,-.021);
    bead(paint,d-(mini?.59:1.16),mini?-.296:-.636);
    bead(paint,-d+(mini?.344:.545),mini?.13:.649);
    for(const sign of [-1,1]){
      const z=(d-.548)*sign;
      const ring=(i,r,out)=>q(w+out,radius+Math.cos(i*Math.PI/5)*radius*r,z+Math.sin(i*Math.PI/5)*radius*r);
      // One open inner barrel, a tyre shoulder, a polished lip and five
      // tapered spoke faces. Eliminate the hidden overlapping end caps.
      for(let i=0;i<10;i++){
        const j=i+1;
        const radial=dir(0,Math.cos((i+.5)*Math.PI/5),Math.sin((i+.5)*Math.PI/5));
        rubber.pushQuad(ring(i,1,-.165),ring(j,1,-.165),ring(j,1,.004),ring(i,1,.004),radial);
        rubber.pushQuad(ring(i,1,.004),ring(j,1,.004),ring(j,.72,.015),ring(i,.72,.015),sideNormal);
        rim.pushQuad(ring(i,.72,.015),ring(j,.72,.015),ring(j,.61,.018),ring(i,.61,.018),sideNormal);
        inset.pushTri(ring(i,.61,.018),ring(j,.61,.018),q(w+.016,radius,z),sideNormal);
        if(i%2===0) (mini?rim:chrome).pushQuad(ring(i,.66,.021),ring(i+(mini?.91:.59),.66,.021),ring(i+.53,.114,.022),ring(i-.39,.114,.022),sideNormal);
      }
      const facing=dir(0,0,sign);
      const panel=(col,x1,x2,y,h,offset,rake=0)=>{
        const at=(x,dy)=>q(x,y+dy,sign*(d+offset-.095*dy));
        col.pushQuad(at(x1,0),at(x2,rake),at(x2,rake+h),at(x1,h),facing);
      };
      const outer=w-.246, inner=mini?.271:.316;
      const color=sign===1?parts(0xfff7d8):parts(0xce3139);
      panel(trim,inner-.033,outer+.032,.539,.168,.006,.043);
      panel(color,inner,outer,.572,.097,.012,.044);
      panel(sign===1?parts(0xc8ebf2):parts(0xff9377),inner,outer,.658,.027,.018,.044);
      panel(parts(0xfdaf42),outer-.061,outer,.613,.087,.023);
      panel(trim,inner-.03,outer+.017,.308,.067,-.017);
      panel(inset,0,inner+.038,.635,.028,.014);
      if (sign<0) panel(parts(0xa8212b),0,inner,.656,.036,.017);
    }
    for (const sign of [-1, 1]) {
      const corner = sign === 1 ? parts(0xe7ac5f) : parts(0xa9393d);
      const v = sign * (d - 0.234);
      corner.pushQuad(
        q(w - 0.003, 0.585, v),
        q(w - 0.003, 0.585, v - sign * 0.162),
        q(w - 0.008, 0.681, v - sign * 0.133),
        q(w - 0.008, 0.674, v),
        sideNormal,
      );
    }
    const top = height - 0.151;
    glass.pushQuad(
      q(w - 0.05, 0.852, d - (mini ? 0.534 : 1.046)),
      q(w - 0.05, 0.852, -d + (mini ? 0.363 : 0.547)),
      q(w - 0.067, 0.879, -d + (mini ? 0.363 : 0.547)),
      q(w - 0.067, 0.879, d - (mini ? 0.534 : 1.046)),
      sideNormal,
    );
    parts(0x3b5764).pushQuad(
      q(w - 0.16, top, d - (mini ? 0.893 : 1.791)),
      q(w - 0.16, top, -d + (mini ? 0.49 : 1.246)),
      q(w - 0.171, top + 0.05, -d + (mini ? 0.49 : 1.246)),
      q(w - 0.171, top + 0.05, d - (mini ? 0.893 : 1.791)),
      sideNormal,
    );
    const seam = parts(0x35424d);
    for (const z of [division, mini ? 0.491 : 0.893]) {
      seam.pushQuad(
        q(w + 0.004, 0.454, z),
        q(w - 0.006, 0.754, z),
        q(w - 0.006, 0.754, z + 0.013),
        q(w + 0.004, 0.454, z + 0.013),
        sideNormal,
      );
    }
    if (!mini) p.box(chrome, side * (w - 0.012), 0.734, -0.896, 0.064, 0.032, 0.152);
    p.box(paint, side * (w + 0.035), 0.936, d - (mini ? 0.644 : 1.281), 0.173, 0.114, 0.228);
    p.box(chrome, side * (w - 0.012), 0.741, division + 0.209, 0.073, 0.039, 0.168);
    trim.pushQuad(
      q(w + 0.004, 0.429, 0.55 * d),
      q(w + 0.004, 0.429, -0.55 * d),
      q(w + 0.002, 0.465, -0.55 * d),
      q(w + 0.002, 0.465, 0.55 * d),
      sideNormal,
    );
  }
  p.box(trim, 0, 0.392, d, 0.795, 0.156, 0.043);
  p.box(chrome, 0, 0.675, d + 0.009, 0.146, 0.049, 0.028);
  for (const sign of [-1, 1])
    p.box(parts(mini ? 0x52b883 : 0x215796), 0, 0.498, sign * (d + 0.026), 0.427, 0.13, 0.027);

}

// 入口、转弯处和两组石墩前各留出过道。车位线和接触阴影各自贴合坡地。
export function parkInBays(ctx, wide, near, slots, name) {
  const body = streetParts(),
    lines = streetParts(),
    shades = [];
  for (const [x, z, yaw, paint, mini = false] of slots) {
    const y = ctx.surface(x, z);
    const p = streetFrame(x, y, z, yaw);
    const onGround = (u, v) => {
      const [a, , b] = p(u, 0, v);
      return [a, ctx.surface(a, b) + 0.024, b];
    };
    for (const sign of [-1, 1]) {
      const u = 1.28 * sign;
      const a = onGround(u - 0.04, -2.5),
        b = onGround(u + 0.04, -2.5);
      lines(0xfaf4d6).pushQuad(a, b, onGround(u + 0.04, 2.5), onGround(u - 0.04, 2.5), [0, 1, 0]);
    }
    lines(0xfaf4d6).pushQuad(
      onGround(-1.28, -2.52),
      onGround(1.28, -2.52),
      onGround(1.28, -2.438),
      onGround(-1.28, -2.438),
      [0, 1, 0]
    );
    if (paint == null) continue;
    const p0 = onGround(-1, 0),
      p1 = onGround(1, 0),
      p2 = onGround(0, -2),
      p3 = onGround(0, 2);
    const slope = (p1[1] - p0[1]) / 2,
      crossSlope = (p3[1] - p2[1]) / 4;
    const inclined = (u, v, w = 0) => p(u, v + u * slope + w * crossSlope, w);
    inclined.box = (col, u, v, w, ...s) => p.box(col, u, v + u * slope + w * crossSlope, w, ...s);
    car(body, inclined, paint, mini);
    streetCameraBox(ctx.lib, x, y, z, yaw, mini ? 1.58 : 1.806, mini ? 1.59 : 1.47, mini ? 2.94 : 4.262);
    shades.push({ x, y: y + 0.059, z, yaw, r: 1.65, depth: mini ? 2.21 : 3.18, slope, crossSlope, alpha: 0.88 });
  }
  body.finish(wide, name + 'Cars', ctx.lib, { day: 0.102, fill: 0.27 }, { obstacle: true, shadow: true });
  lines.finish(near, name + 'Bays', ctx.lib, { fill: 0.18 });
  shadePatches(near, ctx.lib, shades, name + 'Tyres');
}
