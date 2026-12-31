import { smooth, mix, curve } from '../math.mjs'

const focus = {
  greatsword: [
    [0, 0, 0, 0],
    [58, 0.057, 0, 0],
    [92, 0.09, 0.08, 0.16],
    [126, 0.11, 0.35, 1.06],
    [143, 0.128, 0.36, 1.15],
    [152, 0.16, 0.321, 1.21],
    [157, 0.203, 0.211, 1.21],
    [171, 0.29, -0.145, 0.54],
    [195, 0.24, -0.163, 0.289],
    [220, 0.025, -0.028, 0.045],
    [240, 0, 0, 0],
  ],
  spear: [
    [0, 0, 0, 0],
    [30, 0.04, 0, 0],
    [54, 0.21, 0.012, 0],
    [80, 0.125, 0.245, 0.22],
    [95, 0.05, 0.206, 0.19],
    [125, 0.037, 0.015, 0],
    [151, 0.085, -0.1, 0.07],
    [173, 0.09, -0.091, 0.04],
    [222, 0, 0, 0],
  ],
  daggers: [
    [0, 0, 0, 0],
    [40, 0, -0.06, 0],
    [73, 0, 0.187, 0.04],
    [96, 0, 0.08, 0.054],
    [126, 0, 0.158, 0.04],
    [164, 0.066, -0.118, 0],
    [192, 0.066, -0.127, 0],
    [240, 0, 0, 0],
  ],
  hammer: [
    [0, 0, 0, 0],
    [46, -0.04, -0.04, 0],
    [76, -0.024, -0.023, 0.12],
    [110, 0.049, 0.296, 0.672],
    [123, 0.078, 0.301, 0.698],
    [129, 0.107, 0.25, 0.688],
    [143, 0.173, -0.037, 0.49],
    [165, 0.201, -0.12, 0.367],
    [196, 0.165, -0.112, 0.29],
    [222, 0, -0.02, 0],
    [240, 0, 0, 0],
  ],
  bow: [
    [0, 0, 0, 0],
    [82, 0.05, -0.015, 0],
    [94, 0.056, -0.089, 0],
    [130, -0.055, 0.218, 0.12],
    [146, -0.09, 0.209, 0.12],
    [175, -0.107, -0.14, 0],
    [196, -0.077, -0.159, 0],
    [240, 0, 0, 0],
  ],
}

export function framing(id, frame, mode = 'field', aspect = 16 / 9) {
  const [pan, lift, back] = curve(focus[id], frame)
  const side = mode === 'side'
  const width = { greatsword: 1.54, spear: 1.58, daggers: 1.14, hammer: 1.39, bow: 1.06 }[id]
  const scale = Math.max(1, (width + (side ? 0.15 : 0)) / Math.max(0.2, aspect))
  const room = side
    ? {
        greatsword: smooth(89, 126, frame) * smooth(179, 158, frame) * 0.99,
        spear: smooth(65, 80, frame) * smooth(137, 114, frame) * 0.61,
        hammer: 0.17 + smooth(72, 109, frame) * smooth(163, 133, frame) * 1.02,
        daggers: 0,
        bow: smooth(95, 120, frame) * smooth(168, 149, frame) * 0.59,
      }[id]
    : 0
  return {
    yaw: side ? 2 : 23,
    pitch: side ? 9 : 32,
    target: [0.124 + pan, 1.043 + lift + (side ? 0.011 + 0.047 * room : 0), 0],
    distance: ((side ? 7.82 : 8.53) + back + room) * scale,
    fov: 21,
  }
}

export function arenaFraming(id, f, aspect = 16 / 9) {
  const view = framing(id, f, 'field', aspect)
  const lead = {
    greatsword: smooth(121, 166, f) * smooth(228, 184, f),
    spear: smooth(117, 157, f) * smooth(230, 189, f),
    bow: smooth(103, 161, f) * smooth(226, 183, f),
    hammer: smooth(94, 140, f) * smooth(225, 170, f),
    daggers: smooth(112, 151, f) * smooth(207, 172, f),
  }[id]
  view.distance *= id === 'daggers' ? 1.031 : 1.093
  view.distance += lead * (id === 'daggers' ? 0.05 : 0.346)
  view.target[0] +=
    lead * { bow: 0.651, spear: 0.413, hammer: 0.413, daggers: 0.125, greatsword: 0.303 }[id]
  view.target[1] -= lead * (id === 'spear' ? 0.313 : 0.105)
  if (id === 'greatsword') {
    const apex = smooth(125, 155, f) * smooth(180, 157, f)
    view.target[1] += 0.15 * apex
    view.distance += 0.37 * apex
  }
  return view
}

export function comparisonView(id, f, aspect = 16 / 9) {
  const a = framing(id, f, 'field', 16 / 9)
  const [yaw, pitch, d, x, y] = {
    greatsword: [18, 27, 7.74, 0.052, 0.017],
    spear: [22, 28, 7.791, 0.167, 0.018],
    daggers: [18, 28, 7.45, 0, 0],
    hammer: [18, 28, 7.88, 0.019, 0.023],
    bow: [10, 27, 7.174, 0, 0.05],
  }[id]
  a.yaw = yaw
  a.pitch = pitch
  a.distance += d - 8.53
  a.target[0] += x
  a.target[1] += y
  const hold = (a, b, c, d) => smooth(a, b, f) * smooth(d, c, f)
  if (id === 'greatsword') {
    a.distance += 0.295 * hold(77, 102, 128, 148) + 0.344 * hold(112, 136, 160, 177)
    a.target[1] += 0.084 * hold(116, 132, 155, 162)
  }
  if (id === 'spear') {
    a.distance += 0.48 * hold(0, 29, 72, 112)
    a.target[0] += 0.043 * hold(36, 50, 59, 80)
  }
  if (id === 'daggers') a.target[1] += 0.101 * hold(46, 69, 128, 151)
  if (id === 'hammer') {
    a.target[1] +=
      0.103 * hold(87, 109, 131, 140) - 0.121 * hold(176, 197, 219, 240) - 0.064 * hold(19, 47, 76, 102)
    a.distance += 0.278 * hold(69, 110, 137, 153) + 0.246 * hold(182, 205, 212, 238)
  }
  if (id === 'bow') {
    a.target[1] += 0.07 * hold(103, 122, 144, 167)
    a.target[0] -= 0.116
  }
  const tall = 1 - smooth(0.91, 1.51, aspect)
  const zoom = {
    greatsword: 1.137 - 0.103 * hold(17, 39, 123, 147) - 0.078 * hold(135, 161, 202, 226),
    spear: 1.049 - 0.052 * hold(5, 29, 75, 108) - 0.033 * hold(110, 125, 149, 174),
    daggers: 1.228,
    hammer: 1.127 - 0.061 * hold(20, 41, 78, 96) - 0.06 * hold(121, 137, 166, 202),
    bow: 1.312,
  }[id]
  if (id === 'bow') a.target[0] -= 0.117 * tall
  if (id === 'greatsword') a.target[1] -= 0.066 * tall
  if (id === 'spear') a.target[1] -= 0.054 * tall
  const ratio = Math.max(1, 1.51 / Math.max(aspect, 0.2)) / mix(1, zoom, tall)
  a.fov = (2 * Math.atan(Math.tan((Math.PI * a.fov) / 360) * ratio) * 180) / Math.PI
  return a
}
