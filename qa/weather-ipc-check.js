/* 天气 IPC 真连通性检查：从渲染层走 preload -> 主进程 net.fetch -> MSN。 */
(async () => {
  const out = { ok: false };
  try {
    const res = await window.ff.weatherFetch(true);
    out.ok = !!(res && res.ok && res.data && res.data.current && res.data.forecast);
    out.fetchedAt = res && res.fetchedAt;
    out.cached = res && res.cached;
    out.stale = res && res.stale;
    out.error = res && res.error;
    out.location = res && res.data && res.data.location && res.data.location.displayName;
    out.temperature = res && res.data && res.data.current && res.data.current.temperature;
    out.forecastCount = res && res.data && res.data.forecast && res.data.forecast.length;
    out.firstForecast = res && res.data && res.data.forecast && res.data.forecast[0];
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
