import {
  V,
  Q,
  X,
  Y,
  Z,
  D,
  clamp,
  sin,
  cos,
  abs,
  sqrt,
  min,
  max,
  add,
  sub,
  rot,
  smooth,
  along,
  axis,
  face,
  basis,
  cross,
  projectOff,
  rx,
  ry,
  rz,
  curve,
  mix,
} from '../math.mjs'
import { sizes as L, side, scarfPin, digits, digitSize, fingerRoot } from './skeleton.mjs'
import { tipX, hammerX, hammerH, nockH } from './weapons.mjs'

const SQ = (x) => x * x
const softMin = (a, b, width) => {
  const d = max(width - abs(a - b), 0) / width
  return min(a, b) - 0.25 * width * d * d
}
const norm = (a, fallback) => (a.lengthSq() > 1e-9 ? a.normalize() : fallback.clone())

function chain(a, c, hint, P, R, arm = false) {
  const ac = sub(c, a),
    d = clamp(ac.length(), abs(P - R) + 1e-5, P + R - 0.00001)
  const n = ac.normalize()
  const axis = norm(projectOff(hint, n), X)
  const t = (P * P - R * R + d * d) / (2 * d)
  const b = add(add(a, n, t), axis, sqrt(max(0, P * P - t * t)))
  const z = cross(n, axis)
    .multiplyScalar(arm ? -1 : 1)
    .normalize()
  function look(u, v) {
    const y = sub(u, v).normalize()
    return basis(cross(y, z).normalize(), y, z)
  }
  return { b, q1: look(a, b), q2: look(b, c), extension: d / (P + R), axis }
}

function foot(values) {
  const [x, z, h, yaw, pitch] = values,
    q = face(yaw, pitch)
  const flat = face(yaw),
    t = pitch * D
  const pivot = pitch < 0 ? 0.155 : -0.066
  const a = V(pivot, -L.ankle, 0)
  const p = sub(add(V(x, h + L.ankle, z), rot(a, flat)), rot(a, q))
  let floor = 0
  for (const [u, v] of [
    [-0.07, -0.089],
    [0.143, -0.089],
    [0.177, -0.084],
    [0.195, -0.066],
    [0.196, -0.055],
    [0.18, -0.028],
    [0.143, -0.018],
  ]) {
    floor = max(floor, -(u * sin(t) + v * cos(t)))
  }
  p.y = floor + h
  return { p, q, yaw, pitch, h }
}
function bodyAngles(yaw, tilt, side) {
  return rz(-tilt).multiply(rx(side)).multiply(ry(-yaw))
}
function body(m, f) {
  const out = {},
    put = (key, p, q, s = 1) => (out[key] = { p, q, s })
  const [x, requested, z, yaw, lean, tilt, turn, fold, roll, gaze, look, nod] = curve(m.body, f)
  const angles = m.localLean ? (yaw, lean, tilt) => face(yaw, -lean, tilt) : bodyAngles
  const pq = angles(yaw, lean, tilt),
    waist = angles(mix(yaw, turn, 0.5), mix(lean, fold, 0.52), mix(tilt, roll, 0.46))
  const tq = angles(turn, fold, roll),
    hq = face(gaze, look, nod)
  const feet = [foot(curve(m.left, f)), foot(curve(m.right, f))]
  const center = V(x, requested, z)
  const projectedHip = (s) => along(center, pq, 0, 0, L.hip * s)
  let dh = 0
  for (let k = 0; k < 2; k++) {
    const fp = feet[k].p,
      hp = projectedHip(k * 2 - 1)
    const span = SQ(hp.x - fp.x) + SQ(hp.z - fp.z)
    const drop = sqrt(max(0.005, SQ(L.femur + L.tibia - 0.002) - span))
    dh = softMin(dh, fp.y + drop - hp.y, 0.035)
  }
  center.y += dh
  put('root', V(x, 0, z), Q())
  put('pelvis', center, pq)
  const waistPos = along(center, pq, 0, 0.1)
  put('spine_1', waistPos, waist)
  const midPos = along(waistPos, waist, 0, 0.133)
  const middle = waist.clone().slerp(tq, 0.69)
  put('spine_2', midPos, middle)
  const chest = along(midPos, middle, 0, 0.127)
  put('chest', chest, tq)
  const neck = along(chest, tq, 0.004, 0.194, 0)
  const nq = tq.clone().slerp(hq, 0.34)
  const head = along(neck, nq, 0.02, 0.058)
  put('neck', neck, nq)
  put('head', head, hq)
  const shoulder = along(chest, tq, 0, 0.12)
  const stats = { drop: -dh, legs: [], arms: [], gripShift: 0 }
  const axisHeading = face(turn)
  const spread = m.knees ? curve(m.knees, f) : [0, 0]
  for (let i = 0; i < 2; i++) {
    const s = 2 * i - 1,
      footPose = feet[i],
      hip = projectedHip(s),
      k = '_' + side(s)
    const pole = rot(X, face(footPose.yaw + spread[i] + s * 5))
    if (m.localLean) {
      const airborne = smooth(0.04, 0.23, footPose.h)
      const toAnkle = sub(footPose.p, hip).normalize()
      const transported = rot(pole, Q().setFromUnitVectors(V(0, -1, 0), toAnkle))
      pole.lerp(transported, airborne).normalize()
    }
    const leg = chain(hip, footPose.p, pole, L.femur, L.tibia)
    put('thigh' + k, hip, leg.q1)
    put('calf' + k, leg.b, leg.q2)
    put('foot' + k, footPose.p, footPose.q)
    put('ball' + k, along(footPose.p, footPose.q, 0.119, -0.057), footPose.q)
    stats.legs.push({ extension: leg.extension, height: footPose.h })
  }
  return { out, put, shoulder, axisHeading, turn, tq, head, neck, stats, chest, center }
}

