'use strict'
const { Worker } = require('node:worker_threads')
const path = require('node:path')

// Only the latest hover is useful. Terminate a stalled renderer and let an
// idle worker release the font data. Never run the document's compiler here.
function createRenderer() {
  let worker, timer, active, queued
  const cache = new Map()
  function stop() {
    clearTimeout(timer)
    const old = worker
    worker = undefined
    old?.terminate()
    active?.resolve()
    active = undefined
    next()
  }
  function next() {
    if (!queued || active) return
    clearTimeout(timer)
    active = queued
    queued = undefined
    if (!worker) {
      try {
        const instance = new Worker(path.join(__dirname, '../vendor/math-worker.cjs'), {
          resourceLimits: { maxOldGenerationSizeMb: 96 },
        })
        worker = instance
        instance.on('message', (image) => {
          if (worker !== instance || !active) return
          if (cache.size >= 16) cache.delete(cache.keys().next().value)
          cache.set(active.key, image)
          active.resolve(image)
          active = undefined
          clearTimeout(timer)
          timer = setTimeout(stop, 60000)
          next()
        })
        instance.on('error', () => {
          if (worker === instance) stop()
        })
        instance.on('exit', () => {
          if (worker === instance) stop()
        })
      } catch {
        stop()
        return
      }
    }
    timer = setTimeout(stop, 2500)
    worker.postMessage(active.request)
  }
  function render({ tex, display }, dark) {
    if (!tex || tex.length > 2048) return
    const key = JSON.stringify([tex, display, dark])
    if (cache.has(key)) return cache.get(key)
    return new Promise((resolve) => {
      queued?.resolve()
      queued = { key, request: { tex, display, dark }, resolve }
      next()
    })
  }
  return {
    render,
    dispose() {
      queued?.resolve()
      queued = undefined
      stop()
      cache.clear()
    },
  }
}
module.exports = { createRenderer }
