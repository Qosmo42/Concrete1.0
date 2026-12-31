import { clamp } from '../math.mjs'

export function mixer(files, warn) {
  const buffers = new Map()
  let context,
    voice,
    gain,
    muted = false
  let rate = 1,
    origin = 0,
    offset = 0,
    running = false
  const now = () => performance.now() * 0.001
  function unlock() {
    if (!window.AudioContext) return
    try {
      context ??= new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 })
      if (context.state !== 'running') context.resume().catch(() => warn('Press M to enable audio'))
    } catch {
      warn('Playback will continue without audio')
    }
  }
  function decode(id) {
    if (!buffers.has(id)) {
      const bytes = Uint8Array.from(atob(files[id]), (c) => c.charCodeAt(0))
      const view = new DataView(bytes.buffer)
      if (
        view.getUint16(20, true) !== 1 ||
        view.getUint16(22, true) !== 2 ||
        view.getUint16(34, true) !== 16
      )
        throw new Error('Expected a stereo PCM file')
      let data = 12
      while (data + 8 < bytes.length && view.getUint32(data) !== 0x64617461)
        data += 8 + view.getUint32(data + 4, true)
      const samples = view.getUint32(data + 4, true) / 4
      const out = context.createBuffer(2, samples, view.getUint32(24, true))
      for (let i = 0; i < 2; i++) {
        const lane = out.getChannelData(i)
        for (let s = 0; s < samples; s++) lane[s] = view.getInt16(data + 8 + 4 * s + i * 2, true) / 32768
      }
      buffers.set(id, out)
    }
    return buffers.get(id)
  }
  function stop() {
    running = false
    if (!voice) return
    const t = context.currentTime
    gain.gain.cancelScheduledValues(t)
    gain.gain.setValueAtTime(gain.gain.value, t)
    gain.gain.linearRampToValueAtTime(0, t + 0.007)
    voice.stop(t + 0.009)
    voice = null
  }
  function position() {
    if (!running) return offset
    return offset + Math.max(0, now() - origin) * rate
  }
  function start(id, seconds, speed) {
    stop()
    offset = seconds
    rate = speed
    if (context && context.state !== 'closed') {
      const sample = decode(id)
      const node = context.createBufferSource()
      const volume = context.createGain()
      node.buffer = sample
      node.playbackRate.value = rate
      node.connect(volume).connect(context.destination)
      const lead = 0.012
      const t = context.currentTime + lead
      volume.gain.setValueAtTime(0, t)
      volume.gain.linearRampToValueAtTime(muted ? 0 : 1, t + 0.006)
      node.onended = () => {
        node.disconnect()
        volume.disconnect()
      }
      node.start(t, clamp(seconds, 0, sample.duration))
      voice = node
      gain = volume
      const stamp = context.getOutputTimestamp?.()
      const expected =
        stamp && stamp.contextTime > 0 ? stamp.performanceTime * 0.001 + t - stamp.contextTime : 0
      const latency = clamp((context.baseLatency || 0) + (context.outputLatency || 0), 0, 0.27)
      const wall = now()
      origin = expected >= wall && expected < wall + 0.38 ? expected : wall + lead + latency
    } else origin = now()
    running = true
  }
  function mute(value) {
    muted = value
    if (voice) {
      gain.gain.cancelScheduledValues(context.currentTime)
      gain.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.006)
    }
  }
  return {
    start,
    stop,
    position,
    unlock,
    mute,
    get muted() {
      return muted
    },
    get running() {
      return running
    },
    dispose() {
      stop()
      buffers.clear()
      context?.close()
    },
  }
}

export function referencePanel(parent, files, warn) {
  const clips = new Map()
  let current = null
  function show(id) {
    if (current === clips.get(id)) return
    if (current) {
      current.pause()
      current.hidden = true
    }
    current = null
    if (!files || !id) return
    if (!clips.has(id)) {
      const video = document.createElement('video')
      video.playsInline = true
      video.disablePictureInPicture = true
      video.muted = true
      video.defaultMuted = true
      video.preload = 'auto'
      video.hidden = true
      video.src = files[id]
      video.onerror = () => warn('This browser cannot play the embedded reference')
      parent.prepend(video)
      clips.set(id, video)
    }
    current = clips.get(id)
    current.hidden = false
  }
  function sync(seconds, play = false, rate = 1) {
    if (!current) return
    const time = clamp(seconds, 0, 3.998)
    if (!play || current.paused || Math.abs(current.currentTime - time) > 0.085) {
      if (Math.abs(current.currentTime - time) > 0.001) current.currentTime = time
    }
    if (!play) {
      current.pause()
      return
    }
    if (current.playbackRate !== rate) current.playbackRate = rate
    if (current.paused && time < 3.96) current.play().catch(() => {})
  }
  return {
    show,
    sync,
    dispose() {
      for (const clip of clips.values()) {
        clip.pause()
        clip.removeAttribute('src')
        clip.remove()
      }
      clips.clear()
    },
  }
}
