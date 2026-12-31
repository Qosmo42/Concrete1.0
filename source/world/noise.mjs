import * as T from 'three'
import { mix, sat, smooth } from '../math.mjs'

export function random(seed = 1) {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let x = state
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

export function stoneNoise(n = 512) {
  const rand = random(88),
    height = new Float32Array(n * n),
    body = new Float32Array(n * n)
  const pixels = new Uint8Array(n * n * 4)
  for (let k = 2; k <= n; k *= 2) {
    const table = Float32Array.from({ length: k * k }, rand)
    const m = k - 1,
      amp = 0.61 / Math.pow(k, 0.516)
    const pick = (x, y) => table[(y & m) * k + (x & m)]
    for (let y = 0; y < n; y++) {
      const a = (y * k) / n,
        j = a | 0,
        v = smooth(0, 1, a - j)
      for (let x = 0; x < n; x++) {
        const b = (x * k) / n,
          i = b | 0,
          u = smooth(0, 1, b - i)
        const h =
          mix(mix(pick(i, j), pick(i + 1, j), u), mix(pick(i, j + 1), pick(i + 1, j + 1), u), v) - 0.5
        height[y * n + x] += h * amp
        if (k >= 16) body[y * n + x] += h * (k < 64 ? 0.34 : 0.2)
      }
    }
  }
  const k = 12,
    pairs = Float32Array.from({ length: k * k * 2 }, rand)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const j = y * n + x,
        warp = body[j] * 0.092
      const u = (x * k) / n + height[j] * 0.42 + warp,
        w = (y * k) / n + 0.35 * height[(x * n + y) % height.length] - warp * 0.7
      let a = 100,
        b = 100
      const i = Math.floor(u),
        r = Math.floor(w)
      for (let v = r - 1; v <= r + 1; v++)
        for (let h = i - 1; h <= i + 1; h++) {
          const index = (((v + k) % k) * k + ((h + k) % k)) * 2
          const dx = h + 0.11 + 0.78 * pairs[index] - u,
            dy = v + 0.11 + 0.78 * pairs[index + 1] - w
          const d = dx * dx + dy * dy
          if (d < a) {
            b = a
            a = d
          } else if (d < b) b = d
        }
      pixels[j * 4] = sat(0.49 + 1.53 * height[j]) * 255
      pixels[j * 4 + 1] = sat(0.5 + body[j] * 1.49) * 255
      pixels[j * 4 + 2] = sat((Math.sqrt(b) - Math.sqrt(a)) * 1.27) * 255
      pixels[j * 4 + 3] = rand() * 255
    }
  const tex = new T.DataTexture(pixels, n, n, T.RGBAFormat)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

export const noiseGLSL = `
uniform sampler2D uGrain;
vec4 grit(vec2 p){return texture2D(uGrain,p);}
float cellHash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float fb(vec2 p){return grit(p).r;}
float fgrain(vec2 p){return grit(p).g;}
`
