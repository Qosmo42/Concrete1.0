import { motion } from '../motions/index.mjs'
import { random } from '../world/noise.mjs'
import { passes, metal } from './score.mjs'

const tau = Math.PI * 2
const { sin, cos, sqrt, exp, min, max } = Math
const sat = (x) => max(0, min(1, x))
const slope = (t, start, stop) => sat((t - start) / (stop - start))

function studio(rate, length, seed) {
  const rng = random(seed)
  const channels = [new Float32Array(length), new Float32Array(length)]
  const noise = () => 2 * rng() - 1
  const shift = (t) => Math.round(t * rate)
  function play(start, duration, pan, sample) {
    const index = shift(start)
    const count = shift(duration)
    const [a, b] = Array.isArray(pan) ? pan : [pan, pan]
    const l = sqrt(1 - a),
      r = sqrt(1 + a),
      dl = (sqrt(1 - b) - l) / count,
      dr = (sqrt(1 + b) - r) / count
    for (let i = 0; i < count && i + index < length; i++) {
      const v = sample(i / rate, i / count)
      if (i + index >= 0) {
        channels[0][i + index] += v * (l + dl * i)
        channels[1][i + index] += v * (r + dr * i)
      }
    }
  }
  function band(lo, hi) {
    let a = 0,
      b = 0,
      c = 0
    const low = 1 - exp((-tau * lo) / rate),
      high = 1 - exp((-tau * hi) / rate)
    const gain = sqrt(rate / hi)
    return (x) => {
      a += high * (x - a)
      b += high * (a - b)
      c += low * (b - c)
      return (b - c) * gain
    }
  }
  function hiss(t, amp, lo, hi, decay, p, attack = 0.0018) {
    const filter = band(lo, min(rate * 0.45, hi))
    play(
      t,
      decay * 6,
      p,
      (x, y) => amp * (1 - exp(-x / attack)) * exp(-x / decay) * filter(noise()) * slope(y, 1, 0.89),
    )
  }
  function note(t, amp, hz, decay, p, ratio = 1, fall = 0.027, attack = 0.0016) {
    if (hz > rate * 0.448) return
    const winding = (ratio - 1) * fall
    play(t, decay * 6, p, (x, y) => {
      const phase = hz * (x + winding * (1 - exp(-x / fall)))
      return amp * (1 - exp(-x / attack)) * exp(-x / decay) * sin(tau * phase) * slope(y, 1, 0.87)
    })
  }
  function knock(t, g, hz, p, decay = 0.081) {
    note(t, 0.63 * g, hz, decay, p, 3.6, 0.012)
    note(t, 0.21 * g, hz * 1.945, decay * 0.568, p, 1.8, 0.012)
    hiss(t, g * 0.491, 74, 954, 0.025, p)
    hiss(t, g * 0.157, 1177, 6035, 0.011, p, 0.0006)
  }
  function air(t, w, g, hz, pan) {
    const body = band(0.167 * hz, 1.7 * hz),
      haze = band(hz * 1.35, hz * 5.8)
    let phase = 0
    play(t - 2.7 * w, 5.4 * w, [-pan, pan], (_, v) => {
      const z = 5.4 * (v - 0.5)
      const env = exp(-(z * z) * (z > 0 ? 1.6 : 0.93))
      phase += (max(87, hz * 0.442) * (1 + 0.26 * env - 0.127 * z)) / rate
      return g * env * (body(noise()) * 0.236 + 0.149 * haze(noise()) * env + 0.067 * sin(tau * phase))
    })
  }
  function ring(t, hz, g, life, p = 0.137) {
    const ratios = [1, 1.477, 2.373, 2.905, 3.854, 5.232, 6.716]
    ratios.forEach((ratio, j) => {
      const q = hz * ratio * (0.994 + rng() * 0.012)
      note(
        t + 0.0009 * j,
        (g * 0.087) / (1 + 0.34 * j),
        q,
        (life * 0.817) / (1 + 0.175 * j),
        p + 0.09 * noise(),
        1.016,
        0.035,
      )
      if (j < 3) note(t + 0.002, g * 0.042, q * 0.993, life * 0.716, p - 0.09, 1.019)
    })
    hiss(t, g * 0.534, 1347, 11215, 0.034, p, 0.0011)
    hiss(t, g * 0.31, 448, 1822, 0.049, p, 0.004)
  }
  function finish(room) {
    for (const [j, bus] of channels.entries()) {
      let a = 0,
        b = 0,
        c = 0
      const taps = [0.013 + 0.006 * j, 0.023 - 0.003 * j, 0.057 + 0.007 * j, 0.092 - 0.013 * j].map(shift)
      const feedback = room ? 0.182 : 0.093
      const coefficient = 1 - exp((-25 * tau) / rate)
      for (let i = 0; i < length; i++) {
        const v = bus[i]
        a += coefficient * (v - a)
        const wet =
          (bus[i - taps[0]] || 0) -
          (bus[i - taps[1]] || 0) +
          0.733 * (bus[i - taps[2]] || 0) +
          0.521 * (bus[i - taps[3]] || 0)
        b += 0.63 * (wet - b)
        c += 0.062 * (b - c)
        bus[i] = v - a + feedback * (b - 0.326 * c)
      }
    }
    let squares = 0
    for (const bus of channels) for (const v of bus) squares += v * v
    const g = 0.092 / max(0.03, sqrt(squares / (length * 2)))
    for (const bus of channels) {
      for (let j = 0; j < bus.length; j++) {
        const u = min(1, j / (rate * 0.005), (length - 1 - j) / (rate * 0.093))
        bus[j] = 0.779 * Math.tanh(g * bus[j] * 1.41) * u
      }
    }
  }
  return { play, band, hiss, note, air, ring, knock, finish, channels, noise, rng }
}

