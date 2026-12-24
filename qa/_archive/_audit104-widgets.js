/* R104 审计：白噪音·Lofi（webview 生命周期 / 站点切换 / 保留后台开关）与天气（缓存 / 成功渲染 / 失败与过期分支） */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = ff;
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const host = () => document.querySelector('#page-host > .page-host:not(.page-keepalive)');
  const go = async (id, sel, tries = 40) => {
    for (let i = 0; i < tries; i += 1) {
      registry.activate(id);
      await sleep(250);
      const h = host();
      if (h && (!sel || h.querySelector(sel))) return h;
    }
    return host();
  };
  const now = Date.now();
  const dayKey = (offset) => {
    const d = new Date(now + offset * 86400000);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };

  try {
    // ================= 天气 =================
    const W_CACHE = 'yantu.weather.cache.v1';
    localStorage.removeItem(W_CACHE);
    let wh = await go('weather', '.weather-page');
    await sleep(1200);
    let status = wh.querySelector('[data-ref="weatherStatus"]');
    let body = wh.querySelector('[data-ref="weatherBody"]');
    check('weather-first-view-coherent', (() => {
      const hero = wh.querySelector('.weather-hero');
      const empty = wh.querySelector('.weather-empty');
      if (hero) return /^\d+$/.test((wh.querySelector('.weather-temp') || {}).textContent || '') && /更新于|已获取天气/.test(status.textContent);
      return !!empty && /暂时没有取到天气/.test(status.textContent) && status.classList.contains('is-error');
    })(), (wh.querySelector('.weather-temp') || {}).textContent + ' / ' + status.textContent);
    check('weather-refresh-enabled', wh.querySelector('[data-ref="weatherRefresh"]').disabled === false, wh.querySelector('[data-ref="weatherRefresh"]').disabled);

    const fixture = {
      updatedAt: new Date(now).toISOString(),
      location: { displayName: '江西省 赣州市', detected: true },
      current: {
        temperature: 12, feels: 16, cap: '多云', humidity: 90, aqi: 160, aqiSeverity: '中度污染',
        precipChance: 60, uv: 7, uvDesc: '强', windSpeed: 30, visibility: 3,
      },
      forecast: [
        { date: dayKey(0), cap: '多云', high: 15, low: 5, precipChance: 60 },
        { date: dayKey(1), cap: '小雨', high: 13, low: 6, precipChance: 80 },
        { date: dayKey(2), cap: '晴', high: 18, low: 7, precipChance: 10 },
      ],
      nowcasting: { summary: '未来两小时有小雨' },
      sourceUrl: 'https://www.msn.com/zh-cn/weather',
    };
    localStorage.setItem(W_CACHE, JSON.stringify({ data: fixture, fetchedAt: now }));
    // 关掉再打开模块 = 重新挂载，走缓存分支（10 分钟内不请求网络）
    registry.setEnabled('weather', false);
    await sleep(300);
    registry.setEnabled('weather', true);
    await sleep(300);
    wh = await go('weather', '.weather-page');
    await sleep(1000);
    status = wh.querySelector('[data-ref="weatherStatus"]');
    body = wh.querySelector('[data-ref="weatherBody"]');
    const tempNode = wh.querySelector('.weather-temp');
    check('weather-cache-no-empty', !wh.querySelector('.weather-empty'), '');
    check('weather-temp-12', tempNode && tempNode.textContent === '12', tempNode && tempNode.textContent);
    check('weather-location', /赣州市/.test(wh.querySelector('.weather-location') ? wh.querySelector('.weather-location').textContent : ''), '');
    check('weather-status-updated', /更新于/.test(status.textContent) && !status.classList.contains('is-error'), status.textContent);
    check('weather-forecast-3', wh.querySelectorAll('.forecast-day').length === 3, wh.querySelectorAll('.forecast-day').length);
    const advice = Array.from(wh.querySelectorAll('.weather-advice-list li')).map((x) => x.textContent);
    check('weather-advice-rain', advice.length === 4 && advice.some((t) => /伞/.test(t)) && advice.some((t) => /通风|外套/.test(t)), advice.join(' | '));
    check('weather-nowcast', /未来两小时/.test(wh.textContent), '');

    // 刷新：联网成功则换新数据，失败则保留缓存并标灰，两种都不允许空屏
    wh.querySelector('[data-ref="weatherRefresh"]').click();
    await sleep(1500);
    status = wh.querySelector('[data-ref="weatherStatus"]');
    const tempAfter = wh.querySelector('.weather-temp');
    const refreshed = /更新于|已获取天气/.test(status.textContent) && !status.classList.contains('is-warn');
    const staleKept = /刷新失败，显示上次缓存/.test(status.textContent) && status.classList.contains('is-warn');
    check('weather-refresh-branch', (refreshed && tempAfter && /^\d+$/.test(tempAfter.textContent)) || (staleKept && tempAfter && tempAfter.textContent === '12'),
      status.textContent + ' / ' + (tempAfter && tempAfter.textContent));
    const cacheRaw = JSON.parse(localStorage.getItem(W_CACHE) || '{}');
    check('weather-cache-written', cacheRaw && cacheRaw.data && cacheRaw.data.current && Number(cacheRaw.fetchedAt) > 0, cacheRaw && cacheRaw.fetchedAt);

    // ================= 白噪音 =================
    localStorage.removeItem('ff:noise:tab');
    localStorage.removeItem('ff:noise:keep-bili-bg');
    // 噪音页 keepAlive，启动时就已挂载；关掉再打开强制按默认站点重新挂载
    registry.setEnabled('noise', false);
    await sleep(300);
    registry.setEnabled('noise', true);
    await sleep(300);
    let nh = await go('noise', '.noise-page');
    await sleep(1500);
    const segs = Array.from(nh.querySelectorAll('.seg-btn'));
    check('noise-3-stations', segs.length === 3 && segs[0].classList.contains('is-active'), segs.map((s) => s.textContent.trim()).join('|'));
    check('noise-default-tab', localStorage.getItem('ff:noise:tab') === null || localStorage.getItem('ff:noise:tab') === 'noise', localStorage.getItem('ff:noise:tab'));
    const openA = nh.querySelector('[data-ref="open"]');
    check('noise-open-href-noise', openA && /white-noises\.com/.test(openA.getAttribute('href') || ''), openA && openA.getAttribute('href'));
    const frameSrc = () => {
      const f = nh.querySelector('webview.noise-frame');
      return f ? String(f.getAttribute('src') || '') : '';
    };
    check('noise-frame-or-fallback', /white-noises\.com/.test(frameSrc())
      || !nh.querySelector('[data-ref="fallback"]').hidden, frameSrc() || 'fallback');

    segs[1].click();
    await sleep(600);
    check('noise-lofi-tab', localStorage.getItem('ff:noise:tab') === 'lofi' && segs[1].classList.contains('is-active'), localStorage.getItem('ff:noise:tab'));
    check('noise-open-href-lofi', /lofi\.88lin\.eu\.org/.test(nh.querySelector('[data-ref="open"]').getAttribute('href') || ''), nh.querySelector('[data-ref="open"]').getAttribute('href'));
    check('noise-lofi-frame', /lofi\.88lin\.eu\.org/.test(frameSrc()) || !nh.querySelector('[data-ref="fallback"]').hidden, frameSrc());

    Array.from(nh.querySelectorAll('.seg-btn'))[2].click();
    await sleep(500);
    const start = nh.querySelector('[data-ref="start"]');
    check('noise-bili-armed-start', start && start.hidden === false && !nh.querySelector('webview.noise-frame'), start && start.hidden);
    check('noise-bili-start-btn', /加载 B站直播/.test(nh.querySelector('[data-ref="startBili"]').textContent), '');
    nh.querySelector('[data-ref="startBili"]').click();
    await sleep(500);
    check('noise-bili-frame', /cid=27519423/.test(frameSrc()), frameSrc());

    const keep = nh.querySelector('[data-ref="keepBili"]');
    keep.click();
    check('noise-keep-bili-on', localStorage.getItem('ff:noise:keep-bili-bg') === '1', localStorage.getItem('ff:noise:keep-bili-bg'));
    keep.click();
    check('noise-keep-bili-off', localStorage.getItem('ff:noise:keep-bili-bg') === '0', localStorage.getItem('ff:noise:keep-bili-bg'));

    // 切走 1.4s 后释放 B 站 webview，回来重新给启动面板
    await go('tasks', '.page-host', 10);
    await sleep(1900);
    nh = await go('noise', '.noise-page');
    await sleep(600);
    check('noise-bili-released-on-hide', !nh.querySelector('webview.noise-frame')
      && nh.querySelector('[data-ref="start"]').hidden === false, '');
    check('noise-hint-present', /后台|B站/.test(nh.querySelector('.noise-hint') ? nh.querySelector('.noise-hint').textContent : ''), '');

    // 清掉天气缓存与噪声站点记忆，避免污染后续套件
    localStorage.removeItem('yantu.weather.cache.v1');
    localStorage.removeItem('ff:noise:tab');
    localStorage.removeItem('ff:noise:keep-bili-bg');

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', pass: false, detail: String((e && e.stack) || e) });
    out.ok = false;
  }
  return out;
})()
