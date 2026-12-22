// 行高按内容动态算、行间留白恒定（2026-12-17 用户要求：所有谱种统一，不同元素都有多行的情况，行高是动态的）。
//
// 做法：排版先按各谱种原有的「最小行距」排出小节并渲染一遍，然后到真实 DOM 上量每个系统实际画出来的墨迹上下沿；
// 相邻两个系统「上一系统墨迹底 → 下一系统墨迹顶」不足 gap 的，把上一系统的行距补足，下一帧生效。
// 内容变少（删歌词行、去掉和弦框）时同样会缩回。所有谱种共用这一个机制，不再靠手工枚举元素
// （历史上「第二行歌词压到下一行」「多行歌词遮住和弦框」这类问题都是枚举漏项造成的）。
//
// 「系统」= 版面上的一行谱：简谱一行 / 六线谱 + 旋律行 / 大谱表上下两个谱表 / 混排一行，都算一个系统，
// 系统内部的谱表间距由各自排版分支负责，这里只管系统与系统之间的留白。
//
// 归属规则：
// - 带小节标记的分组（data-measure-id / data-chord-measure）按排版表里记的系统序号（line）归到所属系统——
//   拆分声部、大谱表下谱表这些挂在系统里的分组，即使伸到系统基线以下，也算本系统的墨迹。
// - 没记系统序号、但有排版坐标的（六线谱上挂的旋律行、拆分声部）按「顶在它上方的最后一个系统」归属。
// - 不在小节分组里的零散元素（歌词带、连线层、扩展旋律行、图例……）按「离哪个系统的墨迹近」归属。
// - 竖向跨过相邻两系统中点的元素 = 上一行末音连到下一行首音的桥接连线，不算任何一行的墨迹。
// - 热区 / 悬停 / 选中 / 播放高亮 / 输入光标这类临时层不算墨迹；填充和描边都透明的元素也不算。

