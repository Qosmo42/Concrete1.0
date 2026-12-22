import { ORIGIN_LAT, ORIGIN_LON } from "../config/landmarks";
import type { LiveWeatherState } from "../types";

const FORECAST_URL =
  `https://api.open-meteo.com/v1/forecast?latitude=${ORIGIN_LAT}&longitude=${ORIGIN_LON}&current=temperature_2m,relative_humidity_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,visibility,weather_code&timezone=Asia%2FShanghai`;

const AIR_QUALITY_URL =
  `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${ORIGIN_LAT}&longitude=${ORIGIN_LON}&current=pm2_5,us_aqi,aerosol_optical_depth&timezone=Asia%2FShanghai`;

export function weatherCodeToZh(code: number): string {
  if (code === 0) return "晴朗";
  if (code === 1) return "少云";
  if (code === 2) return "多云";
  if (code === 3) return "阴天";
  if (code === 45 || code === 48) return "盆地轻雾";
  if (code >= 51 && code <= 57) return "细雨";
  if (code >= 61 && code <= 67) return "小雨";
  if (code >= 71 && code <= 77) return "雨雪";
  if (code >= 80 && code <= 82) return "阵雨";
  if (code >= 95) return "雷雨";
  return "多云";
}

export function computeSnowVisibility(params: {
  visibilityKm: number;
  pm25: number;
  cloudLow: number;
  cloudMid: number;
  cloudCover: number;
  aod: number;
}): { score: number; verdict: string } {
  const visScore = Math.min(1, Math.max(0, (params.visibilityKm - 4) / 28)) * 42;
  const pmScore = Math.min(1, Math.max(0, 1 - (params.pm25 - 10) / 85)) * 28;
  const effectiveCloud = params.cloudLow * 0.65 + params.cloudMid * 0.25 + params.cloudCover * 0.1;
  const cloudScore = Math.min(1, Math.max(0, 1 - effectiveCloud / 92)) * 22;
  const aodScore = Math.min(1, Math.max(0, 1 - params.aod / 0.85)) * 8;

  const score = Math.round(Math.min(100, Math.max(0, visScore + pmScore + cloudScore + aodScore)));
  let verdict = "难见 · 盆地厚云薄雾";
  if (score >= 76) {
    verdict = "极佳 · 推窗见雪山";
  } else if (score >= 52) {
    verdict = "良好 · 高处可望雪峰";
  } else if (score >= 28) {
    verdict = "一般 · 盆地轻雾";
  }
  return { score, verdict };
}

export function getDefaultFallbackWeather(): LiveWeatherState {
  const metrics = {
    visibilityKm: 13.5,
    pm25: 38,
    cloudLow: 42,
    cloudMid: 38,
    cloudCover: 56,
    aod: 0.36
  };
  const { score, verdict } = computeSnowVisibility(metrics);
  return {
    status: "degraded",
    temperatureC: 11,
    relativeHumidity: 74,
    visibilityKm: metrics.visibilityKm,
    cloudCover: metrics.cloudCover,
    cloudLow: metrics.cloudLow,
    cloudMid: metrics.cloudMid,
    pm25: metrics.pm25,
    aqi: 68,
    aod: metrics.aod,
    weatherCode: 2,
    weatherLabel: "基准气象参考",
    snowScore: score,
    snowVerdict: verdict
  };
}

export async function fetchChengduWeather(): Promise<LiveWeatherState> {
  const fallback = getDefaultFallbackWeather();
  try {
    const [forecastRes, airRes] = await Promise.allSettled([
      fetch(FORECAST_URL, { signal: AbortSignal.timeout(3000) }).then((r) => {
        if (!r.ok) throw new Error(`Forecast HTTP ${r.status}`);
        return r.json();
      }),
      fetch(AIR_QUALITY_URL, { signal: AbortSignal.timeout(3000) }).then((r) => {
        if (!r.ok) throw new Error(`AQ HTTP ${r.status}`);
        return r.json();
      })
    ]);

    const fc = forecastRes.status === "fulfilled" ? forecastRes.value?.current : null;
    const aq = airRes.status === "fulfilled" ? airRes.value?.current : null;

    if (!fc && !aq) {
      return fallback;
    }

    const temperatureC =
      typeof fc?.temperature_2m === "number" ? Math.round(fc.temperature_2m * 10) / 10 : fallback.temperatureC;
    const relativeHumidity =
      typeof fc?.relative_humidity_2m === "number" ? Math.round(fc.relative_humidity_2m) : fallback.relativeHumidity;
    const visibilityKm =
      typeof fc?.visibility === "number"
        ? Math.round((fc.visibility / 1000) * 10) / 10
        : fallback.visibilityKm;
    const cloudCover = typeof fc?.cloud_cover === "number" ? Math.round(fc.cloud_cover) : fallback.cloudCover;
    const cloudLow = typeof fc?.cloud_cover_low === "number" ? Math.round(fc.cloud_cover_low) : cloudCover;
    const cloudMid = typeof fc?.cloud_cover_mid === "number" ? Math.round(fc.cloud_cover_mid) : cloudCover;
    const weatherCode = typeof fc?.weather_code === "number" ? fc.weather_code : fallback.weatherCode;

    const pm25 = typeof aq?.pm2_5 === "number" ? Math.round(aq.pm2_5 * 10) / 10 : fallback.pm25;
    const aqi = typeof aq?.us_aqi === "number" ? Math.round(aq.us_aqi) : fallback.aqi;
    const aod = typeof aq?.aerosol_optical_depth === "number" ? Math.round(aq.aerosol_optical_depth * 100) / 100 : fallback.aod;

    const { score, verdict } = computeSnowVisibility({
      visibilityKm,
      pm25,
      cloudLow,
      cloudMid,
      cloudCover,
      aod
    });

    return {
      status: fc ? "live" : "degraded",
      fetchedAt: fc?.time || aq?.time || new Date().toISOString(),
      temperatureC,
      relativeHumidity,
      visibilityKm,
      cloudCover,
      cloudLow,
      cloudMid,
      pm25,
      aqi,
      aod,
      weatherCode,
      weatherLabel: fc ? weatherCodeToZh(weatherCode) : fallback.weatherLabel,
      snowScore: score,
      snowVerdict: verdict
    };
  } catch {
    return fallback;
  }
}
