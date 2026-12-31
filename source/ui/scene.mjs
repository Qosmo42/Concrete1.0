import { studio } from '../stage/studio.mjs'
import { vault } from '../world/vault.mjs'
import { framing, arenaFraming, comparisonView } from '../stage/camera.mjs'
import { clad, loadTextures } from '../rig/textures.mjs'
import { prepare } from '../rig/clip.mjs'
import { motion } from '../motions/index.mjs'
import { clamp } from '../math.mjs'

export async function createScene(panes, assets, report) {
  const textures = await loadTextures((name) => assets[name])
  const layers = new Map()
  const rigs = new Map()
  const camera = { yaw: 0, pitch: 0, zoom: 1 }
  function layer(skin) {
    if (layers.has(skin)) return layers.get(skin)
    const pane = panes[skin]
    const canvas = pane.querySelector('canvas')
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      report('Graphics interrupted. Reload to restore the viewer.')
    })
    const stage = studio(canvas)
    const room = skin === 'warden' ? vault(stage, textures, { samples: 2 }) : null
    const result = { stage, room, pane, canvas, rig: null }
    layers.set(skin, result)
    return result
  }
  function rig(id, skin) {
    const key = skin + '-' + id
    if (!rigs.has(key)) rigs.set(key, clad(prepare(motion(id), 120, false, skin), textures))
    return rigs.get(key)
  }
  function draw(state) {
    const { mode, id, frame, angle, grid, effects, immersive } = state
    const split = mode === 'compare'
    const aspect = window.innerWidth / window.innerHeight
    const factor = Math.min(
      window.devicePixelRatio || 1,
      2.25,
      Math.sqrt(2240000 / (innerWidth * innerHeight)),
    )
    for (const key of Object.keys(panes)) {
      if (panes[key].hidden) continue
      const target = layer(key)
      const actor = rig(id, key)
      const { stage, room, pane } = target
      if (target.rig !== actor) {
        target.rig = actor
        ;(room || stage).select(actor)
      }
      const w = Math.max(1, Math.round(pane.clientWidth * factor)),
        h = Math.max(1, Math.round(pane.clientHeight * factor))
      stage.size(w, h)
      actor.apply(frame)
      const side = angle === 'side'
      const view = side
        ? framing(id, frame, 'side', w / h)
        : split
          ? comparisonView(id, frame, w / h)
          : room
            ? arenaFraming(id, frame, w / h)
            : framing(id, frame, 'field', w / h)
      if (!immersive) {
        const portrait = aspect < 0.8
        const tight = innerHeight < 560
        if (!split) {
          const margin = portrait ? 1 : tight ? 1.17 : 1.125
          view.distance *= margin
          view.target[1] -= portrait ? 0.168 : tight ? 0.162 : 0.151
        } else if (portrait) {
          view.target[1] += key === 'warden' || (key === 'dummy' && state.study) ? -0.305 : 0.287
          view.distance *= 1.094
        }
      }
      view.yaw += camera.yaw
      view.pitch = clamp(view.pitch + camera.pitch, 5, 85)
      view.distance *= camera.zoom
      if (room) {
        const towardBack = Math.max(0, -Math.cos((view.yaw * Math.PI) / 180))
        stage.camera.near = Math.max(0.025, view.distance - (4.93 - 2.45 * towardBack))
        stage.camera.far = Math.max(70, view.distance + 33)
      }
      stage.view(view)
      if (room) room.draw(frame, { effects })
      else stage.draw(grid ? 1 : 0)
    }
  }
  function dispose() {
    for (const { stage, room } of layers.values()) {
      room?.dispose()
      stage.dispose()
    }
    for (const actor of rigs.values()) actor.dispose()
    textures.dispose()
    rigs.clear()
    layers.clear()
  }
  return { draw, warm: rig, camera, dispose }
}

export function orbit(target, camera, invalidate, cast) {
  const contacts = new Map()
  let moved = false,
    separation = 0
  function span() {
    const [a, b] = [...contacts.values()]
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  }
  function zoom(ratio) {
    camera.zoom = clamp(camera.zoom * ratio, 0.343, 1.78)
    invalidate()
  }
  target.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    target.setPointerCapture(e.pointerId)
    contacts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    moved = contacts.size > 1
    if (contacts.size === 2) separation = span()
  })
  target.addEventListener('pointermove', (e) => {
    const p = contacts.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    if (!moved && Math.hypot(dx, dy) < 4) return
    moved = true
    p.x = e.clientX
    p.y = e.clientY
    if (contacts.size === 1) {
      camera.yaw -= dx * 0.316
      camera.pitch = clamp(camera.pitch + dy * 0.221, -27, 69)
      invalidate()
    } else if (contacts.size === 2) {
      const n = span()
      zoom(separation / n)
      separation = n
    }
  })
  target.addEventListener('pointerup', (e) => {
    if (contacts.delete(e.pointerId) && !contacts.size && !moved) cast()
  })
  for (const type of ['lostpointercapture', 'pointercancel'])
    target.addEventListener(type, (e) => {
      contacts.delete(e.pointerId)
      moved = true
    })
  target.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 13 : 1), -180, 180) * (e.ctrlKey ? 0.009 : 0.0011)))
    },
    { passive: false },
  )
}
