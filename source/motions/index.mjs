import { greatsword } from './greatsword.mjs'
import { spear } from './spear.mjs'
import { daggers } from './daggers.mjs'
import { hammer } from './hammer.mjs'
import { bow } from './bow.mjs'

export const moves = [greatsword, spear, daggers, hammer, bow]
export const motion = (id) => {
  const m = moves.find((move) => move.id === id)
  if (!m) throw new RangeError('Unknown attack ' + id)
  return m
}
export const catalog = moves.map(({ id, name, weapon, duration, beats, hero, hits }) => ({
  id,
  name,
  weapon,
  duration,
  beats,
  hero,
  hits: hits.map(({ frame, kind }) => ({ frame, kind, time: frame / 60 })),
}))
