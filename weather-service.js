// MSN 天气抓取：只在主进程联网，渲染层通过 IPC 拿已经清洗过的数据。
// 页面结构来自 MSN 的 WeatherData JSON；这里不把整页 HTML 交给渲染层。
'use strict';

const { net } = require('electron');

const WEATHER_URL = 'https://www.msn.cn/zh-cn/weather/forecast';
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15000;

let cache = { at: 0, data: null };

function toNum(value) {
  if (value === null || value === undefined) return null;
  const match = String(value).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

function textOf(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object') {
    if (typeof value.children === 'string') return value.children;
    if (typeof value.dataValue === 'string') return value.dataValue;
  }
  return fallback;
}

function firstString(...values) {
  for (const value of values) {
    const text = textOf(value);
    if (text) return text;
  }
  return '';
}

function normalizeWeather(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('weather payload missing');
  const cc = raw.currentCondition || {};
  const curRaw = cc.currentRaw || {};
  const loc = raw.currentLocation || {};
  const forecast = Array.isArray(raw.forecast) ? raw.forecast : [];

  const current = {
    temperature: toNum(cc.currentTemperature !== undefined ? cc.currentTemperature : curRaw.temp),
    feels: toNum(cc.feels !== undefined ? cc.feels : curRaw.feels),
    cap: firstString(cc.shortCap, cc.skycode, curRaw.cap, '天气信息'),
    humidity: toNum(cc.humidity !== undefined ? cc.humidity : curRaw.rh),
    windDesc: firstString(cc.windDesc, curRaw.pvdrWindDir, ''),
    windSpeed: toNum(cc.windSpeedNumber !== undefined ? cc.windSpeedNumber : curRaw.windSpd),
    windGust: toNum(cc.windGustNumber !== undefined ? cc.windGustNumber : curRaw.windGust),
    aqi: toNum(cc.aqi !== undefined ? cc.aqi : curRaw.aqi),
    aqiSeverity: firstString(cc.aqiSeverity, curRaw.aqiSeverity, ''),
    primaryPollutant: firstString(cc.primaryPollutant, curRaw.primaryPollutant, ''),
    visibility: toNum(cc.visiblity !== undefined ? cc.visiblity : curRaw.vis),
    pressure: toNum(cc.baro !== undefined ? cc.baro : curRaw.baro),
    uv: toNum(cc.uv !== undefined ? cc.uv : curRaw.uv),
    uvDesc: firstString(cc.uvDesc, curRaw.uvDesc, ''),
    dewPoint: firstString(cc.dewPoint, curRaw.dewPt, ''),
    precipChance: toNum(textOf(cc.precipitation)),
    isNight: !!cc.isNight,
    symbol: firstString(cc.symbol, cc.pvdrIcon, ''),
    skyCode: firstString(cc.normalizedSkyCode, cc.skycode, ''),
    cloudCover: firstString(cc.cloudCover, ''),
    sunrise: firstString((forecast[0] || {}).almanac && (forecast[0] || {}).almanac.sunrise, ''),
    sunset: firstString((forecast[0] || {}).almanac && (forecast[0] || {}).almanac.sunset, ''),
    moonPhase: firstString((forecast[0] || {}).almanac && (forecast[0] || {}).almanac.moonPhase, ''),
  };
  const currentChance = current.precipChance;

  // 逐小时：MSN 把小时数据挂在每个 forecast 日的 hourly 上，拼起来正好是连续 24h+。
  // 只取有效时间、去重后按时间排序，避免不同日期的同一小时重复。
  const hourRows = [];
  forecast.slice(0, 3).forEach((day) => {
    const rows = Array.isArray(day.hourly) ? day.hourly : [];
    rows.forEach((item) => {
      const time = firstString(item.timeStr, item.time && item.time.dataValue, '');
      if (!time) return;
      hourRows.push({ item, time, dayIndex: Number(day.dayIndex) || 0 });
    });
  });
  const hourMap = new Map();
  hourRows.forEach(({ item, time, dayIndex }) => {
    if (!hourMap.has(time)) hourMap.set(time, { item, time, dayIndex });
  });
  const hourly = Array.from(hourMap.values())
    .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime())
    .slice(0, 24)
    .map(({ item, time, dayIndex }, index) => ({
      time,
      dayIndex,
      isNow: index === 0,
      temperature: toNum(item.temperature),
      feels: toNum(item.feels),
      cap: firstString(item.cap, item.summary, ''),
      symbol: firstString(item.symbol, item.pvdrIcon, ''),
      dayNight: firstString(item.daytime, item.symbol && item.symbol[0], ''),
      precipChance: toNum(item.precipitation !== undefined ? item.precipitation : (index === 0 ? currentChance : null)),
      rainAmount: toNum(item.rainAmount),
      snowAmount: toNum(item.snowAmount),
      humidity: toNum(item.humidity !== undefined ? item.humidity : item.rh),
      windDesc: firstString(item.windDesc, ''),
      windSpeed: toNum(item.windSpeed !== undefined ? item.windSpeed : item.pvdrWindSpd),
      windGust: toNum(item.windGust),
      aqi: toNum(item.aqi),
      uv: toNum(item.uv),
      visibility: toNum(item.visibility !== undefined ? item.visibility : item.vis),
      cloudCover: firstString(item.cloudCover, ''),
      summary: firstString(item.summary, ''),
    }));

  return {
    location: {
      displayName: firstString(loc.displayName, [loc.region, loc.subRegion, loc.locality].filter(Boolean).join(', '), '当前位置'),
      region: firstString(loc.region),
      subRegion: firstString(loc.subRegion),
      locality: firstString(loc.locality),
      country: firstString(loc.country),
      detected: !!loc.isDetected,
    },
    current,
    nowcasting: {
      summary: firstString(raw.nowcasting && raw.nowcasting.summary, ''),
      shortSummary: firstString(raw.nowcasting && raw.nowcasting.shortSummary, ''),
      taskbarSummary: firstString(raw.nowcasting && raw.nowcasting.taskbarSummary, ''),
      isRaining: !!(raw.nowcasting && raw.nowcasting.isRaining),
    },
    hourly,
    forecast: forecast.slice(0, 10).map((item, index) => ({
      date: firstString(item.day, item.validTime, ''),
      high: toNum(item.highTemp),
      low: toNum(item.lowTemp),
      highFeels: toNum(item.highFeels),
      lowFeels: toNum(item.lowFeels),
      cap: firstString(item.cap, item.dayCap, ''),
      dayCap: firstString(item.dayCap, item.cap, ''),
      nightCap: firstString(item.nightCap, ''),
      precipChance: toNum(item.precipitation),
      nightPrecipChance: toNum(item.nightPrecipitation),
      rainAmount: firstString(item.rainAmount, ''),
      snowAmount: firstString(item.snowAmount, ''),
      humidity: toNum(item.humidity),
      windSpeed: toNum(item.windSpeed),
      windMax: firstString(item.windMax, ''),
      aqi: toNum(item.aqi),
      uv: toNum(item.uv),
      uvDesc: firstString(item.uvDesc, ''),
      summary: Array.isArray(item.summaries) ? item.summaries.join(' ').trim() : '',
      sunrise: firstString(item.almanac && item.almanac.sunrise, ''),
      sunset: firstString(item.almanac && item.almanac.sunset, ''),
      moonPhase: firstString(item.almanac && item.almanac.moonPhase, ''),
      dayIndex: Number.isFinite(Number(item.dayIndex)) ? Number(item.dayIndex) : index,
    })),
    updatedAt: firstString(raw.lastUpdated, ''),
    sourceUrl: WEATHER_URL,
  };
}