function movement(track, m, dress) {
  const { air, ring, knock, hiss, rng, noise } = track
  for (const [i, [f, w]] of m.steps.entries()) {
    const t = f / 60,
      p = 0.12 * sin(i * 1.29) + 0.073 * sin(f / 42)
    const g = 0.041 + 0.183 * w ** 1.1
    knock(t, g * (dress ? 1.17 : 1), (0.922 + 0.15 * rng()) * (dress ? 86 : 111), p, 0.058)
    hiss(t + 0.002, g * 0.414, 490, 4909, 0.036, p, 0.003)
    for (let n = 0; n < 8; n++)
      hiss(t + 0.007 + rng() * 0.065, g * 0.175, 1117, 4491 + rng() * 3523, 0.009, p + 0.131 * noise())
    if (dress) ring(t + 0.008, 1087 + rng() * 591, 0.041 + w * 0.071, 0.05, p)
  }
  for (const [f, w, v, c, p] of passes[m.id]) air(f / 60, w, v, c, p)
}

function battle(z, m) {
  const { note, hiss, ring, knock, noise, rng, play, band } = z
  for (const { frame, kind } of m.hits) {
    const t = frame / 60
    if (m.id === 'bow') {
      const start = (frame === 50 ? 9 : 98) / 60
      const span = t - start - 0.08
      const creak = band(424, 3197)
      play(start, span, -0.111, (v, u) => {
        const envelope = sin(Math.PI * u) ** 0.65
        const flex = 0.16 + 0.84 * (0.5 + 0.5 * sin(tau * (v * 28 + u * u * 4))) ** 3
        return envelope * (creak(noise()) * 0.063 * flex + 0.028 * sin(tau * (184 + 81 * u) * v) * flex)
      })
      for (let i = 0; i < 15; i++)
        note(start + span * (0.27 + 0.611 * rng()), 0.019, 365 + 910 * rng(), 0.021, -0.138, 1.419, 0.017)
      const pitch = frame === 50 ? 151 : 135
      knock(t, 0.426, pitch, 0.13, 0.057)
      note(t, 0.145, pitch * 1.217, 0.068, 0.185, 2.113, 0.018)
      note(t, 0.084, pitch * 2.861, 0.061, 0.074, 1.79, 0.023)
      note(t + 0.003, 0.046, pitch * 6.195, 0.044, 0.134, 1.715, 0.011)
      hiss(t, 0.379, 2380, 9432, 0.037, 0.079, 0.0006)
      note(t + 0.019, 0.035, 1730, 0.05, [0.09, 0.741], 1.688, 0.048, 0.025)
    } else {
      const [hz, a, life] = metal[kind]
      ring(t, hz, a, life)
      if (m.id === 'daggers') ring(t + 0.009, hz * 1.073, a * 0.47, life * 0.741, -0.19)
      if (kind === 'slam' || kind === 'cleave') {
        knock(t, 0.827, kind === 'slam' ? 53 : 64, 0.134, 0.172)
        hiss(t, 0.61, 41, 456, 0.163, 0.07, 0.001)
        for (let j = 0; j < 28; j++) {
          const qt = t + 0.02 + 0.376 * rng() ** 2
          const pitch = 394 + 961 * rng()
          note(qt, 0.049, pitch, 0.036, noise() * 0.52, 1.087)
          hiss(qt, 0.096, 850, pitch * 4.1, 0.022, noise() * 0.397)
        }
      } else knock(t, a * 0.36, m.id === 'daggers' ? 148 : 113, 0.124, 0.052)
      if (kind === 'drag') {
        const cut = band(94, 1421)
        play(t, 34 / 60, [-0.38, 0.072], (x, u) => {
          const y = 0.64 + 0.21 * cos(29 * x) + 0.12 * sin(213 * x)
          return cut(noise()) * 0.274 * y * slope(u, 0.006, 0.172) * slope(u, 1, 0.842)
        })
        for (let i = 0; i < 21; i++) {
          const d = rng() * 0.49
          note(t + d, 0.0412, 178 + 399 * rng(), 0.043, d - 0.36, 1.439, 0.067)
          hiss(t + d, 0.097, 573, 2606, 0.022, d - 0.34)
        }
      }
    }
  }
  if (m.id === 'bow')
    for (const f of [m.reload, m.reset]) {
      knock(f / 60, 0.174, 279, -0.123, 0.022)
      note(f / 60, 0.046, 1469, 0.029, -0.092, 1.178)
      hiss(f / 60, 0.089, 3800, 9821, 0.012, -0.118)
    }
}

