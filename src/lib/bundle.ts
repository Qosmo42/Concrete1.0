import { readZipEntries, readZipEntry, ZipError } from './zip'
import { basename, createResolver, dirname, listExternalUris, rewriteGltf } from './gltfRewrite'
import { MAX_BYTES, MAX_ZIP_BYTES, checkModelFile, formatBytes } from './files'

export class BundleError extends Error {}

export interface ImageAsset { name: string; url: string }

export interface PreparedModel {
  url: string
  name: string
  bytes: number
  /** every blob: URL created besides `url`; the store revokes them when the model is replaced */
  extraUrls: string[]
  assets: ImageAsset[]
  notice: string
}

interface Item { path: string; size: number; read: () => Promise<Blob> }

const MAX_ASSETS = 40
const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bin: 'application/octet-stream',
}
const ext = (p: string) => /\.([a-z0-9]+)$/i.exec(p)?.[1].toLowerCase() ?? ''
const isJunk = (p: string) => /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)(\/|$)/i.test(p) || basename(p).startsWith('._')
const isImage = (p: string) => ['png', 'jpg', 'jpeg', 'webp'].includes(ext(p))
const largest = (items: Item[]) => items.reduce((a, b) => (b.size > a.size ? b : a))

function typed(blob: Blob, path: string): Blob {
  const t = MIME[ext(path)]
  return t && blob.type !== t ? blob.slice(0, blob.size, t) : blob
}

async function collectItems(files: File[]): Promise<{ items: Item[]; origin: string | null }> {
  const zips = files.filter((f) => /\.zip$/i.test(f.name))
  if (zips.length > 1 || (zips.length === 1 && files.length > 1))
    throw new BundleError('Open one ZIP at a time, or pick the model files without a ZIP.')
  if (zips.length === 0)
    return { items: files.map((f) => ({ path: f.name, size: f.size, read: async () => f as Blob })), origin: null }

  const zip = zips[0]
  if (zip.size > MAX_ZIP_BYTES)
    throw new BundleError(`This ZIP is ${formatBytes(zip.size)}. The limit is ${formatBytes(MAX_ZIP_BYTES)}.`)
  try {
    const entries = await readZipEntries(zip)
    return {
      items: entries.filter((e) => !e.isDir && !isJunk(e.path))
        .map((e) => ({ path: e.path, size: e.size, read: () => readZipEntry(zip, e) })),
      origin: zip.name,
    }
  } catch (e) {
    if (e instanceof ZipError) throw new BundleError(e.message)
    throw e
  }
}

/**
 * Turns whatever the user picked (a .glb, a .gltf with its files, or a ZIP of either) into one model URL
 * plus any texture images found next to it.
 */
export async function prepareModel(files: File[]): Promise<PreparedModel> {
  if (files.length === 0) throw new BundleError('No file was selected.')
  const { items, origin } = await collectItems(files)

  const models = items.filter((i) => ['glb', 'gltf'].includes(ext(i.path)))
  if (models.length === 0) {
    const other = items.find((i) => ['fbx', 'obj', 'dae', 'blend', 'stl', '3ds', 'usdz'].includes(ext(i.path)))
    throw new BundleError(other
      ? `Found ${basename(other.path)}, but only GLB and glTF models can be opened. Export it as .glb and try again.`
      : 'No .glb or .gltf model was found in what you picked.')
  }
  const glbs = models.filter((i) => ext(i.path) === 'glb')
  const main = largest(glbs.length ? glbs : models)
  if (main.size > MAX_BYTES)
    throw new BundleError(`${basename(main.path)} is ${formatBytes(main.size)}. The limit is ${formatBytes(MAX_BYTES)}.`)

  const created: string[] = []
  const urlOf = new Map<string, string>() // item path -> blob url
  const urlFor = async (item: Item): Promise<string> => {
    const have = urlOf.get(item.path)
    if (have) return have
    const url = URL.createObjectURL(typed(await item.read(), item.path))
    urlOf.set(item.path, url)
    created.push(url)
    return url
  }

  const warnings: string[] = []
  let modelUrl: string
  try {
    if (ext(main.path) === 'glb') {
      const blob = await main.read()
      const check = await checkModelFile(Object.assign(blob.slice(0, blob.size), { name: 'model.glb' }))
      if (!check.ok) throw new BundleError(check.reason)
      modelUrl = URL.createObjectURL(blob.slice(0, blob.size, 'model/gltf-binary'))
      created.push(modelUrl)
    } else {
      const text = await (await main.read()).text()
      const resources = items.filter((i) => i !== main && !['glb', 'gltf'].includes(ext(i.path)))
      const resolve = createResolver(resources.map((r) => r.path), dirname(main.path))
      for (const uri of listExternalUris(text)) {
        const path = resolve(uri)
        const item = path ? resources.find((r) => r.path === path) : undefined
        if (item) await urlFor(item)
      }
      let rewritten: ReturnType<typeof rewriteGltf>
      try {
        rewritten = rewriteGltf(text, (uri) => {
          const path = resolve(uri)
          return path ? urlOf.get(path) ?? null : null
        })
      } catch (e) {
        throw new BundleError(e instanceof Error ? e.message : 'Could not read this .gltf file.')
      }
      if (rewritten.missingBuffers.length)
        throw new BundleError(`This .gltf needs ${rewritten.missingBuffers[0]}, which was not included. Add it, or export a single .glb.`)
      if (rewritten.missingImages.length)
        warnings.push(`${rewritten.missingImages.length} texture file(s) were missing`)
      modelUrl = URL.createObjectURL(new Blob([rewritten.json], { type: 'model/gltf+json' }))
      created.push(modelUrl)
    }

    const imageItems = items.filter((i) => isImage(i.path)).sort((a, b) => a.path.localeCompare(b.path))
    if (imageItems.length > MAX_ASSETS) warnings.push(`only the first ${MAX_ASSETS} of ${imageItems.length} images were loaded`)
    const assets: ImageAsset[] = []
    const used = new Set<string>()
    for (const item of imageItems.slice(0, MAX_ASSETS)) {
      let name = basename(item.path)
      if (used.has(name)) name = item.path.replace(/\//g, '_')
      used.add(name)
      assets.push({ name, url: await urlFor(item) })
    }

    const where = origin ? ` from ${origin}` : ''
    const extras = assets.length ? ` with ${assets.length} image${assets.length === 1 ? '' : 's'}` : ''
    const more = models.length > 1 ? `. ${models.length} models found, opened the largest` : ''
    const warn = warnings.length ? `. Note: ${warnings.join('; ')}` : ''
    return {
      url: modelUrl, name: basename(main.path), bytes: main.size, extraUrls: created.filter((u) => u !== modelUrl), assets,
      notice: `Opened ${basename(main.path)}${where}${extras}${more}${warn}`,
    }
  } catch (e) {
    for (const u of created) URL.revokeObjectURL(u)
    throw e
  }
}