function extractWeatherState(html) {
  const scripts = html.match(/<script[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const script of scripts) {
    const start = script.indexOf('>');
    const end = script.lastIndexOf('</script>');
    if (start < 0 || end <= start) continue;
    const body = script.slice(start + 1, end).trim();
    if (!body.startsWith('{')) continue;
    let parsed;
    try { parsed = JSON.parse(body); } catch (e) { continue; }
    const state = parsed && parsed.WeatherData && parsed.WeatherData['_@STATE@_'];
    if (state && state.currentCondition) return state;
  }
  throw new Error('MSN 天气页面里没有找到 WeatherData');
}

function parseWeatherHtml(html) {
  return normalizeWeather(extractWeatherState(html));
}

async function fetchWeather(force) {
  if (!force && cache.data && Date.now() - cache.at < CACHE_TTL_MS) {
    return { ok: true, data: cache.data, fetchedAt: cache.at, cached: true, stale: false };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await net.fetch(WEATHER_URL, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Accept': 'text/html,application/xhtml+xml',
      },
    });
    if (!response.ok) throw new Error('MSN 天气返回 HTTP ' + response.status);
    const html = await response.text();
    const state = extractWeatherState(html);
    const data = normalizeWeather(state);
    cache = { at: Date.now(), data };
    return { ok: true, data, fetchedAt: cache.at, cached: false, stale: false };
  } catch (err) {
    const message = err && err.name === 'AbortError' ? '天气请求超时' : (err && err.message ? err.message : '天气请求失败');
    if (cache.data) {
      return { ok: true, data: cache.data, fetchedAt: cache.at, cached: true, stale: true, error: message };
    }
    return { ok: false, error: message };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { fetchWeather, parseWeatherHtml, WEATHER_URL };
