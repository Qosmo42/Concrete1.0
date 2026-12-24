// 天气插件：主进程抓取 MSN 天气，这一页只负责展示和建议。
// 网络失败时优先显示上次缓存；没有缓存就给出重试入口，不影响其他模块。
import { el, clear, toast } from '../../core/dom.js';
import { icon } from '../../core/icons.js';

const SOURCE_URL = 'https://www.msn.cn/zh-cn/weather/forecast';
const CACHE_KEY = 'yantu.weather.cache.v1';
const AUTO_REFRESH_MS = 30 * 60 * 1000;
const CACHE_FRESH_MS = 10 * 60 * 1000;

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function n(value) {
  return value === null || value === undefined || Number.isNaN(Number(value)) ? null : Number(value);
}

function temp(value) {
  const v = n(value);
  return v === null ? '—' : Math.round(v) + '°';
}

function pct(value) {
  const v = n(value);
  return v === null ? '—' : Math.round(v) + '%';
}

function placeName(location) {
  if (!location) return '当前位置';
  const parts = String(location.displayName || '').split(/\s*,\s*/).filter(Boolean);
  if (parts.length > 1) return parts.filter(x => x !== '中华人民共和国').join(' · ');
  return location.displayName || [location.region, location.subRegion, location.locality].filter(Boolean).join(' · ') || '当前位置';
}

function dateParts(value) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return null;
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), week: WEEK[d.getDay()] };
}

function dayLabel(value, index) {
  const p = dateParts(value);
  if (!p) return index === 0 ? '今天' : index === 1 ? '明天' : '—';
  const now = new Date();
  const diff = Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  return p.week;
}

function monthDay(value) {
  const p = dateParts(value);
  return p ? p.m + '/' + p.d : '—';
}

function fmtUpdated(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (x) => String(x).padStart(2, '0');
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function clockLabel(value) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return '—';
  const pad = (x) => String(x).padStart(2, '0');
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function hourLabel(value) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return '—';
  return String(d.getHours()).padStart(2, '0') + ':00';
}

// 把 MSN 的天气描述归成七类，用于小时图标和整页背景。
function conditionKind(cap, symbol, isNight) {
  const text = String(cap || '');
  const code = String(symbol || '');
  if (/雷|暴|飑/.test(text)) return 'storm';
  if (/雪|冰|霜|冻/.test(text)) return 'snow';
  if (/雨|降水|阵雨|毛毛雨/.test(text)) return 'rain';
  if (/雾|霾|沙|尘|烟/.test(text)) return 'fog';
  if (/云|阴|多云/.test(text)) return 'cloudy';
  if (isNight || /^n/i.test(code)) return 'clear-night';
  return 'sunny';
}

// Windows 自带 Segoe UI Emoji 的彩色天气表情，避免再画一套灰色线性图标。
// 白天的晴 / 多云 / 阴 / 雨 / 雷 / 雪 / 雾与夜间晴 / 多云分别取形。
function weatherEmoji(kind, isNight) {
  if (kind === 'storm') return '⛈️';
  if (kind === 'snow') return '🌨️';
  if (kind === 'rain') return '🌧️';
  if (kind === 'fog') return '🌫️';
  if (kind === 'cloudy') return isNight ? '☁️' : '⛅';
  if (kind === 'clear-night') return '🌙';
  return isNight ? '🌙' : '☀️';
}

function isNightHour(hour) {
  return hour && (hour.dayNight === 'n' || /^n/i.test(String(hour.symbol || '')));
}

function setWeatherLook(page, data) {
  if (!page) return;
  const c = (data && data.current) || {};
  const kind = conditionKind(c.cap, c.symbol, c.isNight);
  page.dataset.weather = kind;
  page.classList.toggle('is-night', !!c.isNight || kind === 'clear-night');
}

