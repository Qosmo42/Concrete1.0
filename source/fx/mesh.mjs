import * as T from 'three'
import { noiseGLSL } from '../world/noise.mjs'

export function meshFactory(root, uniforms) {
  return function batch(
    name,
    layout,
    vertex,
    fragment,
    { add = true, billboard = false, order = 0, opaque = false } = {},
  ) {
    const g = billboard ? new T.InstancedBufferGeometry() : new T.BufferGeometry()
    const indices = [],
      data = layout.map(() => [])
    let size = 0
    function point(...attrs) {
      for (let j = 0; j < attrs.length; j++) {
        const v = attrs[j]
        if (typeof v === 'number') data[j].push(v)
        else if (v.isVector3) data[j].push(v.x, v.y, v.z)
        else data[j].push(...v)
      }
      return size++
    }
    function join(i) {
      indices.push(i - 2, i - 1, i, i, i - 1, i + 1)
    }
    function flush() {
      if (!size) return
      if (billboard) {
        const base = new T.PlaneGeometry(2, 2)
        g.setAttribute('position', base.getAttribute('position'))
        g.setIndex(base.getIndex())
        g.instanceCount = size
        base.dispose()
      } else g.setIndex(indices)
      layout.forEach(([attr, n], i) => {
        const C = billboard ? T.InstancedBufferAttribute : T.BufferAttribute
        if (data[i].length !== size * n) throw new RangeError('Invalid ' + attr + ' in ' + name)
        g.setAttribute(attr, new C(new Float32Array(data[i]), n))
        data[i] = null
      })
      const attr = layout
        .map(([k, n]) =>
          k === 'position' ? '' : 'attribute ' + (n > 1 ? 'vec' + n : 'float') + ' ' + k + ';',
        )
        .join('\n')
      const shared = 'uniform float frame;\n'
      const material = new T.ShaderMaterial({
        uniforms,
        vertexShader: attr + '\n' + shared + vertex,
        fragmentShader:
          noiseGLSL + shared + fragment.trim().slice(0, -1) + '\n#include <colorspace_fragment>\n}',
        transparent: !opaque,
        blending: add ? T.AdditiveBlending : T.NormalBlending,
        depthWrite: opaque,
        side: T.DoubleSide,
        toneMapped: false,
        forceSinglePass: true,
      })
      const obj = new T.Mesh(g, material)
      obj.name = name
      obj.frustumCulled = false
      obj.renderOrder = order
      root.add(obj)
    }
    return { point, join, flush, indices }
  }
}
