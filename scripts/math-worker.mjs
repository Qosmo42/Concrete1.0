// Only the base, boldsymbol and AMS input handlers are enabled. No HTML, external resources,
// dynamic package loading or project preamble. Keep typesetting off the UI thread.
import { parentPort } from 'node:worker_threads'
import { mathjax } from '@mathjax/src/js/mathjax.js'
import { TeX } from '@mathjax/src/js/input/tex.js'
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js'
import '@mathjax/src/js/input/tex/boldsymbol/BoldsymbolConfiguration.js'
import { SVG } from '@mathjax/src/js/output/svg.js'
import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js'

const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)
const input = new TeX({
  packages: ['base', 'ams', 'boldsymbol'],
  maxMacros: 300,
  maxBuffer: 4096,
  formatError() {
    throw Error('Unsupported formula')
  },
})
const doc = mathjax.document('', {
  InputJax: input,
  OutputJax: new SVG({ fontCache: 'none' }),
})

function render({ tex, display, dark }) {
  // AMS declarations would otherwise persist in the next document's parser.
  if (/\\DeclareMathOperator\b/.test(tex)) return
  input.reset()
  const result = doc.convert(tex, { display })
  const svg = adaptor.firstChild(result)
  if (adaptor.kind(svg) !== 'svg') return
  const [, , width, height] = adaptor.getAttribute(svg, 'viewBox').split(/\s+/).map(Number)
  if (!(width > 0 && height > 0)) return
  const scale = Math.min(0.021, 540 / width, 240 / height)
  adaptor.setAttribute(svg, 'width', String(Math.ceil(scale * width)))
  adaptor.setAttribute(svg, 'height', String(Math.ceil(scale * height)))
  adaptor.setAttribute(svg, 'color', dark ? '#e5e5e5' : '#222222')
  const xml = adaptor.outerHTML(svg).replace(/ data-latex(?:-item)?="[^"]*"/g, '')
  if (xml.length > 128000 || /(?:data-mjx-error|data-mml-node="merror"|<foreignObject|href=)/i.test(xml))
    return
  return 'data:image/svg+xml;base64,' + Buffer.from(xml).toString('base64')
}
parentPort.on('message', (request) => {
  let image
  try {
    image = render(request)
  } catch {
    /* Unfinished input is normal while editing. */
  }
  parentPort.postMessage(image)
})
