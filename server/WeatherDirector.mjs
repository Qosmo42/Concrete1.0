import {
  WEATHER_ORDER,
  WEATHER_PRESETS,
  NATURAL_WEATHER,
  beginWeather,
  isWeatherLine,
  isSnow,
  sampleWeather,
} from '../src/engine/weather/WeatherTimeline.js';

export const WEATHER_STORE_KEY = 'world_weather_v1';
const fields = [
  'weatherId',
  'weatherLocked',
  'weatherDurationMin',
  'windDeg',
  'windSpeed',
  'snowEnabled',
  'winterRotation',
  'snowAction',
];
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const validDuration = (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 120);

export function parseWeatherRequest(body, current = {}) {
  const patch = {};
  for (const k of fields) if (has(body, k)) patch[k] = body[k];
  const reject = (message) => {
    throw new RangeError(message);
  };
  if (has(patch, 'weatherId') && patch.weatherId !== null && !WEATHER_ORDER.includes(patch.weatherId)) {
    reject('天气类型无效');
  }
  for (const key of ['weatherLocked', 'snowEnabled', 'winterRotation']) {
    if (has(patch, key) && typeof patch[key] !== 'boolean') reject('天气开关参数无效');
  }
  if (has(patch, 'weatherDurationMin') && !validDuration(patch.weatherDurationMin))
    reject('限时范围为 1 至 120 分钟');
  if (patch.weatherDurationMin && patch.weatherLocked) reject('限时与锁定不能同时启用');
  if (has(patch, 'snowAction') && !['stop', 'clear'].includes(patch.snowAction)) reject('操作无效');
  const action = patch.snowAction;
  if (action && (has(patch, 'weatherId') || has(patch, 'weatherLocked') || has(patch, 'weatherDurationMin'))) {
    reject('停雪或清雪请单独操作');
  }
  if (has(patch, 'windDeg') && (!Number.isFinite(patch.windDeg) || patch.windDeg < 0 || patch.windDeg >= 360)) {
    reject('风向须在 0 至 360 度之间，不含 360 度');
  }
  if (
    has(patch, 'windSpeed') &&
    (!Number.isFinite(patch.windSpeed) || patch.windSpeed < 0 || patch.windSpeed > 8)
  ) {
    reject('风速须在 0 至 8 米每秒之间');
  }
  const snow = isSnow(has(patch, 'weatherId') ? patch.weatherId : current.weatherId);
  if ((has(patch, 'windSpeed') || has(patch, 'windDeg')) && (!snow || action))
    reject('只可设置降雪时的风向和风力');
  const enabled = patch.snowEnabled ?? current.snowEnabled ?? true;
  if (
    !enabled &&
    (isSnow(patch.weatherId) || patch.winterRotation || has(patch, 'windSpeed') || has(patch, 'windDeg'))
  ) {
    reject('请先开启降雪系统');
  }
  if (patch.weatherId === null && (patch.weatherLocked || patch.weatherDurationMin))
    reject('恢复轮换不能指定锁定或限时');
  return patch;
}

