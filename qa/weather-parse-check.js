/* 用已下载的 MSN 天气页面样本验证解析器；不联网、不启动 Electron。 */
const fs = require('node:fs');
const path = require('node:path');
const { parseWeatherHtml } = require(path.join(__dirname, '..', 'weather-service.js'));

const html = fs.readFileSync(path.join(__dirname, 'msn-weather.html'), 'utf8');
const data = parseWeatherHtml(html);
const current = data.current;
const first = data.forecast && data.forecast[0];
const hourly = data.hourly || [];
const hourTimes = hourly.map((x) => Date.parse(x.time));
const hourAscending = hourTimes.every((t, i) => i === 0 || t > hourTimes[i - 1]);
const hourPrecipComplete = hourly.every((x) => Number.isFinite(x.precipChance));
const nowcast = data.nowcasting || {};
const checks = {
  ok: !!(current && current.temperature !== null && data.forecast && data.forecast.length >= 5 && data.location && data.location.displayName
    && hourly.length === 24 && hourAscending && hourPrecipComplete
    && hourly[0].precipChance === current.precipChance
    && current.sunrise && current.sunset && current.moonPhase
    && nowcast.summary),
  temperature: current.temperature,
  feels: current.feels,
  cap: current.cap,
  humidity: current.humidity,
  windDesc: current.windDesc,
  aqi: current.aqi,
  aqiSeverity: current.aqiSeverity,
  pressure: current.pressure,
  visibility: current.visibility,
  uv: current.uv,
  precipChance: current.precipChance,
  sunrise: current.sunrise,
  sunset: current.sunset,
  moonPhase: current.moonPhase,
  nowcast,
  hourlyCount: hourly.length,
  hourlyFirst: hourly[0] && { time: hourly[0].time, timeText: hourly[0].timeStr, precipChance: hourly[0].precipChance, windSpeed: hourly[0].windSpeed },
  hourlySecondPrecip: hourly[1] && hourly[1].precipChance,
  hourlyLast: hourly[23] && { time: hourly[23].time, timeText: hourly[23].timeStr, precipChance: hourly[23].precipChance, windSpeed: hourly[23].windSpeed },
  hourlyAscending: hourAscending,
  hourlyPrecipComplete: hourPrecipComplete,
  location: data.location.displayName,
  updatedAt: data.updatedAt,
  forecastCount: data.forecast.length,
  firstForecast: first && {
    date: first.date, high: first.high, low: first.low, cap: first.cap, rainAmount: first.rainAmount,
    precipChance: first.precipChance, sunrise: first.sunrise, sunset: first.sunset, moonPhase: first.moonPhase,
  },
};
console.log(JSON.stringify(checks, null, 2));
if (!checks.ok) process.exitCode = 1;
