import { motionParts } from './four-bar.mjs';
import { circleSegments } from './curves.mjs';

const rad = Math.PI / 180;
const colors = ['#547795', '#D98238', '#288B80', '#9DAEBD', '#405871', '#8568A8'];
function check(ok, message) { if (!ok) throw new Error(message); }
function tuple(a, n, label) {
  check(Array.isArray(a) && a.length === n && a.every(Number.isFinite), `${label} 需要 ${n} 个数值`);
  return a;
}
function xyz(a) {
  const [x, y, z] = tuple(a, 3, '三维坐标');
  return { x, y, z };
}
function axis(v) {
  if (Array.isArray(v)) return xyz(v);
  check(typeof v === 'string' && /^-?[xyz]$/.test(v), '轴向为 x/y/z、-x/-y/-z 或三维向量');
  return { x: 0, y: 0, z: 0, [v.at(-1)]: v.startsWith('-') ? -1 : 1 };
}

export function arc(cx, cy, r, a, b) {
  tuple([cx, cy, r, a, b], 5, 'arc');
  check(r > 0 && a !== b && Math.abs(b - a) <= 360, '圆弧需正半径，跨度大于 0 且不超过 360°');
  const n = Math.ceil(circleSegments(r) * Math.abs(b - a) / 360);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (a + (b - a) * i / n) * rad;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  });
}

export function contour(spec) {
  check(Array.isArray(spec), '轮廓需要一个数组');
  const [type, ...args] = spec;
  if (type === 'circle') return arc(...tuple(args, 3, type), 0, 360).slice(0, -1);
  if (type === 'slot' || type === 'round') {
    const [x, y, u, v, r] = tuple(args, 5, type);
    if (type === 'slot') {
      if (x === u && y === v) return contour(['circle', x, y, r]);
      const a = Math.atan2(v - y, u - x) / rad;
      return [...arc(x, y, r, a + 90, a + 270), ...arc(u, v, r, a - 90, a + 90)];
    }
    check(u - x >= 2 * r && v - y >= 2 * r && r > 0, 'round 需要左下、右上坐标和适合的正圆角半径');
    if (u - x === 2 * r || v - y === 2 * r) return contour(['slot', x + r, y + r, u - r, v - r, r]);
    return [...arc(u-r,y+r,r,-90,0), ...arc(u-r,v-r,r,0,90), ...arc(x+r,v-r,r,90,180), ...arc(x+r,y+r,r,180,270)];
  }
  check(spec.length <= 2000, '轮廓过长');
  const points = [];
  for (const item of spec) {
    const block = item?.[0] === 'arc' ? arc(...tuple(item.slice(1), 5, 'arc')) : [tuple(item, 2, '轮廓点')];
    for (const [x, y] of block) {
      const last = points.at(-1);
      if (!last || Math.hypot(last[0] - x, last[1] - y) > 1e-8) points.push([x, y]);
    }
    check(points.length <= 2001, '展开后的单条轮廓不能超过 2000 点');
  }
  if (points.length > 1 && Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 1e-8) points.pop();
  return points;
}

function partFrom(p, index) {
  const shape = ['box','sphere','cylinder','cone','rod','plate'].filter((key) => p[key] !== undefined);
  check(shape.length === 1, '每个零件必须定义且只定义一种形状');
  const part = { id: p.id, name: p.name ?? p.id, type: shape[0], color: p.color ?? colors[index % colors.length],
    position: xyz(p.at ?? [0,0,0]), rotation: xyz(p.rot ?? [0,0,0]) };
  if (p.opacity !== undefined) part.opacity = p.opacity;
  if (p.box) part.geometry = { dimensions: xyz(p.box) };
  else if (p.sphere !== undefined) part.geometry = { radius: p.sphere };
  else if (p.cylinder || p.cone) {
    const values = p.cylinder ?? p.cone;
    const count = p.cylinder ? 2 : 3;
    check(Array.isArray(values) && [count, count + 1].includes(values.length), '圆柱 [半径,长度,轴向?] 或圆锥 [顶半径,底半径,长度,轴向?]');
    const direction = values[count];
    if (direction !== undefined) {
      check(!p.rot && ['x','y','z'].includes(direction), '轴向用 x/y/z；与 rot 二选一');
      part.rotation = xyz({x:[0,90,0],y:[-90,0,0],z:[0,0,0]}[direction]);
    }
    part.geometry = p.cylinder ? { radius: values[0], height: values[1] } : { radiusTop: values[0], radiusBottom: values[1], height: values[2] };
  } else if (p.rod) {
    check(!p.at && !p.rot && p.rod.length === 3, 'rod 用 [起点,终点,半径]，无需 at/rot');
    const [a, b, radius] = p.rod;
    tuple(a, 3, 'rod 起点'); tuple(b, 3, 'rod 终点');
    const [x, y, z] = b.map((v, i) => v - a[i]);
    part.type = 'cylinder';
    part.position = xyz(a.map((v, i) => (v + b[i]) / 2));
    // XYZ Euler maps local +Z to the line of centres.
    part.rotation = xyz([Math.atan2(-y, z) / rad, Math.atan2(x, Math.hypot(y, z)) / rad, 0]);
    part.geometry = { radius, height: Math.hypot(x, y, z) };
  } else if (p.plate) {
    const [plane, a, b, outer, holes = []] = p.plate;
    check(['xy','xz','yz'].includes(plane) && !p.rot && [a,b].every(Number.isFinite) && Array.isArray(holes) && holes.length <= 100, 'plate 需要 [平面,起,止,轮廓,孔数组?]，无需 rot');
    const low = Math.min(a, b), high = Math.max(a, b);
    const base = { xy: [0,0,low], xz: [0,high,0], yz: [low,0,0] }[plane];
    part.type = 'profileExtrusion';
    part.position = xyz(base.map((v, i) => v + (p.at?.[i] ?? 0)));
    part.rotation = xyz({ xy:[0,0,0], xz:[90,0,0], yz:[90,90,0] }[plane]);
    part.geometry = { depth: high - low, outline: contour(outer), holes: holes.map(contour) };
    if (p.smooth !== undefined) part.geometry.smooth = p.smooth;
  }
  return part;
}

