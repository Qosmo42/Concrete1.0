/**
 * It looks like the contribution graph of this profile. Then the squares drop out of the page, one cube for
 * every contribution, pile up at the foot of the picture, rise and spell my name, then build my head, and fly home.
 *
 * Distances are in CSS pixels of the README (846 wide), y pointing up, the page being the plane z = 0.
 * The camera is set so that anything lying in that plane is drawn exactly where a flat page would have it.
 * render.mjs calls drawAt(seconds); the first and the last moment are the same picture.
 */
import * as THREE from 'three'
import RAPIER from 'rapier'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const q = new URLSearchParams(location.search), theme = q.get('theme') || 'dark', SCALE = +q.get('scale') || 1.5
const W = 846, H = 660
const LOOK = {
  dark: { green: ['#151b23', '#033a16', '#196c2e', '#2ea043', '#56d364'], ink: '#f0f6fc', soft: '#9198a1', line: '#3d444d', shade: 0.5 },
  light: { green: ['#eff2f5', '#aceebb', '#4ac26b', '#2da44e', '#116329'], ink: '#1f2328', soft: '#59636e', line: '#d1d9e0', shade: 0.17 },
}[theme]

// ── When things happen, in seconds ──
export const T = { drop: 1.3, wave: 2.1, rise: 5.1, written: 7.4, morph: 10.2, built: 12, leave: 15.9, home: 18.1, end: 18.9 }

const [days, name] = await Promise.all(['days.json', 'name.json'].map(async f => (await fetch('/scene/' + f)).json()))
const total = days.reduce((s, d) => s + d.count, 0)
let seed = 20; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const clamp = v => Math.min(1, Math.max(0, v)), smooth = t => t * t * (3 - 2 * t), ease = t => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
const C = c => new THREE.Color(c), GREEN = LOOK.green.map(C)

// ── The graph, laid out like GitHub's ──
const PITCH = 14.6, CELL = 11.4, LEFT = 52, TOP = 78
const cellOf = i => { const k = i + days[0].weekday; return [LEFT + Math.floor(k / 7) * PITCH + CELL / 2, H - (TOP + (k % 7) * PITCH + CELL / 2)] }

