// 设置模块：模块开关、任务标签、窗口行为、数据备份、关于。
// 计时偏好（专注/休息/循环）放在番茄钟页底部，改计时不用专门跑一趟设置。
import { el, clear, toast } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { humanDuration } from '../../core/time.js';
import { totalStats } from '../../core/selectors.js';
import { defaultData, normalizeTags } from '../../core/model.js';
import { showGuide } from '../../core/guide.js';
import { CHANGELOG } from '../../data/changelog.js';
import { applyTheme } from '../../core/theme.js';
import { t as tr } from '../../core/i18n.js';

/** 英文界面下把「没被用户改过的默认分组名」按词条显示；改过的名字属于用户数据，原样保留 */
function groupTitleForShow(title, fallback) {
  if (title !== fallback) return title;
  if (document.documentElement.dataset.lang !== 'en') return title;
  return tr(title) || title;
}

export default {
  id: 'settings',
  title: '设置',
  icon: 'gear',
  order: 90,
  footer: true,
  canDisable: false,
  styles: ['./modules/settings/view.css'],

  mount(root, ctx) {
    let info = { version: '2.0.0', dataDir: '', electron: '' };

    const body = el('div', { class: 'page settings-page' }, [
      el('header', { class: 'page-head' }, [
        el('h1', { text: '设置' }),
        el('p', { text: '每个模块都可以像插件一样单独开关，关闭后立即停止运行，不影响其他功能。' }),
      ]),
      el('div', { class: 'settings-grid' }, [
        el('div', { class: 'settings-col' }, [cardSection('navOrder'), cardSection('plugins'), cardSection('tags')]),
        el('div', { class: 'settings-col' }, [cardSection('lang'), cardSection('behavior'), cardSection('data'), cardSection('logs'), cardSection('about')]),
      ]),
      el('footer', { class: 'settings-credit', text: 'Director: YAO, Creator: Dou Bao' }),
    ]);
    root.append(body);

    const secs = {
      plugins: root.querySelector('[data-sec="plugins"]'),
      navOrder: root.querySelector('[data-sec="navOrder"]'),
      tags: root.querySelector('[data-sec="tags"]'),
      lang: root.querySelector('[data-sec="lang"]'),
      behavior: root.querySelector('[data-sec="behavior"]'),
      data: root.querySelector('[data-sec="data"]'),
      logs: root.querySelector('[data-sec="logs"]'),
      about: root.querySelector('[data-sec="about"]'),
    };

    function cardSection(name) {
      return el('section', { class: 'card card-pad', dataset: { sec: name } });
    }

    function head(title, sub) {
      return el('div', { class: 'sec-head' }, [
        el('h3', { class: 'card-title', text: title }),
        sub ? el('p', { class: 'sec-sub', text: sub }) : null,
      ]);
    }

    // ---------- 模块开关 ----------
    function renderPlugins() {
      const host = secs.plugins;
      clear(host);
      host.append(head('模块（插件）', '关闭后会停止页面、定时器、内嵌网页和音频，数据仍会保留'));

      const rows = ctx.registry.list().filter(def => def.id !== 'settings');
      for (const def of rows) {
        const enabled = ctx.registry.isEnabled(def.id);
        host.append(el('div', { class: 'set-row' }, [
          el('span', { class: 'set-ico', html: icon(def.icon || 'leaf') }),
          el('div', { class: 'set-text' }, [
            el('p', { class: 'set-label', text: def.title }),
            el('p', { class: 'set-desc', text: def.canDisable === false ? '核心模块，始终开启' : (def.desc || '可随时开关') }),
          ]),
          el('label', { class: 'switch' + (def.canDisable === false ? ' is-locked' : '') }, [
            el('input', {
              type: 'checkbox',
              checked: enabled,
              disabled: def.canDisable === false,
              onchange: (e) => {
                const ok = ctx.registry.setEnabled(def.id, e.target.checked);
                if (!ok) { e.target.checked = !e.target.checked; return; }
                toast(e.target.checked ? '已开启：' + def.title : '已关闭并停止运行：' + def.title);
              },
            }),
            el('span', { class: 'track' }),
            el('span', { class: 'knob' }),
          ]),
        ]));
      }
    }

    // ---------- 侧边栏分组与顺序 ----------
    function renderNavOrder() {
      const host = secs.navOrder;
      clear(host);
      host.append(head('侧边栏分组与顺序', '点分组名称即可重命名（最多 12 字）；番茄钟固定第一，先选分组再用上下按钮调整组内顺序'));

      const all = ctx.registry.navIds().map(id => ctx.registry.get(id)).filter(Boolean);
      const fixed = all.find(d => d.id === 'pomodoro');
      const movable = all.filter(d => d.id !== 'pomodoro');

      if (fixed) host.append(orderRow(fixed, true));

      const groups = [
        { id: 'garden', fallback: '小树林与图鉴' },
        { id: 'life', fallback: '天气与放松' },
        { id: 'study', fallback: '学习与记录' },
      ].map((g) => ({ id: g.id, fallback: g.fallback, title: ctx.registry.navGroupTitle(g.id) || g.fallback }));
      for (const group of groups) {
        const defs = movable.filter(d => ctx.registry.navGroupOf(d.id) === group.id);
        const meta = ctx.registry.navGroupMeta(group.id) || group;
        const shown = groupTitleForShow(meta.title, group.fallback);
        host.append(el('div', { class: 'nav-group-set', dataset: { navGroupSet: group.id } }, [
          el('div', { class: 'nav-group-set-head' }, [
            el('input', {
              class: 'nav-group-name-input',
              'data-ref': 'nav-group-title-' + group.id,
              value: shown,
              maxlength: '12',
              title: '点击修改分组名称，留空恢复默认',
              'aria-label': '重命名分组「' + meta.title + '」',
              onkeydown: (e) => {
                if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
                else if (e.key === 'Escape') { e.target.dataset.cancelRename = '1'; e.target.value = shown; e.target.blur(); }
              },
              onchange: (e) => {
                if (e.target.dataset.cancelRename) { delete e.target.dataset.cancelRename; return; }
                ctx.registry.setNavGroupTitle(group.id, e.target.value);
                const now = ctx.registry.navGroupTitle(group.id);
                toast(e.target.value.trim() ? '分组已重命名为「' + now + '」' : '已恢复默认分组名称「' + now + '」');
                renderNavOrder();
              },
            }),
            el('span', { class: 'nav-group-set-count', text: defs.length + ' 个页面' }),
          ]),
          defs.length
            ? el('div', { class: 'nav-group-set-list' }, defs.map(def => orderRow(def, false)))
            : el('p', { class: 'nav-group-empty', text: '这个分组暂时没有页面，可从其他页面切换过来。' }),
        ]));
      }

      host.append(el('div', { class: 'set-actions wrap' }, [
        el('button', {
          class: 'btn btn-ghost btn-sm',
          'data-ref': 'navOrderReset',
          text: '恢复默认分组、名称与顺序',
          onclick: () => {
            ctx.registry.resetNavGroups();
            ctx.registry.resetNavGroupTitles();
            ctx.registry.resetNavOrder();
            renderNavOrder();
            toast('已恢复默认的侧边栏分组、名称与顺序');
          },
        }),
      ]));

      function orderRow(def, isFixed) {
        const on = ctx.registry.isEnabled(def.id);
        const groupId = isFixed ? '' : ctx.registry.navGroupOf(def.id);
        const group = isFixed ? null : ctx.registry.navGroupMeta(groupId);
        const row = el('div', { class: 'nav-order-row' + (on ? '' : ' is-off'), dataset: { navRow: def.id } }, [
          el('span', { class: 'nav-order-ico', html: icon(def.icon || 'leaf') }),
          el('div', { class: 'nav-order-text' }, [
            el('p', { class: 'set-label', text: def.title }),
            el('p', { class: 'set-desc', text: isFixed ? '番茄钟，固定第一位' : (on ? '当前在「' + (group ? group.title : '其他') + '」' : '当前已关闭，重新打开后仍保留在分组里') }),
          ]),
        ]);

        if (isFixed) {
          row.append(el('span', { class: 'tag tag-muted nav-order-fixed', text: '固定' }));
          return row;
        }

        row.append(el('label', { class: 'nav-group-select-wrap' }, [
          el('select', {
            class: 'nav-group-select',
            'data-ref': 'nav-group-' + def.id,
            'aria-label': '修改「' + def.title + '」的分组',
            onchange: (e) => {
              const ok = ctx.registry.setNavGroup(def.id, e.target.value);
              if (!ok) { e.target.value = groupId; return; }
              renderNavOrder();
              toast('已把「' + def.title + '」移到「' + ((ctx.registry.navGroupMeta(e.target.value) || {}).title || '其他') + '」');
            },
          }, groups.map(g => el('option', { value: g.id, selected: g.id === groupId, text: g.title }))),
        ]));

        row.append(el('div', { class: 'nav-order-acts' }, [
          el('button', {
            class: 'btn btn-ghost btn-xs',
            'data-ref': 'nav-up-' + def.id,
            dataset: { navId: def.id, navMove: 'up' },
            title: '在组内上移',
            html: '↑',
            onclick: () => move(def.id, -1),
          }),
          el('button', {
            class: 'btn btn-ghost btn-xs',
            'data-ref': 'nav-down-' + def.id,
            dataset: { navId: def.id, navMove: 'down' },
            title: '在组内下移',
            html: '↓',
            onclick: () => move(def.id, 1),
          }),
        ]));
        return row;
      }

      function move(id, delta) {
        const ids = ctx.registry.navIds().filter(x => x !== 'pomodoro');
        const group = ctx.registry.navGroupOf(id);
        const groupIds = ids.filter(x => ctx.registry.navGroupOf(x) === group);
        const index = groupIds.indexOf(id);
        const target = index + delta;
        if (index < 0 || target < 0 || target >= groupIds.length) return;

        const reordered = groupIds.slice();
        const [item] = reordered.splice(index, 1);
        reordered.splice(target, 0, item);

        // 只替换该分组在各位置上的成员，不影响其他分组的既有位置。
        let cursor = 0;
        const next = ids.map(x => (ctx.registry.navGroupOf(x) === group ? reordered[cursor++] : x));
        ctx.registry.setNavOrder(next);
        renderNavOrder();
        toast('已调整「' + (ctx.registry.get(id) || {}).title + '」在组内的位置');
      }
    }

    // ---------- 任务标签 ----------
    function renderTags() {
      const host = secs.tags;
      const tags = ctx.data.settings.tags;
      clear(host);
      host.append(head('任务标签', '加几个自己用得上的分类，比如「工作」「学习」；最多 12 个'));

      const chips = el('div', { class: 'tag-edit-row' });
      for (const t of tags) {
        chips.append(el('span', { class: 'tag-chip' }, [
          el('span', { text: t }),
          el('button', {
            class: 'tag-x',
            title: '删掉「' + t + '」',
            text: '×',
            onclick: () => {
              if (tags.length <= 1) { toast('至少留一个标签'); return; }
              ctx.save('settings:tags', (d) => {
                d.settings.tags = normalizeTags(d.settings.tags.filter(x => x !== t), tags.filter(x => x !== t));
              });
              renderTags();
              toast('已删掉「' + t + '」，已有任务上的标签不变');
            },
          }),
        ]));
      }
      host.append(chips);

      const input = el('input', { class: 'input tag-input', placeholder: '新标签，例如「会议」，回车添加', maxlength: '8' });
      const add = () => {
        const text = input.value.replace(/\s+/g, '').slice(0, 8);
        if (!text) { input.focus(); return; }
        if (tags.includes(text)) { toast('这个标签已经有了'); return; }
        if (tags.length >= 12) { toast('最多 12 个标签，先删一个'); return; }
        ctx.save('settings:tags', (d) => { d.settings.tags = normalizeTags(d.settings.tags.concat(text)); });
        input.value = '';
        toast('已添加「' + text + '」');
        // 标签区会随 settings:tags 的数据事件整段重绘，这里等新输入框挂上后再聚焦，
        // 方便连续添加；不要再手动 renderTags()，否则同一次保存会渲染两遍。
        setTimeout(() => {
          const next = host.querySelector('.tag-input');
          if (next) next.focus();
        }, 0);
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      host.append(el('div', { class: 'add-row tag-add-row' }, [
        input,
        el('button', { class: 'btn btn-primary', html: icon('plus') + '<span>添加</span>', onclick: add }),
      ]));

      host.append(el('div', { class: 'set-actions' }, [
        el('button', {
          class: 'btn btn-ghost btn-sm',
          text: '恢复默认标签',
          onclick: () => {
            ctx.save('settings:tags', (d) => { d.settings.tags = defaultData().settings.tags.slice(); });
            toast('已恢复默认标签');
          },
        }),
      ]));
    }

    // ---------- GPU 硬件加速 ----------
    // 三档而不是一个开关：自动（默认）/ 性能优先 / 省内存。
    // 自动档由主进程按显卡能力决定，并记住上一次的 GPU 崩溃，下次直接回退软件合成。
    let gpuSnapshot = null;
    const gpuModeOf = (app) => (['auto', 'on', 'off'].includes(app && app.gpuMode) ? app.gpuMode : 'auto');
    const gpuAppliedText = (a) => (a === 'accelerated' ? '硬件合成' : (a === 'software' ? '软件渲染' : '软件合成（硬件未启用）'));

    function renderGpuBlock(host) {
      const app = ctx.data.settings.app;
      const mode = gpuModeOf(app);
      const seg = el('div', { class: 'seg seg-gpu' }, [
        ['auto', '自动'], ['on', '性能优先'], ['off', '省内存'],
      ].map(([value, label]) => el('button', {
        class: value === mode ? 'is-active' : '',
        text: label,
        dataset: { gpuMode: value },
        onclick: () => {
          if (gpuModeOf(ctx.data.settings.app) === value) return;
          ctx.save('settings:app', (d) => {
            d.settings.app.gpuMode = value;
            // 旧布尔字段已停止写入：normalize 只保留 gpuMode，回滚旧版本时会按默认关合成处理（安全方向）
          });
          for (const b of seg.querySelectorAll('button')) {
            b.classList.toggle('is-active', b.dataset.gpuMode === value);
          }
          toast(value === 'off'
            ? '已切到省内存：下次启动关闭 GPU 合成与光栅，更省电、动画稍钝'
            : (value === 'on'
              ? '已切到性能优先：下次启动强制硬件合成'
              : '已切到自动：按显卡能力选择，崩溃过会自动回退'), 3600);
          refreshGpu();
        },
      })));
      host.append(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-text' }, [
          el('p', { class: 'set-label', text: 'GPU 硬件加速' }),
          el('p', { class: 'set-desc', text: '自动：能硬件合成就用硬件；驱动不给力或崩溃过先回退软件，连续 3 次软件启动后再试一次硬件。性能优先：强制硬件合成，连崩 3 次会临时降级。省内存：整条渲染走 CPU。改档需重启。' }),
        ]),
        seg,
      ]));
      host.append(el('div', { class: 'gpu-panel', dataset: { gpuPanel: '' } }));
      refreshGpu();
    }

    function refreshGpu() {
      const panel = secs.behavior && secs.behavior.querySelector('[data-gpu-panel]');
      if (!panel) return;
      const bridge = window.ff;
      if (!bridge || typeof bridge.gpuInfo !== 'function') {
        clear(panel);
        panel.append(el('p', { class: 'gpu-note', text: '浏览器预览下读不到显卡状态；桌面版会在这里显示真实渲染路径。' }));
        return;
      }
      clear(panel);
      panel.append(el('p', { class: 'gpu-note', text: '正在读取显卡状态…' }));
      bridge.gpuInfo().then((gpu) => {
        gpuSnapshot = gpu || null;
        const p = secs.behavior && secs.behavior.querySelector('[data-gpu-panel]');
        if (!p || !gpuSnapshot) return;
        clear(p);
        const current = gpuModeOf(ctx.data.settings.app);
        const pending = current !== gpu.mode;
        const warn = gpu.applied !== 'accelerated';
        const head = el('div', { class: 'gpu-head' }, [
          el('span', { class: 'gpu-dot' + (gpu.applied === 'accelerated' ? ' is-good' : ' is-warn') }),
          el('span', { class: 'gpu-state', text: gpuAppliedText(gpu.applied) }),
          pending ? el('span', { class: 'gpu-chip', text: '改档待重启' }) : null,
          pending ? el('button', {
            class: 'btn btn-xs btn-primary gpu-restart',
            text: '立即重启',
            onclick: async () => {
              if (bridge && typeof bridge.gpuRestart === 'function') {
                toast('正在重启以应用显卡设置…', 1500);
                await bridge.gpuRestart();
              }
            },
          }) : null,
        ]);
        p.append(head);

        const facts = el('dl', { class: 'gpu-facts' });
        const fact = (k, v) => {
          if (!v) return;
          facts.append(el('dt', { text: k }), el('dd', { text: String(v) }));
        };
        fact('GPU 合成', gpu.compositing);
        fact('光栅化', gpu.rasterization);
        fact('WebGL', gpu.webgl);
        fact('显卡', gpu.renderer || [gpu.vendor, gpu.vendorId, gpu.deviceId].filter(Boolean).join(' '));
        if (gpu.softwareAdapter) fact('适配器类型', '软件渲染（未启用真实显卡）');
        fact('驱动', gpu.driver);
        p.append(facts);

        if (warn) {
          const reason = String(gpu.fallbackReason || '');
          const why = /^software-adapter/.test(reason)
            ? '系统当前只有软件适配器（常见于未装显卡驱动、虚拟机或远程桌面）'
            : (/^gpu-crash-loop/.test(reason)
              ? 'GPU 连续崩溃，本次临时走软件渲染'
              : (/^gpu-crash/.test(reason)
                ? '上次 GPU 进程崩溃过'
                : (gpu.mode === 'off' ? '当前是省内存档' : '显卡驱动没能启用硬件合成')));
          const next = /^software-adapter/.test(reason)
            ? '装好显卡驱动后切到「性能优先」并重启，就能重新尝试硬件加速。'
            : (gpu.mode === 'auto'
              ? '连续 3 次软件启动后会自动再试一次硬件；也可以切到「性能优先」立刻再试。'
              : (gpu.mode === 'on' ? '下次启动会重新尝试硬件；若继续崩溃，建议切回「自动」。' : ''));
          p.append(el('p', { class: 'gpu-note is-warn', text: why + '，本次走软件渲染。' + next }));
        }
        if (gpu.crashCount > 0) {
          p.append(el('p', { class: 'gpu-note', text: '累计检测到 ' + gpu.crashCount + ' 次 GPU 进程异常。' }));
        }
        if (!pending) {
          p.append(el('p', { class: 'gpu-note', text: '当前档位：' + (current === 'auto' ? '自动' : (current === 'on' ? '性能优先' : '省内存')) + '。切换档位后需重启才生效。' }));
        }
      }).catch(() => {
        const p = secs.behavior && secs.behavior.querySelector('[data-gpu-panel]');
        if (!p) return;
        clear(p);
        p.append(el('p', { class: 'gpu-note', text: '读取显卡状态失败，可稍后重进设置页再试。' }));
      });
    }

    // 档位可能由外部写入（恢复备份、同步存档）触发，data 事件里也要跟一次
    ctx.on('data', (reason) => {
      if (reason === 'settings:app' || reason === 'replace') syncGpuSeg();
    });

    function syncGpuSeg() {
      // 只刷 GPU 面板就够了，不整段重绘行为区，避免开关焦点丢失
      if (secs.behavior && secs.behavior.querySelector('[data-gpu-panel]')) {
        const seg = secs.behavior.querySelector('.seg-gpu');
        const mode = gpuModeOf(ctx.data.settings.app);
        if (seg) {
          for (const b of seg.querySelectorAll('button')) b.classList.toggle('is-active', b.dataset.gpuMode === mode);
        }
      }
    }

    ctx.on('settings:app', syncGpuSeg);

    // ---------- 语言 ----------
    // 只切界面文案：任务名、便签、白板这些用户自己写的内容原样保留，
    // 更新日志按约定只提供中文，不做翻译。
    function renderLang() {
      const host = secs.lang;
      if (!host) return;
      clear(host);
      host.append(head('语言', ''));
      const lang = ctx.data.settings.app.lang === 'en' ? 'en' : 'zh';
      const seg = el('div', { class: 'seg seg-lang', 'data-i18n-skip': '' }, [
        ['zh', '中文'], ['en', 'English'],
      ].map(([value, label]) => el('button', {
        class: value === lang ? 'is-active' : '',
        text: label,
        dataset: { lang: value },
        onclick: () => {
          if ((ctx.data.settings.app.lang === 'en' ? 'en' : 'zh') === value) return;
          ctx.save('settings:app', (d) => { d.settings.app.lang = value; });
          try { ctx.bus.emit('settings:app'); } catch (e) { /* 忽略：界面已由 applyLang 切换 */ }
          for (const b of seg.querySelectorAll('button')) {
            b.classList.toggle('is-active', b.dataset.lang === value);
          }
          toast(value === 'en' ? '界面已切换为英文' : '界面已切换为中文');
        },
      })));
      host.append(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-text' }, [
          el('p', { class: 'set-label', text: '界面语言' }),
          el('p', { class: 'set-desc', text: '切换后整个界面立即生效，任务、便签等自己写的内容保持原样；更新日志只提供中文。' }),
        ]),
        seg,
      ]));
    }

    // ---------- 提醒与窗口 ----------
    function renderBehavior() {
      const host = secs.behavior;
      const app = ctx.data.settings.app;
      clear(host);
      host.append(head('外观、提醒与窗口', ''));

      const theme = app.theme === 'dark' || app.theme === 'auto' ? app.theme : 'light';
      const themeSeg = el('div', { class: 'seg seg-theme' }, [
        ['light', '浅色'], ['dark', '深色'], ['auto', '跟随系统'],
      ].map(([value, label]) => el('button', {
        class: value === theme ? 'is-active' : '',
        text: label,
        dataset: { theme: value },
        onclick: () => {
          if (ctx.data.settings.app.theme === value) return;
          ctx.save('settings:app', (d) => { d.settings.app.theme = value; });
          const resolved = applyTheme(value);
          // 同步刷新设置页自己的按钮高亮，不必整页重绘
          for (const b of themeSeg.querySelectorAll('button')) {
            b.classList.toggle('is-active', b.dataset.theme === value);
          }
          toast(value === 'auto'
            ? '外观已跟随系统（当前' + (resolved === 'dark' ? '深色' : '浅色') + '）'
            : (value === 'dark' ? '已切换到深色模式' : '已切换到浅色模式'));
        },
      })));
      host.append(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-text' }, [
          el('p', { class: 'set-label', text: '界面主题' }),
          el('p', { class: 'set-desc', text: '深色模式护眼；跟随系统会随 Windows 的浅色/深色设置自动切换。选择会保存，下次启动不变。' }),
        ]),
        themeSeg,
      ]));

      renderGpuBlock(host);

      host.append(toggleRow('窗口置顶', !!app.alwaysOnTop, (on) => {
        ctx.save('settings:app', (d) => { d.settings.app.alwaysOnTop = on; });
        ctx.bus.emit('settings:app');
      }, '让计时窗口浮在其他窗口上面'));

      host.append(toggleRow('专注时保持屏幕常亮', !!app.keepDisplay, (on) => {
        ctx.save('settings:app', (d) => { d.settings.app.keepDisplay = on; });
        ctx.bus.emit('settings:app');
        toast(on ? '专注运行时会阻止息屏，暂停或休息自动恢复' : '已关闭：专注时也会按系统设置息屏');
      }, '默认关闭；开启后只在专注运行中阻止息屏，暂停、休息、退出都会释放'));

      host.append(toggleRow('开机自动启动', !!app.openAtLogin, async (on) => {
        ctx.save('settings:app', (d) => { d.settings.app.openAtLogin = on; });
        ctx.bus.emit('settings:app');
        // 桌面版会写进系统的启动项；开发态只提示，避免注册成 electron.exe
        try {
          const info = window.ff && typeof window.ff.info === 'function' ? await window.ff.info() : null;
          const packaged = !!(info && info.packaged);
          if (on && !packaged) toast('当前是开发模式：打包成桌面版后才会真正写入开机启动', 3600);
        } catch (e) { /* 忽略 */ }
      }, '登录 Windows 后在托盘后台启动，不弹窗'));

      host.append(toggleRow('启动时最小化到托盘', !!app.startMinimized, (on) => {
        ctx.save('settings:app', (d) => { d.settings.app.startMinimized = on; });
        ctx.bus.emit('settings:app');
        toast(on ? '已开启：下次启动只驻留托盘，点托盘图标再打开主窗口' : '已关闭：下次启动会正常弹出主窗口');
      }, '下次启动生效；适合开机后不想被窗口打断，需要时点托盘图标打开'));

      host.append(toggleRow('全局快捷键', !!app.hotkeys, async (on) => {
        ctx.save('settings:app', (d) => { d.settings.app.hotkeys = on; });
        try {
          if (window.ff && typeof window.ff.setHotkeys === 'function') {
            const r = await window.ff.setHotkeys(on);
            if (on && r && r.ok === false) toast('有快捷键被其他软件占用，换一个再试', 3600);
          } else {
            toast('浏览器模式不支持全局快捷键');
          }
        } catch (e) { toast('快捷键注册失败'); }
      }, 'Ctrl+Alt+Space 开始 / 暂停，Ctrl+Alt+S 跳过休息，Ctrl+Alt+N 开关便签小窗'));

      host.append(toggleRow('启动时自动打开便签小窗', !!app.notesAutoOpen, async (on) => {
        ctx.save('settings:app', (d) => { d.settings.app.notesAutoOpen = on; });
        try {
          if (window.ff && typeof window.ff.setNotesMini === 'function') {
            const r = await window.ff.setNotesMini(on);
            toast(on ? (r && r.open ? '便签小窗已打开，下次启动也会自动打开' : '已开启：下次启动自动打开便签小窗') : '已关闭：下次启动不再自动弹出');
          } else {
            toast('浏览器模式不支持桌面小窗');
          }
        } catch (e) { toast('便签小窗打开失败'); }
      }, '默认关闭；想临时打开用便签页右上角的「打开悬浮小窗」，不会一直常驻'));

      host.append(el('div', { class: 'set-row' }, [
        el('div', { class: 'set-text' }, [
          el('p', { class: 'set-label', text: '新手引导' }),
          el('p', { class: 'set-desc', text: '重新看一遍六个主要功能的说明' }),
        ]),
        el('button', {
          class: 'btn btn-ghost btn-sm',
          text: '重新打开',
          onclick: () => showGuide({ onDone: () => {} }),
        }),
      ]));
    }

    // ---------- 数据 ----------
    function renderData() {
      const host = secs.data;
      clear(host);
      const all = totalStats(ctx.data);
      const garden = ctx.data.garden || { collection: [], current: null };
      host.append(head('数据与备份', '全部保存在本机，不上传任何服务器'));

      host.append(el('div', { class: 'data-summary' }, [
        el('span', { class: 'tag', text: '累计 ' + humanDuration(all.minutes) }),
        el('span', { class: 'tag tag-muted', text: all.count + ' 个番茄' }),
        el('span', { class: 'tag tag-muted', text: (Array.isArray(ctx.data.tasks) ? ctx.data.tasks.length : 0) + ' 个任务' }),
        el('span', { class: 'tag tag-muted', text: '图鉴 ' + garden.collection.length + ' 种' }),
      ]));

      host.append(el('div', { class: 'backup-row' }, [
        el('span', { class: 'backup-text', 'data-ref': 'backupText', text: '备份状态：读取中…' }),
        el('div', { class: 'backup-acts' }, [
          el('button', {
            class: 'btn btn-ghost btn-sm',
            'data-ref': 'backupToggle',
            text: '查看备份',
            onclick: () => toggleBackupList(),
          }),
          el('button', {
            class: 'btn btn-ghost btn-sm',
            'data-ref': 'backupNow',
            html: icon('save') + '<span>立即备份</span>',
            onclick: async () => {
              const r = await backupCurrentData();
              if (r && r.ok) toast('已备份：' + r.filePath, 3600);
              else toast((r && r.error) || '备份失败');
              refreshBackup();
            },
          }),
        ]),
      ]));
      host.append(el('div', { class: 'backup-list', 'data-ref': 'backupList', hidden: true }));

      host.append(el('div', { class: 'set-actions wrap' }, [
        el('button', {
          class: 'btn btn-ghost btn-sm',
          html: icon('upload') + '<span>导出备份</span>',
          onclick: async () => {
            const text = ctx.store.snapshotText();
            if (window.ff && typeof window.ff.exportWrite === 'function') {
              const r = await window.ff.exportWrite(text);
              if (r && r.ok) toast('已导出到 ' + r.filePath, 3200);
              else if (r && !r.canceled) toast('导出失败');
            } else {
              const blob = new Blob([text], { type: 'application/json' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = 'TomaPlan备份.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 3000);
              toast('已导出');
            }
          },
        }),
        el('button', {
          class: 'btn btn-ghost btn-sm',
          html: icon('download') + '<span>从备份恢复</span>',
          onclick: async () => {
            if (!(window.ff && typeof window.ff.importRead === 'function')) { toast('当前环境不支持从文件恢复'); return; }
            const r = await window.ff.importRead();
            if (!r || !r.ok) { if (r && !r.canceled) toast('读取失败'); return; }
            const ok = await restoreFromText(r.text, '所选文件');
            if (ok) toast('已从备份恢复');
          },
        }),
        el('button', {
          class: 'btn btn-ghost btn-sm',
          html: icon('folder') + '<span>打开数据目录</span>',
          onclick: () => {
            if (window.ff && typeof window.ff.revealData === 'function') {
              window.ff.revealData().then((r) => { if (r && r.ok) toast('已打开数据目录'); }).catch(() => {});
            } else {
              toast('浏览器模式没有本地数据目录');
            }
          },
        }),
        el('button', {
          class: 'btn btn-danger btn-sm',
          dataset: { ref: 'clearAll' },
          html: icon('trash') + '<span>清空所有数据</span>',
          onclick: async () => {
            const ok = await ctx.confirm({
              title: '清空所有数据',
              body: '所有任务、专注记录、倒数日、植物都会被删除，无法撤销。\n清空前会先自动备份一份当前数据。\n设置也会恢复默认。',
              okText: '我确认清空',
              danger: true,
            });
            if (!ok) return;
            if (ctx.store && typeof ctx.store.meta === 'function' && !ctx.store.meta().ready) {
              toast('本地数据处于只读保护，先把 data 目录里的 store.json 处理好再清空');
              return;
            }
            const hasLocalBackup = !!(window.ff && typeof window.ff.backupNow === 'function');
            const backup = hasLocalBackup ? await backupCurrentData() : { ok: true };
            if (!backup || !backup.ok) {
              toast((backup && backup.error) || '当前数据备份失败，已取消清空');
              return;
            }
            ctx.store.replace(defaultData(), 'reset');
            // 清空后计时运行时还在旧状态里跑，会把新记录写进空白数据；同步回默认空闲态
            try { ctx.timer.restore(); } catch (e) { /* 忽略 */ }
            ctx.registry.refreshNav();
            ctx.bus.emit('settings:app');
            ctx.bus.emit('settings:changed');
            toast('已清空，重新开始');
          },
        }),
      ]));

      host.append(el('p', { class: 'set-note', text: '每天第一次保存时会自动留一份当天备份，最多保留 14 天；「立即备份」随时手动存一份。恢复、清空或记录数量大幅减少时，覆盖前会再留一份快照。手动备份和旧版本升级前的快照同样只留最近 14 天，过期会自动删除，误操作仍能捞回来。' }));
      host.append(el('p', { class: 'set-path', text: '数据目录：' + (info.dataDir || '本机应用数据目录'), title: info.dataDir || '' }));

      const backupText = host.querySelector('[data-ref="backupText"]');
      const backupList = host.querySelector('[data-ref="backupList"]');
      const backupToggle = host.querySelector('[data-ref="backupToggle"]');

      function fmtBackupAt(ts) {
        const d = new Date(ts);
        const pad = (n) => String(n).padStart(2, '0');
        return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
      }

      function toggleBackupList() {
        if (!backupList) return;
        const show = backupList.hidden;
        backupList.hidden = !show;
        if (backupToggle) backupToggle.textContent = show ? '收起备份' : '查看备份';
        if (show) refreshBackupList();
      }

      async function refreshBackupList() {
        if (!backupList) return;
        clear(backupList);
        if (!(window.ff && typeof window.ff.backupList === 'function')) {
          backupList.append(el('p', { class: 'backup-empty', text: '浏览器模式没有本地备份列表' }));
          return;
        }
        const r = await window.ff.backupList().catch(() => null);
        if (!r || !r.ok) {
          backupList.append(el('p', { class: 'backup-empty', text: '备份列表读取失败' }));
          return;
        }
        if (!r.files || !r.files.length) {
          backupList.append(el('p', { class: 'backup-empty', text: '还没有备份文件，点「立即备份」存一份' }));
          return;
        }
        const kindText = { daily: '每日', manual: '手动', preupgrade: '升级前', preoverwrite: '覆盖前', other: '备份' };
        for (const f of r.files) {
          const size = f.bytes >= 1024 ? Math.round(f.bytes / 1024) + ' KB' : f.bytes + ' B';
          backupList.append(el('div', { class: 'backup-item' }, [
            el('span', { class: 'backup-kind', text: kindText[f.kind] || '备份' }),
            el('span', { class: 'backup-when', text: fmtBackupAt(f.at), title: f.name }),
            el('span', { class: 'backup-size', text: size }),
            el('button', {
              class: 'btn btn-ghost btn-xs',
              text: '恢复',
              onclick: async () => {
                if (!(window.ff && typeof window.ff.backupRead === 'function')) { toast('当前环境不支持读取备份'); return; }
                const rr = await window.ff.backupRead(f.name);
                if (!rr || !rr.ok) { toast((rr && rr.error) || '读取失败'); return; }
                const ok = await restoreFromText(rr.text, f.name);
                if (ok) { toast('已恢复这份备份'); refreshBackup(); }
              },
            }),
          ]));
        }
        backupList.append(el('p', { class: 'backup-hint', text: '恢复前会自动把当前数据再备份一份，选错还能退回来。' }));
      }

      async function restoreFromText(text, label) {
        let parsed = null;
        try { parsed = JSON.parse(text); } catch (e) { toast('这个文件不是有效的备份'); return false; }
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.sessions)) {
          toast('备份结构不对，已取消恢复');
          return false;
        }
        if (ctx.store && typeof ctx.store.meta === 'function' && !ctx.store.meta().ready) {
          toast('本地数据处于只读保护，先把 data 目录里的 store.json 处理好再恢复');
          return false;
        }
        const count = (v) => Array.isArray(v) ? v.length : 0;
        const parts = [
          '任务 ' + count(parsed.tasks) + ' 条',
          '专注记录 ' + count(parsed.sessions) + ' 条',
          '倒数日 ' + count(parsed.deadlines) + ' 条',
          '便签 ' + count(parsed.notes) + ' 条',
          '植物 ' + count(parsed.garden && parsed.garden.collection) + ' 株',
        ];
        const created = parsed.createdAt ? fmtBackupAt(parsed.createdAt) : '';
        const ok = await ctx.confirm({
          title: '恢复到「' + (label || '所选备份') + '」？',
          body: '这份备份：' + parts.join(' · ') + (created ? '\n数据起始：' + created : '') +
            '\n恢复后当前页面和筛选会保留；当前数据会先自动备份。',
          okText: '确认恢复',
          danger: true,
        });
        if (!ok) return false;
        const backup = await backupCurrentData();
        if (!backup || !backup.ok) {
          toast((backup && backup.error) || '当前数据备份失败，已取消恢复');
          return false;
        }
        // 恢复业务数据，但保留用户现在的页面与筛选，避免恢复后跳回备份里的旧状态
        const keepUi = JSON.parse(JSON.stringify((ctx.data.settings && ctx.data.settings.ui) || {}));
        if (!parsed.settings || typeof parsed.settings !== 'object' || Array.isArray(parsed.settings)) parsed.settings = {};
        parsed.settings.ui = Object.assign({}, (parsed.settings.ui && typeof parsed.settings.ui === 'object') ? parsed.settings.ui : {}, keepUi);
        ctx.store.replace(parsed, 'import');
        // 恢复的是整份存档，计时器运行时也必须跟着换到备份里的状态，
        // 否则界面还在跑旧任务，完成时会把记录写进刚恢复的数据。
        try { ctx.timer.restore(); } catch (e) { /* 忽略 */ }
        ctx.registry.refreshNav();
        ctx.bus.emit('settings:app');
        ctx.bus.emit('settings:changed');
        return true;
      }

      // 备份前先把内存里的最新状态落盘；否则刚改完 500ms 内的数据会漏进备份。
      async function backupCurrentData() {
        if (!(window.ff && typeof window.ff.backupNow === 'function')) {
          return { ok: false, error: '浏览器模式不支持本地备份' };
        }
        try {
          if (ctx.store && typeof ctx.store.flushNow === 'function') {
            const flushed = await ctx.store.flushNow();
            if (!flushed) return { ok: false, error: '当前数据尚未保存成功，已取消备份' };
          }
          const r = await window.ff.backupNow(ctx.store && typeof ctx.store.snapshotText === 'function' ? ctx.store.snapshotText() : undefined);
          return r || { ok: false, error: '备份失败' };
        } catch (e) {
          return { ok: false, error: '备份失败：' + (e && e.message ? e.message : e) };
        }
      }

      function refreshBackup() {
        if (!(window.ff && typeof window.ff.backupStatus === 'function')) {
          if (backupText) backupText.textContent = '备份状态：浏览器模式不适用';
          return;
        }
        window.ff.backupStatus().then((r) => {
          if (!backupText) return;
          if (!r) { backupText.textContent = '备份状态：读取失败，稍后再试'; return; }
          if (!r.ok) { backupText.textContent = '备份状态：读取失败，可点「查看备份」重试'; return; }
          if (!r.count || !r.lastAt) { backupText.textContent = '备份状态：还没有备份，建议点一下「立即备份」'; return; }
          const when = fmtBackupAt(r.lastAt);
          backupText.textContent = '上次备份：' + when + ' · 共 ' + r.count + ' 份' + (r.retentionDays ? '（保留 ' + r.retentionDays + ' 天）' : '');
          backupText.title = r.lastFile ? '最近一份：' + r.lastFile : '';
          if (backupList && !backupList.hidden) refreshBackupList();
        }).catch(() => {
          if (backupText) backupText.textContent = '备份状态：读取失败，稍后再试';
        });
      }
      refreshBackup();
    }

    // ---------- 关于 ----------
    function renderAbout() {
      const host = secs.about;
      clear(host);
      host.append(head('关于', ''));
      host.append(el('div', { class: 'about-grid' }, [
        aboutItem('版本', info.version),
        aboutItem('运行方式', info.electron ? 'Electron ' + info.electron : '浏览器'),
        aboutItem('快捷键', '空格 = 开始 / 暂停；Ctrl+Alt+Space 全局生效；Ctrl+Alt+N = 便签小窗'),
        aboutItem('数据目录', info.dataDir || '—'),
      ]));
      host.append(el('p', { class: 'set-note', text: 'TomaPlan · 面向日常专注与学习工作的模块化工具。没有账号、没有云同步，所有记录都在你自己的电脑里。' }));
    }

    // ---------- 更新日志 ----------
    function renderLogs() {
      const host = secs.logs;
      clear(host);
      host.append(head('更新日志', '只记能感觉到的变化'));
      // 更新日志按约定只提供中文：整块标 skip，英文界面也不翻译，切换语言时保持原样。
      const list = el('div', { class: 'log-list', 'data-i18n-skip': '' });
      CHANGELOG.forEach((entry, i) => {
        const items = el('ul', { class: 'log-items' }, entry.items.map(t => el('li', { text: t })));
        list.append(el('div', { class: 'log-entry' + (i === 0 ? ' is-latest' : '') }, [
          el('div', { class: 'log-head' }, [
            el('span', { class: 'log-version', text: entry.version }),
            i === 0 ? el('span', { class: 'tag log-now', text: '当前' }) : null,
            el('span', { class: 'log-date', text: entry.date }),
          ]),
          items,
        ]));
      });
      // 更新日志单独滚动：不再把整个设置页越撑越长。
      host.append(el('div', { class: 'log-scroll-wrap' }, [
        el('div', {
          class: 'log-scroll',
          tabindex: '0',
          role: 'region',
          'aria-label': '更新日志，可上下滚动',
        }, [list]),
        el('p', { class: 'log-scroll-hint', text: '共 ' + CHANGELOG.length + ' 个版本 · 在框内上下滚动查看更早的记录' }),
      ]));
    }

    // ---------- 通用组件 ----------
    function toggleRow(label, checked, onChange, desc) {
      return el('div', { class: 'set-row' }, [
        el('div', { class: 'set-text' }, [
          el('p', { class: 'set-label', text: label }),
          desc ? el('p', { class: 'set-desc', text: desc }) : null,
        ]),
        el('label', { class: 'switch' }, [
          el('input', { type: 'checkbox', checked, onchange: (e) => onChange(e.target.checked) }),
          el('span', { class: 'track' }),
          el('span', { class: 'knob' }),
        ]),
      ]);
    }

    function aboutItem(k, v) {
      return el('div', { class: 'about-item' }, [
        el('span', { class: 'about-key', text: k }),
        el('span', { class: 'about-val', text: v, title: v }),
      ]);
    }

    function renderAll() {
      renderPlugins();
      renderNavOrder();
      renderTags();
      renderLang();
      renderBehavior();
      renderData();
      renderLogs();
      renderAbout();
    }

    renderAll();

    if (window.ff && typeof window.ff.info === 'function') {
      window.ff.info().then((i) => {
        if (!i) return;
        info = Object.assign(info, i);
        renderData();
        renderAbout();
      }).catch(() => {});
    }

    // 模块开关变化后同步勾选状态
    ctx.on('data', (reason) => {
      if (reason === 'settings:modules') { renderPlugins(); renderNavOrder(); }
      if (reason === 'settings:tags') renderTags();
      if (reason === 'ui:navOrder' || reason === 'ui:navGroups' || reason === 'ui:navGroupTitles') renderNavOrder();
      // 侧边栏也能切主题 / 语言：这里只同步高亮，不整块重绘（避免输入框焦点丢失）
      if (reason === 'settings:app') {
        const theme = ctx.data.settings.app.theme;
        const segTheme = secs.behavior && secs.behavior.querySelector('.seg-theme');
        if (segTheme) for (const b of segTheme.querySelectorAll('button')) b.classList.toggle('is-active', b.dataset.theme === theme);
        const lang = ctx.data.settings.app.lang === 'en' ? 'en' : 'zh';
        const segLang = secs.lang && secs.lang.querySelector('.seg-lang');
        if (segLang) for (const b of segLang.querySelectorAll('button')) b.classList.toggle('is-active', b.dataset.lang === lang);
      }
    });
  },
};