const span = L.arm + L.forearm - 0.002
function shoulders(c, hands) {
  const points = []
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1
    const origin = along(c.chest, c.tq, 0, 0.123, s * 0.065)
    const rest = along(c.shoulder, c.tq, 0, 0, s * L.shoulder)
    const v = sub(hands[i], rest),
      w = smooth(0.29, 0.76, v.length())
    const towards = v.clone().normalize()
    const offset = rot(V(0, -0.003, s * (L.shoulder - 0.065)), c.tq)
    const wish = add(offset, towards, 0.026 + 0.052 * w)
      .normalize()
      .multiplyScalar(offset.length())
    const q = Q().setFromUnitVectors(offset.normalize(), wish.clone().normalize()).multiply(c.tq)
    c.put('clavicle_' + side(s), origin, q)
    points.push(add(origin, wish))
  }
  return points
}
function constrain(c, grips, rests, virtual = 0) {
  let correction = V()
  for (let j = 0; j < 7; j++) {
    for (let i = 0; i < 2; i++) {
      const d = sub(add(grips[i], correction), rests[i])
      const l = d.length()
      const inset = softMin(l, span, 0.027 * (j === 0 ? 1 : 0) + 0.00001) - l
      if (inset < 0) correction.addScaledVector(d, inset / l)
    }
  }
  c.stats.gripShift = correction.length()
  return correction
}
function fingers(d, axisY, side, qBody) {
  const exterior = rot(Z, qBody).multiplyScalar(-side)
  const bias = add(exterior, Y, -0.56)
  const x = norm(projectOff(add(d, bias, 0.24), axisY), X)
  const z = norm(cross(x, axisY), Z)
  return basis(cross(axisY, z), axisY, z)
}
function arm(c, i, start, p, axisY, bias = 0, wrist = 0, handOrientation = null) {
  const s = i * 2 - 1,
    k = '_' + side(s)
  const back = rot(X, c.axisHeading),
    exterior = rot(Z, c.axisHeading).multiplyScalar(s)
  const d = sub(p, start).normalize()
  const pole = rot(add(V(0, -1, 0), exterior, 0.65), Q().setFromUnitVectors(back, d))
  if (bias) pole.applyQuaternion(axis(d, bias))
  const result = chain(start, p, pole, L.arm, L.forearm, true)
  const h = handOrientation || fingers(sub(p, result.b).normalize(), axisY, s, c.axisHeading)
  if (wrist) h.multiply(ry(wrist))
  c.put('upperarm' + k, start, result.q1)
  c.put('lowerarm' + k, result.b, result.q2)
  c.put('hand' + k, p, h)
  c.stats.arms.push({ extension: result.extension, error: abs(p.distanceTo(result.b) - L.forearm) })
}