const GRAPHIC = new Set(['text', 'line', 'path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'use', 'tspan'])
const TRANSIENT_CLASS =
  /(^|[\s_-])(hit|hover|select|selected|selection|play-box|cursor|placeholder|ghost|drag|preview|target|measure-select-bg)([\s_-]|$)|playing|playhead/
const OWNER_SELECTOR = '[data-measure-id],[data-chord-measure]'
const OUTSIDE_SELECTOR = '.sheet-title,.sheet-subtitle,.studio-score-head,.studio-head-author,.studio-add-line,defs,symbol'

/** 系统之间（上一系统墨迹底 → 下一系统墨迹顶）恒定留的空白，viewBox 单位。 */
export const STUDIO_ROW_GAP = 68

const classOf = (el: Element) => el.getAttribute('class') || ''

function isTransparent(value: string): boolean {
  return value === 'none' || value === 'transparent' || /rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/.test(value)
}

function isTransient(el: Element, stop: Element | null): boolean {
  let node: Element | null = el
  while (node && node !== stop && node.tagName.toLowerCase() !== 'svg') {
    if (TRANSIENT_CLASS.test(classOf(node))) return true
    node = node.parentElement
  }
  return false
}

// 文本元素的 getBoundingClientRect 是「字身框」（行高），不是字形墨迹：五线谱的谱号 / 升降号 / 休止符
// 字号很大，字身框高 145，真实墨迹只有其中一小块。按字身框量会把五线谱行距撑得过稀，
// 所以文本一律用 canvas 的字形实际边界量（带 tspan 子元素的文本各段字号可能不同，退回字身框）。
let inkContext: CanvasRenderingContext2D | null = null
const inkCache = new Map<string, { ascent: number; descent: number; fontAscent: number; fontDescent: number }>()
function textInkTopBottom(el: Element, cs: CSSStyleDeclaration, rect: DOMRect): { top: number; bottom: number } | null {
  if (el.tagName.toLowerCase() !== 'text' || el.querySelector('tspan') || el.hasAttribute('textLength')) return null
  const baseline = el.getAttribute('dominant-baseline') || (el as SVGElement).style?.dominantBaseline || ''
  if (baseline && baseline !== 'auto' && baseline !== 'alphabetic') return null
  const text = el.textContent || ''
  if (!text.trim()) return null
  const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
  const key = `${font}\u0000${text}`
  let metrics = inkCache.get(key)
  if (!metrics) {
    if (!inkContext) inkContext = document.createElement('canvas').getContext('2d')
    if (!inkContext) return null
    inkContext.font = font
    const m = inkContext.measureText(text)
    if (!(m.actualBoundingBoxAscent > 0) && !(m.actualBoundingBoxDescent > 0)) return null
    metrics = { ascent: m.actualBoundingBoxAscent, descent: m.actualBoundingBoxDescent, fontAscent: m.fontBoundingBoxAscent, fontDescent: m.fontBoundingBoxDescent }
    inkCache.set(key, metrics)
  }
  // 字身框 = [基线 − 字体上行, 基线 + 字体下行]；量不到字体上下行时按框高估基线。
  const fontAscent = metrics.fontAscent
  const fontDescent = metrics.fontDescent
  const baselineY = fontAscent + fontDescent > 0
    ? rect.top + (rect.height * fontAscent) / (fontAscent + fontDescent)
    : rect.top + rect.height * 0.8
  return { top: baselineY - metrics.ascent, bottom: baselineY + metrics.descent }
}

export interface RowGapPlaced {
  id: string
  /** 排版 y。 */
  y: number
  /** 所属系统序号（排版时按行推进的序号）。 */
  line?: number
  /** 自由旋律这类不随行走的分组：不参与（既不算系统，也不算墨迹）。 */
  skip?: boolean
}

export interface RowGapInput {
  placed: RowGapPlaced[]
  /** 每个系统当前已经加的行距（上一轮结果）。 */
  prevExtra: number[]
  /** 视觉上要占位、但 DOM 里不一定画出来的框（如没填歌词时隐藏的歌词带），viewBox 单位，按小节 id 归系统。 */
  reserve?: { id: string; top: number; bottom: number }[]
  gap?: number
}

export interface RowInk {
  /** 系统序号（排版时记的 line）。 */
  lineNos: number[]
  /** 各系统的顶（系统里最靠上那个小节的排版 y）。 */
  lineTop: number[]
  /** 各系统墨迹的上沿 / 下沿（viewBox 坐标）；没量到墨迹的系统是 ±Infinity。 */
  top: number[]
  bottom: number[]
  /** 决定上沿 / 下沿的元素（占位框或没量到时为 null），核对用。 */
  topEl: (Element | null)[]
  bottomEl: (Element | null)[]
}

function viewBoxHeight(svg: SVGSVGElement): number {
  const vb = svg.getAttribute('viewBox')
  if (vb) {
    const h = Number(vb.trim().split(/\s+/)[3])
    if (h > 0) return h
  }
  return svg.clientHeight || 0
}

/** 到 DOM 上量每个系统的墨迹上下沿（viewBox 坐标）。svg 还没尺寸时返回 null。 */
export function measureRowInk(svg: SVGSVGElement, input: Pick<RowGapInput, 'placed' | 'reserve'>): RowInk | null {
  const box = svg.getBoundingClientRect()
  const vbHeight = viewBoxHeight(svg)
  if (box.height <= 0 || vbHeight <= 0) return null

  const byId = new Map<string, RowGapPlaced>()
  const lineNos: number[] = []
  for (const item of input.placed) {
    byId.set(item.id, item)
    if (item.line !== undefined && item.line !== null && !lineNos.includes(item.line)) lineNos.push(item.line)
  }
  lineNos.sort((a, b) => a - b)
  const lines = lineNos.length
  if (lines < 1) return null
  const lineTop = lineNos.map(no => Math.min(...input.placed
    .filter(item => item.line === no && !item.skip).map(item => item.y)))
  // 排版 y → 系统序号：顶在它上方（或齐平）的最后一个系统；在第一个系统上方的不归任何系统。
  const lineAt = (y: number) => {
    let index = -1
    for (let l = 0; l < lines; l++) if (lineTop[l] <= y + 0.5) index = l
    return index
  }
  const lineOfEntry = (entry: RowGapPlaced | undefined) => {
    if (!entry || entry.skip) return -1
    return entry.line !== undefined && entry.line !== null ? lineNos.indexOf(entry.line) : lineAt(entry.y)
  }
  const lineOfOwner = (owner: Element) =>
    lineOfEntry(byId.get(owner.getAttribute('data-measure-id') || owner.getAttribute('data-chord-measure') || ''))

  const svgTop = box.top
  const scale = box.height / vbHeight
  const toView = (screenY: number) => (screenY - svgTop) / scale

  const top = new Array<number>(lines).fill(Infinity)
  const bottom = new Array<number>(lines).fill(-Infinity)
  const topEl = new Array<Element | null>(lines).fill(null)
  const bottomEl = new Array<Element | null>(lines).fill(null)
  const mark = (line: number, y: number, b: number, el: Element | null) => {
    if (line < 0) return
    if (y < top[line]) { top[line] = y; topEl[line] = el }
    if (b > bottom[line]) { bottom[line] = b; bottomEl[line] = el }
  }

  // 先收带小节标记的墨迹和占位框——它们归属是确定的；零散元素等这一轮收完再按「离谁的墨迹近」分。
  const loose: { y: number; b: number; el: Element | null }[] = []
  const collect = (el: Element, cs: CSSStyleDeclaration, rect: DOMRect) => {
    if (el.tagName.toLowerCase() === 'text') {
      const ink = textInkTopBottom(el, cs, rect)
      if (ink) return { y: toView(ink.top), b: toView(ink.bottom) }
    }
    return { y: toView(rect.top), b: toView(rect.bottom) }
  }
  // 相邻两个系统的中点：竖向跨过中点的元素 = 上一行末音连到下一行首音的连线 / 延音线。
  // 这种桥接线画在上一行末小节的分组里、另一端跟着下一行走，若算作上一行的墨迹，行距每量一轮就再长一截
  //（2026-12-17《Waltz in A Minor》实测行距失控涨到几百）。它本身就是跨在留白里的，不算任何一行的墨迹。
  const mids: number[] = []
  for (let l = 0; l + 1 < lines; l++) mids.push((lineTop[l] + lineTop[l + 1]) / 2)
  const bridges = (item: { y: number; b: number }) => mids.some(mid => item.y < mid && mid < item.b)
  for (const el of Array.from(svg.querySelectorAll('*'))) {
    const tag = el.tagName.toLowerCase()
    if (!GRAPHIC.has(tag)) continue
    if (el.closest(OUTSIDE_SELECTOR) && !el.closest(OWNER_SELECTOR)) continue
    const owner = el.closest(OWNER_SELECTOR) as Element | null
    if (isTransient(el, owner)) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none') continue
    if (isTransparent(cs.fill) && isTransparent(cs.stroke)) continue
    const rect = el.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) continue
    const ink = collect(el, cs, rect)
    if (bridges(ink)) continue
    if (owner) mark(lineOfOwner(owner), ink.y, ink.b, el)
    else loose.push({ ...ink, el })
  }
  for (const item of input.reserve || []) mark(lineOfEntry(byId.get(item.id)), item.top, item.bottom, null)

  if (loose.length) {
    // 直接比「元素中心到各系统墨迹的距离」：挂在本系统里的元素，到本系统墨迹的距离不随行距变；
    // 挂在下一系统里的元素，到下一系统墨迹的距离同样不随行距变——比较结果与加高量无关，不会来回翻。
    const hasInk = top.map((_, l) => isFinite(top[l]) && isFinite(bottom[l]))
    for (const item of loose) {
      const c = (item.y + item.b) / 2
      let best = -1
      let bestDist = Infinity
      let bestAnchor = Infinity
      for (let l = 0; l < lines; l++) {
        if (!hasInk[l]) continue
        const dist = c < top[l] ? top[l] - c : c > bottom[l] ? c - bottom[l] : 0
        const anchor = Math.abs(lineTop[l] - c)
        if (dist < bestDist - 0.01 || (Math.abs(dist - bestDist) <= 0.01 && anchor < bestAnchor)) { bestDist = dist; bestAnchor = anchor; best = l }
      }
      if (best < 0) {
        // 一个带标记的小节都没量到（DOM 还没跟上排版）：退回按系统顶归属。
        best = lineAt(c)
        if (best < 0) best = 0
      }
      mark(best, item.y, item.b, item.el)
    }
  }
  return { lineNos, lineTop, top, bottom, topEl, bottomEl }
}

/** 返回每个系统新的行距加高量（viewBox 单位）；和 prevExtra 没有实质差别时返回 null。 */
export function measureRowGrowth(svg: SVGSVGElement, input: RowGapInput): number[] | null {
  const gap = input.gap ?? STUDIO_ROW_GAP
  const ink = measureRowInk(svg, input)
  if (!ink) return null
  const { lineTop, top, bottom } = ink
  const lines = lineTop.length
  // 逐个系统重新算：行数变少时不留上一轮多出来的尾巴。
  const next = input.prevExtra.slice(0, lines)
  while (next.length < lines) next.push(0)
  const changed: boolean[] = new Array(lines).fill(false)
  for (let l = lines; l < input.prevExtra.length; l++) if (input.prevExtra[l]) changed[changed.length - 1] = true
  for (let l = 0; l + 1 < lines; l++) {
    if (!isFinite(top[l + 1]) || !isFinite(bottom[l])) continue
    const step = lineTop[l + 1] - lineTop[l]
    const minStep = step - (input.prevExtra[l] || 0)
    const need = bottom[l] - lineTop[l] + lineTop[l + 1] - top[l + 1] + gap
    const grown = need > minStep + 0.5 ? Math.ceil((need - minStep) * 2) / 2 : 0
    if (Math.abs(grown - (input.prevExtra[l] || 0)) > 0.25) { next[l] = grown; changed[l] = true }
  }
  return changed.some(Boolean) ? next : null
}
