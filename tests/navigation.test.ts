import assert from 'node:assert/strict'
import test from 'node:test'
import { initialState, navigate, type Action } from '../src/navigation.ts'
import { neighbor } from '../src/notation.ts'

const run = (...actions: Action[]) => actions.reduce(navigate, initialState)
const start = { type: 'toggle' } as const
const tick = { type: 'tick' } as const
const next = { type: 'next' } as const
const back = { type: 'back' } as const

test('manual steps are bounded and reversible', () => {
  assert.deepEqual(run(back), initialState)
  assert.deepEqual(run(next, next, back, back), initialState)
  assert.deepEqual(run(next, next, next, next), { leaf: 5, step: 3, playing: false })
  assert.deepEqual(run(start, tick, back, tick), initialState)
  assert.deepEqual(run(start, tick, next, tick), { leaf: 5, step: 2, playing: false })
})

test('pause ignores pending ticks, resume completes and replay starts from the same leaf', () => {
  assert.deepEqual(run(start, tick, start, tick), { leaf: 5, step: 1, playing: false })
  assert.deepEqual(run(start, tick, start, start, tick), { leaf: 5, step: 2, playing: true })
  assert.deepEqual(run(start, tick, tick, tick, tick), { leaf: 5, step: 3, playing: false })
  assert.deepEqual(run({ type: 'select', leaf: 7 }, start, tick, tick, tick, start),
    { leaf: 7, step: 0, playing: true })
})

test('interrupting playback preserves the intended leaf and stops timing', () => {
  const leaf = { type: 'select', leaf: 2 } as const
  const reset = { type: 'reset' } as const
  const paused = { leaf: 2, step: 0, playing: false }
  assert.deepEqual(run(start, tick, tick, leaf, tick), paused)
  assert.deepEqual(run(leaf, start, tick, reset, tick), paused)
  assert.deepEqual(run(leaf, start, tick, { type: 'pause' }, tick), { ...paused, step: 1 })
  assert.deepEqual(run(leaf, start, { type: 'jump', step: 2 }, tick), { ...paused, step: 2 })
  assert.deepEqual(run(leaf, { type: 'select', leaf: -1 }, { type: 'jump', step: 9 }), paused)
})

test('tree keyboard movement stays in bounds and follows parent/child positions', () => {
  for (const [level, width] of [8, 4, 2, 1].entries()) {
    for (let index = 0; index < width; index++) {
      const node = { level, index }
      assert.deepEqual(neighbor(node, 'Home'), { level, index: 0 })
      assert.deepEqual(neighbor(node, 'End'), { level, index: width - 1 })
      assert.deepEqual(neighbor(node, 'ArrowLeft'), { level, index: Math.max(0, index - 1) })
      assert.deepEqual(neighbor(node, 'ArrowRight'), { level, index: Math.min(width - 1, index + 1) })
      assert.deepEqual(neighbor(node, 'ArrowUp'),
        level === 3 ? node : { level: level + 1, index: Math.floor(index / 2) })
      assert.deepEqual(neighbor(node, 'ArrowDown'),
        level === 0 ? node : { level: level - 1, index: index * 2 })
    }
  }
})