function spell(z, id) {
  const { note, hiss, air, ring, knock, rng, noise } = z
  const burst = (f, g, span, kind) => {
    const t = f / 60
    knock(t, 0.74 * g, 53, 0.1, 0.179)
    hiss(t, g * 0.449, 36, 683, span * 0.338, 0.158, 0.012)
    for (let i = 0; i < Math.round(137 * span); i++) {
      const u = rng() ** 1.79,
        p = 0.062 + 0.558 * noise()
      const dry = g * (1 - u) * (0.41 + 0.57 * rng())
      const a = t + span * u
      hiss(a, dry * 0.133, 1383, 9174, 0.012 + 0.016 * rng(), p)
      if (kind === 'ice') {
        note(a, dry * 0.094, 2461 + rng() * 3504, 0.024 + rng() * 0.111, p, 1.027)
        note(a, dry * 0.056, 481 + rng() * 1451, 0.022, p, 1.213)
      } else if (kind === 'thunder') {
        hiss(a, dry * 0.281, 103, 2130, 0.046, p)
        note(a, dry * 0.152, 57 + rng() * 153, 0.063, p, 1.832, 0.025)
      } else if (kind === 'fire') {
        hiss(a, dry * 0.123, 127, 707, 0.108, p)
        note(a, dry * 0.043, 591 + rng() * 2806, 0.021, p, 1.736)
      }
    }
  }
  if (id === 'greatsword') {
    for (const f of [49, 90, 110, 159]) {
      hiss(f / 60, 0.28, 112, 2601, 0.159, 0.127)
      hiss(f / 60, 0.109, 3401, 9714, 0.127, [0.098, 0.317])
    }
    burst(159, 0.981, 0.934, 'fire')
  }
  if (id === 'spear') {
    for (const f of [50, 65]) {
      ring(f / 60, 2611, 0.372, 0.102, 0.289)
      note(f / 60, 0.049, 2963, 0.101, 0.111, 1.721)
    }
    air(138 / 60, 0.241, 0.313, 1648, 0.307)
    burst(146, 0.823, 0.972, 'ice')
    for (let j = 0; j < 15; j++) hiss((145 + j * 1.085) / 60, 0.212, 1027, 10951, 0.045, 0.42 - 0.032 * j)
  }
  if (id === 'daggers') {
    for (const f of [43, 88, 126, 149]) {
      air((f - 0.86) / 60, 0.068, 0.313, 1728, 0.584)
      note(f / 60, 0.095, 553, 0.114, 0.19, 2.163, 0.139)
    }
    burst(150, 0.65, 0.34, 'shadow')
  }
  if (id === 'hammer') {
    for (let j = 0; j < 58; j++) {
      const u = rng(),
        t = (84 + 50 * u) / 60
      hiss(t, 0.147 * u, 2203, 11764, 0.014, noise() * 0.32)
      note(t, 0.035 * u, 583 + rng() * 506, 0.027, 0.225, 3.45, 0.021)
    }
    burst(138, 1.146, 1.191, 'thunder')
    hiss(138 / 60, 0.389, 2064, 10537, 0.163, 0.173, 0.0005)
  }
  if (id === 'bow') {
    for (const f of [50, 146]) {
      air((f - 1) / 60, 0.102, 0.457, 1680, 0.45)
      for (let i = 0; i < 3; i++) note(f / 60, 0.021 / (i + 1), [1422, 1875, 2727][i], 0.077, 0.35, 1.28)
    }
    burst(155, 0.573, 0.581, 'shadow')
    for (let j = 0; j < 13; j++) {
      const t = (164 + 1.59 * j) / 60,
        p = 0.263 + 0.2 * noise()
      air(t - 0.062, 0.063, 0.112, 1998, p)
      knock(t, 0.182, 113 + rng() * 126, p, 0.041)
      note(t, 0.015, 2231 + rng() * 2276, 0.043, p, 1.136)
      hiss(t, 0.122, 1207, 6128, 0.023, p)
    }
  }
}

export function renderSound(
  id,
  { skin = 'dummy', effects = skin === 'warden', sampleRate = 48000 } = {},
) {
  const move = motion(id)
  if (!['dummy', 'warden'].includes(skin)) throw new RangeError('Unknown skin ' + skin)
  if (!Number.isInteger(sampleRate) || sampleRate < 22050 || sampleRate > 96000)
    throw new RangeError('Select an integer sample rate from 22050 to 96000 Hz')
  const length = Math.round(move.duration * sampleRate)
  const z = studio(sampleRate, length, 19523 + id.charCodeAt(0) * 177)
  movement(z, move, skin === 'warden')
  battle(z, move)
  if (effects) spell(z, id)
  z.finish(skin === 'warden')
  return { channels: z.channels, length, sampleRate, duration: move.duration }
}
