import { expect, test } from '@playwright/test'
import { createFrameLoop, type FrameDriver } from '../../src/runtime/frameLoop'

class ManualFrames implements FrameDriver {
  time = 0
  nextId = 0
  callbacks = new Map<number, FrameRequestCallback>()

  now() { return this.time }

  request(callback: FrameRequestCallback) {
    const id = this.nextId++
    this.callbacks.set(id, callback)
    return id
  }

  cancel(id: number) {
    this.callbacks.delete(id)
  }

  tick(time: number) {
    this.time = time
    for (const [id, callback] of [...this.callbacks]) {
      this.cancel(id)
      callback(time)
    }
  }
}

test('pause freezes the game clock and preserves the pending display call', async () => {
  const driver = new ManualFrames()
  const frames: number[] = []
  const loop = createFrameLoop(driver, time => frames.push(time))
  const pending = loop.nextFrame()
  driver.time = 10
  loop.pause()
  driver.tick(350)
  loop.pause()
  expect(loop.gameTime()).toBe(10)
  expect(frames).toEqual([])

  loop.resume()
  loop.resume()
  expect(driver.callbacks.size).toBe(1)
  driver.tick(366)
  await pending
  expect(loop.gameTime()).toBe(26)
  expect(frames).toEqual([366])
  expect(driver.callbacks.size).toBe(0)
})

test('pausing inside a frame defers the C++ continuation until resume', async () => {
  const driver = new ManualFrames()
  let displayed = false
  const loop = createFrameLoop(driver, time => {
    if (time === 10) loop.pause()
  })
  const pending = loop.nextFrame().then(() => { displayed = true })
  driver.tick(10)
  await Promise.resolve()
  expect(displayed).toBe(false)
  driver.tick(110)
  loop.resume()
  driver.tick(120)
  await pending
  expect(loop.gameTime()).toBe(20)
})

test('a destroyed game never resumes its suspended C++ stack', async () => {
  const driver = new ManualFrames()
  let resumed = false
  const loop = createFrameLoop(driver, () => loop.stop())
  void loop.nextFrame().then(() => { resumed = true })
  driver.tick(20)
  loop.resume()
  driver.tick(40)
  await Promise.resolve()
  expect(resumed).toBe(false)
  expect(driver.callbacks.size).toBe(0)
})
