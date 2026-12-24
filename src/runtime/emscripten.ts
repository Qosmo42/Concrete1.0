/** Numeric C functions explicitly exported by the game via EMSCRIPTEN_KEEPALIVE. */
export type SfmlModule = Record<`_${string}`, (...args: number[]) => number | void>

interface RuntimeHooks {
  gameTime(): number
  nextFrame(): Promise<void>
  onAbort(reason: unknown): void
  onExit(code: number): void
}

interface ModuleConfig extends RuntimeHooks {
  canvas: HTMLCanvasElement
  locateFile(name: string): string
}

interface GameWindow extends Window {
  createSfmlGame?: (config: ModuleConfig) => Promise<SfmlModule & {
    ccall(name: 'main', result: 'number', types: [], args: [], options: { async: true }): Promise<number>
  }>
}

function injectScript(doc: Document, url: URL) {
  return new Promise<void>((resolve, reject) => {
    const script = doc.createElement('script')
    script.onload = () => resolve()
    script.onerror = () => reject(new Error(`Could not load ${url.pathname}`))
    script.src = url.href
    doc.head.append(script)
  })
}

/** Load the modularized Emscripten factory. Resolve data and Wasm beside its script. */
export async function loadGame(src: string, canvas: HTMLCanvasElement, hooks: RuntimeHooks, signal: AbortSignal) {
  const url = new URL(src, document.baseURI)
  if (url.origin !== location.origin) throw new Error('Games must be served from this origin.')

  const doc = canvas.ownerDocument
  const win = doc.defaultView as GameWindow
  await injectScript(doc, url)
  signal.throwIfAborted()
  if (!win.createSfmlGame) throw new Error('Expected an sfml_web_game build.')

  const game = await win.createSfmlGame({
    ...hooks,
    canvas,
    locateFile: name => new URL(name, url).href,
  })
  signal.throwIfAborted()
  return {
    module: game,
    start: () => game.ccall('main', 'number', [], [], { async: true }),
  }
}
