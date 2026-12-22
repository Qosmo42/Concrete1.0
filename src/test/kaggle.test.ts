import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_KAGGLE_SETTINGS,
  KAGGLE_API_SERVER_CELL,
  KAGGLE_HY3D_URLS,
  buildKaggleSettingsSnippet,
  clampKaggleSettings,
} from '../lib/kaggle'
import { checkKaggleServer, generateViaKaggleApi } from '../lib/kaggleClient'
import { safeExternalHref } from '../lib/urlSafety'

function makeGlbBytes(): ArrayBuffer {
  // Minimal valid GLB header: magic "glTF" (0x46546c67), version 2, length 12
  const buf = new ArrayBuffer(12)
  const view = new DataView(buf)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, 12, true)
  return buf
}

describe('kaggle Hunyuan3D 2.1 helper & live GPU client', () => {
  it('exposes valid HTTPS launch URLs preserving Kaggle ?src= query parameters', () => {
    const main = safeExternalHref(KAGGLE_HY3D_URLS.mainNotebook)
    const weights = safeExternalHref(KAGGLE_HY3D_URLS.weightsNotebook)
    const repo = safeExternalHref(KAGGLE_HY3D_URLS.repo)
    expect(main).toContain('https://kaggle.com/kernels/welcome?src=')
    expect(weights).toContain('hunyuan3d_2_1_weights_builder.ipynb')
    expect(repo).toBe('https://github.com/Gaurav-Kumar98/hunyuan3d-2.1-kaggle')
  })

  it('clamps out-of-range settings safely for dual 16 GB T4 GPUs', () => {
    const clamped = clampKaggleSettings({
      steps: 999,
      octree_resolution: 999 as 256,
      max_faces: 999999,
      texture_views: 20,
      texture_resolution: 1024 as 512,
      seed: -5,
    })
    expect(clamped.steps).toBe(60)
    expect(clamped.octree_resolution).toBe(256)
    expect(clamped.max_faces).toBe(200000)
    expect(clamped.texture_views).toBe(9)
    expect(clamped.texture_resolution).toBe(512)
    expect(clamped.seed).toBe(0)
  })

  it('generates a valid Python SETTINGS block matching notebook keys', () => {
    const code = buildKaggleSettingsSnippet({ ...DEFAULT_KAGGLE_SETTINGS, max_faces: 120000, force_rembg: true })
    expect(code).toContain('SETTINGS = dict(')
    expect(code).toContain('max_faces=120000,')
    expect(code).toContain('force_rembg=True,')
    expect(code).toContain('texture_resolution=512,')
    expect(code).toContain('skip_existing=True,')
    expect(KAGGLE_API_SERVER_CELL).toContain('kaggle_api_server.py')
    expect(KAGGLE_API_SERVER_CELL).toContain('cloudflared')
  })

  it('checks Kaggle server health over HTTPS only', async () => {
    await expect(checkKaggleServer('http://insecure.trycloudflare.com')).rejects.toThrow(/https/i)

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', service: 'hunyuan3d-kaggle', gpus: 2 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    const health = await checkKaggleServer('https://demo.trycloudflare.com/', mockFetch as unknown as typeof fetch)
    expect(mockFetch).toHaveBeenCalledWith('https://demo.trycloudflare.com/health')
    expect(health.status).toBe('ok')
    expect(health.gpus).toBe(2)
  })

  it('uploads image and validates binary GLB magic header', async () => {
    const img = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
    const glbBytes = makeGlbBytes()
    const okFetch = vi.fn().mockResolvedValue(
      new Response(glbBytes, { status: 200, headers: { 'Content-Type': 'model/gltf-binary' } }),
    )
    const res = await generateViaKaggleApi(
      'https://gpu.trycloudflare.com',
      img,
      'hero.png',
      { steps: 20 },
      undefined,
      okFetch as unknown as typeof fetch,
    )
    expect(res.filename).toBe('hero-hy3d.glb')
    expect(res.blob.size).toBe(12)
    expect(okFetch).toHaveBeenCalledWith(
      'https://gpu.trycloudflare.com/generate',
      expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
    )

    const badMagicFetch = vi.fn().mockResolvedValue(
      new Response(new TextEncoder().encode('not a real glb file!'), { status: 200 }),
    )
    await expect(
      generateViaKaggleApi(
        'https://gpu.trycloudflare.com',
        img,
        'hero.png',
        {},
        undefined,
        badMagicFetch as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/valid binary GLB/i)

    const httpErrFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'GPU busy' }), { status: 503 }),
    )
    await expect(
      generateViaKaggleApi(
        'https://gpu.trycloudflare.com',
        img,
        'hero.png',
        {},
        undefined,
        httpErrFetch as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/GPU busy/i)
  })
})