function advise(data) {
  const c = (data && data.current) || {};
  const today = (data && data.forecast && data.forecast[0]) || {};
  const tips = [];
  const rain = n(today.rainAmount);
  const chance = n(c.precipChance);
  if ((rain !== null && rain > 0) || (chance !== null && chance >= 40)) {
    tips.push('今天可能有降水，出门带把伞，路上给自己留一点余量。');
  }
  const high = n(today.high);
  const low = n(today.low);
  const t = n(c.temperature);
  const feels = n(c.feels);
  if (feels !== null && t !== null && feels - t >= 4) tips.push('体感比实际气温高一些，出门穿透气的衣服，别闷出一身汗。');
  if (high !== null && high >= 30) tips.push('白天偏热，注意补水，尽量避开最晒的时段。');
  else if (low !== null && low <= 8) tips.push('早晚偏凉，出门加一件外套，别让手和脖子受凉。');
  else if (high !== null && low !== null && high - low >= 10) tips.push('早晚温差有点大，带一件薄外套更稳妥。');
  else if (t !== null && t <= 10) tips.push('体感偏凉，出门记得穿够，专注前先让自己暖起来。');

  if (n(c.humidity) !== null && Number(c.humidity) >= 85) tips.push('湿度偏高，室内记得通风，久坐后起来走两步。');
  else if (n(c.humidity) !== null && Number(c.humidity) <= 35) tips.push('空气偏干，桌上放杯水，隔一会儿喝一口。');
  if (n(c.uv) !== null && (Number(c.uv) >= 6 || String(c.uvDesc || '').includes('强'))) tips.push('紫外线较强，外出记得防晒，别在太阳下久站。');
  if (n(c.aqi) !== null && Number(c.aqi) >= 150) tips.push('空气质量不太好，减少长时间户外活动，室内可以开净化器。');
  else if (n(c.aqi) !== null && Number(c.aqi) >= 100) tips.push('空气质量一般，敏感人群少在户外久待。');
  if (n(c.windSpeed) !== null && Number(c.windSpeed) >= 25) tips.push('风有点大，骑车或打伞注意稳住，外套选防风一点的。');
  if (n(c.visibility) !== null && Number(c.visibility) < 5) tips.push('能见度较低，出门注意车流，别边走边看手机。');
  if (!tips.length) {
    tips.push('天气整体平稳，适合按自己的节奏安排今天的专注。');
    if (c.cap) tips.push('当前' + c.cap + '，出门前再看一眼实时天气就好。');
  }
  if (tips.length < 2 && high !== null && low !== null) {
    tips.push('今天 ' + low + '–' + high + '°，按体感增减衣物，早晚出门带件薄外套。');
  }
  if (tips.length < 2 && c.cap) {
    tips.push('当前' + c.cap + '，路上留意天气变化，别让自己赶得太急。');
  }
  return tips.slice(0, 4);
}

function loadCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || !parsed.data.current) return null;
    return parsed;
  } catch (e) { return null; }
}

function saveCache(res) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      data: res.data,
      fetchedAt: res.fetchedAt || Date.now(),
    }));
  } catch (e) { /* 本地缓存失败不阻断展示 */ }
}

