const rnd = (a, b) => a + Math.random() * (b - a)

function line(c, points) {
  c.beginPath()
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.stroke()
}
function circle(c, x, y, r, fill) {
  c.beginPath(); c.arc(x, y, Math.max(r, 0), 0, 7)
  fill ? c.fill() : c.stroke()
}

// t: 0..1, (x, y): центр ладони
function burst(c, tech, t, x, y, video) {
  const { width: w, height: h } = c.canvas
  c.save()
  c.globalAlpha = Math.min(1, (1 - t) * 3)
  c.strokeStyle = c.fillStyle = c.shadowColor = tech.color
  c.shadowBlur = 25
  c.lineWidth = 3
  const fx = tech.fx
  if (fx === 'spiral') {
    const R = 40 + Math.min(t * 4, 1) * 110
    for (let i = 0; i < 40; i++) {
      c.beginPath()
      const a = i * 0.7 + t * 40
      c.ellipse(x, y, R * rnd(0.6, 1), R * rnd(0.2, 0.9), a, 0, 2)
      c.stroke()
    }
    const g = c.createRadialGradient(x, y, 0, x, y, R * 0.8)
    g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#7fd4ff'); g.addColorStop(1, 'transparent')
    c.fillStyle = g; circle(c, x, y, R * 0.8, true)
  } else if (fx === 'lightning') {
    for (let i = 0; i < 12; i++) {
      let px = x, py = y
      const a = rnd(0, 7), pts = [[x, y]]
      for (let j = 0; j < 8; j++) {
        px += Math.cos(a) * 30 + rnd(-25, 25)
        py += Math.sin(a) * 30 + rnd(-25, 25)
        pts.push([px, py])
      }
      line(c, pts)
    }
  } else if (fx === 'water') {
    c.lineWidth = 14
    for (let k = 0; k < 5; k++) {
      const pts = []
      for (let px = 0; px <= w; px += 20)
        pts.push([px, h - t * h * 0.8 + k * 45 + Math.sin(px / 60 + t * 30 + k) * 28])
      line(c, pts)
    }
  } else if (fx === 'wood') {
    for (let i = 0; i < 9; i++) {
      const bx = (i + 0.5) * w / 9, top = Math.min(t * 2.5, 1) * h * (0.35 + (i % 3) * 0.2)
      const pts = []
      for (let s = 0; s <= top; s += 20) pts.push([bx + Math.sin(s / 45 + i) * 25, h - s])
      c.lineWidth = 16; line(c, pts)
      const end = pts[pts.length - 1]
      if (end) circle(c, end[0], end[1], 22, true)
    }
  } else if (fx === 'shock') {
    for (let i = 0; i < 4; i++) { c.lineWidth = 12 - i * 2; circle(c, x, y, (t * 2 - i * 0.15) * w) }
    for (let i = 0; i < 10; i++) line(c, [[x, y], [x + Math.cos(i * 0.63) * w * t, y + Math.sin(i * 0.63) * w * t]])
  } else if (fx === 'heal') {
    for (let i = 0; i < 60; i++) {
      const py = h - ((t * 2 + i * 0.137) % 1) * h
      circle(c, (i * 97) % w, py, 3 + (i % 5), true)
    }
    circle(c, x, y, 60 + Math.sin(t * 30) * 20)
  } else if (fx === 'clones' && video) {
    c.shadowBlur = 0
    c.globalAlpha *= 0.55
    for (const dx of [-0.32, 0.32]) c.drawImage(video, dx * w, 0, w, h)
  }
  c.restore()
}

export function playSound(ctx, [from, to, type]) {
  if (!ctx) return
  const osc = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime
  osc.type = type
  osc.frequency.setValueAtTime(from, now)
  osc.frequency.exponentialRampToValueAtTime(to, now + 0.9)
  gain.gain.setValueAtTime(0.15, now)
  gain.gain.exponentialRampToValueAtTime(0.001, now + 1.1)
  osc.connect(gain).connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 1.1)
}

// сначала накопление чакры, затем вспышка и сама техника
export function drawEffect(c, tech, t, x, y, video) {
  const { width: w, height: h } = c.canvas
  c.save()
  c.fillStyle = `rgba(2, 3, 18, ${0.6 * Math.min(1, (1 - t) * 4)})`
  c.fillRect(0, 0, w, h)
  if (t < 0.3) {
    const k = t / 0.3
    c.strokeStyle = c.fillStyle = c.shadowColor = tech.color
    c.shadowBlur = 20
    c.lineWidth = 4
    for (let i = 0; i < 70; i++) {
      const a = i * 2.4, r = (1 - ((k * 2 + i / 70) % 1)) * 380
      line(c, [[x + Math.cos(a) * r, y + Math.sin(a) * r], [x + Math.cos(a) * (r + 35), y + Math.sin(a) * (r + 35)]])
    }
    circle(c, x, y, 15 + k * 55, true)
    c.restore()
    return
  }
  c.restore()
  burst(c, tech, (t - 0.3) / 0.7, x, y, video)
  if (t < 0.38) {
    c.fillStyle = `rgba(255, 255, 255, ${(0.38 - t) * 11})`
    c.fillRect(0, 0, w, h)
  }
}
