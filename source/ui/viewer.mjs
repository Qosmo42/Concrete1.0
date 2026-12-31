import { catalog } from '../motions/index.mjs'
import { clamp } from '../math.mjs'
import { logo } from './emblem.mjs'
import { icon } from './icons.mjs'
import { createScene, orbit } from './scene.mjs'
import { mixer, referencePanel } from './playback.mjs'

const el = (id) => document.getElementById(id)
const app = el('app'),
  stage = el('stage'),
  scrub = el('scrub')
const panes = { dummy: el('porcelain'), warden: el('court') }
const art = window.kestrelMedia
const study = Boolean(art.references)
const speeds = [1, 0.75, 0.5, 0.25, 1.25, 1.5]
const nav = [...document.querySelectorAll('[data-mode]')]
const param = new URLSearchParams(location.search || location.hash.slice(1))
const initial = Math.max(
  0,
  catalog.findIndex((a) => a.id === param.get('attack')),
)
const initialMode = nav.find((b) => b.dataset.mode === param.get('view'))?.dataset.mode
const state = {
  study,
  index: initial,
  id: catalog[initial].id,
  mode: initialMode || (study ? 'compare' : 'warden'),
  frame: clamp(
    Number(
      param.get('frame') ?? (study ? catalog[initial].hits[0].frame : [162, 153, 152, 142, 149][initial]),
    ) || 0,
    0,
    240,
  ),
  effects: param.get('effects') !== '0',
  grid: false,
  angle: 'field',
  rate: 1,
  loop: false,
  all: false,
  immersive: param.get('ui') === '0',
}
let scene,
  notice,
  hintTimer,
  scheduled = 0,
  restoreTimer,
  primed = false,
  done = false,
  destroyed = false
const getMove = () => catalog[state.index]
const wardrobe = () =>
  state.mode === 'warden' || (!study && state.mode === 'compare') ? 'warden' : 'dummy'
