import { CLOCK_COURT } from '../map/urban/CourtyardPlan.js';
import { songs } from '../game/BuskerScores.js';

// 生成一次 A3 拨弦，用回授延迟线模拟琴弦，高次谐波衰减得更快。
// 不载入新媒体，不创建常驻振荡器或计时器。
export function makeString(ctx) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.floor(rate * 1.35), rate);
  const out = buffer.getChannelData(0);
  const lag = Math.round(rate / 220 - 0.5);
  let state = 4687;
  for (let i = 0; i < lag; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const angle = (i / lag) * Math.PI * 2;
    out[i] =
      0.43 * Math.sin(angle) +
      0.28 * Math.sin(2 * angle + 0.08) +
      0.12 * Math.sin(3 * angle) +
      0.07 * Math.sin(5 * angle) +
      0.14 * (state / 4294967296 - 0.5);
  }
  for (let i = lag; i < out.length; i++) {
    const k = i - lag;
    out[i] = 0.494 * (out[k] + (k > 0 ? out[k - 1] : out[lag - 1]));
  }
  for (let i = 0; i < out.length; i++) {
    out[i] *= Math.min(1, i / (rate * 0.003), (out.length - 1 - i) / (rate * 0.08));
  }
  return { buffer, hz: rate / (lag + 0.5) };
}

function panTo(dx, dz, yaw) {
  return (0.76 * (Math.sin(yaw) * dz - Math.cos(yaw) * dx)) / Math.max(3, Math.hypot(dx, dz));
}

function stereo(ctx, bus) {
  if (!ctx.createStereoPanner) return null;
  const node = ctx.createStereoPanner();
  node.connect(bus);
  return node;
}

// 只认人在钟楼附近时自然经过的整点。传送、快进、调试倒拨和恢复声音都不补敲。
export function createClockChime({ ambient, tone, track, canPlay }) {
  let last,
    nextStrike = 0;
  return (p, hour, now) => {
    const before = last;
    last =
      p && Math.abs(p.x - CLOCK_COURT.x) < 85 && Math.abs(p.z - CLOCK_COURT.z) < 85 && Number.isFinite(hour)
        ? hour
        : undefined;
    if (
      last == null ||
      before == null ||
      hour < 7 ||
      hour >= 22 ||
      hour - before > 0.028 ||
      Math.floor(hour) <= Math.floor(before) ||
      now < nextStrike
    )
      return;
    const distance = Math.hypot(p.x - CLOCK_COURT.x, p.z - CLOCK_COURT.z, p.y - (-2.2 + CLOCK_COURT.dialHeight));
    if (distance >= 85 || !canPlay()) return;
    nextStrike = now + 8;
    track(2.75);
    const level = 0.058 * Math.min(1, (85 - distance) / 59) ** 2;
    // 铜钟的泛音不等距。高的先起，低的一声衰减得更慢。
    for (const [frequency, delay] of [
      [587.33, 0],
      [440, 0.574],
    ]) {
      for (const [ratio, volume, duration] of [
        [0.501, 0.45, 2.11],
        [1, 1, 1.72],
        [1.202, 0.33, 1.21],
        [2.008, 0.26, 0.84],
        [3.296, 0.135, 0.32],
      ]) {
        tone({
          bus: ambient,
          type: 'sine',
          f0: frequency * ratio,
          gain: level * volume,
          delay,
          duration,
          attack: 0.012,
        });
      }
    }
  };
}

