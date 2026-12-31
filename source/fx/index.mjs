import * as T from 'three'
import { stoneNoise, random } from '../world/noise.mjs'
import { meshFactory } from './mesh.mjs'
import { arrowheads } from './arrowheads.mjs'
import { sheets } from './sheets.mjs'
import { particles } from './particles.mjs'
import { threads } from './threads.mjs'
import { shards } from './shards.mjs'
import { ground } from './ground.mjs'
import { conductor } from './conductor.mjs'
import { solar } from './solar.mjs'
import { rime } from './rime.mjs'
import { thorns } from './thorns.mjs'
import { volt } from './volt.mjs'
import { vernal } from './vernal.mjs'
const abilities = { greatsword: solar, spear: rime, daggers: thorns, hammer: volt, bow: vernal }
export function createEffects(rig, { grain, lights } = {}) {
  const root = new T.Group()
  root.name = 'Kestrel / ' + rig.move.name
  const noise = grain || stoneNoise()
  const uniforms = { frame: { value: 0 }, uGrain: { value: noise } }
  const rand = random(718566 + rig.type.length)
  const batch = meshFactory(root, uniforms)
  const fx = {}
  const builders = []
  const use = (o) => {
    builders.push(o.flush)
    Object.assign(fx, o)
  }
  for (const lib of [particles, threads, sheets, shards, arrowheads, ground]) use(lib(batch, rand, fx))
  const { lightAt, ...animate } = conductor(rig.move, fx, rand)
  Object.assign(fx, animate)
  abilities[rig.type]?.(fx, rand)
  for (const flush of builders) flush()
  const lamps =
    lights ||
    Array.from({ length: 3 }, () => {
      const lamp = new T.PointLight(0xffffff, 0, 4.4, 1.89)
      root.add(lamp)
      return lamp
    })
  rig.model.add(root)
  function sample(frame, enabled = true) {
    root.visible = enabled
    uniforms.frame.value = frame
    if (enabled) lightAt(frame, lamps)
    else for (const lamp of lamps) lamp.intensity = 0
  }
  function dispose() {
    root.removeFromParent()
    root.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
    if (!grain) noise.dispose()
    if (lights) for (const l of lamps) l.intensity = 0
  }
  sample(0)
  return { root, sample, dispose }
}