const sound = mixer(art.audio, report)
const reference = referencePanel(el('reference'), art.references, report)
const pressed = (button, on) => button.setAttribute('aria-pressed', String(on))
function report(msg) {
  const output = el('status')
  output.textContent = msg
  output.hidden = false
  clearTimeout(notice)
  notice = setTimeout(() => (output.hidden = true), 2400)
}
function setIcon(node, id) {
  if (node.firstElementChild?.tagName.toLowerCase() === 'svg') node.firstElementChild.remove()
  node.insertAdjacentHTML('afterbegin', icon(id))
}
function hintAt(marker) {
  const label = el('hint')
  const name = marker.kind
  label.textContent = name[0].toUpperCase() + name.slice(1) + ' · ' + marker.frame + 'f'
  const rail = el('ticks').parentElement.clientWidth
  label.style.left =
    clamp((marker.frame * rail) / 240, Math.min(50, 0.5 * rail), Math.max(rail - 50, 0.5 * rail)) + 'px'
  label.hidden = false
  clearTimeout(hintTimer)
  hintTimer = setTimeout(() => (label.hidden = true), 1550)
}
function setMarkers() {
  const ticks = el('ticks')
  ticks.replaceChildren()
  for (const hit of getMove().hits) {
    const b = document.createElement('button')
    b.style.left = (100 * hit.frame) / 240 + '%'
    const text = hit.kind[0].toUpperCase() + hit.kind.slice(1) + ' · ' + hit.frame + 'f'
    b.setAttribute('aria-label', text)
    b.onclick = () => {
      jump(hit.frame)
      hintAt(hit)
    }
    const show = () => hintAt(hit)
    b.onpointerenter = show
    b.onfocus = show
    b.onblur = b.onpointerleave = () => {
      el('hint').hidden = true
    }
    ticks.append(b)
  }
}
function configure() {
  const compare = state.mode === 'compare'
  const studyPair = study && compare
  const dummy = wardrobe() === 'dummy'
  app.classList.toggle('split', compare)
  app.classList.toggle('study', study)
  app.classList.toggle('immersive', state.immersive)
  el('restore').hidden = !state.immersive
  el('reference').hidden = !studyPair
  panes.dummy.hidden = state.mode === 'warden'
  panes.warden.hidden = state.mode === 'dummy' || studyPair
  reference.show(studyPair ? state.id : null)
  for (const button of nav) pressed(button, button.dataset.mode === state.mode)
  el('name').textContent = getMove().name
  el('weapon').innerHTML = '<b>0' + (state.index + 1) + '</b><span></span>' + getMove().weapon
  for (const [i, b] of [...el('reel').children].entries()) {
    const image = art.boards[wardrobe() + '-' + catalog[i].id]
    if (b.firstElementChild.getAttribute('src') !== image) b.firstElementChild.src = image
    pressed(b, i === state.index)
  }
  el('angle').querySelector('span').textContent = state.angle === 'field' ? 'Field' : 'Profile'
  setIcon(el('detail'), dummy ? 'grid' : 'fx')
  const label = dummy ? 'Grid' : 'Effects'
  el('detail').querySelector('span').textContent = label
  el('detail').title = label + ' · V'
  el('detail').setAttribute('aria-label', label)
  pressed(el('detail'), dummy ? state.grid : state.effects)
  const name = (study ? 'Studio' : 'Kestrel') + ' · ' + getMove().name
  if (document.title !== name) document.title = name
  controls()
}
function controls() {
  const on = sound.running
  setIcon(el('play'), on ? 'pause' : 'play')
  el('play').setAttribute('aria-label', on ? 'Pause' : 'Play')
  setIcon(el('sound'), sound.muted ? 'mute' : 'volume')
  pressed(el('sound'), !sound.muted)
  el('sound').setAttribute('aria-label', sound.muted ? 'Enable sound' : 'Mute')
  el('speed').textContent = state.rate + '×'
  el('speed').setAttribute('aria-label', 'Playback speed ' + state.rate + '×')
  pressed(el('loop'), state.loop)
  pressed(el('all'), state.all)
  const active =
    state.angle !== 'field' ||
    scene.camera.zoom !== 1 ||
    scene.camera.yaw !== 0 ||
    scene.camera.pitch !== 0
  el('center').hidden = !active
}
function showTime() {
  const f = state.frame
  el('now').textContent = (f / 60).toFixed(2)
  scrub.value = f
  scrub.setAttribute('aria-valuetext', Math.round(f) + ' of 240 frames')
  scrub.parentElement.style.setProperty('--f', (100 * f) / 240 + '%')
}
function draw() {
  scene.draw(state)
  showTime()
  reference.sync(state.frame / 60, sound.running, state.rate)
}
function request() {
  if (!scheduled && !destroyed) scheduled = requestAnimationFrame(tick)
}
function tick() {
  scheduled = 0
  if (sound.running) {
    state.frame = Math.min(240, sound.position() * 60)
    if (state.frame >= 240 - 1e-6) {
      if (state.all && state.index < catalog.length - 1) return select(state.index + 1, true)
      if (state.loop) return select(state.all ? 0 : state.index, state.all)
      done = true
      sound.stop()
      state.frame = 240
      state.all = false
      controls()
    }
  }
  draw()
  if (sound.running) request()
}
function halt() {
  if (sound.running) {
    state.frame = clamp(sound.position() * 60, 0, 240)
    sound.stop()
    reference.sync(state.frame / 60)
  }
  controls()
}
function start() {
  primed = true
  done = false
  sound.unlock()
  sound.start(wardrobe() + '-' + state.id, state.frame / 60, state.rate)
  controls()
  request()
}
function toggle() {
  if (sound.running) {
    halt()
    request()
    return
  }
  if (!primed || done || state.frame >= 240) state.frame = 0
  el('hint').hidden = true
  start()
}
function select(i, all = false) {
  sound.unlock()
  halt()
  state.index = i
  state.id = catalog[i].id
  state.frame = 0
  state.all = all
  el('hint').hidden = true
  configure()
  setMarkers()
  draw()
  start()
}
function jump(frame) {
  halt()
  state.frame = clamp(frame, 0, 240)
  done = false
  primed = true
  showTime()
  request()
}
function hit(dir) {
  const frames = getMove().hits.map((h) => h.frame)
  const f = state.frame
  const next =
    dir === 1
      ? (frames.find((v) => v > f + 0.02) ?? frames[0])
      : (frames
          .slice()
          .reverse()
          .find((v) => v < f - 0.02) ?? frames.at(-1))
  jump(next)
  hintAt(getMove().hits.find((h) => h.frame === next))
}
function change(fn) {
  const playing = sound.running
  halt()
  fn()
  configure()
  draw()
  if (playing) start()
}
function reset() {
  Object.assign(scene.camera, { zoom: 1, yaw: 0, pitch: 0 })
  state.angle = 'field'
}
function immersive() {
  el('hint').hidden = true
  state.immersive = !state.immersive
  el('restore').classList.remove('visible')
  el('status').hidden = true
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  configure()
  request()
}
async function full() {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document)
    } else {
      const root = document.documentElement
      const open = root.requestFullscreen || root.webkitRequestFullscreen
      if (open) await open.call(root)
      else immersive()
    }
  } catch {
    report('Use the browser’s full-screen command')
  }
}
function setupButtons() {
  for (const b of nav)
    b.onclick = () => {
      if (b.dataset.mode !== state.mode)
        change(() => {
          state.mode = b.dataset.mode
          el('hint').hidden = true
          reset()
        })
    }
  for (const [i, m] of catalog.entries()) {
    const b = document.createElement('button')
    b.title = m.weapon + ' · ' + m.name + ' · ' + (i + 1)
    b.setAttribute('aria-label', m.weapon + ' · ' + m.name)
    b.innerHTML = '<img alt="" draggable="false"><i>' + (i + 1) + '</i>'
    b.onclick = () => select(i)
    el('reel').append(b)
  }
  el('play').onclick = toggle
  el('restart').onclick = () => select(state.index, state.all)
  el('speed').onclick = () =>
    change(() => (state.rate = speeds[(speeds.indexOf(state.rate) + 1) % speeds.length]))
  el('loop').onclick = () => {
    state.loop = !state.loop
    controls()
  }
  el('all').onclick = () => {
    if (state.all) {
      state.all = false
      controls()
      return
    }
    select(0, true)
  }
  el('sound').onclick = () => {
    sound.unlock()
    sound.mute(!sound.muted)
    controls()
  }
  el('center').onclick = () => {
    reset()
    configure()
    request()
  }
  el('angle').onclick = () => {
    const side = state.angle === 'side'
    reset()
    if (!side) state.angle = 'side'
    configure()
    request()
  }
  el('detail').onclick = () => {
    if (wardrobe() === 'dummy') state.grid = !state.grid
    else state.effects = !state.effects
    configure()
    request()
  }
  el('focus').onclick = el('restore').onclick = immersive
  el('full').onclick = full
  el('help').onclick = () => {
    halt()
    request()
    el('manual').showModal()
  }
  el('done').onclick = () => el('manual').close()
  el('manual').onclick = (e) => {
    if (e.target === el('manual')) {
      const b = e.target.getBoundingClientRect()
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
        e.target.close()
    }
  }
  scrub.oninput = () => jump(+scrub.value)
}
function bind() {
  setupButtons()
  orbit(
    stage,
    scene.camera,
    () => {
      controls()
      request()
    },
    () => select(state.index),
  )
  window.addEventListener('resize', request)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      halt()
      request()
    }
  })
  document.addEventListener('fullscreenchange', () => {
    setIcon(el('full'), document.fullscreenElement ? 'exit' : 'full')
    request()
  })
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.altKey || e.ctrlKey || el('manual').open) return
    const k = e.key.toLowerCase()
    const step = k === ',' || k === '.' || k === 'arrowleft' || k === 'arrowright'
    if (e.repeat && !step) {
      e.preventDefault()
      return
    }
    if (k === 'enter' && e.target.matches('button:focus-visible')) return
    if (step) {
      const d = k === '.' || k === 'arrowright' ? 1 : -1
      jump(Math.round(state.frame) + d * (e.shiftKey ? 10 : 1))
    } else if (k === '[' || k === ']') hit(k === ']' ? 1 : -1)
    else if (/^[1-5]$/.test(k)) select(+k - 1)
    else if (k === 'escape' && state.immersive) immersive()
    else {
      const target = {
        ' ': 'play',
        enter: 'restart',
        a: 'all',
        l: 'loop',
        s: 'speed',
        c: 'angle',
        r: 'center',
        v: 'detail',
        m: 'sound',
        f: 'full',
        h: 'focus',
        '?': 'help',
      }[k]
      if (!target) return
      el(target).click()
    }
    e.preventDefault()
  })
  document.addEventListener('pointermove', (e) => {
    if (!state.immersive) return
    if (e.clientY < innerHeight * 0.16 || e.pointerType !== 'mouse') {
      el('restore').classList.add('visible')
      clearTimeout(restoreTimer)
      restoreTimer = setTimeout(() => el('restore').classList.remove('visible'), 1500)
    }
  })
  window.addEventListener('pagehide', (e) => {
    if (e.persisted) return
    destroyed = true
    cancelAnimationFrame(scheduled)
    reference.dispose()
    sound.dispose()
    scene.dispose()
  })
}
async function init() {
  for (const b of document.querySelectorAll('[data-icon]')) setIcon(b, b.dataset.icon)
  el('emblem').innerHTML = el('insignia').innerHTML = logo()
  el('reference').querySelector('.caption').textContent = art.label || 'Reference'
  panes.dummy.querySelector('.caption').textContent = study ? 'Three.js' : 'Porcelain'
  app.classList.toggle('clean', param.get('labels') === '0')
  scene = await createScene(panes, art.textures, report)
  bind()
  configure()
  setMarkers()
  draw()
  app.classList.remove('loading')
  const queue = [...new Set([wardrobe(), 'dummy', 'warden'])].flatMap((skin) =>
    catalog.map((m) => [m.id, skin]),
  )
  function prime() {
    if (!queue.length || destroyed) return
    if (!sound.running && !document.hidden) scene.warm(...queue.shift())
    setTimeout(prime, sound.running ? 1200 : 330)
  }
  setTimeout(prime, 850)
}
init().catch((e) => {
  console.error(e)
  app.classList.add('loading')
  el('load').querySelector('p').textContent =
    'Kestrel needs a WebGL 2 browser with hardware acceleration. ' + e.message
})
