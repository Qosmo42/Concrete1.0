import { describe, it, expect } from 'vitest'
import { autoAssign, classifyTexture } from '../lib/textureMatch'

describe('classifyTexture', () => {
  it('recognises common naming schemes', () => {
    expect(classifyTexture('Hero_BaseColor.png')?.slots).toEqual(['map'])
    expect(classifyTexture('hero-albedo.jpg')?.slots).toEqual(['map'])
    expect(classifyTexture('Body_Normal_GL.png')?.slots).toEqual(['normalMap'])
    expect(classifyTexture('body_ORM.png')?.slots).toEqual(['aoMap', 'roughnessMap', 'metalnessMap'])
    expect(classifyTexture('body_MetallicRoughness.png')?.slots).toEqual(['roughnessMap', 'metalnessMap'])
    expect(classifyTexture('Glow.png')?.slots).toEqual(['emissiveMap'])
    expect(classifyTexture('hero_ao.png')?.slots).toEqual(['aoMap'])
  })
  it('extracts the material stem and ignores unlabelled files', () => {
    expect(classifyTexture('Hero_BaseColor_4k.png')?.stem).toBe('hero')
    expect(classifyTexture('BaseColor.png')?.stem).toBe('')
    expect(classifyTexture('texture_0.png')).toBeNull()
  })
})

describe('autoAssign', () => {
  it('gives a single material all of its labelled textures', () => {
    const r = autoAssign([{ key: 'Skin', name: 'Skin', has: [] }], ['x_BaseColor.png', 'x_Normal.png', 'x_ORM.png'])
    expect(r.Skin).toEqual({
      map: 'x_BaseColor.png', normalMap: 'x_Normal.png',
      aoMap: 'x_ORM.png', roughnessMap: 'x_ORM.png', metalnessMap: 'x_ORM.png',
    })
  })
  it('never overrides a slot the model already has', () => {
    const r = autoAssign([{ key: 'M', name: 'M', has: ['map'] }], ['a_BaseColor.png', 'a_Normal.png'])
    expect(r.M).toEqual({ normalMap: 'a_Normal.png' })
  })
  it('matches several materials by name', () => {
    const mats = [{ key: 'Body', name: 'Body', has: [] }, { key: 'Face', name: 'Face', has: [] }]
    const r = autoAssign(mats, ['Body_BaseColor.png', 'Face_BaseColor.png', 'Face_Normal.png'])
    expect(r.Body).toEqual({ map: 'Body_BaseColor.png' })
    expect(r.Face).toEqual({ map: 'Face_BaseColor.png', normalMap: 'Face_Normal.png' })
  })
  it('does not guess for several materials without name matches', () => {
    const mats = [{ key: 'A', name: 'A', has: [] }, { key: 'B', name: 'B', has: [] }]
    expect(autoAssign(mats, ['zzz_BaseColor.png'])).toEqual({})
  })
  it('treats one unlabelled image as the base colour of a single material', () => {
    expect(autoAssign([{ key: 'M', name: 'M', has: [] }], ['texture_0.png'])).toEqual({ M: { map: 'texture_0.png' } })
    expect(autoAssign([{ key: 'M', name: 'M', has: [] }], [])).toEqual({})
  })
})
