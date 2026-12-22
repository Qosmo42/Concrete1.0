import { validateHttpsUrl } from './urlSafety'
import { clampKaggleSettings, type KaggleHunyuanSettings } from './kaggle'

export interface KaggleServerHealth {
  status: string
  service?: string
  gpus?: number
}

export interface KaggleGenerateResult {
  blob: Blob
  filename: string
  elapsedMs: number
}

const GLB_MAGIC = 0x46546c67 // ASCII "glTF"

function assertHttps(raw: string): string {
  const res = validateHttpsUrl(raw, 'Kaggle GPU API URL')
  if (!res.ok) throw new Error(res.reason)
  return res.url
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: string; error?: string }
    return data.detail ?? data.error ?? `${fallback} (HTTP ${res.status})`
  } catch {
    return `${fallback} (HTTP ${res.status})`
  }
}

/** Verifies the user's running Kaggle Dual-T4 API server is reachable over HTTPS. */
export async function checkKaggleServer(
  apiUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<KaggleServerHealth> {
  const base = assertHttps(apiUrl)
  const res = await fetchFn(`${base}/health`)
  if (!res.ok) throw new Error(await readError(res, 'Kaggle GPU API is unreachable'))
  return (await res.json()) as KaggleServerHealth
}

/**
 * Uploads an image directly from Model Studio to the user's running Kaggle
 * Hunyuan3D 2.1 Dual-T4 API server and returns the generated textured GLB.
 */
export async function generateViaKaggleApi(
  apiUrl: string,
  image: Blob,
  filename: string,
  settings: Partial<KaggleHunyuanSettings>,
  signal?: AbortSignal,
  fetchFn: typeof fetch = fetch,
): Promise<KaggleGenerateResult> {
  const base = assertHttps(apiUrl)
  const s = clampKaggleSettings(settings)
  const form = new FormData()
  form.append('file', image, filename || 'character.png')
  form.append('steps', String(s.steps))
  form.append('guidance_scale', String(s.guidance_scale))
  form.append('octree_resolution', String(s.octree_resolution))
  form.append('num_chunks', String(s.num_chunks))
  form.append('seed', String(s.seed))
  form.append('max_faces', String(s.max_faces))
  form.append('force_rembg', s.force_rembg ? 'true' : 'false')
  form.append('texture_views', String(s.texture_views))
  form.append('texture_resolution', String(s.texture_resolution))

  const start = Date.now()
  const res = await fetchFn(`${base}/generate`, {
    method: 'POST',
    body: form,
    signal,
  })
  if (!res.ok) throw new Error(await readError(res, 'Kaggle 3D generation failed'))

  const blob = await res.blob()
  if (blob.size < 12) throw new Error('Kaggle API returned an empty GLB file.')
  const header = new Uint8Array(await blob.slice(0, 4).arrayBuffer())
  const magic = new DataView(header.buffer, header.byteOffset, 4).getUint32(0, true)
  if (magic !== GLB_MAGIC) {
    throw new Error('Kaggle API did not return a valid binary GLB file.')
  }

  const cleanName = (filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'character').slice(0, 48)
  return {
    blob,
    filename: `${cleanName}-hy3d.glb`,
    elapsedMs: Date.now() - start,
  }
}