await document.fonts.load('16px "Noto Sans"')
const flat = document.createElement('canvas'); flat.width = W * SCALE; flat.height = H * SCALE
{
  const c = flat.getContext('2d'); c.scale(SCALE, SCALE)
  const text = (s, x, y, size, color, align = 'left') => { c.font = `${size}px "Noto Sans"`; c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y) }
  text(`${total.toLocaleString('en-US')} contributions in the last year`, 0, 20, 16, LOOK.ink)
  c.strokeStyle = LOOK.line; c.lineWidth = 1; c.beginPath(); c.roundRect(.5, 36.5, W - 1, 184, 6); c.stroke()
  let last = -9
  days.forEach((d, i) => {
    const [x, y] = cellOf(i), col = Math.floor((i + days[0].weekday) / 7)
    c.fillStyle = LOOK.green[0]; c.beginPath(); c.roundRect(x - CELL / 2, H - y - CELL / 2, CELL, CELL, 2.2); c.fill()
    if (+d.date.slice(8) <= 7 && d.weekday === 0 && col - last > 2 && col < 52) { last = col; text(new Date(d.date + 'T00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }), x - CELL / 2, 66, 12, LOOK.ink) }
  })
  ;[[1, 'Mon'], [3, 'Wed'], [5, 'Fri']].forEach(([r, s]) => text(s, 16, TOP + r * PITCH + 9.5, 12, LOOK.ink))
  text('Less', 688, 206, 12, LOOK.soft); text('More', 800, 206, 12, LOOK.soft)
  LOOK.green.forEach((g, i) => { c.fillStyle = g; c.beginPath(); c.roundRect(719 + i * PITCH, 196, CELL, CELL, 2.2); c.fill() })
}

// ── Stage ──
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(SCALE); renderer.setSize(W, H); document.body.append(renderer.domElement)
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap
const page = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0); renderer.clippingPlanes = [page] // nothing shows behind the page
const scene = new THREE.Scene(), FOV = 24, far = H / 2 / Math.tan(FOV * Math.PI / 360)
const camera = new THREE.PerspectiveCamera(FOV, W / H, 200, far + 50); camera.position.set(W / 2, H / 2, far); camera.lookAt(W / 2, H / 2, 0)
const key = new THREE.DirectionalLight('#ffffff', 2.5); key.position.set(W / 2 - 380, H / 2 + 520, 760); key.target.position.set(W / 2, H / 2 - 40, 60); key.castShadow = true
key.shadow.mapSize.set(4096, 4096); key.shadow.radius = 3; key.shadow.normalBias = 1.2; key.shadow.bias = -0.0004
Object.assign(key.shadow.camera, { left: -560, right: 560, top: 480, bottom: -480, near: 100, far: 1800 })
const side = new THREE.DirectionalLight('#bcd4ff', 0.9); side.position.set(W + 500, 300, 260); side.target.position.set(W / 2, H / 2, 100)
scene.add(key, key.target, side, side.target, new THREE.HemisphereLight('#ffffff', '#5a6472', 1.15))
const sheet = new THREE.PlaneGeometry(W, H); sheet.translate(W / 2, H / 2, 0)
const print = new THREE.CanvasTexture(flat); print.colorSpace = THREE.SRGBColorSpace; print.generateMipmaps = false; print.minFilter = THREE.LinearFilter
const printed = new THREE.Mesh(sheet, new THREE.MeshBasicMaterial({ map: print, transparent: true, depthWrite: false })); printed.position.z = 0.01; printed.renderOrder = -2
const shade = new THREE.Mesh(sheet, new THREE.ShadowMaterial({ opacity: LOOK.shade, depthWrite: false })); shade.position.z = 0.02; shade.receiveShadow = true; shade.renderOrder = -1
scene.add(printed, shade)

/** Cubes that can also be flat print: `lit` 0 shows the plain colour, 1 the lit and shaded one. */
function cubes(n, radius, segments) {
  const geo = new RoundedBoxGeometry(1, 1, 1, segments, radius), lit = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); geo.setAttribute('lit', lit)
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.55 })
  mat.onBeforeCompile = s => {
    s.vertexShader = 'attribute float lit; varying float vLit;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = lit;')
    s.fragmentShader = 'varying float vLit;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = mix(diffuseColor.rgb, outgoingLight, vLit);\n#include <opaque_fragment>')
  }
  const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false
  m.setColorAt(0, C('#fff')); scene.add(m)
  return { m, lit }
}

// ── One body for every contribution, let go week by week ──
const list = []
days.forEach((d, i) => { const [x, y] = cellOf(i), col = Math.floor((i + days[0].weekday) / 7); for (let j = 0; j < d.count; j++) list.push({ day: i, left: d.count - j, x, y, at: T.drop + col / 53 * T.wave + rnd() * 0.12 + Math.min(j, 20) * 0.035 + Math.max(0, j - 20) * 0.004 }) })
const BIG = 13.5, STEPS = 60, U = 0.1 // physics in tens of pixels
await RAPIER.init()
const world = new RAPIER.World({ x: 0, y: -105, z: 0 }); world.timestep = 1 / STEPS
const wall = (x, y, z, w, h, d, bounce = 0.25) => world.createCollider(RAPIER.ColliderDesc.cuboid(w * U / 2, h * U / 2, d * U / 2).setTranslation(x * U, y * U, z * U).setRestitution(bounce).setFriction(0.7))
wall(W / 2, -50, 0, W * 2, 100, 600); wall(W / 2, H / 2, -50, W * 2, H * 3, 100, 0); wall(W / 2, H / 2, 64 + 50, W * 2, H * 3, 100, 0); wall(-50, H / 2, 0, 100, H * 3, 600); wall(W + 50, H / 2, 0, 100, H * 3, 600)
const track = list.map(() => [])   // pose of each body at every step from its release to T.rise + 1
const until = Math.ceil((T.rise + 1.6) * STEPS)
for (let s = 0; s <= until; s++) {
  const t = s / STEPS
  list.forEach((b, i) => {
    if (!b.body && t >= b.at) {
      b.step = s
      b.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(b.x * U, b.y * U, (BIG / 2 + 1) * U).setLinvel((rnd() - .5) * 5, 2 + rnd() * 4, 7 + rnd() * 13).setAngvel({ x: -rnd() * 9, y: (rnd() - .5) * 7, z: (rnd() - .5) * 7 }))
      world.createCollider(RAPIER.ColliderDesc.cuboid(BIG * U / 2, BIG * U / 2, BIG * U / 2).setRestitution(0.28).setFriction(0.6), b.body)
    }
    if (b.body) { const p = b.body.translation(), r = b.body.rotation(); track[i].push([p.x / U, p.y / U, p.z / U, r.x, r.y, r.z, r.w]) }
  })
  world.step()
}
const poseAt = (i, t, p, r) => { const a = track[i], f = Math.min(a.length - 1, Math.max(0, t * STEPS - list[i].step)), k = a[Math.round(f)]; p.set(k[0], k[1], k[2]); r.set(k[3], k[4], k[5], k[6]) }

