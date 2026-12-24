// 白噪音 · Lofi 模块：沿用旧版思路，内嵌三个在线页面（不读本地曲库）。
// 第 1 页 white-noises.com 在线白噪音库，第 2 页 lofi.88lin.eu.org 电台，
// 第 3 页 B 站直播间；三个站点都带拒绝嵌套的响应头，主进程里已单独放行（见 main.js 的 FRAME_HOSTS）。
// 三个页面统一用 webview（persist:noise 会话）：cookie、站点偏好和登录状态会留在本地；
// 同时本模块开启 keepAlive，切到别的页面时只隐藏不销毁，音频继续在后台播放。
import { el, clear, toast } from '../../core/dom.js';
import { icon } from '../../core/icons.js';

const STATIONS = [
  {
    id: 'noise',
    label: '白噪音库',
    sub: '雨声 / 海浪 / 森林 / 壁炉',
    url: 'https://white-noises.com/zh-CN/',
  },
  {
    id: 'lofi',
    label: 'Lofi 电台',
    sub: '工作学习时的背景电台',
    url: 'https://lofi.88lin.eu.org/',
  },
  {
    id: 'bili',
    label: 'B站直播',
    sub: '房间 27519423 · 实时画面',
    // 用官方活动播放器，只保留直播画面，避免整页嵌入带出顶部导航和右侧栏
    url: 'https://www.bilibili.com/blackboard/live/live-activity-player.html?cid=27519423&sendpanel=0&logo=0',
  },
];

const TAB_KEY = 'ff:noise:tab';
const KEEP_BILI_BG_KEY = 'ff:noise:keep-bili-bg';
const NOISE_PARTITION = 'persist:noise';

function readTab() {
  try {
    const v = localStorage.getItem(TAB_KEY);
    if (v && STATIONS.some(s => s.id === v)) return v;
  } catch (e) { /* 忽略 */ }
  return STATIONS[0].id;
}

function writeTab(id) {
  try { localStorage.setItem(TAB_KEY, id); } catch (e) { /* 忽略 */ }
}

// B 站直播是视频页，隐藏后保留会持续占用 GPU / 渲染内存；默认切走即释放，
// 需要边做事边听直播的用户可以在这里显式保留后台播放。
function readKeepBiliBg() {
  try { return localStorage.getItem(KEEP_BILI_BG_KEY) === '1'; } catch (e) { return false; }
}

function writeKeepBiliBg(on) {
  try { localStorage.setItem(KEEP_BILI_BG_KEY, on ? '1' : '0'); } catch (e) { /* 忽略 */ }
}

