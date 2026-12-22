// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from 'vitest'
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import Panel from '../components/Panel'
import { useStore } from '../store'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })

async function mount() {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  await act(async () => { root.render(createElement(Panel)) })
  return { el, root }
}

async function waitForContent(el: HTMLElement, text: string, timeoutMs = 2000) {
  const start = Date.now()
  while (!el.textContent?.includes(text)) {
    if (Date.now() - start > timeoutMs) break
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
  }
}

describe('Panel (client render)', () => {
  it('shows the empty state', async () => {
    useStore.getState().setSource(null)
    const { el, root } = await mount()
    expect(el.textContent).toContain('Load a model to see its animations')
    await act(async () => root.unmount())
  })

  it('lists clips and pauses/plays via the button', async () => {
    useStore.getState().setSource({ url: 'x', name: 'x.glb', bytes: 10, revoke: false })
    useStore.getState().setClips(['Run', 'Idle'])
    const { el, root } = await mount()
    const options = [...el.querySelectorAll('option')].map((o) => o.textContent)
    expect(options).toEqual(['Run', 'Idle'])
    const btn = el.querySelector('button[aria-label="Pause"]') as HTMLButtonElement
    await act(async () => btn.click())
    expect(useStore.getState().playing).toBe(false)
    expect(el.querySelector('button[aria-label="Play"]')).toBeTruthy()
    await act(async () => root.unmount())
  })

  it('scene tab toggles update the store', async () => {
    const { el, root } = await mount()
    const sceneTab = [...el.querySelectorAll('button[role="tab"]')].find((b) => b.textContent === 'Scene') as HTMLButtonElement
    await act(async () => sceneTab.click())
    const grid = [...el.querySelectorAll('button.chip')].find((b) => b.textContent === 'Grid') as HTMLButtonElement
    const before = useStore.getState().grid
    await act(async () => grid.click())
    expect(useStore.getState().grid).toBe(!before)
    await act(async () => root.unmount())
  })

  it('effects tab toggles bloom and lists particle presets', async () => {
    const { el, root } = await mount()
    const tab = [...el.querySelectorAll('button[role="tab"]')].find((b) => b.textContent === 'Effects') as HTMLButtonElement
    await act(async () => tab.click())
    const bloom = [...el.querySelectorAll('button.chip')].find((b) => b.textContent === 'Bloom') as HTMLButtonElement
    const before = useStore.getState().bloom
    await act(async () => bloom.click())
    expect(useStore.getState().bloom).toBe(!before)
    const options = [...el.querySelectorAll('option')].map((o) => o.textContent)
    expect(options).toEqual(['Off', 'Sparkles', 'Aura', 'Embers', 'Snow'])
    await act(async () => root.unmount())
  })

  it('materials tab lists the model materials', async () => {
    useStore.getState().setSource({ url: 'x', name: 'x.glb', bytes: 10, revoke: false })
    useStore.getState().setMaterials([{
      key: 'Skin', name: 'Skin', color: '#336699', emissive: '#000000', emissiveIntensity: 1,
      roughness: 0.5, metalness: 0, opacity: 1, transparent: false, slots: [],
    }])
    const { el, root } = await mount()
    const tab = [...el.querySelectorAll('button[role="tab"]')].find((b) => b.textContent === 'Materials') as HTMLButtonElement
    await act(async () => tab.click())
    const select = el.querySelector('select[aria-label="Material"]') as HTMLSelectElement
    expect([...select.options].map((o) => o.textContent)).toEqual(['Skin'])
    expect(el.querySelector('input[aria-label="Roughness"]')).toBeTruthy()
    await act(async () => root.unmount())
  })

  it('scene tab switches render quality mode', async () => {
    const { el, root } = await mount()
    const tab = [...el.querySelectorAll('button[role="tab"]')].find((b) => b.textContent === 'Scene') as HTMLButtonElement
    await act(async () => tab.click())
    const select = el.querySelector('select[aria-label="Quality"]') as HTMLSelectElement
    expect(select).toBeTruthy()
    await act(async () => {
      select.value = 'smooth'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(useStore.getState().qualityMode).toBe('smooth')
    await act(async () => root.unmount())
  })

  it('outfits tab displays loaded outfits, toggles visibility, and toggles body parts', async () => {
    useStore.getState().setSource({ url: 'base', name: 'hero.glb', bytes: 1024, revoke: false })
    useStore.getState().setBaseRig(['Hips', 'Spine', 'Head'], [
      { id: 'head', label: 'Head', meshNames: ['Head_Mesh'], meshCount: 1 },
      { id: 'torso', label: 'Torso', meshNames: ['Torso_Mesh'], meshCount: 1 },
    ])
    useStore.getState().addOutfit({ id: 'o1', name: 'jacket.glb', url: 'blob:j', bytes: 2048 })
    useStore.getState().updateOutfit('o1', {
      status: 'ready',
      boneMatch: { boundMeshes: 1, totalSkinned: 1, matchedBones: 3, totalOutfitBones: 3, missingBones: [], exactMatch: true },
      clipNames: ['Walk'],
      retargetedTracks: 12,
    })

    const { el, root } = await mount()
    const tab = [...el.querySelectorAll('button[role="tab"]')].find((b) => b.textContent === 'Outfits') as HTMLButtonElement
    await act(async () => tab.click())
    expect(el.textContent).toContain('jacket.glb')
    expect(el.textContent).toContain('Matched 3/3 bones')
    expect(el.textContent).toContain('1 clip retargeted')

    const hideBtn = el.querySelector('button[aria-label="Hide jacket.glb"]') as HTMLButtonElement
    await act(async () => hideBtn.click())
    expect(useStore.getState().outfits[0].visible).toBe(false)

    const torsoChip = [...el.querySelectorAll('button.chip')].find((b) => b.textContent === 'Torso (1)') as HTMLButtonElement
    await act(async () => torsoChip.click())
    expect(useStore.getState().hiddenBodyParts).toEqual(['torso'])

    const showAll = [...el.querySelectorAll('button.chip')].find((b) => b.textContent === 'Show all') as HTMLButtonElement
    await act(async () => showAll.click())
    expect(useStore.getState().hiddenBodyParts).toEqual([])

    await act(async () => {
      useStore.getState().setSource(null)
      root.unmount()
    })
  })

  it('export tab shows GLB, OBJ, and turntable controls when a model is loaded', async () => {
    await act(async () => {
      useStore.getState().setSource({ url: 'base', name: 'hero.glb', bytes: 1024, revoke: false })
    })
    const { el, root } = await mount()
    const tab = [...el.querySelectorAll('button[role="tab"]')].find((b) => b.textContent === 'Export') as HTMLButtonElement
    await act(async () => { tab.click() })
    await waitForContent(el, 'Export GLB')
    expect(el.textContent).toContain('Export GLB')
    expect(el.textContent).toContain('Export OBJ (Mixamo)')
    expect(el.querySelector('select[aria-label="Turntable frames"]')).toBeTruthy()
    expect(el.querySelector('select[aria-label="Turntable resolution"]')).toBeTruthy()
    await act(async () => {
      useStore.getState().setSource(null)
      root.unmount()
    })
  })

  it('3D Gen tab runs in-app image-to-3D without Hugging Face or Cloud clutter', async () => {
    const { el, root } = await mount()
    const tab = [...el.querySelectorAll('button[role="tab"]')].find((b) => b.textContent === '3D Gen') as HTMLButtonElement
    await act(async () => { tab.click() })
    await waitForContent(el, 'Create 3D character')
    const text = el.textContent ?? ''
    expect(text).toContain('Pick image')
    expect(text).toContain('Instant 3D (Browser)')
    expect(text).toContain('Full AI 3D (Kaggle GPU)')
    expect(text).toContain('Create 3D character')
    expect(text).toContain('Open GLB / ZIP')
    expect(text).not.toContain('Hunyuan3D-2')
    expect(text).not.toContain('TRELLIS')
    expect(text).not.toContain('TripoSR')
    expect(text).not.toContain('InstantMesh')
    expect(text).not.toContain('Hugging Face')
    expect(text).not.toContain('Supabase')
    expect(el.querySelector('#tab-cloud')).toBeNull()
    expect(el.querySelector('input[aria-label="Hugging Face token"]')).toBeNull()
    await act(async () => root.unmount())
  })

  it('rig tab renders humanoid auto-rig sliders when a model is loaded', async () => {
    await act(async () => {
      useStore.getState().setSource({ url: 'base', name: 'hero.glb', bytes: 1024, revoke: false })
    })
    const { el, root } = await mount()
    const tab = [...el.querySelectorAll('button[role="tab"]')].find((b) => b.textContent === 'Rig') as HTMLButtonElement
    await act(async () => { tab.click() })
    await waitForContent(el, 'Add bones')
    expect(el.textContent).toContain('Shoulder height')
    expect(el.textContent).toContain('Add bones')
    expect(el.querySelector('input[aria-label="Shoulder height"]')).toBeTruthy()
    await act(async () => {
      useStore.getState().setSource(null)
      root.unmount()
    })
  })

  it('supports keyboard arrow navigation and Urdu language switching', async () => {
    const { el, root } = await mount()
    const tablist = el.querySelector('[role="tablist"]') as HTMLElement
    await act(async () => {
      tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    const sceneTab = el.querySelector('#tab-scene') as HTMLButtonElement
    expect(sceneTab.getAttribute('aria-selected')).toBe('true')
    expect(el.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe('tab-scene')

    await act(async () => {
      useStore.getState().setLang('ur')
    })
    expect(el.querySelector('#tab-cloud')).toBeNull()
    expect(el.querySelector('#tab-generate')?.textContent).toContain('3D جنریٹ')
    expect(el.querySelector('#tab-rig')?.textContent).toContain('ہڈیاں')
    await act(async () => {
      useStore.getState().setLang('en')
      root.unmount()
    })
  })
})