// ── My head, as a shell of small cubes: every contribution breaks into eight ──
const SMALL = list.length * 8, img = new Image(); img.src = '/scene/portrait.webp'; await img.decode()
const PW = 400, PH = 492, ic = document.createElement('canvas'); ic.width = 2000; ic.height = PH
const ictx = ic.getContext('2d', { willReadFrequently: true }); ictx.drawImage(img, 0, 0); const px = ictx.getImageData(0, 0, 2000, PH).data
const peek = (panel, x, y, ch = 0) => px[((Math.min(PH - 1, Math.max(0, y | 0)) * 2000) + panel * PW + Math.min(PW - 1, Math.max(0, x | 0))) * 4 + ch]
const CUT = 372, ZOOM = (H - 46) / CUT, DEEP = 300 // the picture is cut at the chest, which stands on the foot of the page
const inside = (x, y) => x >= 0 && x < PW && y >= 0 && y < CUT && peek(2, x, y, 2) + peek(2, x, y, 0) > 150
const front = (x, y) => (peek(1, x, y) / 255 - 0.5) * DEEP * 2
function shell(s) {
  const out = [], nx = Math.floor(PW / s), ny = Math.floor(CUT / s), z = [], ok = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && z[j * nx + i] !== null
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (i + .5) * s, y = (j + .5) * s; z.push(inside(x, y) ? front(x, y) : null) }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!ok(i, j)) continue
    const here = z[j * nx + i]; let low = here, edge = false
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ok(i + a, j + b) ? low = Math.min(low, z[(j + b) * nx + i + a]) : edge = edge || j + b < ny
    if (edge) low = Math.min(low, here - s * 4)
    for (let d = here; d >= low - 0.01 && here - d < 90; d -= s) out.push([(i + .5) * s, (j + .5) * s, d])
  }
  return out
}
let lo = 2, hi = 9; for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; shell(mid).length > SMALL ? lo = mid : hi = mid }
const size = hi, head = shell(size), HX = W / 2, HZ = 150
while (head.length < SMALL) { const a = head[Math.floor(rnd() * head.length)]; head.push([a[0], a[1], a[2] - size]) } // spare ones stand behind
// hand out places so that cubes from the left of the pile mostly build the left of the head
const order = list.map((b, i) => [i, track[i][track[i].length - 1][0]]).sort((a, b) => a[1] - b[1]).flatMap(([i]) => [0, 1, 2, 3, 4, 5, 6, 7].map(k => i * 8 + k))
head.sort((a, b) => a[0] + a[1] * .12 - b[0] - b[1] * .12)
const spot = new Array(SMALL)
order.forEach((id, n) => {
  const [x, y, z] = head[n], rgb = [0, 1, 2].map(c => peek(0, x, y, c)), bright = (rgb[0] * .3 + rgb[1] * .59 + rgb[2] * .11) / 255
  const tone = Math.min(1, Math.max(0, (bright - .1) / .66)) * 3, level = Math.min(2, Math.floor(tone)), [a, b] = theme === 'dark' ? [1 + level, 2 + level] : [4 - level, 3 - level]
  spot[id] = { x: (x - 0.504 * PW) * ZOOM, y: (CUT - y) * ZOOM, z: z * ZOOM * 0.46, row: y / CUT, green: GREEN[a].clone().lerp(GREEN[b], tone - level), go: rnd(), back: rnd(), spin: (rnd() - .5) * 9 }
})