// Data-only shorthand, never executable model scripts. Expand into ordinary V1
// so the server, renderer, snapshots and old clients use one document format.
export function compileSketch(source) {
  if (source?.sketch === undefined) return source;
  check(source.sketch === 1, '只支持 sketch:1');
  const { title, description, assumptions, parts: specs, motions: joints = [], steps = [] } = source;
  for (const key of Object.keys(source)) {
    check(['title','description','assumptions','parts','motions','steps','dof','sketch'].includes(key), `简图顶层未识别字段 ${key}，请检查是否拼错（如 motions）`);
  }
  check(Array.isArray(specs) && specs.length <= 250 && Array.isArray(joints) && joints.length <= 100 && Array.isArray(steps) && steps.length <= 40, '请检查 parts、motions、steps 数组及数量上限');
  const parts = [];
  for (const [i, p] of specs.entries()) {
    try {
      check(typeof p?.id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.id), '必须填写有效的零件 id');
      const [count, dx, dy, dz] = tuple(p.repeat ?? [1,0,0,0], 4, 'repeat');
      check(Number.isInteger(count) && count > 0 && parts.length + count <= 250, '零件数需在 1–250 以内');
      const part = partFrom(p, i);
      for (let n = 0; n < count; n++) {
        const { x,y,z } = part.position;
        parts.push(count === 1 ? part : { ...part, id: `${part.id}-${n+1}`, name: `${part.name} ${n+1}`, position: { x:x+n*dx, y:y+n*dy, z:z+n*dz } });
      }
    } catch (error) { throw new Error(`parts[${i}] ${p?.id ?? ''}: ${error.message}`); }
  }
  const ids = parts.map((p) => p.id);
  function expand(list) {
    check(Array.isArray(list) && list.length <= 250, '零件引用必须为 ID 数组');
    const resolved = new Set();
    for (const key of list) {
      check(typeof key === 'string', '零件 ID 需为字符串');
      const hits = key.endsWith('*') ? ids.filter((id) => id.startsWith(key.slice(0,-1))) : [key];
      check(hits.length, `${key} 未匹配任何零件`);
      for (const id of hits) resolved.add(id);
    }
    return [...resolved];
  }
  function effect(m) {
    const out = { ...m, type: m.type ?? 'rotate', partIds: expand(m.partIds ?? []) };
    if (m.axis !== undefined) out.axis = axis(m.axis);
    if (m.pivot !== undefined) out.pivot = xyz(m.pivot);
    if (m.point !== undefined) out.point = xyz(m.point);
    return out;
  }
  const motions = joints.map((m) => {
    const { parent, followers, fourBar, ...base } = m;
    const motion = effect(base);
    check(m.range?.[1] > m.range?.[0], `${m.id} 的 range 必须是非零行程 [最小,最大]`);
    if (fourBar !== undefined) {
      const { inputPin, outputPin, outputPivot, couplerIds, rockerIds } = fourBar;
      motion.fourBar = { inputPin:xyz(inputPin), outputPin:xyz(outputPin), outputPivot:xyz(outputPivot),
        couplerIds:expand(couplerIds), rockerIds:expand(rockerIds) };
    }
    if (followers !== undefined) {
      check(Array.isArray(followers) && followers.length <= 100, 'followers 应为从动组数组');
      motion.followers = followers.map(effect);
    }
    return motion;
  });
  // Parent shorthand: an upstream joint inherits every downstream target.
  for (let i = joints.length - 1; i >= 0; i--) {
    const m = motions[i], parent = joints[i].parent;
    if (parent === undefined) continue;
    const j = motions.findIndex((entry) => entry.id === parent);
    check(j >= 0 && j < i, `${m.id} 的 parent 必须是前面定义的运动`);
    const inherited = new Set(motionParts(motions[j]));
    for (const id of new Set(motionParts(m))) if (!inherited.has(id)) motions[j].partIds.push(id);
  }
  if (source.dof !== undefined) check(source.dof === motions.length, `预期 ${source.dof} 个独立运动，请检查 ${motions.length} 个滑块及范围`);
  const presentation = (steps.length ? steps : [{ title: '整体构成', text: description ?? '拖动模型观察各构件的连接关系。' }]).map((s,i) => {
    const step = { ...s, id: s.id ?? `s-${i+1}`, text: s.text ?? '' };
    for (const key of ['hide','highlight','transparent']) if (s[key] !== undefined) step[key] = expand(s[key]);
    if (s.camera === undefined) {
      step.fit = { ...s.fit };
      if (s.fit?.direction) step.fit.direction = axis(s.fit.direction);
      if (s.fit?.partIds) step.fit.partIds = expand(s.fit.partIds);
    }
    return step;
  });
  return { schemaVersion:1, units:'mm', upAxis:'z', title, description, parts, motions, steps:presentation, assumptions };
}