export default {
  id: 'noise',
  title: '白噪音·Lofi',
  icon: 'volume',
  order: 8,
  canDisable: true,
  keepAlive: true,
  styles: ['./modules/noise/view.css'],

  mount(root, ctx) {
    let tab = readTab();
    let frame = null;
    let loadTimer = null;
    let hideTimer = null;
    let biliArmed = false;

    // 保活页切走时，未播放的内嵌网页释放掉；正在发声的仍保留，后台播放不受影响。
    // 释放后回到本页会重新加载当前电台，页面本身和站点 cookie 都还在。
    function frameIsAudible() {
      try {
        if (frame && typeof frame.isCurrentlyAudible === 'function') return !!frame.isCurrentlyAudible();
      } catch (e) { /* 刚 attach 或已销毁，按“未知”保守处理 */ }
      return true;
    }

    function releaseFrame() {
      if (!frame) return;
      if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
      buildSeq++;
      loadedOnce = false;
      // 先 stop 当前导航，再摘掉 webview。不要先把 src 置 about:blank：
      // 置空会和 remove 抢同一个 guest，Electron 会打印
      // `GUEST_VIEW_MANAGER_CALL: ERR_FAILED loading 'about:blank'`。
      try { if (typeof frame.stop === 'function') frame.stop(); } catch (e) { /* 忽略 */ }
      try { frame.remove(); } catch (e) { /* 忽略 */ }
      frame = null;
    }

    function onPageHide() {
      if (hideTimer) clearTimeout(hideTimer);
      // 白噪音 / Lofi 若正在发声就保留后台播放；B 站直播默认切走释放，除非用户显式选择保留。
      hideTimer = setTimeout(() => {
        hideTimer = null;
        if (tab === 'bili' && !readKeepBiliBg()) {
          biliArmed = false;
          releaseFrame();
          return;
        }
        if (!frameIsAudible()) releaseFrame();
      }, 1400);
    }

    function onPageShow() {
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
      if (!frame) {
        if (tab === 'bili' && !biliArmed) showStart();
        else buildFrame();
      } else {
        hideStart();
      }
    }

    function showStart() {
      if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
      buildSeq++;
      loadedOnce = false;
      clear(refs.wrap);
      refs.wrap.append(refs.loading);
      refs.wrap.append(refs.fallback);
      refs.wrap.append(refs.start);
      refs.loading.style.display = 'none';
      refs.start.hidden = false;
    }

    function hideStart() {
      if (refs.start) refs.start.hidden = true;
    }

    root.append(el('div', { class: 'page noise-page' }, [
      el('header', { class: 'page-head' }, [
        el('h1', { text: '白噪音 · Lofi' }),
        el('p', { text: '三页直接嵌在应用里：白噪音库挑环境声，Lofi 电台当背景，B 站直播看实时画面。三页都需要联网，登录状态和站点偏好会保留；白噪音 / Lofi 切页后仍可后台播放，B 站直播为省内存按需加载。' }),
      ]),

      el('div', { class: 'card noise-card' }, [
        el('div', { class: 'card-head noise-head' }, [
          el('h3', { class: 'card-title' }, [
            el('span', { html: icon('volume') }),
            el('span', { text: '电台' }),
          ]),
          el('div', { class: 'seg noise-seg', 'data-ref': 'seg' }, STATIONS.map(s => el('button', {
            class: 'seg-btn' + (s.id === tab ? ' is-active' : ''),
            dataset: { tab: s.id },
          }, [
            el('strong', { text: s.label }),
            el('span', { text: s.sub }),
          ]))),
          el('div', { class: 'noise-actions' }, [
            el('button', { class: 'btn btn-ghost btn-sm', 'data-ref': 'reload' }, [
              el('span', { html: icon('reset') }),
              el('span', { text: '重新载入' }),
            ]),
            el('a', {
              class: 'btn btn-ghost btn-sm',
              'data-ref': 'open',
              target: '_blank',
              rel: 'noreferrer',
            }, [
              el('span', { html: icon('share') }),
              el('span', { text: '新窗口打开' }),
            ]),
          ]),
        ]),

        el('div', { class: 'noise-frame-wrap', 'data-ref': 'wrap' }, [
          el('div', { class: 'noise-loading', 'data-ref': 'loading' }, [
            el('span', { class: 'noise-spin', html: icon('reset') }),
            el('strong', { text: '正在加载电台…' }),
            el('span', { text: '第一次打开会慢一点' }),
          ]),
          el('div', { class: 'noise-fallback', 'data-ref': 'fallback', hidden: true }, [
            el('span', { class: 'noise-fallback-text', 'data-ref': 'fallbackText', text: '页面没有加载出来' }),
            el('button', { class: 'btn btn-ghost btn-sm', 'data-ref': 'fallbackReload', text: '重试' }),
            el('button', { class: 'btn btn-primary btn-sm', 'data-ref': 'fallbackOpen', text: '新窗口打开' }),
          ]),
          el('div', { class: 'noise-start', 'data-ref': 'start', hidden: true }, [
            el('strong', { text: 'B站直播按需加载' }),
            el('span', { text: '直播视频会占用较多内存，需要看画面时再加载；切走后会自动释放。' }),
            el('button', { class: 'btn btn-primary btn-sm', 'data-ref': 'startBili', text: '加载 B站直播' }),
          ]),
        ]),

        el('label', { class: 'noise-mem' }, [
          el('input', { type: 'checkbox', 'data-ref': 'keepBili', checked: readKeepBiliBg() }),
          el('span', { text: 'B站直播切走后保留后台播放（更占内存）' }),
        ]),

        el('p', { class: 'noise-hint', text: '播放按钮在网页里点一下即可。白噪音 / Lofi 正在播放时，切到任务、专注等页面仍会在后台响；B站直播默认切走就释放以省内存，想后台听直播可在上方勾选保留。Lofi 站点部署在海外，个别网络可能连不上；打不开时先点「新窗口打开」换浏览器或网络，也可以直接用 B站直播。B 站直播清晰度和登录状态由网页自己决定。' }),
      ]),
    ]));

    const refs = {
      seg: root.querySelector('[data-ref="seg"]'),
      wrap: root.querySelector('[data-ref="wrap"]'),
      loading: root.querySelector('[data-ref="loading"]'),
      fallback: root.querySelector('[data-ref="fallback"]'),
      fallbackText: root.querySelector('[data-ref="fallbackText"]'),
      fallbackReload: root.querySelector('[data-ref="fallbackReload"]'),
      fallbackOpen: root.querySelector('[data-ref="fallbackOpen"]'),
      reload: root.querySelector('[data-ref="reload"]'),
      open: root.querySelector('[data-ref="open"]'),
      keepBili: root.querySelector('[data-ref="keepBili"]'),
      start: root.querySelector('[data-ref="start"]'),
      startBili: root.querySelector('[data-ref="startBili"]'),
    };

    let loadedOnce = false;
    let buildSeq = 0;
    let retried = false;
    let loadFailed = false;
    let contentProbeDone = false;

    function hideFallback() {
      refs.fallback.hidden = true;
    }

    function showFallback(text) {
      refs.fallbackText.textContent = text;
      refs.fallback.hidden = false;
    }

    function station() {
      return STATIONS.find(s => s.id === tab) || STATIONS[0];
    }

    function buildFrame(options) {
      const isRetry = !!(options && options.retry);
      if (tab === 'bili' && !biliArmed) { showStart(); return; }
      hideStart();
      if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
      clear(refs.wrap);
      refs.wrap.append(refs.loading);
      refs.wrap.append(refs.fallback);
      refs.loading.style.display = '';
      refs.loading.classList.remove('is-slow');
      refs.loading.querySelector('strong').textContent = '正在加载电台…';
      refs.loading.querySelector('span:last-child').textContent = '第一次打开会慢一点';
      hideFallback();
      loadedOnce = false;
      loadFailed = false;
      contentProbeDone = false;
      if (!isRetry) retried = false;
      const seq = ++buildSeq;
      const s = station();
      refs.open.href = s.url;
      refs.fallbackOpen.onclick = () => {
        try {
          if (window.ff && typeof window.ff.openExternal === 'function') window.ff.openExternal(s.url);
          else window.open(s.url, '_blank', 'noreferrer');
        } catch (e) { toast('打开系统浏览器失败'); }
      };
      refs.fallbackReload.onclick = () => reload();

      // 断网时不用等，直接给兜底
      if (navigator.onLine === false) showFallback('当前没有网络，连上再试');

      const markFailed = (text) => {
        if (seq !== buildSeq || loadFailed) return;
        loadFailed = true;
        loadedOnce = false;
        if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
        refs.loading.style.display = 'none';
        if (!retried) {
          // 站点偶发连接超时后，错误页也会触发 dom-ready；这里只自动重试一次，
          // 重试时重建 webview，避免旧页面的错误页事件把兜底条重新盖掉。
          retried = true;
          showFallback(text + '，正在自动重试…');
          ctx.timeout(() => {
            if (seq !== buildSeq) return;
            buildFrame({ retry: true });
          }, 1400);
        } else {
          showFallback(text);
        }
      };

      loadTimer = ctx.timeout(() => {
        if (seq !== buildSeq) return;
        if (!loadedOnce && refs.loading.isConnected) {
          refs.loading.classList.add('is-slow');
          refs.loading.querySelector('strong').textContent = '这一页加载有点慢';
          refs.loading.querySelector('span:last-child').textContent = '可以再等一会儿';
        }
      }, 12000);
      try {
        frame = el('webview', {
          class: 'noise-frame',
          src: s.url,
          title: s.label,
          partition: NOISE_PARTITION,
          allowpopups: true,
        });
        const onLoaded = () => {
          if (seq !== buildSeq) return;
          // 连接失败时 Electron 也会加载一张空白错误页并触发 dom-ready，
          // 不能把它当作加载成功，否则兜底条会被隐藏成纯白。
          if (loadFailed) return;
          console.log('[noise] frame load', s.id);
          loadedOnce = true;
          if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
          refs.loading.style.display = 'none';
          hideFallback();
          if (contentProbeDone) return;
          contentProbeDone = true;
          ctx.timeout(() => {
            if (seq !== buildSeq || loadFailed || !frame) return;
            let probe = null;
            try {
              probe = frame.executeJavaScript('(document.body && document.body.innerText ? document.body.innerText.trim().length : 0)');
            } catch (e) { return; }
            if (!probe || typeof probe.then !== 'function') return;
            probe.then((n) => {
              if (seq !== buildSeq || loadFailed) return;
              if (!(Number(n) > 0)) markFailed('页面没有加载出内容');
            }).catch(() => { /* 页面正在切换时读取失败，不误判 */ });
          }, 2000);
        };
        // webview 没有 iframe 的 load 事件，dom-ready / did-finish-load 都当作可用
        frame.addEventListener('dom-ready', onLoaded);
        frame.addEventListener('did-finish-load', onLoaded);
        frame.addEventListener('did-fail-load', (ev) => {
          if (seq !== buildSeq || !ev || ev.isMainFrame === false) return;
          const detail = ev.errorDescription || ev.errorCode || '未知错误';
          console.warn('[noise] frame fail', s.id, ev.errorCode, ev.errorDescription);
          if (s.id === 'lofi' && (Number(ev.errorCode) === -118 || String(detail).indexOf('TIMED_OUT') >= 0)) {
            markFailed('Lofi 站点连接超时（海外线路在当前网络可能不可达）');
          } else {
            markFailed('页面加载失败（' + detail + '）');
          }
        });
        frame.addEventListener('render-process-gone', (ev) => {
          if (!ev || ev.reason === 'clean-exit') return;
          console.warn('[noise] frame gone', s.id, ev.reason, ev.exitCode);
          markFailed('页面进程意外退出');
        });
        frame.addEventListener('unresponsive', () => {
          console.warn('[noise] frame unresponsive', s.id);
          markFailed('页面长时间没有响应');
        });
        refs.wrap.append(frame);
        // 6 秒先撤遮罩让页面自己渲染；12 秒还没 load 就挂一个不挡内容的兜底条
        ctx.timeout(() => {
          if (seq !== buildSeq) return;
          if (refs.loading.isConnected && refs.loading.style.display !== 'none') {
            refs.loading.style.display = 'none';
          }
        }, 6000);
        ctx.timeout(() => {
          if (seq !== buildSeq) return;
          if (!loadedOnce) {
            if (navigator.onLine === false) showFallback('当前没有网络，连上再试');
            else markFailed('页面还没加载出来，可能是网络慢或站点临时不可用');
          }
        }, 13000);
      } catch (e) {
        showFallback('这一页没能加载');
        toast('这一页加载失败，可以点「新窗口打开」', 2600);
      }
    }

    function setTab(id) {
      if (id === tab && frame) return;
      if (id !== tab && id !== 'bili') biliArmed = false;
      tab = id;
      writeTab(id);
      for (const b of refs.seg.children) b.classList.toggle('is-active', b.dataset.tab === id);
      refs.loading.style.display = '';
      refs.loading.classList.remove('is-slow');
      refs.loading.querySelector('strong').textContent = '正在加载电台…';
      refs.loading.querySelector('span:last-child').textContent = '第一次打开会慢一点';
      buildFrame();
    }

    function reload() {
      // 手动重新载入直接重建 webview：旧实现只调 frame.reload() 却先递增了 buildSeq，
      // 新页面的 dom-ready 会被 seq 判断挡掉，加载遮罩和兜底条反而留在页面上。
      buildFrame();
    }

    refs.seg.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-tab]') : null;
      if (!btn) return;
      setTab(btn.dataset.tab);
    });
    refs.reload.addEventListener('click', reload);
    refs.startBili.addEventListener('click', () => {
      biliArmed = true;
      hideStart();
      buildFrame();
    });
    refs.keepBili.addEventListener('change', () => {
      writeKeepBiliBg(!!refs.keepBili.checked);
      if (!refs.keepBili.checked && frame) {
        // 用户刚关掉“保留后台播放”，若当前页已经是隐藏状态就立即释放。
        const active = ctx.registry ? ctx.registry.activeId : 'noise';
        if (active !== 'noise' && tab === 'bili') releaseFrame();
      }
    });

    ctx.listen(root, 'ff:page-hide', onPageHide);
    ctx.listen(root, 'ff:page-show', onPageShow);

    buildFrame();

    return () => {
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
      if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
      frame = null;
    };
  },
};
