/** The browser provides these three operations. Tests can drive them manually. */
export interface FrameDriver {
  now(): number
  request(callback: FrameRequestCallback): number
  cancel(id: number): void
}

/** One suspended C++ display() call owns one animation frame. */
export function createFrameLoop(driver: FrameDriver, onFrame: FrameRequestCallback) {
  let requestId: number | undefined
  let wake: (() => void) | undefined
  let pausedAt: number | undefined
  let pausedDuration = 0
  let stopped = false

  function schedule() {
    if (!wake || stopped || pausedAt !== undefined || requestId !== undefined) return
    requestId = driver.request(advance)
  }

  function cancel() {
    if (requestId !== undefined) driver.cancel(requestId)
    requestId = undefined
  }

  function advance(time: number) {
    requestId = undefined
    if (stopped || pausedAt !== undefined) return
    onFrame(time)
    // An event handler may pause, resume or destroy the game during this call.
    if (stopped || pausedAt !== undefined) return
    cancel()
    const resolve = wake
    wake = undefined
    resolve?.()
  }

  function nextFrame() {
    return new Promise<void>(resolve => {
      if (stopped) return
      wake = resolve
      schedule()
    })
  }

  function pause() {
    if (pausedAt !== undefined || stopped) return
    pausedAt = driver.now()
    cancel()
  }

  function resume() {
    if (pausedAt === undefined || stopped) return
    pausedDuration += driver.now() - pausedAt
    pausedAt = undefined
    schedule()
  }

  function stop() {
    stopped = true
    cancel()
    // Never rewind Asyncify into a destroyed game.
    wake = undefined
  }

  function gameTime() {
    return (pausedAt ?? driver.now()) - pausedDuration
  }

  return { nextFrame, gameTime, pause, resume, stop }
}
