interface SurfaceOptions {
  title: string
  onResize?: (width: number, height: number) => void
  onError: (reason: unknown) => void
}

/** Isolate SFML's fixed #canvas id and window-wide input handlers per instance. */
export function createSurface(host: HTMLElement, options: SurfaceOptions) {
  const iframe = document.createElement('iframe')
  iframe.title = options.title
  iframe.inert = true
  iframe.style.cssText = 'display:block;border:0;transform-origin:top left;position:absolute'
  host.append(iframe)

  const win = iframe.contentWindow!
  const doc = win.document
  doc.body.style.cssText = 'margin:0;overflow:hidden'
  const canvas = doc.createElement('canvas')
  canvas.id = 'canvas'
  canvas.tabIndex = 0
  canvas.style.cssText = 'display:block;touch-action:none;outline-offset:-2px;outline-color:#baa3ff'
  canvas.setAttribute('aria-label', options.title)
  doc.body.append(canvas)

  let width = 0
  let height = 0

  // Transform the entire document so SFML still receives native input coordinates.
  function fit() {
    if (!width || !height) return
    const scale = Math.min(host.clientWidth / width, host.clientHeight / height)
    iframe.style.transform = `scale(${scale})`
    iframe.style.left = `${(host.clientWidth - width * scale) / 2}px`
    iframe.style.top = `${(host.clientHeight - height * scale) / 2}px`
  }

  function syncSize() {
    if (width === canvas.width && height === canvas.height) return
    width = canvas.width
    height = canvas.height
    iframe.width = String(width)
    iframe.height = String(height)
    fit()
    options.onResize?.(width, height)
  }

  function focus() {
    if (!iframe.inert) canvas.focus({ preventScroll: true })
  }

  function setInteractive(enabled: boolean) {
    if (!enabled) {
      canvas.blur()
      iframe.blur()
    }
    iframe.inert = !enabled
  }

  const observer = new ResizeObserver(fit)
  observer.observe(host)
  win.addEventListener('error', event => options.onError(event.message))
  win.addEventListener('unhandledrejection', event => options.onError(event.reason))
  canvas.addEventListener('webglcontextlost', () => options.onError('WebGL context lost. Restart the game.'))
  canvas.addEventListener('pointerdown', focus)
  canvas.addEventListener('keydown', event => {
    // Let SFML receive the key without scrolling the surrounding page.
    if (!iframe.inert && event.key.startsWith('Arrow')) event.preventDefault()
  })

  function destroy() {
    observer.disconnect()
    iframe.remove()
  }

  return { win, canvas, syncSize, focus, setInteractive, destroy }
}