export function hammerHeight(q) {
  const lx = rot(X, q).y,
    ly = rot(Y, q).y,
    lz = rot(Z, q).y
  const a = abs(lx),
    b = abs(lz),
    p = 1.2
  const section = (r, d) => (Math.pow(a * r, p) + Math.pow(b * d, p)) ** (1 / p)
  return (
    -hammerX * lx +
    max(
      section(0.163, 0.138) + 0.269 * abs(ly),
      section(0.142, 0.118) + 0.286 * abs(ly),
      section(0.127, 0.102) + hammerH * abs(ly),
    )
  )
}
export function poseAt(m, f) {
  const c = body(m, f),
    { shoulder, axisHeading, put } = c
  const biases = m.elbow ? curve(m.elbow, f) : [0, 0]
  if (m.id === 'bow') {
    bow(m, f, c, biases)
  } else if (m.id === 'daggers') {
    const paths = [curve(m.lead, f), curve(m.rear, f)]
    const hands = paths.map(([x, y, z]) => along(shoulder, axisHeading, x, y, z))
    const rests = shoulders(c, hands)
    for (let i = 0; i < 2; i++) {
      const s = 2 * i - 1
      const [, , , yaw, pitch, bank, reverse] = paths[i]
      const q = face(c.turn + yaw, pitch, bank)
      const v = sub(hands[i], rests[i]),
        l = v.length()
      const p = add(rests[i], v, softMin(l, span, 0.035) / l)
      const handQ = q
        .clone()
        .multiply(rz(-90 * (reverse || 1)))
        .multiply(ry(-s * 36))
      arm(c, i, rests[i], p, rot(X, q), biases[i], 0, handQ)
      put('dagger_' + side(s), p, q)
    }
  } else {
    const [x, y, z, yaw, pitch, bank, separation, slide = 0] = curve(m.grip, f)
    let q = face(c.turn + yaw, pitch, bank)
    let grip = along(shoulder, axisHeading, x, y, z)
    const dir = rot(X, q)
    let positions = [separation * 0.5, -separation * 0.5]
    if (m.id === 'hammer' && m.reverse) positions.reverse()
    const hand = (i) => add(grip, dir, positions[i])
    const rests = shoulders(c, [hand(0), hand(1)])
    const lift = () => {
      if (m.id === 'hammer') return hammerHeight(q) + dir.y * slide
      if (m.id === 'greatsword') return -dir.y * (tipX.greatsword - slide) + 0.011
      if (m.id === 'spear')
        return max(-dir.y * (tipX.spear - slide) + 0.012, dir.y * (1.153 + slide) + 0.015)
      return -10
    }
    const flat = m.contact ? curve(m.contact, f)[0] : 0
    if (flat > 0) grip.y = mix(grip.y, lift(), flat)
    grip.y = -softMin(-grip.y, -lift(), 0.046 * (1 - flat) + 1e-6)
    const correction = constrain(c, [hand(0), hand(1)], rests)
    grip.add(correction)
    c.stats.clearance = grip.y - lift()
    for (let i = 0; i < 2; i++) {
      const grasp = q
        .clone()
        .multiply(rz(-90))
        .multiply(ry((i === 0 ? 1 : -1) * 19))
      arm(c, i, rests[i], hand(i), dir, biases[i], biases[i + 2] || 0, grasp)
    }
    put(m.id, add(grip, dir, -slide), q)
  }
  return c
}

