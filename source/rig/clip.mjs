import { bake } from './bake.mjs'
import { buildWarden } from './warden.mjs'
import { buildBody } from './body.mjs'
import { materials } from './forge.mjs'
import { buildWeapon } from './weapons.mjs'

export function prepare(m, rate = 120, debug = false, skin = 'dummy') {
  if (!['dummy', 'warden'].includes(skin)) throw new RangeError('Unknown skin ' + skin)
  const rig = bake(m, rate, debug)
  const mats = materials(skin)
  const body = (skin === 'warden' ? buildWarden : buildBody)(rig, mats),
    weapon = buildWeapon(rig, mats)
  function dispose() {
    body.geometry.dispose()
    weapon.geometry.dispose()
    for (const mat of Object.values(mats)) mat.dispose()
    rig.skeleton.dispose()
    rig.model.removeFromParent()
  }
  rig.apply(0)
  return { ...rig, skin, body, weapon, mats, dispose }
}