// ── My name, three cubes deep, in the space under the graph ──
const NAME = { width: 735, gap: 30, y: 214, z: 70, layers: 3 }, nameScale = NAME.width / Math.max(...name.lines.map(l => l.width)), capital = name.cap * nameScale
const letters = document.createElement('canvas'); letters.width = NAME.width; letters.height = Math.ceil(capital * name.lines.length + NAME.gap * (name.lines.length - 1) + capital * (name.ascent / name.cap - 1))
const lctx = letters.getContext('2d', { willReadFrequently: true })
name.lines.forEach((l, i) => {
  lctx.setTransform(nameScale, 0, 0, nameScale, (NAME.width - l.width * nameScale) / 2, capital * name.ascent / name.cap + i * (capital + NAME.gap))
  for (const d of l.letters) lctx.fill(new Path2D(d))
})
const inked = lctx.getImageData(0, 0, letters.width, letters.height).data
function written(s) {
  const out = []
  for (let y = s / 2; y < letters.height; y += s) for (let x = s / 2; x < letters.width; x += s) if (inked[((y | 0) * letters.width + (x | 0)) * 4 + 3] > 127) for (let d = 0; d < NAME.layers; d++) out.push([x - letters.width / 2, letters.height / 2 - y, (1 - d) * s])
  return out
}
lo = 2; hi = 12; for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; written(mid).length > SMALL ? lo = mid : hi = mid }
const nameSize = hi, sign = written(nameSize)
while (sign.length < SMALL) { const a = sign[Math.floor(rnd() * sign.length)]; sign.push([a[0], a[1], 0]) } // spare ones hide inside
sign.sort((a, b) => a[0] + a[1] * .2 - b[0] - b[1] * .2)
spot.map((s, id) => id).sort((a, b) => spot[a].x + spot[a].y * .2 - spot[b].x - spot[b].y * .2).forEach((id, n) => {
  const [nx, ny, nz] = sign[n]
  Object.assign(spot[id], { nx, ny, nz, up: ny / letters.height + .5, ink: GREEN[theme === 'dark' ? 4 : 3].clone().lerp(GREEN[theme === 'dark' ? 3 : 4], rnd() * .55) })
})

const whole = cubes(list.length, 0.19, 3), bits = cubes(SMALL, 0.12, 1)
const M = new THREE.Matrix4(), P = new THREE.Vector3(), R = new THREE.Quaternion(), S = new THREE.Vector3(), A = new THREE.Vector3(), O = new THREE.Vector3(), E = new THREE.Euler(), ONE = new THREE.Quaternion(), K = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
const put = (set, i, p, r, s, color, lit) => { set.m.setMatrixAt(i, M.compose(p, r, S.setScalar(s))); set.m.setColorAt(i, color); set.lit.array[i] = lit }
const hide = (set, i) => { set.m.setMatrixAt(i, ZERO); set.lit.array[i] = 0 }
const levelOf = (b, left) => { const d = days[b.day]; return Math.max(1, Math.ceil(d.level * left / d.count)) }

