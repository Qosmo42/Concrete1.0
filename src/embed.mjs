import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

/**
 * Lazily loads the local bge-small-zh-v1.5 embedding model.
 * The model stays on this machine; only query/chunk text is passed to it locally.
 */
let loading
let embedder = null

export function vectorEnabled() {
  return !process.env.RAG_DISABLE_EMBED
}

export function embedderReady() {
  return embedder !== null
}

export function warmEmbedder(cacheDir, remoteHost = 'https://hf-mirror.com/') {
  if (!vectorEnabled()) return Promise.resolve(false)
  loading ??= (async () => {
    try {
      const { env, pipeline } = await import('@huggingface/transformers')
      env.cacheDir = resolve(cacheDir)
      env.remoteHost = remoteHost.endsWith('/') ? remoteHost : `${remoteHost}/`
      const extract = await pipeline('feature-extraction', 'Xenova/bge-small-zh-v1.5', { dtype: 'q8' })
      embedder = {
        async embed(texts) {
          if (!texts.length) return []
          const output = await extract(texts.map((t) => t.slice(0, 512)), { pooling: 'cls', normalize: true })
          const [count, dims] = output.dims
          const data = output.data
          return Array.from({ length: count }, (_, i) => data.slice(i * dims, (i + 1) * dims))
        },
      }
      return true
    } catch (error) {
      console.warn('[embed] local embedding model unavailable, keyword search only:', error?.message ?? error)
      return false
    }
  })()
  return loading.then(() => embedder !== null)
}

export function embedTexts(texts) {
  if (!embedder) return Promise.resolve(null)
  return embedder.embed(texts)
}

export function embedOne(text) {
  if (!embedder) return Promise.resolve(null)
  return embedder.embed([text]).then((v) => v[0] ?? null)
}

// Small helper for diagnostics.
export const modelUrl = () => pathToFileURL(resolve('data/model-cache')).href
