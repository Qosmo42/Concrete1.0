import * as T from 'three'
import * as MikkTSpace from 'three/addons/libs/mikktspace.module.js'
import { readFileSync } from 'node:fs'
import { channels } from '../source/rig/tracks.mjs'
import { palette } from '../source/rig/textures.mjs'
import { catalog } from '../source/motions/index.mjs'

const types = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const component = new Map([
  [Float32Array, 5126],
  [Uint16Array, 5123],
  [Uint32Array, 5125],
  [Uint8Array, 5121],
])
const push = (a, item) => a.push(item) - 1
const pad = (n) => (4 - (n % 4)) % 4

function binary(doc) {
  const list = []
  let cursor = 0
  function view(bytes, target) {
    const start = cursor
    const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    list.push(data, Buffer.alloc(pad(data.length)))
    cursor += data.length + pad(data.length)
    return push(doc.bufferViews, { buffer: 0, byteOffset: start, byteLength: data.length, target })
  }
  function accessor(data, type, { bounds = false, target, normalized } = {}) {
    const lanes = types[type]
    if (!lanes || data.length % lanes || !data.length) throw RangeError(type)
    const meta = {
      bufferView: view(data, target),
      componentType: component.get(data.constructor),
      count: data.length / lanes,
      type,
      normalized,
    }
    if (bounds) {
      const min = Array(lanes).fill(Infinity),
        max = Array(lanes).fill(-Infinity)
      for (let i = 0; i < data.length; i++) {
        const j = i % lanes
        min[j] = Math.min(min[j], data[i])
        max[j] = Math.max(max[j], data[i])
      }
      Object.assign(meta, { min, max })
    }
    return push(doc.accessors, meta)
  }
  function finish() {
    doc.buffers = [{ byteLength: cursor }]
    const json = Buffer.from(JSON.stringify(doc))
    const header = Buffer.alloc(20),
      chunk = Buffer.alloc(8)
    const length = json.length + pad(json.length)
    header.write('glTF')
    header.writeUInt32LE(2, 4)
    header.writeUInt32LE(28 + length + cursor, 8)
    header.writeUInt32LE(length, 12)
    header.write('JSON', 16)
    chunk.writeUInt32LE(cursor)
    chunk.write('BIN', 4)
    return Buffer.concat([header, json, Buffer.alloc(pad(json.length), 32), chunk, ...list])
  }
  return { view, accessor, finish }
}

function wardrobe(doc, bin, rig) {
  const keys = new Map(Object.entries(rig.mats).map(([name, mat]) => [mat, name]))
  const mats = new Map(),
    images = new Map()
  function image(name) {
    if (images.has(name)) return images.get(name)
    const data = readFileSync(new URL('../source/textures/' + name + '.jpg', import.meta.url))
    const source = push((doc.images ??= []), { name, mimeType: 'image/jpeg', bufferView: bin.view(data) })
    doc.samplers ??= [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }]
    const index = push((doc.textures ??= []), { source, sampler: 0 })
    images.set(name, index)
    return index
  }
  return (mat) => {
    if (mats.has(mat)) return mats.get(mat)
    const id = keys.get(mat)
    const map = palette(rig.skin)[id]
    const pbr = {
      baseColorFactor: [...mat.color.toArray(), 1],
      metallicFactor: mat.metalness,
      roughnessFactor: mat.roughness,
    }
    const meta = { name: mat.name, pbrMetallicRoughness: pbr, doubleSided: mat.side === T.DoubleSide }
    if (map) {
      const [base, , tint, metal, rough, depth] = map
      pbr.baseColorFactor = [...new T.Color(tint).toArray(), 1]
      pbr.baseColorTexture = { index: image(base) }
      pbr.metallicFactor = metal
      pbr.roughnessFactor = rough
      meta.normalTexture = { index: image(base + '-normal'), scale: depth }
    }
    const emissive = mat.emissive.clone().multiplyScalar(mat.emissiveIntensity)
    if (rig.skin === 'warden' && (id === 'silk' || id === 'weave'))
      emissive.set(0x8f0901).multiplyScalar(0.38)
    const power = Math.max(1, ...emissive.toArray())
    meta.emissiveFactor = emissive.multiplyScalar(1 / power).toArray()
    if (power > 1) {
      doc.extensionsUsed ??= ['KHR_materials_emissive_strength']
      meta.extensions = { KHR_materials_emissive_strength: { emissiveStrength: power } }
    }
    const info = { index: push(doc.materials, meta), textured: !!map }
    mats.set(mat, info)
    return info
  }
}

function tangentFrame(pos, norm, uv, index) {
  const expand = (a, n) => {
    const b = new Float32Array(index.length * n)
    for (let i = 0; i < index.length; i++) for (let j = 0; j < n; j++) b[n * i + j] = a[n * index[i] + j]
    return b
  }
  const dst = new Float32Array((pos.length / 3) * 4)
  const f = MikkTSpace.generateTangents(expand(pos, 3), expand(norm, 3), expand(uv, 2))
  const n = new T.Vector3(),
    t = new T.Vector3()
  for (let i = 0; i < index.length; i++) {
    const j = index[i]
    n.fromArray(norm, j * 3)
    t.fromArray(f, 4 * i)
    t.addScaledVector(n, -n.dot(t))
    if (!(t.lengthSq() > 1e-12))
      t.set(Math.abs(n.x) < 0.95 ? 1 : 0, Math.abs(n.x) < 0.95 ? 0 : 1, 0).cross(n)
    t.normalize().toArray(dst, j * 4)
    dst[j * 4 + 3] = f[4 * i + 3] > 0 ? -1 : 1
  }
  return dst
}