const RISE = 1.5, MORPH = 1.2, BACK = 1.35, headTurn = new THREE.Quaternion(), signTurn = new THREE.Quaternion(), Q = new THREE.Quaternion(), onHead = new THREE.Vector3(), onSign = new THREE.Vector3()
window.drawAt = t => {
  const apart = t > T.rise && t < T.home
  // which cube lies on top in each day's square, and which are out
  list.forEach((b, i) => {
    const colour = GREEN[levelOf(b, b.left)]
    if (apart) { hide(whole, i); return }
    const first = i === 0 || list[i - 1].day !== b.day
    if (t >= T.home) { first ? put(whole, i, P.set(b.x, b.y, CELL / -2 + 0.3), ONE, CELL, colour, 0) : hide(whole, i); return }
    if (t < b.at) { (first || t >= list[i - 1].at) ? put(whole, i, P.set(b.x, b.y, CELL / -2 + 0.3), ONE, CELL, colour, 0) : hide(whole, i); return }
    const out = smooth(clamp((t - b.at) / 0.16)); poseAt(i, t, P, R)
    P.lerp(A.set(b.x, b.y, CELL / -2 + 0.3), 1 - out); R.slerp(ONE, 1 - out)
    put(whole, i, P, R, CELL + (BIG - CELL) * out, colour, out)
  })
  bits.m.visible = apart
  if (apart) {
    const hold = clamp((t - T.built) / (T.leave - T.built)), turn = Math.sin(hold * Math.PI * 2) * 0.56 * smooth(clamp(Math.min(hold, 1 - hold) * 6)), breath = Math.sin(hold * Math.PI) * 0.03
    const shown = clamp((t - T.written + .3) / (T.morph - T.written + .3)), sway = Math.sin(shown * Math.PI * 2) * 0.2
    const cs = Math.cos(turn), sn = Math.sin(turn), cw = Math.cos(sway), sw = Math.sin(sway)
    const headSize = size * ZOOM * 0.965, signSize = nameSize * 0.95
    headTurn.setFromEuler(E.set(breath, turn, 0)); signTurn.setFromEuler(E.set(0, sway, 0))
    for (let id = 0; id < SMALL; id++) {
      const i = id >> 3, k = id & 7, b = list[i], s = spot[id]
      O.set((k & 1) - .5, ((k >> 1) & 1) - .5, ((k >> 2) & 1) - .5)
      onHead.set(HX + s.x * cs + s.z * sn, s.y, HZ + s.z * cs - s.x * sn)
      onSign.set(HX + s.nx * cw + s.nz * sw, NAME.y + s.ny, NAME.z + s.nz * cw - s.nx * sw)
      if (t < T.morph) {        // from the pile to the name
        const e = ease(clamp((t - T.rise - s.go * .35 - s.up * .45) / RISE)), lift = Math.sin(e * Math.PI), swirl = (1 - e) * 2.1 * lift
        poseAt(i, Math.min(t, T.rise + .02), A, R); A.add(O.multiplyScalar(BIG / 2).applyQuaternion(R))
        P.lerpVectors(A, onSign, e); const dx = P.x - HX, dz = P.z - HZ; P.x = HX + dx * Math.cos(swirl) + dz * Math.sin(swirl); P.y += lift * (60 + s.go * 170); P.z = Math.max(8, HZ + dz * Math.cos(swirl) - dx * Math.sin(swirl) + lift * 60)
        R.slerp(signTurn, e); if (lift > .01) R.multiply(Q.setFromEuler(E.set(lift * s.spin * .4, lift * s.spin * .3, 0)))
        put(bits, id, P, R, BIG / 2 + (signSize - BIG / 2) * e, K.copy(GREEN[levelOf(b, b.left)]).lerp(s.ink, smooth(e)), 1)
      } else if (t < T.leave) { // from the name to the head, shoulders first
        const e = ease(clamp((t - T.morph - s.go * .25 - (1 - s.row) * .35) / MORPH)), lift = Math.sin(e * Math.PI)
        P.lerpVectors(onSign, onHead, e); P.z = Math.max(8, P.z + lift * (30 + s.go * 70))
        R.copy(signTurn).slerp(headTurn, e); if (lift > .01) R.multiply(Q.setFromEuler(E.set(lift * s.spin * .4, lift * s.spin * .4, 0)))
        put(bits, id, P, R, signSize + (headSize - signSize) * e, K.copy(s.ink).lerp(s.green, smooth(e)), 1)
      } else {                  // from the head to the graph
        const e = ease(clamp((t - T.leave - s.back * .4 - s.row * .4) / BACK)), lift = Math.sin(e * Math.PI)
        A.set(b.x, b.y, 0).add(O.multiplyScalar(CELL / 2)); A.z = k & 4 ? CELL / -4 + .3 : -CELL
        P.lerpVectors(onHead, A, e); P.z += lift * (70 + s.go * 90); P.x += lift * s.spin * 8; P.y += lift * s.spin * 5
        R.copy(headTurn).slerp(ONE, e); if (lift > .01) R.multiply(Q.setFromEuler(E.set(lift * s.spin * .5, lift * s.spin * .4, 0)))
        put(bits, id, P, R, headSize + (CELL / 2 - headSize) * e, K.copy(s.green).lerp(GREEN[days[b.day].level], smooth(clamp(e * 1.4))), 1 - smooth(clamp(e * 6 - 5)))
      }
    }
  }
  for (const set of [whole, bits]) { set.m.instanceMatrix.needsUpdate = set.m.instanceColor.needsUpdate = set.lit.needsUpdate = true }
  renderer.render(scene, camera)
}
window.film = { seconds: T.end, width: W * SCALE, height: H * SCALE }
console.log('contributions', total, 'small cubes', SMALL, 'name cube', nameSize.toFixed(2) + 'px', 'cube', (size * ZOOM).toFixed(2) + 'px', 'shell', shell(size).length)
drawAt(+q.get('t') || 0); window.ready = true