export default {
  id: 'weather',
  title: '天气',
  icon: 'weather',
  order: 9,
  canDisable: true,
  desc: '抓取 MSN 天气，给出门前的建议；关掉不影响计时和任务',
  styles: ['./modules/weather/view.css'],

  mount(root, ctx) {
    let state = {
      data: null,
      fetchedAt: 0,
      loading: false,
      error: '',
      stale: false,
    };
    let alive = true;

    root.append(el('div', { class: 'page weather-page' }, [
      el('div', { class: 'weather-inner' }, [
        el('header', { class: 'page-head page-head-row' }, [
          el('div', {}, [
            el('h1', { text: '天气' }),
            el('p', { text: '出门前先看一眼天气，再决定今天怎么安排。' }),
          ]),
          el('div', { class: 'head-acts' }, [
            el('button', {
              class: 'btn btn-ghost btn-sm',
              'data-ref': 'weatherRefresh',
              html: icon('reset') + '<span>刷新</span>',
              onclick: () => load(true),
            }),
            el('button', {
              class: 'btn btn-ghost btn-sm',
              'data-ref': 'weatherSource',
              html: icon('expand') + '<span>MSN 天气</span>',
              onclick: () => {
                const url = (state.data && state.data.sourceUrl) || SOURCE_URL;
                if (window.ff && typeof window.ff.openExternal === 'function') window.ff.openExternal(url).catch(() => {});
                else window.open(url, '_blank');
              },
            }),
          ]),
        ]),
        el('div', { class: 'weather-status', 'data-ref': 'weatherStatus' }),
        el('div', { 'data-ref': 'weatherBody' }),
        el('p', { class: 'weather-foot', text: '数据来自 MSN 天气；定位由 MSN 根据网络位置判断，可能不是你此刻的精确位置。' }),
      ]),
    ]));

    const refs = {
      page: root.querySelector('.weather-page'),
      status: root.querySelector('[data-ref="weatherStatus"]'),
      body: root.querySelector('[data-ref="weatherBody"]'),
      refresh: root.querySelector('[data-ref="weatherRefresh"]'),
    };

    function setStatus(text, tone) {
      if (!refs.status) return;
      refs.status.textContent = text;
      refs.status.className = 'weather-status' + (tone ? ' is-' + tone : '');
    }

    function statusText() {
      if (state.loading) return { text: '正在从 MSN 天气获取最新数据…', tone: 'loading' };
      if (state.data) {
        const when = fmtUpdated(state.data.updatedAt) || (state.fetchedAt ? fmtUpdated(new Date(state.fetchedAt).toISOString()) : '');
        return {
          text: (state.stale ? '刷新失败，显示上次缓存 · ' : '') + (when ? '更新于 ' + when : '已获取天气'),
          tone: state.stale ? 'warn' : '',
        };
      }
      if (state.error) return { text: '暂时没有取到天气：' + state.error, tone: 'error' };
      return { text: '还没有获取天气', tone: '' };
    }

    function render() {
      if (!alive) return;
      setWeatherLook(refs.page, state.data);
      const s = statusText();
      setStatus(s.text, s.tone);
      if (refs.refresh) {
        refs.refresh.disabled = state.loading;
        refs.refresh.classList.toggle('is-loading', state.loading);
      }
      clear(refs.body);

      if (!state.data) {
        refs.body.append(el('div', { class: 'card card-pad weather-empty' }, [
          el('div', { class: 'weather-empty-ico', html: icon('weather') }),
          el('h3', { class: 'card-title', text: state.loading ? '正在等天气回来' : '还没有取到天气' }),
          el('p', { class: 'card-sub', text: state.loading ? 'MSN 页面加载和解析通常只需要几秒。' : (state.error || '检查网络后点「刷新」，或者直接打开 MSN 天气查看。') }),
          el('button', {
            class: 'btn btn-primary btn-sm',
            text: '再试一次',
            disabled: state.loading,
            onclick: () => load(true),
          }),
        ]));
        return;
      }

      const d = state.data;
      const c = d.current || {};
      const today = (d.forecast && d.forecast[0]) || {};
      const advice = advise(d);
      const nowcast = (d.nowcasting && (d.nowcasting.taskbarSummary || d.nowcasting.summary)) || '';

      refs.body.append(el('section', { class: 'card weather-hero' }, [
        el('div', { class: 'weather-now' }, [
          el('p', { class: 'weather-location' }, [
            el('span', { class: 'weather-pin', html: icon('target') }),
            el('span', { text: placeName(d.location) }),
            d.location && d.location.detected ? el('span', { class: 'weather-loc-tip', text: '自动定位' }) : null,
          ]),
          el('div', { class: 'weather-temp-line' }, [
            el('span', {
              class: 'weather-emoji weather-hero-emoji',
              'aria-hidden': 'true',
              text: weatherEmoji(conditionKind(c.cap, c.symbol, c.isNight), c.isNight),
            }),
            el('strong', { class: 'weather-temp', text: c.temperature === null || c.temperature === undefined ? '—' : String(Math.round(Number(c.temperature))) }),
            el('span', { class: 'weather-degree', text: '°C' }),
            el('div', { class: 'weather-cap-wrap' }, [
              el('p', { class: 'weather-cap', text: c.cap || '天气' }),
              el('p', { class: 'weather-feels', text: c.feels === null || c.feels === undefined ? '体感 —' : '体感 ' + Math.round(Number(c.feels)) + '°' }),
            ]),
          ]),
          el('div', { class: 'weather-mini' }, [
            el('span', { class: 'tag', text: '今天 ' + temp(today.high) + ' / ' + temp(today.low) }),
            c.aqiSeverity ? el('span', { class: 'tag tag-muted', text: c.aqiSeverity + (c.aqi === null || c.aqi === undefined ? '' : ' ' + c.aqi) }) : null,
            c.precipChance === null || c.precipChance === undefined ? null : el('span', { class: 'tag tag-muted', text: '降水概率 ' + pct(c.precipChance) }),
            c.isNight ? el('span', { class: 'tag tag-muted', text: '夜间' }) : null,
          ]),
          nowcast ? el('p', { class: 'weather-nowcast' }, [
            el('span', { class: 'weather-nowcast-dot' }),
            el('span', { text: nowcast }),
          ]) : null,
        ]),
        el('div', { class: 'weather-advice' }, [
          el('p', { class: 'weather-advice-title' }, [el('span', { html: icon('spark') }), el('span', { text: '出门建议' })]),
          el('ul', { class: 'weather-advice-list' }, advice.map((text) => el('li', { text }))),
        ]),
      ]));

      if (Array.isArray(d.hourly) && d.hourly.length) refs.body.append(hourlyCard(d));

      refs.body.append(el('div', { class: 'weather-stats card card-pad' }, [
        stat('体感', temp(c.feels)),
        stat('湿度', pct(c.humidity)),
        stat('降水概率', pct(c.precipChance)),
        stat('风', c.windDesc || (c.windSpeed === null || c.windSpeed === undefined ? '—' : String(c.windSpeed) + ' km/h')),
        stat('空气质量', c.aqi === null || c.aqi === undefined ? '—' : String(c.aqi) + (c.aqiSeverity ? ' · ' + c.aqiSeverity.replace('空气', '') : '')),
        stat('能见度', c.visibility === null || c.visibility === undefined ? '—' : c.visibility + ' km'),
        stat('气压', c.pressure === null || c.pressure === undefined ? '—' : c.pressure + ' hPa'),
        stat('紫外线', c.uv === null || c.uv === undefined ? '—' : c.uv + (c.uvDesc ? ' · ' + c.uvDesc : '')),
        stat('日出 / 日落', clockLabel(c.sunrise) + ' / ' + clockLabel(c.sunset)),
        stat('月相', c.moonPhase || '—'),
      ]));

      refs.body.append(el('section', { class: 'card weather-forecast' }, [
        el('div', { class: 'card-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('calendar') }), el('span', { text: '未来几天' })]),
          el('span', { class: 'card-sub', text: d.forecast && d.forecast.length ? '往后 ' + Math.min(7, d.forecast.length) + ' 天' : '暂无预报' }),
        ]),
        el('div', { class: 'forecast-grid' }, (d.forecast || []).slice(0, 7).map((f, i) => el('div', { class: 'forecast-day' + (i === 0 ? ' is-today' : '') }, [
          el('p', { class: 'forecast-week', text: dayLabel(f.date, i) }),
          el('p', { class: 'forecast-date', text: monthDay(f.date) }),
          el('p', { class: 'forecast-cap', text: f.cap || '—' }),
          el('p', { class: 'forecast-emoji weather-emoji', 'aria-hidden': 'true', text: weatherEmoji(conditionKind(f.cap, f.symbol, false), false) }),
          el('p', { class: 'forecast-temp', text: temp(f.high) + ' / ' + temp(f.low) }),
          el('p', { class: 'forecast-rain', text: '降水 ' + pct(f.precipChance) }),
        ]))),
      ]));
    }

    function hourlyCard(data) {
      const hours = data.hourly || [];
      return el('section', { class: 'card weather-hourly' }, [
        el('div', { class: 'card-head weather-hourly-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('clock') }), el('span', { text: '未来 24 小时' })]),
          el('span', { class: 'card-sub', text: '逐小时 · 温度与降水概率' }),
        ]),
        el('div', { class: 'hourly-scroll' }, [
          el('div', { class: 'hourly-strip' }, hours.map((hour, index) => {
            const night = isNightHour(hour);
            const kind = conditionKind(hour.cap, hour.symbol, night);
            const chance = n(hour.precipChance);
            const rain = n(hour.rainAmount);
            const wind = n(hour.windSpeed);
            const time = index === 0 ? '现在' : hourLabel(hour.time);
            return el('div', {
              class: 'hour-cell' + (index === 0 ? ' is-now' : '') + (chance !== null && chance >= 40 ? ' is-wet' : ''),
              title: time + ' · ' + (hour.cap || '天气') + ' · 降水 ' + pct(hour.precipChance) + (wind !== null ? ' · 风 ' + wind + ' km/h' : ''),
            }, [
              el('p', { class: 'hour-time', text: time }),
              el('div', { class: 'hour-ico-wrap' }, [
                el('span', { class: 'hour-ico weather-emoji', 'aria-hidden': 'true', text: weatherEmoji(kind, night) }),
              ]),
              el('p', { class: 'hour-temp', text: temp(hour.temperature) }),
              el('p', { class: 'hour-cap', text: hour.cap || '—' }),
              el('p', { class: 'hour-rain', text: '降水 ' + pct(hour.precipChance) }),
              rain !== null && rain > 0 ? el('p', { class: 'hour-rain-amt', text: (hour.snowAmount ? '雪 ' : '雨 ') + rain + ' mm' }) : null,
              wind !== null ? el('p', { class: 'hour-wind', text: '风 ' + wind }) : null,
            ]);
          })),
        ]),
        el('p', { class: 'hourly-foot', text: '向右滑动查看后面的时段；降水概率来自 MSN 逐小时预报。' }),
      ]);
    }


    function stat(label, value) {
      return el('div', { class: 'weather-stat' }, [
        el('span', { class: 'weather-stat-label', text: label }),
        el('strong', { class: 'weather-stat-value', text: value }),
      ]);
    }

    async function load(force) {
      if (state.loading) return;
      state.loading = true;
      state.error = '';
      if (force) state.stale = false;
      render();
      try {
        let res = null;
        if (window.ff && typeof window.ff.weatherFetch === 'function') {
          res = await window.ff.weatherFetch(!!force);
        } else {
          throw new Error('当前环境不支持主进程抓取');
        }
        if (!alive) return;
        state.loading = false;
        if (!res || !res.ok) {
          state.error = (res && res.error) || '天气请求失败';
          if (!state.data) render();
          else { state.stale = true; render(); }
          return;
        }
        state.data = res.data;
        state.fetchedAt = res.fetchedAt || Date.now();
        state.stale = !!res.stale;
        if (res.stale && res.error) state.error = res.error;
        saveCache(res);
        render();
      } catch (e) {
        if (!alive) return;
        state.loading = false;
        state.error = e && e.message ? e.message : '天气请求失败';
        if (state.data) state.stale = true;
        render();
      }
    }

    const cached = loadCache();
    if (cached) {
      state.data = cached.data;
      state.fetchedAt = cached.fetchedAt || 0;
      render();
    } else {
      render();
    }

    const cacheAge = Date.now() - (state.fetchedAt || 0);
    if (!cached || cacheAge > CACHE_FRESH_MS) load(false);

    ctx.interval(() => {
      if (!document.hidden) load(false);
    }, AUTO_REFRESH_MS);

    return () => { alive = false; };
  },
};
