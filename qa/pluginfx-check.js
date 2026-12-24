/* 本轮新功能专项：逐小时天气、天气背景、塔罗抽牌、随机源。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false };
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };

  try {
    store.replace({}, 'qa-pluginfx-reset');
    await waitFor(() => document.querySelector('.pomo-page') || document.querySelector('.toolkit-page'), 8000);
    await sleep(420);

    // ---------- 塔罗入口与全屏抽牌 ----------
    registry.activate('toolkit');
    await waitFor(() => document.querySelector('.toolkit-page'));
    await sleep(220);
    out.tarotEntry = !!document.querySelector('.tarot-entry');
    out.tarotTips = document.querySelectorAll('.tarot-entry-tips span').length;
    out.tarotOpenBtn = !!document.querySelector('[data-ref="tarotOpen"]');
    if (!out.tarotEntry || !out.tarotOpenBtn) throw new Error('塔罗入口没有挂载');
    document.querySelector('[data-ref="tarotOpen"]').click();
    await waitFor(() => document.querySelector('.tarot-overlay.is-open'), 5000);
    await sleep(160);
    out.tarotOverlayOpen = !!document.querySelector('.tarot-overlay.is-open');
    out.tarotFanCount = document.querySelectorAll('.tarot-pick-card').length;
    out.tarotFanBacks = document.querySelectorAll('.tarot-pick-card .tarot-back').length;
    out.tarotOverlayTips = document.querySelectorAll('.tarot-tips li').length;
    out.tarotBodyOpen = document.body.classList.contains('tarot-open');
    out.tarotBackdrop = (() => {
      const el = document.querySelector('.tarot-overlay.is-open');
      return el ? getComputedStyle(el).backdropFilter : '';
    })();
    out.tarotBackLayers = (() => {
      const el = document.querySelector('.tarot-back');
      return el ? (getComputedStyle(el).backgroundImage.match(/gradient\(/g) || []).length : 0;
    })();
    if (!out.tarotOverlayOpen || out.tarotFanCount !== 7) throw new Error('塔罗没有洗出 7 张牌');
    document.querySelectorAll('.tarot-pick-card')[0].click();
    await sleep(180);
    out.tarotRevealed = !!document.querySelector('.tarot-reveal');
    out.tarotFace = !!document.querySelector('.tarot-face');
    out.tarotName = (document.querySelector('.tarot-reading h3') || {}).textContent || '';
    out.tarotOrientation = (document.querySelector('.tarot-reading-head .tag') || {}).textContent || '';
    out.tarotMeaning = ((document.querySelector('.tarot-meaning') || {}).textContent || '').length;
    out.tarotAdvice = ((document.querySelector('.tarot-advice p') || {}).textContent || '').length;
    out.tarotOverlayScroll = (() => {
      const panel = document.querySelector('.tarot-panel');
      return panel ? { x: panel.scrollWidth > panel.clientWidth + 1, y: panel.scrollHeight > panel.clientHeight + 1 } : null;
    })();
    const close = document.querySelector('.tarot-close');
    if (close) close.click();
    await sleep(160);
    out.tarotClosed = !document.querySelector('.tarot-overlay.is-open');
    out.tarotBodyClosed = !document.body.classList.contains('tarot-open');

    // 再开一次，确认“洗牌 -> 选牌”可以重复用
    document.querySelector('[data-ref="tarotOpen"]').click();
    await sleep(160);
    out.tarotReopen = document.querySelectorAll('.tarot-pick-card').length === 7;
    if (close) close.click();

    // ---------- 天气逐小时与背景 ----------
    registry.activate('weather');
    const hero = await waitFor(() => document.querySelector('.weather-hero'), 15000);
    await sleep(300);
    out.weatherHero = !!hero;
    out.hourlyCount = document.querySelectorAll('.hour-cell').length;
    out.hourlyFirstTime = (document.querySelector('.hour-cell .hour-time') || {}).textContent || '';
    out.hourlyRainTexts = [...document.querySelectorAll('.hour-cell .hour-rain')].slice(0, 3).map((x) => x.textContent);
    out.hourlyWindCount = document.querySelectorAll('.hour-cell .hour-wind').length;
    out.hourlyNow = !!document.querySelector('.hour-cell.is-now');
    out.hourlyDescCount = document.querySelectorAll('.hour-cell .hour-cap').length;
    out.weatherStatCount = document.querySelectorAll('.weather-stat').length;
    out.forecastCount = document.querySelectorAll('.forecast-day').length;
    out.forecastRainCount = document.querySelectorAll('.forecast-day .forecast-rain').length;
    out.heroEmoji = (document.querySelector('.weather-hero-emoji') || {}).textContent || '';
    out.hourEmojiCount = document.querySelectorAll('.hour-cell .weather-emoji').length;
    out.forecastEmojiCount = document.querySelectorAll('.forecast-day .forecast-emoji').length;
    out.weatherEmojiFont = (() => {
      const el = document.querySelector('.weather-emoji');
      return el ? getComputedStyle(el).fontFamily : '';
    })();
    out.weatherLook = (document.querySelector('.weather-page') || {}).dataset ? document.querySelector('.weather-page').dataset.weather : '';
    out.weatherNight = !!document.querySelector('.weather-page.is-night');
    out.weatherNowcast = !!document.querySelector('.weather-nowcast');
    out.sunStat = [...document.querySelectorAll('.weather-stat')].some((x) => x.textContent.indexOf('日出 / 日落') >= 0);
    out.moonStat = [...document.querySelectorAll('.weather-stat')].some((x) => x.textContent.indexOf('月相') >= 0);
    out.weatherBackground = (() => {
      const page = document.querySelector('.weather-page');
      return page ? getComputedStyle(page).backgroundImage.slice(0, 80) : '';
    })();
    out.weatherOverflow = (() => {
      const page = document.querySelector('.weather-page');
      return page ? { x: page.scrollWidth > page.clientWidth + 1, scrollWidth: page.scrollWidth, clientWidth: page.clientWidth } : null;
    })();
    const strip = document.querySelector('.hourly-scroll');
    out.hourlyScrollable = strip ? strip.scrollWidth > strip.clientWidth + 1 : false;

    out.ok = out.tarotEntry && out.tarotTips >= 3 && out.tarotOpenBtn && out.tarotOverlayOpen
      && out.tarotFanCount === 7 && out.tarotFanBacks === 7 && out.tarotOverlayTips >= 4
      && out.tarotBodyOpen && out.tarotRevealed && out.tarotFace
      && out.tarotName.length > 0 && (out.tarotOrientation === '正位' || out.tarotOrientation === '逆位')
      && out.tarotMeaning > 10 && out.tarotAdvice > 10 && out.tarotOverlayScroll && !out.tarotOverlayScroll.x
      && (out.tarotBackdrop === 'none' || out.tarotBackdrop === '') && out.tarotBackLayers <= 3
      && out.tarotClosed && out.tarotBodyClosed && out.tarotReopen
      && out.weatherHero && out.hourlyCount >= 20 && out.hourlyNow && out.hourlyWindCount >= 20
      && out.hourlyDescCount >= 20 && out.hourlyRainTexts.every((t) => t.indexOf('降水') >= 0)
      && out.weatherStatCount === 10 && out.forecastCount === 7 && out.forecastRainCount === 7
      && out.heroEmoji.length > 0 && out.hourEmojiCount >= 20 && out.forecastEmojiCount === 7
      && out.weatherEmojiFont.indexOf('Segoe UI Emoji') >= 0
      && out.weatherLook && out.weatherBackground.indexOf('gradient') >= 0
      && out.weatherNowcast && out.sunStat && out.moonStat
      && out.weatherOverflow && !out.weatherOverflow.x && out.hourlyScrollable;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