function primitive(bin, geometry, group, material) {
  const idx = geometry.index.array.subarray(group.start, group.start + group.count)
  const order = [],
    lookup = new Map(),
    elements = []
  const v = geometry.attributes.position
  const p = new T.Vector3(),
    q = p.clone(),
    r = p.clone()
  for (let i = 0; i < idx.length; i += 3) {
    p.fromBufferAttribute(v, idx[i])
    q.fromBufferAttribute(v, idx[i + 1]).sub(p)
    r.fromBufferAttribute(v, idx[i + 2]).sub(p)
    if (q.cross(r).lengthSq() < 1e-24) continue
    for (const j of [idx[i], idx[i + 1], idx[i + 2]]) {
      if (!lookup.has(j)) lookup.set(j, push(order, j))
      elements.push(lookup.get(j))
    }
  }
  const slots = order.length
  const sequence = slots < 65535 ? new Uint16Array(elements) : new Uint32Array(elements)
  const indices = bin.accessor(sequence, 'SCALAR', { target: 34963 })
  const gather = (name, transform = (x) => x, Type = Float32Array) => {
    const { array, itemSize } = geometry.attributes[name]
    const dst = new Type(slots * itemSize)
    for (let i = 0; i < slots; i++)
      for (let k = 0; k < itemSize; k++) {
        const off = itemSize * order[i] + k
        dst[itemSize * i + k] = transform(array[off], k, off)
      }
    return dst
  }
  const field = (data, type, opts = {}) => bin.accessor(data, type, { target: 34962, ...opts })
  const pos = gather('position'),
    norm = gather('normal'),
    weights = gather('skinWeight')
  const attrs = {
    POSITION: field(pos, 'VEC3', { bounds: true }),
    NORMAL: field(norm, 'VEC3'),
    COLOR_0: field(
      gather('color', (x) => Math.min(1, Math.max(0, x))),
      'VEC3',
    ),
    JOINTS_0: field(
      gather(
        'skinIndex',
        (x, k, i) => (geometry.attributes.skinWeight.array[i] === 0 ? 0 : x),
        Uint8Array,
      ),
      'VEC4',
    ),
    WEIGHTS_0: field(weights, 'VEC4'),
  }
  if (material.textured) {
    const uv = gather('uv', (x, k) => (k ? 1 - x : x))
    attrs.TEXCOORD_0 = field(uv, 'VEC2')
    attrs.TANGENT = field(tangentFrame(pos, norm, uv, sequence), 'VEC4')
  }
  return { attributes: attrs, indices, material: material.index }
}

export function encodeGLB(rig) {
  const move = rig.move
  const meta = catalog.find((c) => c.id === move.id)
  const doc = {
    asset: { version: '2.0', generator: 'Nightglass Kestrel', copyright: '2026 Kevin Ngo' },
    scene: 0,
    scenes: [{ name: 'Kestrel', nodes: [0] }],
    nodes: [],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    extras: { ...meta, skin: rig.skin, rate: rig.rate, frameRate: 60 },
  }
  const bin = binary(doc)
  const indexes = new Map()
  for (const [name, parent] of rig.order) {
    const b = rig.bind[name]
    const j = push(doc.nodes, { name, translation: b.p.toArray(), rotation: b.q.toArray() })
    indexes.set(name, j)
    if (parent) (doc.nodes[indexes.get(parent)].children ??= []).push(j)
  }
  const inv = Float32Array.from(rig.skeleton.boneInverses.flatMap((m) => m.toArray()))
  doc.skins = [
    {
      name: 'Kestrel',
      skeleton: 0,
      joints: [...indexes.values()],
      inverseBindMatrices: bin.accessor(inv, 'MAT4'),
    },
  ]
  const getMaterial = wardrobe(doc, bin, rig)
  for (const skinned of [rig.body, rig.weapon]) {
    const { geometry, material, name } = skinned
    const primitives = geometry.groups.map((g) =>
      primitive(bin, geometry, g, getMaterial(material[g.materialIndex])),
    )
    const mesh = push(doc.meshes, { name, primitives })
    doc.scenes[0].nodes.push(push(doc.nodes, { name, mesh, skin: 0 }))
  }
  const { time, tracks } = channels(rig)
  const input = bin.accessor(time, 'SCALAR', { bounds: true })
  const action = { name: move.name, channels: [], samplers: [], extras: meta }
  for (const { node, path, values } of tracks) {
    const output = bin.accessor(values, path === 'rotation' ? 'VEC4' : 'VEC3')
    const sampler = push(action.samplers, { input, output, interpolation: 'LINEAR' })
    action.channels.push({ sampler, target: { node, path } })
  }
  doc.animations = [action]
  return bin.finish()
}
