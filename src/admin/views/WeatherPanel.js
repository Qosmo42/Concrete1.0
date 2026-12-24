import { api } from '../api.js';
import { confirmDialog, esc, icon, toast, WEATHER_OPTIONS } from '../ui.js';
import { isSnow, isWeatherLine, sampleWeather, WEATHER_PRESETS } from '../../engine/weather/WeatherTimeline.js';

const categories = ['道路', '屋顶', '树冠', '草地'];
const percent = (n) => Math.round(n * 100) + '%';

export function mountWeatherPanel(root, initial, canEdit) {
  root.innerHTML = `
    <div class="row-between">
      <span class="field-label">全服天气</span>
      <label class="switch"><input type="checkbox" data-wd-wlock /><span class="switch-track"></span>锁定天气</label>
    </div>
    <div class="weather-status">
      <div class="row-between"><strong data-current></strong><span class="tabular" data-until></span></div>
      <div class="snow-cover" data-cover>
        ${categories.map((label) => `<div>${label}<b>0%</b><progress aria-label="${label}积雪" max="1" value="0"></progress></div>`).join('')}
      </div>
    </div>
    <div class="weather-grid" data-wd-weather-grid>
      ${WEATHER_OPTIONS.map(
        (w) => `
        <button type="button" class="weather-btn" data-weather="${w.id}" aria-pressed="false">
          <span class="weather-ico">${icon(w.icon, 'icon-sm')}</span>
          <span>${esc(w.label)}</span><small>${esc(w.desc)}</small>
        </button>`
      ).join('')}
    </div>
    <div class="weather-commands">
      <label class="weather-timer">限时
        <input class="input input-sm" type="number" data-mins placeholder="自动" min="1" max="120" step="1" />
        分钟
      </label>
      <button type="button" class="btn btn-sm" data-stop>停雪</button>
      <button type="button" class="btn btn-sm btn-ghost" data-clear>清除积雪</button>
    </div>
    <div class="weather-toggles">
      <label class="switch"><input type="checkbox" data-allow /><span class="switch-track"></span>允许降雪</label>
      <label class="switch"><input type="checkbox" data-winter /><span class="switch-track"></span>冬季轮换</label>
    </div>
    <details data-advanced>
      <summary>风向与风速</summary>
      <div class="weather-wind">
        <label>吹向（正北 0°，正东 90°）<input type="number" class="input input-sm" data-deg min="0" max="359.99" step="0.01" /></label>
        <label>风速（米／秒）<input type="number" class="input input-sm" data-speed min="0" max="8" step="0.01" /></label>
      </div>
    </details>
    <small data-hint></small>
    <button type="button" class="btn btn-primary" data-weather-apply>${icon('broadcast', 'icon-sm')} 应用天气</button>
  `;
  const $ = (key) => root.querySelector('[data-' + key + ']');
  const buttons = Array.from(root.querySelectorAll('[data-weather]'));
  const bars = Array.from(root.querySelectorAll('progress'));
  const lock = $('wd-wlock'),
    mins = $('mins'),
    deg = $('deg'),
    speed = $('speed');
  const allow = $('allow'),
    winter = $('winter');
  let env,
    clock,
    chosen,
    busy = false,
    disposed = false,
    dirty = false,
    pollAt = 0,
    checking = false;
  const now = () => clock + performance.now();
  const numeric = [mins, deg, speed];
  function paint() {
    const snow = allow.checked && isSnow(chosen);
    for (const button of buttons) {
      const selected = chosen === button.dataset.weather;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = !canEdit || busy || (!allow.checked && isSnow(button.dataset.weather));
    }
    for (const field of [lock, allow, winter, ...numeric, $('weather-apply')]) field.disabled = !canEdit || busy;
    if (!allow.checked) winter.disabled = true;
    if (lock.checked) mins.disabled = true;
    $('advanced').hidden = !snow;
    $('hint').textContent = !allow.checked
      ? '应用后会停雪并清退残雪，保留原六种天气。'
      : lock.checked
        ? '锁定后雪量仍随时间变化。停雪会保留残雪，让它自然融化。'
        : '限时 1 至 120 分钟，留空由系统轮换。限时降雪结束后转为多云。';
    tick();
  }

  function tick() {
    const at = now();
    const line = isWeatherLine(env.weatherLine) ? env.weatherLine : null;
    const state = line ? sampleWeather(line, at) : null;
    const label = WEATHER_PRESETS[env.weatherId]?.label || '待同步';
    const wind = state?.snowIntensity > 0.01 ? ' · ' + state.windSpeed.toFixed(1) + ' 米/秒' : '';
    const isThawing = state?.active && !isSnow(env.weatherId);
    $('current').textContent = label + (isThawing ? (line.clearSnow ? ' · 清雪中' : ' · 融雪中') : wind);
    const sec = Math.max(0, Math.ceil((env.weatherEndsAtMs - at) / 1000));
    $('until').textContent = env.weatherLocked
      ? '已锁定'
      : env.weatherEndsAtMs && sec > 0
        ? (env.weatherDurationMin ? '限时 ' : '轮换 ') + Math.floor(sec / 60) + '分' + (sec % 60) + '秒'
        : '自动轮换';
    $('cover').hidden = !state?.active;
    bars.forEach((bar, i) => {
      const n = state?.snowCover[i] || 0;
      bar.value = n;
      bar.previousElementSibling.textContent = percent(n);
    });
    $('stop').disabled = busy || !canEdit || !isSnow(env.weatherId);
    $('clear').disabled = busy || !canEdit || (!state?.active && !isSnow(env.weatherId));
  }

  function receive(live, force = false) {
    if (disposed || !live) return;
    if (env?.weatherLine && live.weatherLine?.rev < env.weatherLine.rev) return;
    if (env?.serverTimeMs && live.serverTimeMs < env.serverTimeMs) return;
    clock = (live.serverTimeMs || Date.now()) - performance.now();
    env = live;
    if (force || !dirty) {
      chosen = env.weatherId || 'clear';
      allow.checked = env.snowEnabled !== false;
      winter.checked = !!env.winterRotation;
      lock.checked = !!env.weatherLocked;
      mins.value = env.weatherDurationMin || '';
      deg.value = env.weatherLine?.deg ?? 90;
      speed.value = env.weatherLine?.speed ?? WEATHER_PRESETS[chosen]?.windSpeed ?? 0;
      dirty = false;
    }
    paint();
  }

  function patch() {
    if (!canEdit || !dirty) return {};
    const snow = allow.checked && isSnow(chosen);
    for (const input of numeric) {
      if (input.disabled || (input !== mins && !snow)) continue;
      input.required = input !== mins;
      if (!input.reportValidity()) throw new Error('请检查天气参数');
    }
    const p = { snowEnabled: allow.checked, winterRotation: allow.checked && winter.checked };
    // Turning off a running storm lets the server stop and release its existing lock.
    if (!allow.checked && isSnow(env.weatherId) && chosen === 'cloudy') return p;
    return {
      ...p,
      weatherId: chosen,
      weatherLocked: lock.checked,
      weatherDurationMin: lock.checked || !mins.value ? null : Number(mins.value),
      ...(snow ? { windDeg: Number(deg.value), windSpeed: Number(speed.value) } : {}),
    };
  }

  async function submit(action) {
    if (busy || !canEdit) return;
    if (
      action === 'clear' &&
      !(await confirmDialog({
        title: '清除全城积雪',
        message: '将停雪并在几秒内清除道路、屋顶、树冠和草地上的残雪。需要自然融化时请选择停雪。',
        danger: true,
        confirmLabel: '停雪并清除',
      }))
    )
      return;
    if (disposed) return;
    try {
      const payload = action ? { snowAction: action } : patch();
      if (!Object.keys(payload).length) {
        toast('当前天气配置已生效');
        return;
      }
      busy = true;
      paint();
      const response = await api.put('/api/admin/world/env', payload);
      receive(response.worldEnv, true);
      toast(
        action === 'stop'
          ? '全城已停雪，积雪将自然融化'
          : action === 'clear'
            ? '正在清除全城积雪'
            : '天气已广播至全服',
        'success'
      );
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      busy = false;
      if (!disposed) paint();
    }
  }

  for (const button of buttons)
    button.addEventListener('click', () => {
      const id = button.dataset.weather;
      if (id !== chosen) {
        speed.value = WEATHER_PRESETS[id].windSpeed;
        if (id === 'snowstorm' && !mins.value && !lock.checked) mins.value = 5;
      }
      chosen = id;
      dirty = true;
      paint();
    });
  for (const input of [lock, winter, allow, ...numeric])
    input.addEventListener('input', () => {
      dirty = true;
      if (!allow.checked) {
        winter.checked = false;
        if (isSnow(chosen)) {
          chosen = 'cloudy';
          lock.checked = false;
          mins.value = '';
        }
      }
      paint();
    });
  $('weather-apply').addEventListener('click', () => submit());
  $('stop').addEventListener('click', () => submit('stop'));
  $('clear').addEventListener('click', () => submit('clear'));
  receive(initial, true);
  async function refresh() {
    if (document.hidden || disposed) return;
    tick();
    if (!canEdit || busy || checking || performance.now() < pollAt) return;
    pollAt = performance.now() + 15000;
    checking = true;
    try {
      const live = await api.get('/api/admin/world/env');
      if (!busy) receive(live.worldEnv);
    } catch {
      if (!disposed) $('until').textContent = '同步中';
    } finally {
      checking = false;
    }
  }
  pollAt = performance.now() + 15000;
  const timer = setInterval(refresh, 1000);
  return {
    patch,
    receive,
    dispose: () => {
      disposed = true;
      clearInterval(timer);
    },
  };
}