function hash01(seed) {
  let x = (seed | 0) + 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function duration(seq, id) {
  const p = hash01(seq * 3571 + 97);
  return Math.round(60000 * (id === 'snowstorm' ? 3 + 3 * p : 15 + 10 * p));
}

export function pickWeather(id, seq, winter = false) {
  const r = hash01(seq * 2027 + 53);
  if (winter) {
    if (id === 'snowstorm') return 'light_snow';
    if (id === 'heavy_snow') return r < 0.24 ? 'snowstorm' : r < 0.72 ? 'light_snow' : 'cloudy';
    if (id === 'light_snow') return r < 0.46 ? 'heavy_snow' : r < 0.89 ? 'cloudy' : 'clear';
    if (id === 'cloudy') return r < 0.6 ? 'light_snow' : r < 0.77 ? 'heavy_snow' : 'clear';
    return r < 0.76 ? 'cloudy' : 'light_snow';
  }
  if (isSnow(id)) return 'cloudy';
  if ((id === 'light_rain' || id === 'heavy_rain') && hash01(seq * 1013 + 17) < 0.55) return 'rainbow';
  const candidates = NATURAL_WEATHER.filter((key) => key !== id);
  let cursor = r * candidates.reduce((n, key) => n + WEATHER_PRESETS[key].weight, 0);
  for (const key of candidates) {
    cursor -= WEATHER_PRESETS[key].weight;
    if (cursor <= 0) return key;
  }
  return candidates[0];
}

function validRecord(s) {
  return (
    isWeatherLine(s?.line) &&
    typeof s.enabled === 'boolean' &&
    typeof s.winter === 'boolean' &&
    (s.enabled || (!s.winter && !isSnow(s.line.id))) &&
    Number.isSafeInteger(s.seq) &&
    s.seq > 0 &&
    validDuration(s.minutes) &&
    (s.until === null ? s.minutes === null : Number.isSafeInteger(s.until) && s.until >= s.line.at)
  );
}

export function createWeatherDirector({
  now = Date.now(),
  initial = 'clear',
  isNight = () => false,
  save = () => {},
  onSaveError = (error) => console.warn('[weather] 无法写入天气状态，将在 30 秒后重试', error),
} = {}) {
  const id = WEATHER_ORDER.includes(initial) ? initial : 'clear';
  let state = {
    line: beginWeather(null, id, now, { rev: now, seed: Math.floor(hash01(now) * 4294967296) }),
    seq: 1,
    until: now + duration(1, id),
    minutes: null,
    winter: false,
    enabled: true,
  };
  let pending = false,
    retryAt = 0;

  function snapshot() {
    const { line, until, minutes, winter, enabled } = state;
    return {
      weatherId: line.id,
      weatherLine: line,
      weatherLocked: until === null,
      weatherEndsAtMs: until,
      weatherDurationMin: minutes,
      winterRotation: winter,
      snowEnabled: enabled,
    };
  }
  function commit(next, actor) {
    save(next, actor);
    state = next;
    retryAt = 0;
  }
  // A transient DB error in a timer must not terminate the game server. Keep the
  // authoritative segment in memory and retry the latest value, never a stale copy.
  // Explicit administrator changes still require a successful write before broadcast.
  function commitAutomatic(next, actor, at) {
    try {
      commit(next, actor);
    } catch (error) {
      state = next;
      retryAt = at + 30000;
      onSaveError(error);
    }
  }
  function change(s, id, at, options = {}) {
    return beginWeather(s.line, id, at, {
      rev: Math.max(at, s.line.rev + 1),
      night: isNight(at),
      ...options,
    });
  }

  // Advance at the actual segment boundary, including downtime. No frame-by-frame replay,
  // no per-heartbeat writes. An HTTP read just before a scheduled tick cannot eat a broadcast.
  function advance(at) {
    if (state.until === null || at < state.until) {
      if (retryAt && at >= retryAt) commitAutomatic(state, 'weather_retry', at);
      return false;
    }
    let s = state;
    for (let i = 0; i < 64 && s.until <= at; i++) {
      const seq = s.seq + 1;
      const target = s.minutes && isSnow(s.line.id) ? 'cloudy' : pickWeather(s.line.id, seq, s.winter);
      const line = change(s, target, s.until, { deg: Math.floor(hash01(seq * 41 + 57) * 360) });
      s = { ...s, line, seq, minutes: null, until: s.until + duration(seq, target) };
    }
    // After a very long outage settle on a dry, unlocked segment before resuming.
    if (s.until <= at) {
      const line = beginWeather(null, 'cloudy', at, { rev: Math.max(at, s.line.rev + 1), seed: s.line.seed });
      s = { ...s, line, until: at + duration(s.seq, 'cloudy') };
    }
    commitAutomatic(s, 'weather_rotation', at);
    pending = true;
    return true;
  }

  function apply(input, at, actor = 'admin') {
    advance(at);
    const p = parseWeatherRequest(input, snapshot());
    if (!Object.keys(p).length) return false;
    const s = state;
    const enabled = p.snowEnabled ?? s.enabled;
    const winter = enabled && (p.winterRotation ?? s.winter);
    const automatic = p.weatherId === null;
    const clear = p.snowAction === 'clear' || (!enabled && s.enabled);
    const stop = !!p.snowAction || automatic || !enabled;
    let id = p.weatherId ?? s.line.id;
    if (stop && isSnow(id)) id = 'cloudy';
    const changed = id !== s.line.id;
    const windChanged =
      (p.windDeg !== undefined && p.windDeg !== s.line.deg) ||
      (p.windSpeed !== undefined && p.windSpeed !== s.line.speed);
    const quick = clear && !s.line.clearSnow && sampleWeather(s.line, at).active;
    const restart = changed || windChanged || quick;
    const line = restart
      ? change(s, id, at, {
          clearSnow: quick,
          deg: p.windDeg,
          speed: p.windSpeed ?? (changed ? undefined : s.line.speed),
        })
      : s.line;
    let minutes = has(p, 'weatherDurationMin') ? p.weatherDurationMin : changed ? null : s.minutes;
    let locked = p.weatherLocked ?? s.until === null;
    if (p.weatherDurationMin) locked = false;
    if (automatic || (stop && isSnow(s.line.id))) {
      locked = false;
      minutes = null;
    }
    if (locked) minutes = null;
    const schedule = changed || locked !== (s.until === null) || minutes !== s.minutes;
    const seq = s.seq + (schedule ? 1 : 0);
    const until = locked ? null : schedule ? at + (minutes ? minutes * 60000 : duration(seq, id)) : s.until;
    if (!restart && !schedule && enabled === s.enabled && winter === s.winter) return false;
    // Locking, unlocking and changing the rotation mode preserve the original segment.
    const revised = restart ? line : { ...line, rev: Math.max(at, line.rev + 1) };
    commit({ line: revised, seq, until, minutes, enabled, winter }, actor);
    return true;
  }

  function restore(stored, legacy = {}, at = now) {
    if (validRecord(stored)) {
      state = stored;
      advance(at);
      return true;
    }
    // Migrate the existing six-state director once. No transient commands in this record.
    const weatherId = WEATHER_ORDER.includes(legacy.weatherId) ? legacy.weatherId : state.line.id;
    const enabled = legacy.snowEnabled !== false;
    const active = !enabled && isSnow(weatherId) ? 'cloudy' : weatherId;
    const line = beginWeather(null, active, at, { rev: Math.max(state.line.rev, at), seed: state.line.seed });
    commitAutomatic(
      {
        ...state,
        line,
        enabled,
        winter: enabled && legacy.winterRotation === true,
        until: legacy.weatherLocked === true ? null : at + duration(1, active),
      },
      'weather_boot',
      at
    );
    return false;
  }
  function consumeChange() {
    const changed = pending;
    pending = false;
    return changed;
  }
  return { snapshot, restore, apply, advance, consumeChange };
}
