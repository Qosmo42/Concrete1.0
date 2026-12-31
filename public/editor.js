import { tr, english, statusText } from './i18n.js'
// 流程画布：一个框是一个 AI、一个对话，里面是它的任务队列，从上往下一个一个做。
// 从一个任务拉线到另一个 AI 的任务，后面的就等前面的做完。
import { drag as track, dragChip } from './drag.js'
import { esc } from './markdown.js'

const W = 340
const uid = () => crypto.randomUUID().slice(0, 8)
// 每个任务做完怎么确认，和 src/flows.js 的 CHECKS 对应。旧数据只有 confirm
const CHECKS = [['auto', '监工帮我确认'], ['me', '等我确认'], ['none', '不用确认']]
const checkOf = n => CHECKS.some(([v]) => v === n.check) ? n.check : n.confirm ? 'me' : 'auto'

// deps: api, attempt, notice, provider(id), getProviders(), getTurn(flowId), isLast(turn), start(flowId, text), renderLane(turn, steps, notYet), renderSupervisor(turn), mcpPicker(provider, chosen), replace(el, html), status(step), thumbs(files), onChange(flow), onDelete(id), stop()
export function createEditor(root, deps) {
  // selected：对话框里看哪个 AI；opened：展开了哪些任务
  let flow = null, view = { x: 40, y: 40, k: 1 }, undo = [], snapshot = '', selected = null, opened = new Set()
  let saveTimer = null, saving = Promise.resolve(), dirty = false
  const drafts = new Map()
  let runKey = ''

  root.innerHTML = `
    <div class="bar">
      <input data-name aria-label="${tr('流程名称')}" maxlength="60">
      <select data-flows aria-label="${tr('换一个流程')}"></select><button type="button" data-newflow>${tr('新建流程')}</button>
      <span class="hint" data-saved></span>
      <button type="button" data-do="undo">${tr('撤销')}</button>
      <button type="button" data-do="fit">${tr('看全部')}</button>
      <button type="button" data-do="delete"></button>
      <button type="button" class="primary" data-do="unhide">${tr('打开对话框')}</button>
    </div>
    <div class="stage">
      <div class="canvas"><div class="layer"><svg class="wires"><defs><marker id="arrow" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="13" markerHeight="13" markerUnits="userSpaceOnUse" orient="auto"><path d="M3,1.5 L10.5,6 L3,10.5"></path></marker></defs><g></g><path class="draft"></path></svg><div class="cuts"></div><div class="nodes"></div></div>
        <p class="blank hint">${tr('从下面拖一个 AI 上来，把任务排进它的队列。')}<br>${tr('要等另一个 AI 的结果，就从那个任务右边的圆点拉线过来。')}</p>
      <div class="palette"><span class="hint">${tr('拖到画布上')}</span><span data-chips></span><button type="button" class="chip" data-chip="">${tr('空白任务')}</button>
      <div class="seat" data-seat><span>${tr('监工')}</span><i class="dot"></i><select data-supervisor aria-label="${tr('监工')}"></select><span data-seat-tune></span><select data-approval aria-label="${tr('监工权限')}"><option value="ask">${tr('改流程先问我')}</option><option value="auto">${tr('自动批准')}</option><option value="step">${tr('每步等我批准')}</option></select><span class="hint" data-watch></span><button type="button" data-do="watch">${tr('看监工')}</button></div></div></div>
      <div class="grip" role="separator" aria-orientation="vertical" aria-label="${tr('拖动调整对话框宽度')}" tabindex="0"></div>
      <section class="drawer">
        <div class="drawer-bar"><b data-title></b><button type="button" data-do="back">${tr('返回')}</button><button type="button" data-do="side"></button><button type="button" data-do="hide">${tr('收起')}</button></div>
        <div class="feed" data-result></div>
        <form class="run" data-drop="run" data-drop-main><p class="notice" role="alert"></p><div data-run-tray></div><textarea rows="3" aria-label="${tr('这次的整体需求')}" data-attach="run"></textarea><div class="foot"><span data-run-pick></span><label class="draw" data-draw hidden><input type="checkbox">${tr('要画一张图')}</label><button data-fresh hidden>${tr('重新开始一轮')}</button><button type="button" data-do="stop" hidden>${tr('停止')}</button><button class="primary" data-run>${tr('运行')}</button></div></form>
      </section>
    </div>`
  const q = s => root.querySelector(s)
  const canvas = q('.canvas'), layer = q('.layer'), nodesEl = q('.nodes'), cuts = q('.cuts'), drawer = q('.drawer'), result = q('[data-result]'), stage = q('.stage'), grip = q('.grip')
  const byId = id => flow.nodes.find(n => n.id === id), agentOf = id => flow.agents.find(a => a.id === id)
  const queue = id => flow.nodes.filter(n => n.agent === id)
  // 同一家开了几个对话时编号：Claude、Claude 2
  const nameOf = (id, agents = flow.agents) => {
    const a = agents.find(x => x.id === id), same = agents.filter(x => x.provider === a?.provider)
    return !a?.provider ? tr('还没选 AI') : deps.provider(a.provider).name + (same.indexOf(a) > 0 ? ` ${same.indexOf(a) + 1}` : '')
  }
  const quote = title => english ? `“${title}”` : `「${title}」`
  const turn = () => flow && deps.getTurn(flow.id)
  // 这个 AI 在这次运行里的任务。旧的运行记录没记队列，按画布上归谁来算
  const stepsOf = (t, id) => (t?.steps ?? []).filter(s => (t.agents ? s.def.agent : byId(s.id)?.agent) === id)
  // 下面那个框这时候是做什么的：停止 | 回复监工的梳理 | 跑完了告诉监工哪里不对 | 新开一轮
  const modeOf = t => !t ? 'new' : t.status === 'running' ? 'stop' : t.phase === 'brief' ? (t.status === 'waiting' ? 'brief' : 'new') : t.supervisor ? 'follow' : 'new'

  // ---------- 对话框：左右可换，宽度可拖 ----------

  const panel = { w: 380, side: 'right', closed: false, ...JSON.parse(localStorage.getItem('roundtable-panel') || '{}') }
  const MIN = 280
  function drawPanel() {
    const max = Math.max(MIN, (stage.clientWidth || 1000) - 300), w = Math.min(max, Math.max(MIN, panel.w))
    stage.style.setProperty('--panel-w', `${w}px`)
    stage.dataset.side = panel.side
    stage.classList.toggle('closed', panel.closed)
    q('[data-do=side]').textContent = panel.side === 'right' ? tr('放到左边') : tr('放到右边')
    q('[data-do=unhide]').hidden = !panel.closed
    grip.setAttribute('aria-valuemin', MIN); grip.setAttribute('aria-valuemax', max); grip.setAttribute('aria-valuenow', w)
    return w
  }
  const keepPanel = () => { panel.w = drawPanel(); localStorage.setItem('roundtable-panel', JSON.stringify(panel)) }
  grip.addEventListener('pointerdown', e => {
    e.preventDefault()
    const w = drawPanel(), dir = panel.side === 'right' ? -1 : 1
    grip.classList.add('on')
    track(e, ev => { panel.w = w + (ev.clientX - e.clientX) * dir; drawPanel() }, () => { grip.classList.remove('on'); keepPanel() })
  })
  grip.addEventListener('keydown', e => {
    const step = { ArrowLeft: -24, ArrowRight: 24 }[e.key]
    if (!step) return
    e.preventDefault()
    panel.w = drawPanel() + step * (panel.side === 'right' ? -1 : 1); keepPanel()
  })
  addEventListener('resize', () => { if (flow) drawPanel() })
  const showPanel = () => { if (panel.closed) { panel.closed = false; keepPanel() } }

  // ---------- 保存和撤销 ----------

  const data = () => ({ name: flow.name, placeholder: flow.placeholder, supervisor: flow.supervisor ?? null, supervisorTune: flow.supervisorTune ?? null, approval: flow.approval ?? 'ask', agents: flow.agents, nodes: flow.nodes, edges: flow.edges })
  function commit(redraw = true) {
    const now = JSON.stringify(data())
    if (now !== snapshot) {
      undo.push(snapshot); if (undo.length > 100) undo.shift()
      snapshot = now; dirty = true
      q('[data-saved]').textContent = tr('正在保存')
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => save().catch(err => deps.notice(err.message)), 500)
    }
    if (redraw) draw()
    q('[data-do=undo]').disabled = !undo.length
  }
  function save() {
    clearTimeout(saveTimer)
    if (!dirty) return saving
    dirty = false
    const target = flow, body = data(), text = JSON.stringify(body)
    saving = saving.catch(() => {}).then(() => deps.api(`/api/flows/${target.id}`, JSON.parse(text))).then(saved => {
      deps.onChange({ ...target, ...saved })
      if (target === flow && !dirty) { if (flow.builtin) flow.edited = true; q('[data-saved]').textContent = tr('已保存'); drawDelete() }
    }, err => { if (target === flow) { dirty = true; q('[data-saved]').textContent = tr('没有保存') } throw err })
    return saving
  }
  function drawDelete() {
    const b = q('[data-do=delete]')
    b.textContent = flow.builtin ? tr('还原') : tr('删除流程')
    b.hidden = flow.builtin && !flow.edited
  }

  // ---------- 画 ----------

  // 线从框的哪一边出去，看对方在左还是在右；叠在一起时两头都走右边
  const path = (a, b) => { const d = Math.max(40, Math.abs(b.x - a.x) / 2); return `M${a.x},${a.y} C${a.x + d * a.dir},${a.y} ${b.x + d * b.dir},${b.y} ${b.x},${b.y}` }
  const rowOf = id => nodesEl.querySelector(`[data-node="${id}"]`)
  function sides(from, to) {
    const a = agentOf(byId(from).agent), b = agentOf(byId(to).agent)
    return b.x >= a.x + W ? [1, -1] : b.x + W <= a.x ? [-1, 1] : [1, 1]
  }
  function spot(id, dir, end) {
    const el = rowOf(id), a = agentOf(byId(id).agent), y = topOf(a) + el.offsetTop
    return { x: dir > 0 ? a.x + W : a.x, y: end === 'in' ? y + 25 : y + Math.max(25, el.offsetHeight - 22), dir }
  }
  // 箭头停在框外面一点
  const tip = p => ({ ...p, x: p.x + 3 * p.dir })
  const crossing = () => flow.edges.map((e, i) => ({ ...e, i })).filter(e => byId(e.from).agent !== byId(e.to).agent)
  function drawWires() {
    if (!flow) return
    const lines = crossing().map(e => { const [out, into] = sides(e.from, e.to); return { ...e, a: spot(e.from, out, 'out'), b: tip(spot(e.to, into, 'in')) } })
    const wires = lines.map(l => `<path data-edge="${l.from}>${l.to}" d="${path(l.a, l.b)}"></path>`).join('') + lines.map(l => `<circle cx="${l.a.x}" cy="${l.a.y}" r="7"></circle>`).join('')
    const g = q('.wires g')
    if (g._html !== wires) { g._html = wires; g.innerHTML = wires; flowing() }
    const x = lines.map(({ a, b, i, from, to }) => {
      const bend = a.dir === b.dir ? .75 * Math.max(40, Math.abs(b.x - a.x) / 2) * a.dir : 0
      return `<button type="button" class="cut" data-cut="${i}" style="left:${(a.x + b.x) / 2 + bend}px;top:${(a.y + b.y) / 2}px" aria-label="${tr('删除「')}${esc(byId(from).title)}${tr('」到「')}${esc(byId(to).title)}${tr('」的连线')}">×</button>`
    }).join('')
    if (cuts._html !== x) { cuts._html = x; cuts.innerHTML = x }
  }
  // 结果正往哪个任务送，那条线就流动
  function flowing() {
    const at = id => turn()?.steps.find(s => s.id === id)?.status
    for (const p of q('.wires g').querySelectorAll('path')) p.classList.toggle('flowing', at(p.dataset.edge.split('>')[1]) === 'running')
  }
  // 框变高变矮，连线跟着动
  const watchSize = new ResizeObserver(() => { if (flow) { settle(); drawWires() } })
  // 上面的框变高了，下面的自动让开。只是显示时让，存的位置不变，框收起来又会回去
  const shown = new Map(), topOf = a => shown.get(a.id) ?? a.y
  function settle(moving) {
    const boxes = flow.agents.map((a, i) => ({ a, el: nodesEl.children[i] })).filter(b => b.el).sort((p, n) => p.a.y - n.a.y), done = []
    shown.clear()
    for (const { a, el } of boxes) {
      let y = a.y
      if (a.id !== moving) for (const d of done) if (d.a.id !== moving && Math.abs(d.a.x - a.x) < W && y < d.end + 28) y = d.end + 28
      shown.set(a.id, y); place(el, a)
      done.push({ a, end: y + el.offsetHeight }); done.sort((p, n) => p.end - n.end)
    }
  }

  // 任务下面那行小字：等谁、怎么确认、有什么特别的
  function metaOf(n) {
    const mine = queue(n.agent), before = mine[mine.indexOf(n) - 1]
    const waits = flow.edges.filter(e => e.to === n.id).map(e => byId(e.from))
    const own = waits.filter(p => p.agent === n.agent), others = waits.filter(p => p.agent !== n.agent)
    const parts = [
      ...others.map(p => `${tr('等')} ${nameOf(p.agent)}${english ? ' ' : ''}${quote(p.title)}`),
      ...own.map(p => p === before ? tr('要用上一个的结果') : `${tr('等')}${english ? ' ' : ''}${quote(p.title)}`),
    ]
    if (!parts.length) parts.push(before ? tr('不用等别的任务') : tr('最先开始'))
    if (n.image) parts.push(tr('出图'))
    if (n.browser) parts.push('Chrome')
    if (n.mcpServers.length) parts.push(n.mcpServers.join(english ? ', ' : '、'))
    parts.push({ me: tr('等我确认'), none: tr('不用确认'), auto: flow.supervisor ? tr('监工检查') : '' }[checkOf(n)])
    return parts.filter(Boolean).join(' · ')
  }
  // 展开后才看得到的设置
  function moreHtml(n) {
    const p = n.provider && deps.provider(n.provider), caps = p?.capabilities ?? {}
    const waits = flow.edges.map((e, i) => ({ ...e, i })).filter(e => e.to === n.id)
    const free = flow.nodes.filter(x => x !== n && !waits.some(e => e.from === x.id) && !leadsTo(n.id, x.id))
    return `<textarea data-f="prompt" rows="3" placeholder="${tr('任务简介：要做什么，做成什么样')}" aria-label="${tr('任务简介')}">${esc(n.prompt)}</textarea>
      <div class="set waits"><span>${tr('先等')}</span>${waits.map(e => `<span class="wait">${esc(byId(e.from).title)}<button type="button" class="x" data-cut="${e.i}" aria-label="${tr('不用等')} ${esc(byId(e.from).title)}">×</button></span>`).join('')}${free.length ? `<select data-wait aria-label="${tr('要等哪个任务做完')}"><option value="">${waits.length ? tr('再加一个') : tr('不用等，可以加')}</option>${free.map(x => `<option value="${x.id}">${esc(nameOf(x.agent))} · ${esc(x.title)}</option>`).join('')}</select>` : ''}</div>
      <label class="set" title="${flow.supervisor ? '' : tr('还没有监工：选「监工帮我确认」的任务做完会直接往下走')}"><span>${tr('做完')}</span><select data-f="check" aria-label="${tr('做完怎么确认')}">${CHECKS.map(([v, label]) => `<option value="${v}" ${v === checkOf(n) ? 'selected' : ''}>${tr(label)}</option>`).join('')}</select></label>
      ${caps.imageOutput || n.image ? `<label class="tick"><input type="checkbox" data-f="image" ${n.image ? 'checked' : ''}>${tr('要画一张图')}</label>` : ''}
      ${p ? `${caps.browser || n.browser ? `<label class="tick"><input type="checkbox" data-f="browser" ${n.browser ? 'checked' : ''}>${tr('可以用 Chrome（每次先问你）')}</label>` : ''}${deps.mcpPicker(n.provider, n.mcpServers)}` : ''}
      <button type="button" class="plain drop" data-remove>${tr('删除任务')}</button>`
  }
  function taskHtml(n, i) {
    const open = opened.has(n.id)
    return `<div class="task ${open ? 'open' : ''}" data-node="${n.id}"><button type="button" class="port" aria-label="${tr('从这里拉线到下一个任务')}" title="${tr('按住拉到另一个任务，它就会等这个做完')}"></button>
      <div class="head"><span class="num" data-num="${i + 1}">${i + 1}</span><input data-f="title" value="${esc(n.title)}" placeholder="${tr('任务名称')}" aria-label="${tr('任务名称，按回车改名')}" title="${tr('双击改名')}" maxlength="60" readonly><button type="button" class="fold" data-fold aria-expanded="${open}" aria-label="${open ? tr('收起设置') : tr('展开设置')}"></button><button type="button" class="handle" aria-label="${tr('拖动调整先后，也可以按上下方向键')}" title="${tr('拖动调整先后，也可以拖到别的 AI 那里')}"></button></div>
      <p class="meta">${esc(metaOf(n))}</p>
      ${open ? `<div class="more">${moreHtml(n)}</div>` : n.prompt.trim() ? '' : `<p class="todo">${tr('还没写任务简介')}</p>`}
      <div class="live"></div></div>`
  }
  function boxHtml(a) {
    const p = a.provider && deps.provider(a.provider), list = queue(a.id)
    const options = deps.getProviders()
    return `<div class="top ${p ? '' : 'none'}">${p ? `<i class="dot ${esc(p.id)}"></i>` : ''}<select data-f="provider" aria-label="${tr('谁来做')}"><option value="">${tr('把 AI 拖到这里')}</option>${options.map(x => `<option value="${esc(x.id)}" ${x.id === a.provider ? 'selected' : ''}>${esc(x.id === a.provider ? nameOf(a.id) : x.name)}</option>`).join('')}${p && !options.some(x => x.id === p.id) ? `<option value="${esc(p.id)}" selected>${esc(p.name)}</option>` : ''}</select>${p ? deps.tuner(p.id, a) : ''}<button type="button" class="x" data-drop-agent aria-label="${tr('去掉这个 AI 和它的任务')}" title="${tr('去掉这个 AI 和它的任务')}">×</button></div>
      <p class="about"></p>
      <div class="tasks">${list.map(taskHtml).join('')}</div>
      <button type="button" class="add" data-add-task>${tr('加任务')}</button>`
  }
  // 框上面那句话：这条队列现在怎么样
  function aboutOf(a, t) {
    const list = queue(a.id), steps = stepsOf(t, a.id).filter(s => byId(s.id)), n = list.length
    const nth = s => english ? `task ${list.findIndex(x => x.id === s.id) + 1}` : `第 ${list.findIndex(x => x.id === s.id) + 1} 个`
    const at = v => steps.find(s => s.status === v)
    const asking = steps.find(s => s.asks?.length), run = at('running'), stop = at('waiting'), bad = at('error')
    const why = a.split && a.why ? `${tr('另开一个对话：')}${a.why}` : ''
    if (asking) return english ? `Needs your reply on ${nth(asking)}` : `${nth(asking)}在等你回答`
    if (run) {
      const late = steps.find(s => s.status === 'pending' && steps.indexOf(s) < steps.indexOf(run)) ?? (stop && steps.indexOf(stop) < steps.indexOf(run) ? stop : null)
      return !late ? (english ? `Working on ${nth(run)}` : `正在做${nth(run)}`)
        : late.status === 'waiting' ? (english ? `${nth(late)} awaits your approval, doing ${nth(run)}` : `${nth(late)}等你确认，先做${nth(run)}`)
        : english ? `${nth(late)} is still waiting, doing ${nth(run)} first` : `${nth(late)}还在等别人，先做${nth(run)}`
    }
    if (stop) return english ? `Paused at ${nth(stop)}, awaiting your approval` : `停在${nth(stop)}，等你确认`
    if (bad) return english ? `${nth(bad)} failed` : `${nth(bad)}出错了`
    if (steps.length && steps.every(s => s.status === 'done') && steps.length === n) return english ? 'All done' : n > 1 ? `${n} 个都做完了` : '做完了'
    if (why) return why
    if (t && ['running', 'waiting'].includes(t.status) && t.phase !== 'brief' && steps.length) return tr('还没轮到')
    if (!a.provider) return tr('选一个 AI 来做')
    return !n ? tr('还没有任务') : n === 1 ? tr('1 个任务') : english ? `${n} tasks, in order, in one chat` : `同一个对话，${n} 个任务按顺序做`
  }
  function drawSeat() {
    const id = flow.supervisor ?? ''
    q('[data-supervisor]').innerHTML = `<option value="">${tr('把 AI 拖到这里')}</option>${deps.getProviders().map(a => `<option value="${esc(a.id)}" ${a.id === id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}`
    q('[data-seat] .dot').className = `dot ${id}`
    q('[data-seat] .dot').hidden = !id
    q('[data-seat-tune]').innerHTML = id ? deps.tuner(id, flow.supervisorTune) : ''
    q('[data-seat]').classList.toggle('none', !id)
    const approval = q('[data-approval]')
    approval.hidden = !id
    approval.value = flow.approval ?? 'ask'
    approval.title = { ask: tr('监工先把流程排到画布上，你看过点开始才开始'), auto: tr('监工改好流程就直接开始，有问题要问时才等你'), step: tr('每个任务检查完都停下来，等你点确认再做下一个') }[approval.value]
  }
  const place = (el, a) => { el.style.transform = `translate(${a.x}px,${topOf(a)}px)` }
  function draw() {
    const on = nodesEl.contains(document.activeElement) && document.activeElement
    const focus = on && [on.closest('[data-node]')?.dataset.node, on.closest('.box').dataset.agent, on.dataset.f, on.className]
    watchSize.disconnect()
    nodesEl.innerHTML = ''
    for (const a of flow.agents) {
      const el = document.createElement('div')
      el.className = 'box'; el.dataset.agent = a.id; el.style.width = `${W}px`
      el.innerHTML = boxHtml(a)
      place(el, a)
      nodesEl.append(el); watchSize.observe(el)
    }
    if (focus) {
      const home = nodesEl.querySelector(focus[0] ? `[data-node="${focus[0]}"]` : `[data-agent="${focus[1]}"]`)
      const again = home?.querySelector(focus[2] ? `[data-f="${focus[2]}"]` : focus[3] ? `.${focus[3].trim().split(/\s+/).join('.')}` : '.none-such')
      again?.focus({ preventScroll: true })
    }
    q('.blank').hidden = flow.agents.length > 0
    drawSeat()
    live()
    settle()
    drawWires()
  }
  const move = () => {
    layer.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`
    canvas.style.backgroundPosition = `${view.x}px ${view.y}px`
    canvas.style.backgroundSize = `${24 * view.k}px ${24 * view.k}px`
  }
  function fit() {
    const box = canvas.getBoundingClientRect(), els = [...nodesEl.children]
    if (!els.length) view = { x: 40, y: 40, k: 1 }
    else {
      const boxes = flow.agents.map((a, i) => ({ x: a.x, y: topOf(a), b: topOf(a) + els[i].offsetHeight }))
      const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y))
      const w = Math.max(...boxes.map(b => b.x)) + W - x0, h = Math.max(...boxes.map(b => b.b)) - y0, foot = q('.palette').offsetHeight + 30
      // 手机上全塞进来会小得看不清，就从第一个框看起，左右滑
      const k = box.width < 600 ? Math.min(.8, (box.width - 48) / W) : Math.max(.3, Math.min(1, (box.width - 48) / w, (box.height - foot - 40) / h))
      view = { k, x: Math.max(24, (box.width - w * k) / 2) - x0 * k, y: (box.width < 600 ? 14 : 28) - y0 * k }
    }
    move()
  }

  // 结果面板打开后画布变窄，把正在看的那个框移回看得见的地方
  function reveal(id) {
    const el = nodesEl.querySelector(`[data-agent="${id}"]`)
    if (!el) return
    const r = el.getBoundingClientRect(), c = canvas.getBoundingClientRect(), gap = 24
    if (r.right > c.right - gap) view.x -= r.right - c.right + gap
    if (r.left < c.left + gap) view.x += c.left + gap - r.left
    const low = c.bottom - q('.palette').offsetHeight - 30 // 底下有工具条
    if (r.bottom > low) view.y -= Math.min(r.bottom - low, Math.max(0, r.top - c.top - gap))
    if (r.top < c.top + gap) view.y += c.top + gap - r.top
    move()
  }

  // 运行时的状态直接显示在任务方块上；不重画方块，正在打的字不受影响
  const seenAsks = new Set()
  let goal = '' // 打开对话后滚到哪个任务
  function see(step) {
    const id = byId(step)?.agent ?? turn()?.steps.find(s => s.id === step)?.def.agent
    if (!agentOf(id)) return
    selected = id; goal = step; showPanel()
  }
  // 正在看的这次运行能不能直接接着加任务：是最新一次，而且已经开始跑了
  const joins = (t, a) => Boolean(t?.agents?.some(x => x.id === a.id) && t.phase !== 'brief' && deps.isLast(t))
  function live() {
    if (!flow || root.hidden) return
    const t = turn()
    // 有任务要问用户、要用网页：自动打开对话框，让用户看到
    for (const s of t?.steps ?? []) for (const a of s.asks ?? []) if (!seenAsks.has(a.id)) { seenAsks.add(a.id); see(s.id) }
    for (const box of nodesEl.children) {
      const a = agentOf(box.dataset.agent), about = box.querySelector('.about'), say = aboutOf(a, t)
      if (about.textContent !== say) about.textContent = say
      box.classList.toggle('selected', selected === a.id)
      for (const el of box.querySelectorAll('.task')) {
        const s = t?.steps.find(s => s.id === el.dataset.node), asks = s?.asks?.length
        el.dataset.status = asks ? 'waiting' : s?.status ?? ''
        const num = el.querySelector('.num'), mark = s?.status === 'done' ? '' : num.dataset.num
        if (num.textContent !== mark) num.textContent = mark
        const show = s && (s.text || s.error || s.history || asks || s.trace?.length)
        const button = !show ? '' : `<button type="button" data-show title="${esc((s.status === 'error' ? statusText(s.error) : s.text ?? '').replace(/[*#`>|]/g, '').replace(/\s+/g, ' ').slice(0, 80))}">${asks ? (s.asks.some(a => a.questions) ? tr('去回答') : tr('查看请求')) : s.status === 'waiting' ? tr('查看并确认') : s.status === 'running' ? tr('看过程') : tr('看结果')}</button>`
        const html = !s || (s.status === 'pending' && !show) ? '' : `<div class="foot"><div class="who ${s.status}">${deps.status(s)}${s.status === 'done' && s.review ? `<span>${s.review.pass ? tr('合格') : tr('没通过')}</span>` : ''}</div>${button}</div>${s.files?.length ? deps.thumbs(s.files) : ''}${s.status === 'error' ? `<p class="error">${esc(statusText(s.error) ?? '')}</p>` : ''}`
        const live = el.querySelector('.live')
        if (live._html !== html) { live._html = html; live.innerHTML = html }
      }
    }
    flowing()
    const busy = t?.status === 'running', mine = selected && agentOf(selected), mode = mine ? 'queue' : modeOf(t)
    const b = q('[data-run]')
    b.textContent = mine ? tr('加进队列') : busy ? tr('停止') : mode === 'brief' ? tr('回复监工') : mode === 'follow' ? tr('交给监工') : t && ['error', 'cancelled'].includes(t.status) ? tr('重新运行') : flow.supervisor ? tr('先和监工梳理') : tr('运行')
    b.classList.toggle('primary', Boolean(mine) || !busy)
    q('[data-do=stop]').hidden = !(mine && busy)
    const draws = mine && deps.provider(mine.provider)?.capabilities?.imageOutput
    q('[data-draw]').hidden = !draws
    // 还没运行时加的任务只写到画布上，附件要等运行时才有地方放
    q('[data-run-files]').hidden = Boolean(mine) && !joins(t, mine)
    q('[data-fresh]').hidden = !['brief', 'follow'].includes(mode)
    text.placeholder = mine ? (english ? `Add a task for ${nameOf(mine.id)}. It goes to the end of the queue` : `给 ${nameOf(mine.id)} 加一个任务，会排在队列最后`) : mode === 'brief' ? tr('回答监工的问题，或者补充要求') : mode === 'follow' ? tr('告诉监工要跳过、增加、改派或重做哪些任务') : flow.placeholder || tr('这次的整体需求（可不填，每个任务都会看到）')
    const watching = t?.brief || t?.report || t?.supervisor
    q('[data-do=watch]').hidden = !watching
    const checking = t?.steps.filter(s => s.status === 'running' && s.progress?.startsWith('监工'))
    q('[data-watch]').textContent = !watching ? (flow.supervisor ? tr('先梳理需求，再检查每个任务') : tr('可不选'))
      : t.phase === 'brief' ? (t.status === 'waiting' ? tr('等你确认需求') : t.status === 'running' ? tr('正在梳理需求') : '')
      : checking.length ? `${tr('正在检查「')}${checking.map(s => s.title).join(english ? '”, “' : '」「')}${english ? '”' : '」'}` : t.report?.status === 'running' ? tr('正在写总结') : ''
    q('[data-title]').textContent = mine ? (english ? `Chat with ${nameOf(mine.id)}` : `${nameOf(mine.id)} 的对话`) : flow.supervisor || watching ? tr('和监工的对话') : tr('这次要做什么')
    q('[data-do=back]').hidden = !mine
    drawer.dataset.turn = t?.id ?? ''
    const html = mine ? deps.renderLane(t, stepsOf(t, mine.id), queue(mine.id).filter(n => !t?.steps.some(s => s.id === n.id)))
      : watching ? `<p class="mine">${esc(t.text)}</p>${deps.chips(t.files)}${deps.renderSupervisor(t)}`
      : `<p class="hint">${flow.supervisor ? tr('在下面说说你想做什么。监工会先和你梳理清楚，你同意后才开始。') : tr('在下面写这次的整体需求，然后运行。点任务上的「看结果」，会显示那个 AI 的整个对话。')}</p>`
    if (result._html !== html) { result._html = html; deps.replace(result, html) }
    if (goal) { const el = result.querySelector(`[data-step="${goal}"]`); if (el) { result.scrollTop += el.getBoundingClientRect().top - result.getBoundingClientRect().top - 8; goal = '' } }
  }

  // ---------- 拖动 ----------

  const world = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k } }
  const taskAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('.task')
  const drag = (e, onMove, onEnd) => { e.preventDefault(); track(e, onMove, onEnd) }
  const mark = el => { for (const n of nodesEl.querySelectorAll('.box, .task')) n.classList.toggle('target', n === el) }

  const blank = agent => ({ id: uid(), title: `${tr('任务')} ${flow.nodes.length + 1}`, prompt: '', agent: agent.id, provider: agent.provider, image: false, check: 'auto', confirm: false, browser: false, mcpServers: [] })
  // 加到队列最后，默认接着上一个做，不想等可以在任务里去掉
  function addTask(id, extra = {}) {
    const a = agentOf(id), last = queue(id).at(-1), n = { ...blank(a), ...extra }
    flow.nodes.push(n)
    if (last) flow.edges.push({ from: last.id, to: n.id })
    if (!extra.prompt) opened.add(n.id)
    commit()
    if (!extra.prompt) rowOf(n.id).querySelector('textarea').focus({ preventScroll: true })
    reveal(id)
    return n
  }
  // 新开一个 AI（一个新对话），带一个空任务
  function addAgent(provider, at) {
    const right = Math.max(...flow.agents.map(a => a.x + W)), pos = at ?? (flow.agents.length ? { x: right + 64, y: Math.min(...flow.agents.map(a => a.y)) } : { x: 40, y: 40 })
    const a = { id: uid(), provider: provider || null, x: Math.round(pos.x), y: Math.round(pos.y), ...(provider && flow.agents.some(x => x.provider === provider) && { split: 'parallel' }) }
    flow.agents.push(a)
    const n = addTask(a.id)
    nodesEl.querySelector(`[data-agent="${a.id}"]`).classList.add('born')
    return n
  }
  // 把任务挪到某条队列的第几个。队列里反过来的先后关系去掉，不然会互相等
  function moveTask(id, agent, at) {
    const n = byId(id), rest = flow.nodes.filter(x => x !== n), to = rest.filter(x => x.agent === agent), next = to[at]
    if (n.agent !== agent) adapt(n, agentOf(agent))
    rest.splice(next ? rest.indexOf(next) : to.length ? rest.indexOf(to.at(-1)) + 1 : rest.length, 0, n)
    flow.nodes = rest
    const place = x => flow.nodes.indexOf(byId(x))
    flow.edges = flow.edges.filter(e => byId(e.from).agent !== byId(e.to).agent || place(e.from) < place(e.to))
    commit()
  }
  // 任务换了一家来做：去掉那家做不到的选项。两家配置的 MCP 不一样，只留新的这家也有的
  function adapt(n, a) {
    const p = a.provider ? deps.provider(a.provider) : {}, caps = p.capabilities ?? {}, has = new Set((p.mcpServers ?? []).map(m => m.id))
    n.agent = a.id; n.provider = a.provider
    if (!caps.imageOutput) n.image = false
    if (!caps.browser) n.browser = false
    n.mcpServers = n.mcpServers.filter(m => has.has(m))
  }
  // 换了一家，模型和强度跟着换成那家的
  function seatTo(id) { if (id !== flow.supervisor) flow.supervisorTune = undefined; flow.supervisor = id; commit() }
  function assign(id, provider) {
    const a = agentOf(id)
    if (a.provider === (provider || null)) return
    a.provider = provider || null
    a.model = a.effort = undefined
    for (const n of queue(id)) adapt(n, a)
    commit()
  }
  // 从 from 顺着连线能不能走到 to
  function leadsTo(from, to) {
    const todo = [from], seen = new Set()
    while (todo.length) {
      const id = todo.pop()
      if (id === to) return true
      if (!seen.has(id)) { seen.add(id); todo.push(...flow.edges.filter(e => e.from === id).map(e => e.to)) }
    }
    return false
  }
  function connect(from, to) {
    if (from === to || flow.edges.some(e => e.from === from && e.to === to)) return
    if (leadsTo(to, from)) return deps.notice(tr('这样连会绕成一个圈，后面的任务不能反过来连到前面'))
    deps.notice('')
    flow.edges.push({ from, to })
    commit()
  }

  let folding = 0
  function fold(id, open = !opened.has(id)) {
    if (!byId(id)) return
    open ? opened.add(id) : opened.delete(id)
    draw()
  }
  // 按住右边的六个点：在队列里上下挪，或者挪到别的 AI 那里
  function dragTask(e, row) {
    const id = row.dataset.node, line = Object.assign(document.createElement('div'), { className: 'gap' })
    let to = null
    row.classList.add('lifted')
    drag(e, ev => {
      const box = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.box')
      if (!box) { to = null; return line.remove() }
      const rows = [...box.querySelectorAll('.task')].filter(x => x !== row)
      const i = rows.findIndex(x => { const r = x.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2 })
      to = { agent: box.dataset.agent, at: i < 0 ? rows.length : i }
      const list = box.querySelector('.tasks'), before = i < 0 ? null : rows[i]
      if (line.parentNode !== list || line.nextSibling !== before) list.insertBefore(line, before)
    }, (ev, ok) => { row.classList.remove('lifted'); line.remove(); if (ok && to) moveTask(id, to.agent, to.at) })
  }
  root.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    const chip = e.target.closest('[data-chip]')
    if (chip) {
      const id = chip.dataset.chip, seat = q('[data-seat]')
      return dragChip(e, chip, {
        hover(el) { mark(id ? el?.closest('.box') : null); seat.classList.toggle('target', Boolean(id && el?.closest('[data-seat]'))) },
        onDrop(el, ev) {
          const hit = el?.closest('.box')
          if (id && el?.closest('[data-seat]')) seatTo(id)
          else if (hit && id) assign(hit.dataset.agent, id)
          else if (!hit && canvas.contains(el) && !el.closest('.palette')) { const p = world(ev); addAgent(id, { x: p.x - W / 2, y: p.y - 26 }) }
        },
      })
    }
    if (!canvas.contains(e.target)) return
    const el = e.target.closest('.box'), row = e.target.closest('.task')
    if (e.target.closest('.port')) {
      const id = row.dataset.node, draft = q('.draft'), start = spot(id, 1, 'out')
      return drag(e, ev => {
        const p = world(ev), dir = p.x >= start.x - W / 2 ? 1 : -1
        draft.setAttribute('d', path({ ...start, x: dir > 0 ? start.x : start.x - W, dir }, { ...p, dir: -dir }))
        const hit = taskAt(ev); mark(hit !== row ? hit : null)
      }, (ev, ok) => {
        draft.removeAttribute('d'); mark(null)
        const hit = ok && taskAt(ev)?.dataset.node
        if (hit) connect(id, hit)
      })
    }
    if (e.target.closest('.handle')) return dragTask(e, row)
    if (e.target.closest('.palette')) return
    // 名字平时按住就是拖动，双击才改
    if (e.target.closest('input:not([data-f=title][readonly]), textarea, select, button, label, summary, a')) return
    document.activeElement?.blur()
    if (el) {
      const a = agentOf(el.dataset.agent), from = world(e), x = a.x, y = topOf(a)
      let moved = false
      return drag(e, ev => {
        moved ||= Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 4
        if (!moved) return
        el.classList.add('moving')
        const p = world(ev); a.x = Math.round(x + p.x - from.x); a.y = Math.round(y + p.y - from.y); settle(a.id); drawWires()
      }, () => {
        el.classList.remove('moving')
        if (moved) { settle(); drawWires(); return commit(false) }
        // 没拖动就是点了一下：点任务展开或收起。双击是改名，第二下不算
        if (row && e.target.closest('.head, .meta, .todo') && e.detail < 2) { clearTimeout(folding); folding = setTimeout(() => fold(row.dataset.node), 220) }
      })
    }
    const { x, y } = view
    drag(e, ev => { view.x = x + ev.clientX - e.clientX; view.y = y + ev.clientY - e.clientY; move() }, () => {})
  })
  canvas.addEventListener('wheel', e => {
    if (e.target.closest('.mcp > div')) return
    if (e.target.matches('textarea') && document.activeElement === e.target && !e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    if (e.ctrlKey || e.metaKey) {
      const p = world(e), k = Math.min(1.6, Math.max(.3, view.k * Math.exp(-e.deltaY * .01)))
      view.x += p.x * (view.k - k); view.y += p.y * (view.k - k); view.k = k
    } else { view.x -= e.deltaX; view.y -= e.deltaY }
    move()
  }, { passive: false })

  // ---------- 编辑 ----------

  const rename = el => { el.readOnly = false; el.focus(); el.select() }
  nodesEl.addEventListener('dblclick', e => { if (e.target.matches('[data-f=title][readonly]')) { clearTimeout(folding); rename(e.target) } })
  nodesEl.addEventListener('keydown', e => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!step || !e.target.matches('.handle')) return
    e.preventDefault()
    const n = byId(e.target.closest('.task').dataset.node), at = queue(n.agent).indexOf(n) + step
    if (at >= 0 && at < queue(n.agent).length) moveTask(n.id, n.agent, at)
  })
  nodesEl.addEventListener('keydown', e => {
    if (!e.target.matches('[data-f=title]') || e.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter') { e.preventDefault(); e.target.readOnly ? rename(e.target) : e.target.blur() }
    if (e.key === 'Escape' && !e.target.readOnly) e.target.blur()
  })
  nodesEl.addEventListener('focusout', e => { if (e.target.matches('[data-f=title]')) e.target.readOnly = true })

  const row = n => { rowOf(n.id).querySelector('.meta').textContent = metaOf(n) }
  root.addEventListener('input', e => {
    if (e.target.matches('[data-name]')) { flow.name = e.target.value; return }
    const f = e.target.dataset.f, n = f && byId(e.target.closest('.task')?.dataset.node)
    if (f === 'title' || f === 'prompt') n[f] = e.target.value
    // 打字时先标记要保存，真正的撤销点在离开输入框时才记
    if (f === 'title' || f === 'prompt') { dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(() => save().catch(err => deps.notice(err.message)), 800) }
  })
  root.addEventListener('change', e => {
    if (e.target.matches('[data-flows]')) return e.target.value && deps.openFlow(e.target.value)
    if (e.target.matches('[data-name]')) return commit(false)
    if (e.target.matches('[data-supervisor]')) return seatTo(e.target.value || null)
    if (e.target.matches('[data-approval]')) { flow.approval = e.target.value; return commit() }
    const picker = e.target.closest('.task [data-mcp]')
    if (picker) {
      const n = byId(picker.closest('.task').dataset.node)
      n.mcpServers = [...picker.querySelectorAll('input:checked')].map(i => i.value)
      picker.querySelector('summary').textContent = deps.mcpLabel(n.provider, n.mcpServers)
      row(n)
      return commit(false)
    }
    if (e.target.matches('[data-wait]')) return e.target.value && connect(e.target.value, e.target.closest('.task').dataset.node)
    const { tune } = e.target.dataset
    if (tune) {
      const el = e.target.closest('.box')
      if (el) agentOf(el.dataset.agent)[tune] = e.target.value
      else flow.supervisorTune = { ...flow.supervisorTune, [tune]: e.target.value }
      return commit(false)
    }
    const f = e.target.dataset.f
    if (!f) return
    if (f === 'provider') return assign(e.target.closest('.box').dataset.agent, e.target.value)
    const n = byId(e.target.closest('.task').dataset.node)
    if (['image', 'browser'].includes(f)) n[f] = e.target.checked
    if (f === 'check') { n.check = e.target.value; n.confirm = n.check === 'me' }
    if (f === 'image' && n.image) { n.check = 'me'; n.confirm = true }
    // 改了名字，别的任务那行「等谁」也要跟着变
    commit(['image', 'title'].includes(f))
    if (flow && f !== 'image' && f !== 'title') row(n)
  })
  root.addEventListener('click', e => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.chip !== undefined) {
      // 这家已经在画布上：排进它的队列。要另开一个对话就拖上来
      const id = b.dataset.chip, mine = id ? flow.agents.find(a => a.provider === id) : null
      return mine ? addTask(mine.id) : reveal(addAgent(id).agent)
    }
    if (b.dataset.addTask !== undefined) return addTask(b.closest('.box').dataset.agent)
    if (b.dataset.fold !== undefined) return fold(b.closest('.task').dataset.node)
    if (b.dataset.cut) { flow.edges.splice(Number(b.dataset.cut), 1); return commit() }
    const drop = gone => {
      flow.nodes = flow.nodes.filter(n => !gone.has(n.id))
      flow.edges = flow.edges.filter(x => !gone.has(x.from) && !gone.has(x.to))
    }
    if (b.dataset.remove !== undefined) {
      const n = byId(b.closest('.task').dataset.node), mine = queue(n.agent), i = mine.indexOf(n)
      // 队列中间去掉一个，前后接上
      const link = mine[i - 1] && mine[i + 1] && flow.edges.some(x => x.from === mine[i - 1].id && x.to === n.id) && flow.edges.some(x => x.from === n.id && x.to === mine[i + 1].id)
      drop(new Set([n.id]))
      if (link && !flow.edges.some(x => x.from === mine[i - 1].id && x.to === mine[i + 1].id)) flow.edges.push({ from: mine[i - 1].id, to: mine[i + 1].id })
      return commit()
    }
    if (b.dataset.dropAgent !== undefined) {
      const { agent } = b.closest('.box').dataset
      drop(new Set(queue(agent).map(n => n.id)))
      flow.agents = flow.agents.filter(a => a.id !== agent)
      if (selected === agent) selected = null
      return commit()
    }
    if (b.dataset.show !== undefined) { see(b.closest('.task').dataset.node); live(); return reveal(selected) }
    const what = b.dataset.do
    if (what === 'back') { selected = null; live() }
    if (what === 'stop') deps.attempt(() => deps.stop())
    if (what === 'side') { panel.side = panel.side === 'right' ? 'left' : 'right'; keepPanel() }
    if (what === 'hide') { panel.closed = true; keepPanel() }
    if (what === 'unhide') { panel.closed = false; keepPanel(); text.focus() }
    if (what === 'watch') { selected = null; showPanel(); live() }
    if (what === 'fit') fit()
    if (what === 'undo') undoLast()
    if (what === 'delete') {
      const { id } = flow
      deps.attempt(async () => {
        if (!await (flow.builtin ? deps.sure(tr('还原成自带的样子？你在这个流程上的改动会丢掉。'), '', tr('还原'), true) : deps.sure(`${tr('删除「')}${flow.name}${english ? '”?' : '」？'}`, '', tr('删除'), true)) || flow?.id !== id) return
        clearTimeout(saveTimer); dirty = false
        await saving.catch(() => {}); await deps.api(`/api/flows/${id}/delete`, {}); await deps.onDelete(id) })
    }
  })
  function undoLast() {
    if (!undo.length) return
    const prev = undo.pop()
    Object.assign(flow, JSON.parse(prev))
    q('[data-name]').value = flow.name
    snapshot = '' ; commit(); undo.pop()
    q('[data-do=undo]').disabled = !undo.length
  }
  root.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey && !e.target.matches('input, textarea')) { e.preventDefault(); undoLast() }
  })
  const text = q('.run textarea')
  text.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); if (selected || turn()?.status !== 'running') q('.run').requestSubmit(q('[data-run]')) }
  })
  let starting = false
  // 给正在看的这个 AI 加一个任务。跑着就直接排进这次运行，没跑就写到画布上
  async function enqueue(t, a) {
    const say = text.value, box = q('[data-draw] input'), image = !q('[data-draw]').hidden && box.checked
    if (joins(t, a)) {
      await save()
      await deps.reply(t, 'enqueue', say, runKey, { agent: a.id, image })
    } else {
      if (!say.trim()) return text.focus()
      addTask(a.id, { title: say.trim().split('\n')[0].slice(0, 24), prompt: say.trim(), image, ...(image && { check: 'me', confirm: true }) })
    }
    text.value = ''; box.checked = false
    drafts.delete(runKey)
  }
  q('.run').addEventListener('submit', async e => {
    e.preventDefault()
    if (starting) return
    starting = true
    await deps.attempt(async () => {
      const t = turn(), mine = selected && agentOf(selected), mode = e.submitter?.dataset.fresh !== undefined ? 'new' : modeOf(t)
      if (mine && e.submitter?.dataset.fresh === undefined) return enqueue(t, mine)
      if (mode === 'stop') return deps.stop()
      await save()
      const key = runKey
      if (mode === 'new') await deps.start(flow.id, text.value, key)
      else await deps.reply(t, mode === 'brief' ? 'brief' : 'followup', text.value, key)
      drafts.delete(key)
      if (key !== runKey) return
      selected = null
      text.value = ''
    })
    starting = false
    live()
  })

  const drawTray = () => { q('[data-run-tray]').innerHTML = deps.attach.tray(runKey) }
  return {
    live, drawTray,
    get runKey() { return runKey },
    get busy() { return starting },
    flush: () => save(), // 开始前把还没存的改动存上，服务器按画布上的样子跑
    refresh() { if (flow) draw() }, // 外接工具变了，重画卡片
    // 监工改了流程：换成服务器上的新版本，原来的放进撤销里。用户正在改、还没存的不动
    adopt(f) {
      if (!flow || f.id !== flow.id || dirty) return
      const next = { ...flow, ...structuredClone(f) }, was = snapshot
      flow = next
      const now = JSON.stringify(data())
      if (now === was) return
      undo.push(was); snapshot = now
      q('[data-do=undo]').disabled = false
      draw()
    },
    get flowId() { return flow?.id },
    open(f, key, carry) {
      runKey = key
      q('.run').dataset.drop = key
      text.dataset.attach = key
      result.innerHTML = ''
      result._html = null
      result.scrollTop = 0
      flow = structuredClone(f); undo = []; selected = null; opened = new Set(); goal = ''; dirty = false
      snapshot = JSON.stringify(data())
      root.hidden = false
      q('[data-name]').value = flow.name
      q('[data-saved]').textContent = ''
      q('[data-do=undo]').disabled = true
      q('[data-run-pick]').innerHTML = `<span data-run-files>${deps.attach.button(key)}</span>${deps.voice.button(key)}`
      deps.voice.draw()
      drawTray()
      text.value = carry || drafts.get(key) || ''
      text.placeholder = flow.placeholder || tr('这次的整体需求（可不填，每个任务都会看到）')
      if (carry) showPanel()
      q('[data-chips]').innerHTML = deps.getProviders().map(p => `<button type="button" class="chip" data-chip="${esc(p.id)}"><i class="dot ${esc(p.id)}"></i>${esc(p.name)}</button>`).join('')
      q('[data-flows]').innerHTML = `<option value="">${tr('换一个流程')}</option>${deps.getFlows().filter(x => x.id !== flow.id).map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}`
      q('[data-flows]').hidden = deps.getFlows().length < 2
      drawDelete()
      drawPanel()
      draw()
      settle()
      snapshot = JSON.stringify(data())
      drawWires()
      fit()
    },
    async close() {
      if (!flow) return
      document.activeElement?.blur() // 触发还没提交的修改
      await save()
      if (text.value) drafts.set(runKey, text.value)
      else drafts.delete(runKey)
      root.hidden = true; flow = null; runKey = ''
    },
  }
}