function bow(m, f, c, biases) {
  const [x, y, z, yaw, pitch, roll, draw, follow] = curve(m.grip, f)
  const q = face(yaw, pitch, roll),
    up = rot(Y, q)
  let grip = add(c.shoulder, V(x, y, z))
  const d = curve(m.string, f)[0]
  const pulling = f <= m.hits[0].frame || (f >= m.reload && f <= m.hits[1].frame) || f >= m.reset
  let drawHand = along(grip, q, pulling ? -d : -draw, nockH, 0.025)
  const freeHand = add(c.shoulder, V(...curve(m.free, f)))
  drawHand.lerp(freeHand, follow)
  const rests = shoulders(c, [grip, drawHand])
  const correction = constrain(c, [grip, drawHand], rests)
  grip.add(correction)
  drawHand.add(correction)
  arm(c, 0, rests[0], grip, up, biases[0], 0, q.clone().multiply(ry(7)))
  const age = f >= m.hits[1].frame ? f - m.hits[1].frame : f - m.hits[0].frame
  const unroll = follow * smooth(0, 10, age)
  arm(
    c,
    1,
    rests[1],
    drawHand,
    up,
    biases[1],
    0,
    q
      .clone()
      .multiply(ry(-121 * unroll))
      .multiply(rz(-19 * unroll)),
  )
  const right = c.out.hand_r
  for (let i = 0; i < 4; i++) {
    const digit = digits[i]
    let p = add(right.p, rot(fingerRoot(i), right.q)),
      orient = right.q.clone()
    const open = follow * (1 - (0.23 * i) / 3)
    for (let k = 0; k < 3; k++) {
      if (!k) orient.multiply(rz((1.5 - i) * (3.3 + 4.2 * open)))
      orient = orient.clone().multiply(ry(mix([28, 56, 68][k] + 2 * i, [-6, 9, 14][k] + i * 2, open)))
      c.put(digit + '_' + (k + 1) + '_r', p, orient)
      p = along(p, orient, [0.035, 0.026, 0.022][k] * digitSize(i))
    }
  }
  c.put('bow', grip, q)
  const nock = along(grip, q, -d, nockH, 0)
  c.put('nock', nock, q)
  const atRest = 0.187
  const flex = (d - atRest) * 0.245
  const tip = atRest + flex
  const reach = sqrt(0.768 * 0.768 - SQ(d - tip))
  for (const s of [1, -1])
    c.put(s > 0 ? 'upper_tip' : 'lower_tip', along(grip, q, -tip, nockH + s * reach, 0), q)
  for (let j = 0; j < 2; j++) {
    const launch = m.hits[j].frame,
      t = (f - launch) / 60
    const start = j ? m.reload : 0
    let p = nock.clone(),
      a = q.clone(),
      size = 1
    if (!j && f >= m.reset - 9) {
      const s = smooth(m.reset - 9, m.reset, f)
      p = drawHand.clone().lerp(nock, s)
      size = max(0.00001, s)
    } else if (t > 0) {
      const dt = t - 1.25 / 60
      if (dt > 0.132) size = 0.00001
      else if (dt > 0) {
        const release = poseAt(m, launch + 1.25).out
        const origin = release.nock.p,
          o = release.bow.q
        p = along(origin, o, 39 * dt, 0, 0)
        p.y -= 4.9 * dt * dt
        a = o.clone().multiply(rz(-14.4 * dt))
        size = max(0.00001, 1 - smooth(0.097, 0.126, dt))
      }
    } else if (f < start) {
      const s = smooth(start - 9, start, f)
      p = drawHand.clone().lerp(nock, s)
      size = max(0.00001, s)
    }
    c.put('arrow_' + (j + 1), p, a, size)
  }
}

export function attachment(c) {
  return { p: add(c.neck, rot(scarfPin, c.out.neck.q)), q: c.out.neck.q }
}
