// A four-bar is specified by four pin axes in the rest pose: A (driver
// pivot), B (driver pin), C (output pin), D (output pivot). Reduce to the
// plane normal to the common axis so different plate offsets are harmless.
// The solver stays on the assembly branch selected by the rest drawing.
const dot = (a,b) => a.x*b.x + a.y*b.y + a.z*b.z;
const minus = (a,b) => ({x:a.x-b.x, y:a.y-b.y, z:a.z-b.z});
const cross = (a,b) => ({x:a.y*b.z-a.z*b.y, y:a.z*b.x-a.x*b.z, z:a.x*b.y-a.y*b.x});
function normalized(a) {
  const r = Math.hypot(a.x,a.y,a.z);
  if (!(r > 1e-8)) throw new Error('四杆需要非零轴向和不同的固定轴心');
  return {x:a.x/r, y:a.y/r, z:a.z/r};
}
const tau = 2 * Math.PI;

export function fourBarSolver(motion) {
  const { inputPin, outputPin, outputPivot } = motion.fourBar;
  const axis = normalized(motion.axis);
  const v = normalized(cross(axis, minus(outputPivot, motion.pivot)));
  const u = cross(v, axis);
  const project = p => [dot(minus(p, motion.pivot),u), dot(minus(p, motion.pivot),v)];
  const [g] = project(outputPivot);
  const [bx,by] = project(inputPin), [cx,cy] = project(outputPin);
  const crank = Math.hypot(bx,by), rocker = Math.hypot(cx-g,cy), link = Math.hypot(cx-bx,cy-by);
  const tolerance = 1e-9 * Math.max(1,g,crank,rocker,link);
  const branch = (bx-g)*cy - by*(cx-g);
  if (!(Math.min(g,crank,rocker,link) > tolerance && Math.abs(branch) > tolerance*Math.max(rocker,link))) {
    throw new Error('四杆基准姿态退化。请用非共线姿态画出活动铰，并用 rest 标注该读数');
  }
  const sign = Math.sign(branch);
  const theta0 = Math.atan2(by,bx), phi0 = Math.atan2(cy,cx-g), beta0 = Math.atan2(cy-by,cx-bx);
  const theta = value => theta0 + (value - (motion.rest ?? 0)) * (motion.scale ?? 1) * (motion.unit === 'rad' ? 1 : Math.PI/180);
  // |DB| has extrema at the endpoints or where the crank is parallel to AD.
  // Check the entire input range, not just a few animation frames.
  const [lo,hi] = motion.range.map(theta).sort((a,b) => a-b);
  const contains = phase => phase + Math.ceil((lo-phase)/tau)*tau <= hi;
  const distance = t => Math.hypot(crank*Math.cos(t)-g, crank*Math.sin(t));
  const near = contains(0) ? Math.abs(g-crank) : Math.min(distance(lo),distance(hi));
  const far = contains(Math.PI) ? g+crank : Math.max(distance(lo),distance(hi));
  if (!(near > Math.abs(rocker-link) + tolerance && far < rocker+link - tolerance)) {
    throw new Error('四杆输入范围内无法闭合或经过死点。请调整 range 或铰点');
  }
  return (value) => {
    const t = theta(value), x = crank*Math.cos(t), y = crank*Math.sin(t);
    const d = Math.hypot(x-g,y), ex = (x-g)/d, ey = y/d;
    const along = (rocker*rocker + d*d - link*link)/(2*d);
    const perp = sign*Math.sqrt(Math.max(0,rocker*rocker-along*along));
    const dx = along*ex - perp*ey, dy = along*ey + perp*ex;
    return {
      rocker: Math.atan2(dy,dx) - phi0,
      coupler: Math.atan2(dy-y,g+dx-x) - beta0,
      // Translation of the coupler's B pivot, after rotation about its rest B.
      shift: ['x','y','z'].map(k => (x-bx)*u[k] + (y-by)*v[k]),
    };
  };
}

export function motionParts(motion) {
  const bar = motion.fourBar;
  return [...(motion.partIds ?? [motion.partId]), ...(motion.followers || []).flatMap(f => f.partIds),
    ...(bar?.couplerIds ?? []), ...(bar?.rockerIds ?? [])];
}
