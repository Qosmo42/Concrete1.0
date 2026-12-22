import { describe, it, expect } from 'vitest'
import { useStore } from '../store'
import { DEFAULT_LOOK } from '../lib/look'

describe('material and look state', () => {
  it('edits, assigns textures and resets one material', () => {
    const st = useStore.getState()
    st.editMaterial('Skin', { color: '#ff0000' })
    st.editMaterial('Skin', { roughness: 0.3 })
    expect(useStore.getState().materialEdits.Skin).toEqual({ color: '#ff0000', roughness: 0.3 })
    st.assignTexture('Skin', 'map', 'a.png')
    expect(useStore.getState().textureAssign.Skin).toEqual({ map: 'a.png' })
    st.assignTexture('Skin', 'map', null)
    expect(useStore.getState().textureAssign.Skin).toEqual({})
    st.assignTexture('Skin', 'normalMap', 'n.png')
    st.resetMaterial('Skin')
    expect(useStore.getState().materialEdits.Skin).toBeUndefined()
    expect(useStore.getState().textureAssign.Skin).toBeUndefined()
  })

  it('keeps asset names unique', () => {
    useStore.getState().setSource(null)
    const st = useStore.getState()
    expect(st.addAsset('a.png', 'blob:1')).toBe('a.png')
    expect(st.addAsset('a.png', 'blob:2')).toBe('a-2.png')
    expect(st.addAsset('a.png', 'blob:3')).toBe('a-3.png')
    expect(useStore.getState().assets.map((a) => a.name)).toEqual(['a.png', 'a-2.png', 'a-3.png'])
  })

  it('clears materials and images when the model changes', () => {
    const st = useStore.getState()
    st.editMaterial('M', { opacity: 0.5 })
    st.setSource({ url: 'x.glb', name: 'x.glb', bytes: 1, revoke: false, assets: [{ name: 'b.png', url: 'blob:b' }] })
    const s = useStore.getState()
    expect(s.materialEdits).toEqual({})
    expect(s.assets).toEqual([{ name: 'b.png', url: 'blob:b' }])
    st.setSource(null)
    expect(useStore.getState().assets).toEqual([])
  })

  it('applies a look to the scene settings', () => {
    useStore.getState().applyLook({
      ...DEFAULT_LOOK,
      scene: { ...DEFAULT_LOOK.scene, env: 'forest', exposure: 1.7 },
      bloom: { on: true, strength: 1.1, radius: 0.2, threshold: 0.6 },
      materials: { Skin: { color: '#123456' } },
    })
    const s = useStore.getState()
    expect(s.env).toBe('forest')
    expect(s.exposure).toBe(1.7)
    expect(s.bloom).toBe(true)
    expect(s.bloomStrength).toBe(1.1)
    expect(s.materialEdits.Skin).toEqual({ color: '#123456' })
  })

  it('counts zoom and fullscreen signals', () => {
    const before = useStore.getState().zoomNonce
    useStore.getState().zoom('out')
    expect(useStore.getState().zoomNonce).toBe(before + 1)
    expect(useStore.getState().zoomDir).toBe('out')
    useStore.getState().set({ fullscreen: 'css' })
    expect(useStore.getState().fullscreen).toBe('css')
    useStore.getState().set({ fullscreen: 'off' })
  })
})
