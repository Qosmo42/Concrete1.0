import { loadGame, type SfmlModule } from './runtime/emscripten'
import { createFrameLoop } from './runtime/frameLoop'
import { createSurface } from './runtime/surface'

export type { SfmlModule }
export type GameState = 'loading' | 'running' | 'paused' | 'ended' | 'error'

export interface GameOptions {
  src: string
  title: string
  onReady?: (game: SfmlModule) => void
  onState?: (state: GameState) => void
  onError?: (error: Error) => void
  onResize?: (width: number, height: number) => void
  onFrame?: (time: number) => void
}

/** Mount one trusted build. The host must have a size. Dispose before reusing it. */
export function mountSfml(host: HTMLElement, options: GameOptions) {
  let state: GameState = 'loading'
  const lifetime = new AbortController()
  const surface = createSurface(host, {
    title: options.title,
    onResize: options.onResize,
    onError: fail,
  })
  const loop = createFrameLoop({
    now: () => surface.win.performance.now(),
    request: callback => requestAnimationFrame(callback),
    cancel: id => cancelAnimationFrame(id),
  }, time => {
    try {
      options.onFrame?.(time)
    } catch (error) {
      fail(error)
    }
  })

  function setState(next: GameState) {
    state = next
    surface.setInteractive(next === 'running')
    options.onState?.(state)
  }

  function stop() {
    lifetime.abort()
    loop.stop()
  }

  function fail(reason: unknown) {
    if (lifetime.signal.aborted) return
    stop()
    setState('error')
    options.onError?.(reason instanceof Error ? reason : new Error(String(reason)))
  }

  function ended(code: number) {
    if (lifetime.signal.aborted) return
    if (code !== 0) return fail(`Game exited with code ${code}`)
    stop()
    setState('ended')
  }

  function nextFrame() {
    if (!lifetime.signal.aborted) {
      surface.syncSize()
      if (state === 'loading' && !lifetime.signal.aborted) setState('running')
    }
    return loop.nextFrame()
  }

  async function start() {
    try {
      const game = await loadGame(options.src, surface.canvas, {
        gameTime: loop.gameTime,
        nextFrame,
        onAbort: fail,
        onExit: ended,
      }, lifetime.signal)
      if (lifetime.signal.aborted) return

      // Asyncify lets main() run until the first display() before announcing ready.
      const completion = game.start()
      if (!lifetime.signal.aborted) options.onReady?.(game.module)
      ended(await completion)
    } catch (error) {
      fail(error)
    }
  }

  function pause() {
    if (state !== 'running' || lifetime.signal.aborted) return
    loop.pause()
    setState('paused')
  }

  function resume() {
    if (state !== 'paused' || lifetime.signal.aborted) return
    loop.resume()
    setState('running')
    surface.focus()
  }

  function destroy() {
    stop()
    surface.destroy()
  }

  options.onState?.(state)
  void start()
  return { pause, resume, focus: surface.focus, destroy }
}
