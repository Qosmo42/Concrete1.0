// 动画只用在「有东西变了」的时候，告诉用户看哪里。GSAP 由 index.html 先加载；没加载到就不动，功能照常。
const gsap = globalThis.gsap
const still = matchMedia('(prefers-reduced-motion: reduce)')
const EASE = 'power3.out'

// 依次浮现。结束后清掉行内样式，交还给样式表
function rise(targets, { y = 18, each = .06, delay = 0, duration = .55 } = {}) {
  const list = [...targets].filter(Boolean)
  if (!gsap || still.matches || !list.length || document.hidden) return
  gsap.from(list, { y, opacity: 0, duration, delay, stagger: each, ease: EASE, overwrite: 'auto', clearProps: 'transform,opacity' })
}
const all = (s, root = document) => root.querySelectorAll(s)

// 打开首页：先标题，再圆桌，最后输入区，引着视线走到要打字的地方
export function intro() {
  if (!gsap || still.matches || document.hidden || !document.querySelector('.fresh #hero')) return
  gsap.from('#hero', { scale: .94, opacity: 0, duration: 1, ease: EASE, clearProps: 'transform,opacity' })
  rise(all('.empty > *'), { each: .08 })
  rise([document.querySelector('.tray-frame')], { y: 28, delay: .14, duration: .7 })
}
// 换了会议或单问：标题和设置跟着换
export const modeChanged = () => { rise(all('.empty > *'), { y: 10, duration: .4 }); rise(all('#options > .field'), { y: 10, each: .04, duration: .4 }) }
export const optionsReady = () => rise(all('#options > *'), { y: 10, each: .05, duration: .45 })
export const editorShown = el => rise([el.querySelector('.palette')], { y: 24, duration: .5 })

// 一条消息重画之后，找出这次新出现的大块。第一次打开旧对话时不动
export function watch(el) {
  const has = s => el.querySelector(s)
  const before = { panes: has('.panes'), merge: has('.merge'), asks: new Set([...all('[data-answer=yes]', el)].map(b => b.dataset.ask)) }
  return () => {
    if (!before.panes && has('.panes')) rise(all('.pane', el), { y: 34, each: .12, duration: .7 }) // 议题发给了每一家
    if (!before.merge && has('.merge')) rise(all('.merge > section', el), { y: 20, each: .1, duration: .6 }) // 总结出来了
    for (const b of all('[data-answer=yes]', el)) if (!before.asks.has(b.dataset.ask)) rise([b.closest('.consent')], { y: 12, duration: .45 }) // 等你同意
  }
}
export const arrived = el => rise([el], { y: 20, duration: .5 })
