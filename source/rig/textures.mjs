import * as T from 'three'

export const ceramic = {
  shell: ['porcelain', 0.367, 0xfffcf4, 0.186, 0.438, 1.41],
  graphite: ['braid', 0.174, 0x969fa7, 0.299, 0.461, 0.37],
  rubber: ['braid', 0.097, 0x5d5853, 0.134, 0.72, 0.24],
  iron: ['steel', 0.159, 0x636571, 0.591, 0.421, 0.22],
  gold: ['gilt', 0.245, 0xffebc1, 0.605, 0.354, 0.33],
  blade: ['lacquer', 0.344, 0xfdf4ff, 0.682, 0.317, 0.58],
  silk: ['scarlet', 0.476, 0xffdfc9, 0.025, 0.655, 0.858],
}
export const surfaces = {
  shell: ['frost', 0.319, 0x725239, 0.434, 0.434, 0.38],
  iron: ['lacquer', 0.337, 0xaaa18c, 0.661, 0.393, 0.77],
  graphite: ['iron', 0.329, 0x8b9199, 0.544, 0.49, 0.391],
  blade: ['steel', 0.526, 0xe0ecff, 0.831, 0.229, 0.49],
  gold: ['gilt', 0.219, 0xffdb94, 0.713, 0.384, 0.524],
  edge: ['steel', 0.189, 0xffd48c, 0.825, 0.26, 0.213],
  rubber: ['hide', 0.237, 0x766155, 0.083, 0.777, 0.691],
  leather: ['hide', 0.243, 0xf5c8a6, 0.143, 0.631, 0.838],
  mail: ['scale', 0.142, 0xd5aa8d, 0.527, 0.471, 0.99],
  silk: ['silk', 0.378, 0xffc9b9, 0.041, 0.692, 0.424],
  weave: ['silk', 0.319, 0xcf9c7d, 0.105, 0.667, 0.618],
  plumes: ['canvas', 0.214, 0x413934, 0.091, 0.846, 0.667],
  breast: ['kestrel', 0.35, 0xffedd3, 0.642, 0.373, 1.214],
  bronze: ['brass', 0.323, 0xffe5c0, 0.739, 0.392, 1.02],
  canvas: ['canvas', 0.253, 0xe1d4bc, 0.052, 0.811, 0.557],
  mantle: ['mantle', 0.327, 0xf7f1da, 0.102, 0.62, 0.792],
  trim: ['pauldron', 0.325, 0xf7e9e1, 0.721, 0.357, 0.54],
}
export const palette = (skin) => (skin === 'warden' ? surfaces : ceramic)
export const mapNames = [
  ...new Set([...Object.values(ceramic), ...Object.values(surfaces)].map((entry) => entry[0])),
]
  .flatMap((t) => [t, t + '-normal'])
  .concat('stone')

export function textureSettings(texture, name) {
  texture.name = name
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.anisotropy = 4
  texture.colorSpace = name.endsWith('-normal') ? T.NoColorSpace : T.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

export async function loadTextures(resolve) {
  if (typeof resolve !== 'function')
    throw new TypeError('Pass a function that resolves a material name to an image URL')
  const loader = new T.TextureLoader()
  const entries = await Promise.all(
    mapNames.map(async (name) => [name, textureSettings(await loader.loadAsync(resolve(name)), name)]),
  )
  const maps = Object.fromEntries(entries)
  return {
    maps,
    dispose() {
      for (const [, tex] of entries) tex.dispose()
    },
  }
}

export function clad(rig, bank) {
  if (!bank) return rig
  for (const [id, [texture, , tint, metal, rough, depth]] of Object.entries(palette(rig.skin))) {
    const mat = rig.mats[id]
    if (!mat) continue
    mat.map = bank.maps[texture]
    mat.normalMap = bank.maps[texture + '-normal']
    mat.normalScale.setScalar(depth)
    mat.color.set(tint)
    mat.metalness = metal
    mat.roughness = rough
    mat.needsUpdate = true
  }
  return rig
}