export function createStreetAmbience({ ctx, ambient, bgm, noise, tone, duckRadio, canPlay, track }) {
  const chime = createClockChime({ ambient, tone, track, canPlay });
  let sample,
    strings,
    pan,
    ducked = false;
  let song,
    step = 0;
  let checkTime = 0,
    passTime = 0,
    previous = null;

  function pluck(pitch, when, accent) {
    if (!pitch || !canPlay()) return;
    const src = ctx.createBufferSource();
    const voice = ctx.createGain();
    src.buffer = sample.buffer;
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    const rate = hz / sample.hz;
    src.playbackRate.value = rate;
    const length = Math.min(0.97, sample.buffer.duration / rate);
    voice.gain.value = accent;
    voice.gain.setValueAtTime(accent, when + length * 0.65);
    voice.gain.exponentialRampToValueAtTime(0.0001, when + length);
    src.connect(voice).connect(strings);
    src.onended = () => {
      src.disconnect();
      voice.disconnect();
    };
    src.start(when);
    src.stop(when + length + 0.01);
    track(length + 0.15);
  }

  function playSong(busker, p, yaw, now, volume) {
    let score = busker && songs[busker.r.id],
      distance = Infinity;
    if (score) distance = Math.hypot(p.x - busker.x, p.y - busker.y, p.z - busker.z);
    if (distance >= 19) score = null;
    // 近听时压低电台。路过边界留 3m 缓冲，避免频繁来回调音量。
    const listen = !!score && distance < (ducked ? 12 : 9);
    if (listen !== ducked) {
      ducked = listen;
      duckRadio(listen);
    }
    if (!score) {
      if (song) strings.gain.setTargetAtTime(0, now, 0.043);
      song = null;
      return;
    }
    if (!sample) {
      sample = makeString(ctx);
      strings = ctx.createGain();
      strings.gain.value = 0;
      pan = stereo(ctx, bgm);
      strings.connect(pan || bgm);
    }
    // 声像取决于听者。节拍跟着琴手，走近或从静音返回时从当下的小节接入。
    const elapsed = busker.emote.t;
    if (song !== busker || Math.abs(step * score.step - elapsed) > score.step * 2) {
      song = busker;
      step = Math.floor(elapsed / score.step);
      if ((step + (step % 2) * score.swing) * score.step < elapsed - 0.045) step++;
    }
    const strength = Math.min(1, (19 - distance) / 14.5);
    strings.gain.setTargetAtTime(0.43 * strength * strength * volume, now, 0.084);
    pan?.pan.setTargetAtTime(panTo(busker.x - p.x, busker.z - p.z, yaw), now, 0.068);
    const at = now + (step + (step % 2) * score.swing) * score.step - elapsed;
    if (at > now + 0.14) return;
    const i = step % 8;
    const bar = score.bars[(step >> 3) % score.bars.length];
    const t = Math.max(at, now);
    pluck(bar[i], t, i === 0 ? 1 : i % 2 ? 0.69 : 0.82);
    if (i === 0 && step % 16 === 0) pluck(bar[i] + 12, t + 0.025, 0.47);
    step++;
  }

  // 仅在车头将经过身旁时触发一次。车辆移动与左右声像共用同一套方向向量。
  function passing(s, p, yaw, now, rain) {
    if (now < passTime || !s || !canPlay()) return;
    const dx = s.x - p.x,
      dz = s.z - p.z;
    const ahead = -(dx * s.fx + dz * s.fz),
      side = Math.abs(dx * s.fz - dz * s.fx);
    const time = ahead / s.speed;
    if (time < 0 || time > 0.59 || side > 12 || (s === previous && now < passTime + 1.6)) return;
    const weight = (1 - side / 14) * Math.min(1, s.speed / 9.6);
    const bicycle = s.spec.isEbike;
    const length = 1.21;
    const level = weight * (bicycle ? 0.026 : s.kind === 'cityBus' ? 0.089 : 0.064);
    if (level < 0.004) return;
    const sweep = stereo(ctx, ambient);
    if (sweep) {
      sweep.pan.setValueAtTime(panTo(dx, dz, yaw), now);
      sweep.pan.linearRampToValueAtTime(panTo(dx + s.fx * s.speed, dz + s.fz * s.speed, yaw), now + 1);
      // 与引擎的一次性音效共用结束处理，不需要额外的到期计时器。
    }
    const bus = sweep || ambient;
    const attack = Math.max(0.06, Math.min(0.44, time));
    noise({
      bus,
      freq: bicycle ? 940 : 462,
      freqEnd: bicycle ? 470 : 215,
      gain: level,
      attack,
      duration: length,
      Q: 0.74,
      ended: sweep ? () => sweep.disconnect() : null,
    });
    noise({ bus, freq: 2090, freqEnd: 1130, gain: level * (0.17 + rain * 0.36), attack, duration: 1.04, Q: 1 });
    track(length);
    previous = s;
    passTime = now + 0.77;
  }

  function update(listener, car, busker, volume, rain, hour) {
    const now = ctx.currentTime;
    if (listener && now < checkTime) return;
    checkTime = now + 0.049;
    const p = listener?.position,
      yaw = listener?.lookYaw || 0;
    playSong(p && volume > 0.001 ? busker : null, p, yaw, now, volume);
    if (car && p) passing(car, p, yaw, now, rain);
    chime(p, hour, now);
  }

  return { update };
}
