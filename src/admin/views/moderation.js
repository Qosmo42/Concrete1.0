/**
 * Module 5: 世界聊天安全、词库热更新与举报工单（Anime Neo-Pop 漫画对话流、彩色词条标签、洁净证据卡片）
 */
import { api, withHighRiskConfirm } from '../api.js';
import {
  citizenKbd,
  confirmDialog,
  esc,
  fmtNum,
  fmtTime,
  hasPermission,
  icon,
  openModal,
  renderPagination,
  toast,
} from '../ui.js';

const WORD_MODE_META = {
  block: { label: '硬拦截 (block)', pill: 'pill-danger' },
  mask: { label: '打码*** (mask)', pill: 'pill-warning' },
  allow: { label: '白名单 (allow)', pill: 'pill-success' },
  regex: { label: '正则拦截 (regex)', pill: 'pill-ink' },
  strict: { label: '严格拦截 (strict)', pill: 'pill-danger-soft' },
};

export function mountModerationView(container, ctx) {
  let disposed = false;
  let activeTab = ctx.params?.tab || 'chat';
  let chatTimer = null;
  let chatAuto = true;

  let wordState = { items: [], total: 0, limit: 30, offset: 0, search: '', mode: '' };
  let logState = { items: [], total: 0, limit: 30, offset: 0, scene: '', action: '', search: '' };
  let reportState = { items: [], total: 0, limit: 25, offset: 0, status: 'open', category: '', search: '' };

  const canModWrite = hasPermission(ctx.admin, ['moderation', 'chat']);
  const canReports = hasPermission(ctx.admin, ['reports', 'moderation']);

  const tabs = [
    { id: 'chat', label: '实时聊天监控', icon: 'chat' },
    { id: 'words', label: '敏感词库热更新', icon: 'shield' },
    { id: 'logs', label: '拦截审计日志', icon: 'activity' },
    canReports ? { id: 'reports', label: '举报与 Bug 工单', icon: 'alert' } : null,
  ].filter(Boolean);

  if (!tabs.some((t) => t.id === activeTab)) activeTab = tabs[0].id;

  container.innerHTML = `
    <div>
      <div class="tabs" data-mod-tabs>
        ${tabs.map((t) => `<button type="button" class="tab-btn ${t.id === activeTab ? 'active' : ''}" data-tab="${t.id}">${icon(t.icon, 'icon-sm')}<span>${esc(t.label)}</span></button>`).join('')}
      </div>
      <div data-mod-body></div>
    </div>
  `;

  const tabBar = container.querySelector('[data-mod-tabs]');
  const bodyEl = container.querySelector('[data-mod-body]');

  tabBar.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      tabBar.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
      renderActiveTab();
    });
  });

  function stopChatTimer() {
    if (chatTimer) { clearInterval(chatTimer); chatTimer = null; }
  }

  // ==================== TAB 1: LIVE CHAT MONITOR ====================
  function renderChatTab() {
    stopChatTimer();
    bodyEl.innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="card-body row-between" style="padding:12px 16px;">
            <div class="row" style="gap:12px;">
              <label class="switch danger">
                <input type="checkbox" data-chat-lock ${!canModWrite ? 'disabled' : ''} />
                <span class="switch-track"></span>
                <span style="font-weight:900;">全服世界聊天总锁（紧急静音）</span>
              </label>
              <span class="pill pill-neutral" data-chat-lock-pill>状态检测中...</span>
            </div>
            <div class="row" style="gap:8px;">
              <input type="search" class="input input-sm" style="width:195px;" placeholder="过滤发言内容 / 昵称" data-chat-filter />
              <button type="button" class="btn btn-sm btn-ghost" data-chat-auto>${chatAuto ? '自动刷新: 开 (5s)' : '自动刷新: 关'}</button>
              <button type="button" class="btn btn-sm btn-primary" data-chat-refresh>${icon('refresh', 'icon-sm')} 刷新</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('chat')} 实时世界 / 附近聊天漫画流</h3>
              <p class="card-subtitle">展示最近 150 条世界与附近频道消息（含已拦截与打码记录），支持就地一键禁言 / 封号 / 改名</p>
            </div>
          </div>
          <div class="card-body">
            <div class="chat-feed" data-chat-feed><div class="loading-line">正在加载实时聊天流...</div></div>
          </div>
        </div>
      </div>
    `;

    const lockInp = bodyEl.querySelector('[data-chat-lock]');
    const lockPill = bodyEl.querySelector('[data-chat-lock-pill]');
    const filterInp = bodyEl.querySelector('[data-chat-filter]');
    const feedEl = bodyEl.querySelector('[data-chat-feed]');
    let lastItems = [];

    const drawFeed = () => {
      const q = filterInp.value.trim().toLowerCase();
      const rows = q
        ? lastItems.filter((m) => String(m.text || '').toLowerCase().includes(q) || String(m.nick || '').toLowerCase().includes(q) || String(m.username || '').toLowerCase().includes(q))
        : lastItems;
      if (!rows.length) {
        feedEl.innerHTML = `<div class="empty-state">暂无聊天记录</div>`;
        return;
      }
      feedEl.innerHTML = rows.map((m) => {
        const cls = m.blocked ? 'blocked' : m.masked ? 'masked' : '';
        return `
          <div class="chat-row ${cls}">
            <div style="min-width:0;flex:1;">
              <div class="row" style="gap:6px;margin-bottom:5px;">
                <span class="pill ${m.scope === 'world' ? 'pill-lime' : 'pill-info'}">${m.scope === 'world' ? '世界' : '附近'}</span>
                <strong style="font-size:13.5px;">${esc(m.nick || m.username || '游客')}</strong>
                ${m.residentNo ? citizenKbd(m.residentNo) : ''}
                ${m.blocked ? `<span class="pill pill-danger">已拦截 · ${esc(m.reason || '')}</span>` : ''}
                ${m.masked ? '<span class="pill pill-warning">已打码***</span>' : ''}
                <span class="tabular" style="font-size:11.5px;color:var(--adm-text-muted);margin-left:auto;">${fmtTime(m.ts, { short: true })}</span>
              </div>
              <div style="word-break:break-word;font-size:13.5px;font-weight:700;padding:2px 0;">${esc(m.text)}</div>
            </div>
            ${m.userId && canModWrite ? `
              <div class="row" style="gap:5px;flex-shrink:0;">
                <button type="button" class="btn btn-xs btn-warning-soft" data-cm-mute="15" data-uid="${esc(m.userId)}">禁言15m</button>
                <button type="button" class="btn btn-xs btn-warning-soft" data-cm-mute="1440" data-uid="${esc(m.userId)}">禁言24h</button>
                <button type="button" class="btn btn-xs btn-danger-soft" data-cm-ban="${esc(m.userId)}" data-nick="${esc(m.nick || m.username)}">封号</button>
                <button type="button" class="btn btn-xs btn-ghost" data-cm-rename="${esc(m.userId)}">改名</button>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      feedEl.querySelectorAll('[data-cm-mute]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const minutes = Number(btn.dataset.cmMute);
          try {
            await api.post(`/api/admin/players/${encodeURIComponent(btn.dataset.uid)}/mute`, { minutes, reason: '世界聊天违规快捷禁言' });
            toast(`已禁言 ${minutes} 分钟`, 'success');
          } catch (err) { toast(err.message, 'error'); }
        });
      });

      feedEl.querySelectorAll('[data-cm-ban]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uid = btn.dataset.cmBan;
          const nick = btn.dataset.nick;
          const ok = await confirmDialog({ title: '封禁违规发言玩家', message: `确定对玩家「${nick}」执行 24 小时封禁并踢下线？`, danger: true, confirmLabel: '封禁 24h' });
          if (!ok) return;
          try {
            await api.post(`/api/admin/players/${encodeURIComponent(uid)}/ban`, { hours: 24, permanent: false, reason: '世界聊天严重违规' });
            toast('已封禁 24 小时并踢出', 'success');
          } catch (err) { toast(err.message, 'error'); }
        });
      });

      feedEl.querySelectorAll('[data-cm-rename]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await api.post(`/api/admin/players/${encodeURIComponent(btn.dataset.cmRename)}/force-rename`, { reason: '聊天巡检发现昵称不合规' });
            toast('已强制重置该玩家昵称', 'success');
          } catch (err) { toast(err.message, 'error'); }
        });
      });
    };

    const loadChat = async () => {
      try {
        const res = await api.get('/api/admin/moderation/chat-live', { limit: 150 });
        if (disposed || activeTab !== 'chat') return;
        const locked = Boolean(res.locked);
        lockInp.checked = locked;
        lockPill.className = `pill ${locked ? 'pill-danger' : 'pill-success'}`;
        lockPill.textContent = locked ? '世界频道已锁定' : '世界频道正常发言';
        lastItems = res.items || [];
        drawFeed();
      } catch (err) {
        if (!disposed) feedEl.innerHTML = `<div class="empty-state">加载聊天流失败：${esc(err.message)}</div>`;
      }
    };

    lockInp.addEventListener('change', async () => {
      const locked = lockInp.checked;
      try {
        await api.post('/api/admin/moderation/chat-lock', { locked });
        toast(locked ? '已锁定全服世界聊天' : '已解除全服世界聊天锁定', 'success');
        loadChat();
      } catch (err) {
        lockInp.checked = !locked;
        toast(err.message, 'error');
      }
    });

    filterInp.addEventListener('input', drawFeed);
    bodyEl.querySelector('[data-chat-refresh]').addEventListener('click', loadChat);
    const autoBtn = bodyEl.querySelector('[data-chat-auto]');
    autoBtn.addEventListener('click', () => {
      chatAuto = !chatAuto;
      autoBtn.textContent = chatAuto ? '自动刷新: 开 (5s)' : '自动刷新: 关';
    });

    loadChat();
    chatTimer = setInterval(() => { if (chatAuto) loadChat(); }, 5000);
  }

  // ==================== TAB 2: WORD FILTER HOT RELOAD ====================
  function renderWordsTab() {
    stopChatTimer();
    bodyEl.innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="card-body row-between" style="padding:12px 16px;">
            <div class="row" style="gap:7px;" data-word-summary>
              <span class="pill pill-neutral">加载词库统计中...</span>
            </div>
            <div class="row" style="gap:8px;">
              ${canModWrite ? `<button type="button" class="btn btn-sm btn-ghost" data-word-reload>${icon('refresh', 'icon-sm')} 一键热重载词库</button>` : ''}
              ${canModWrite ? `<button type="button" class="btn btn-sm btn-primary" data-word-add>${icon('plus', 'icon-sm')} 新增词条规则</button>` : ''}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('shield', 'icon-sm')} 动态敏感词与白名单规则表</h3>
            <div class="row" style="gap:8px;">
              <select class="select select-sm" style="width:144px;" data-w-mode>
                <option value="">全部模式</option>
                <option value="block">硬拦截 (block)</option>
                <option value="mask">打码*** (mask)</option>
                <option value="allow">白名单 (allow)</option>
                <option value="regex">正则 (regex)</option>
                <option value="strict">严格词 (strict)</option>
              </select>
              <input type="search" class="input input-sm" style="width:200px;" placeholder="搜索词条 / 分类" value="${esc(wordState.search)}" data-w-search />
              <button type="button" class="btn btn-sm btn-primary" data-w-go>筛选</button>
            </div>
          </div>
          <div data-w-table><div class="loading-line">加载敏感词库...</div></div>
        </div>
      </div>
    `;

    const modeSel = bodyEl.querySelector('[data-w-mode]');
    const searchInp = bodyEl.querySelector('[data-w-search]');
    modeSel.value = wordState.mode;
    const doSearch = () => {
      wordState.mode = modeSel.value;
      wordState.search = searchInp.value.trim();
      wordState.offset = 0;
      loadWords();
    };
    modeSel.addEventListener('change', doSearch);
    bodyEl.querySelector('[data-w-go]').addEventListener('click', doSearch);
    searchInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });

    bodyEl.querySelector('[data-word-reload]')?.addEventListener('click', async () => {
      try {
        const res = await api.post('/api/admin/moderation/words/reload', {});
        toast('敏感词库已完成 <1ms 热重载并清空 LRU 缓存', 'success');
        renderSummary(res.ruleSummary);
      } catch (err) { toast(err.message, 'error'); }
    });

    bodyEl.querySelector('[data-word-add]')?.addEventListener('click', () => openWordModal(null));
    loadWords();
  }

  function renderSummary(s) {
    const el = bodyEl.querySelector('[data-word-summary]');
    if (!el || !s) return;
    el.innerHTML = `
      <span class="pill pill-danger">拦截词 ${fmtNum(s.localBlockCount)}</span>
      <span class="pill pill-warning">打码词 ${fmtNum(s.localMaskCount)}</span>
      <span class="pill pill-success">白名单 ${fmtNum(s.localAllowCount)}</span>
      <span class="pill pill-ink">正则 ${fmtNum(s.localRegexCount)}</span>
      <span class="pill pill-lime">动态 DB 词 ${fmtNum(s.dynamicCount)}</span>
      <span class="pill ${s.tmsEnabled ? 'pill-success' : 'pill-neutral'}">腾讯云 TMS: ${s.tmsEnabled ? '已启用' : '未配置'}</span>
      <span class="field-help">缓存 ${fmtNum(s.cacheSize)} · 上次重载 ${fmtTime(s.lastReloadAt, { short: true })}</span>
    `;
  }

  async function loadWords() {
    const wrap = bodyEl.querySelector('[data-w-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/moderation/words', {
        search: wordState.search,
        mode: wordState.mode,
        limit: wordState.limit,
        offset: wordState.offset,
      });
      if (disposed || activeTab !== 'words') return;
      renderSummary(res.ruleSummary);
      wordState.items = res.items || [];
      wordState.total = Number(res.total) || 0;

      if (!wordState.items.length) {
        wrap.innerHTML = `<div class="empty-state">暂无动态词条（内置基础词库仍在生效，可点击右上角新增）</div>`;
        return;
      }

      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>词条 / 表达式</th><th>模式</th><th>分类</th><th>状态</th><th>更新时间</th><th style="text-align:right;">操作</th></tr></thead>
            <tbody>
              ${wordState.items.map((w) => {
                const meta = WORD_MODE_META[w.mode] || { label: w.mode, pill: 'pill-neutral' };
                return `
                  <tr>
                    <td><span class="lz-kbd light">${esc(w.term)}</span></td>
                    <td><span class="pill ${meta.pill}">${esc(meta.label)}</span></td>
                    <td><span class="pill pill-neutral">${esc(w.category)}</span></td>
                    <td>${w.enabled ? '<span class="pill pill-success">启用</span>' : '<span class="pill pill-neutral">停用</span>'}</td>
                    <td class="tabular" style="font-size:12px;">${fmtTime(w.updatedAt, { short: true })}</td>
                    <td style="text-align:right;white-space:nowrap;">
                      ${canModWrite ? `
                        <button type="button" class="btn btn-xs btn-ghost" data-w-edit="${w.id}">编辑</button>
                        <button type="button" class="btn btn-xs btn-ghost" data-w-toggle="${w.id}" data-next="${w.enabled ? '0' : '1'}">${w.enabled ? '停用' : '启用'}</button>
                        <button type="button" class="btn btn-xs btn-danger-soft" data-w-del="${w.id}">删除</button>
                      ` : '—'}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        ${renderPagination(wordState)}
      `;

      wrap.querySelectorAll('[data-w-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = wordState.items.find((x) => String(x.id) === btn.dataset.wEdit);
          if (item) openWordModal(item);
        });
      });

      wrap.querySelectorAll('[data-w-toggle]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const item = wordState.items.find((x) => String(x.id) === btn.dataset.wToggle);
          if (!item) return;
          try {
            await api.put(`/api/admin/moderation/words/${item.id}`, { ...item, enabled: btn.dataset.next === '1' });
            toast('词条状态已热更新', 'success');
            loadWords();
          } catch (err) { toast(err.message, 'error'); }
        });
      });

      wrap.querySelectorAll('[data-w-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: '删除敏感词', message: '删除后立即热更新生效，确定删除？', danger: true, confirmLabel: '删除' });
          if (!ok) return;
          try {
            await api.del(`/api/admin/moderation/words/${btn.dataset.wDel}`);
            toast('词条已删除并热更新', 'success');
            loadWords();
          } catch (err) { toast(err.message, 'error'); }
        });
      });

      wrap.querySelector('[data-page-prev]')?.addEventListener('click', () => {
        wordState.offset = Math.max(0, wordState.offset - wordState.limit);
        loadWords();
      });
      wrap.querySelector('[data-page-next]')?.addEventListener('click', () => {
        wordState.offset += wordState.limit;
        loadWords();
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  function openWordModal(existing) {
    const w = existing || { term: '', mode: 'block', category: 'general', enabled: true };
    openModal({
      title: existing ? '编辑敏感词规则' : '新增敏感词规则',
      bodyHtml: `
        <form class="stack-sm" data-word-form>
          <div class="field">
            <label class="field-label">敏感词 / 正则表达式</label>
            <input type="text" class="input mono" name="term" required value="${esc(w.term)}" placeholder="输入词条或正则（regex 无需首尾斜杠）" />
          </div>
          <div class="form-grid">
            <div class="field">
              <label class="field-label">处置模式 (mode)</label>
              <select class="select" name="mode">
                <option value="block" ${w.mode === 'block' ? 'selected' : ''}>硬拦截 (block)</option>
                <option value="mask" ${w.mode === 'mask' ? 'selected' : ''}>替换打码*** (mask)</option>
                <option value="allow" ${w.mode === 'allow' ? 'selected' : ''}>白名单放行 (allow)</option>
                <option value="regex" ${w.mode === 'regex' ? 'selected' : ''}>正则匹配拦截 (regex)</option>
                <option value="strict" ${w.mode === 'strict' ? 'selected' : ''}>严格字面拦截 (strict)</option>
              </select>
            </div>
            <div class="field">
              <label class="field-label">风险分类</label>
              <input type="text" class="input" name="category" value="${esc(w.category || 'general')}" placeholder="ads / abuse / politics / general" />
            </div>
          </div>
          <label class="switch success">
            <input type="checkbox" name="enabled" ${w.enabled ? 'checked' : ''} />
            <span class="switch-track"></span>
            <span>保存后立即启用并热更新</span>
          </label>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-primary" data-w-save>保存并热生效</button>`,
      onMount: ({ el, close }) => {
        el.querySelector('[data-w-save]').addEventListener('click', async () => {
          const form = el.querySelector('[data-word-form]');
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const payload = {
            term: String(fd.get('term') || '').trim(),
            mode: fd.get('mode'),
            category: String(fd.get('category') || 'general').trim(),
            enabled: fd.get('enabled') === 'on',
          };
          try {
            if (existing) {
              await api.put(`/api/admin/moderation/words/${existing.id}`, payload);
            } else {
              await api.post('/api/admin/moderation/words', payload);
            }
            toast('词条已保存并热生效', 'success');
            close();
            loadWords();
          } catch (err) { toast(err.message, 'error'); }
        });
      },
    });
  }

  // ==================== TAB 3: MODERATION LOGS ====================
  function renderLogsTab() {
    stopChatTimer();
    bodyEl.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${icon('activity', 'icon-sm')} 敏感词拦截 / 打码审计日志</h3>
          <div class="row" style="gap:8px;">
            <select class="select select-sm" style="width:124px;" data-ml-action>
              <option value="">全部动作</option>
              <option value="block">硬拦截</option>
              <option value="mask">打码***</option>
              <option value="flag">待复核</option>
            </select>
            <input type="search" class="input input-sm" style="width:205px;" placeholder="搜索原文 / 命中词 / 昵称" value="${esc(logState.search)}" data-ml-search />
            <button type="button" class="btn btn-sm btn-primary" data-ml-go>查询</button>
          </div>
        </div>
        <div data-ml-table><div class="loading-line">加载拦截日志...</div></div>
      </div>
    `;
    const actSel = bodyEl.querySelector('[data-ml-action]');
    const searchInp = bodyEl.querySelector('[data-ml-search]');
    actSel.value = logState.action;
    const go = () => {
      logState.action = actSel.value;
      logState.search = searchInp.value.trim();
      logState.offset = 0;
      loadLogs();
    };
    actSel.addEventListener('change', go);
    bodyEl.querySelector('[data-ml-go]').addEventListener('click', go);
    searchInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    loadLogs();
  }

  async function loadLogs() {
    const wrap = bodyEl.querySelector('[data-ml-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/moderation/logs', {
        scene: logState.scene,
        action: logState.action,
        search: logState.search,
        limit: logState.limit,
        offset: logState.offset,
      });
      if (disposed || activeTab !== 'logs') return;
      logState.items = res.items || [];
      logState.total = Number(res.total) || 0;
      if (!logState.items.length) {
        wrap.innerHTML = `<div class="empty-state">暂无风控拦截记录</div>`;
        return;
      }
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>时间</th><th>场景 / 市民</th><th>动作 / 来源</th><th>原文内容</th><th>命中规则</th></tr></thead>
            <tbody>
              ${logState.items.map((l) => `
                <tr>
                  <td class="tabular" style="font-size:12px;white-space:nowrap;">${fmtTime(l.createdAt, { short: true })}</td>
                  <td>
                    <span class="pill pill-neutral">${esc(l.scene)}</span>
                    <strong style="margin-left:4px;">${esc(l.nick || l.username || l.userId || '游客')}</strong>
                  </td>
                  <td>
                    <span class="pill ${l.action === 'block' ? 'pill-danger' : l.action === 'mask' ? 'pill-warning' : 'pill-info'}">${esc(l.action)}</span>
                    <span class="field-help" style="margin-left:4px;">${esc(l.source)}</span>
                  </td>
                  <td style="max-width:340px;word-break:break-word;font-weight:700;">${esc(l.originalText)}</td>
                  <td class="mono" style="font-size:12px;">${esc((l.matchedTerms || []).join(', ') || l.reason || '—')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${renderPagination(logState)}
      `;
      wrap.querySelector('[data-page-prev]')?.addEventListener('click', () => {
        logState.offset = Math.max(0, logState.offset - logState.limit);
        loadLogs();
      });
      wrap.querySelector('[data-page-next]')?.addEventListener('click', () => {
        logState.offset += logState.limit;
        loadLogs();
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  // ==================== TAB 4: REPORTS & BUG TICKETS ====================
  function renderReportsTab() {
    stopChatTimer();
    bodyEl.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon('shield')} 玩家举报与 Bug 反馈工单</h3>
            <p class="card-subtitle">支持查验现场坐标/聊天证据，结案时可联动禁言/封号/改名并自动发送系统回执邮件</p>
          </div>
          <div class="row" style="gap:8px;">
            <select class="select select-sm" style="width:124px;" data-rp-status>
              <option value="open" ${reportState.status === 'open' ? 'selected' : ''}>待处理</option>
              <option value="resolved" ${reportState.status === 'resolved' ? 'selected' : ''}>已结案</option>
              <option value="dismissed" ${reportState.status === 'dismissed' ? 'selected' : ''}>已驳回</option>
              <option value="" ${reportState.status === '' ? 'selected' : ''}>全部状态</option>
            </select>
            <input type="search" class="input input-sm" style="width:195px;" placeholder="搜索举报人 / 目标 / 描述" value="${esc(reportState.search)}" data-rp-search />
            <button type="button" class="btn btn-sm btn-primary" data-rp-go>筛选</button>
          </div>
        </div>
        <div data-rp-table><div class="loading-line">加载举报工单...</div></div>
      </div>
    `;

    const stSel = bodyEl.querySelector('[data-rp-status]');
    const searchInp = bodyEl.querySelector('[data-rp-search]');
    const go = () => {
      reportState.status = stSel.value;
      reportState.search = searchInp.value.trim();
      reportState.offset = 0;
      loadReports();
    };
    stSel.addEventListener('change', go);
    bodyEl.querySelector('[data-rp-go]').addEventListener('click', go);
    searchInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    loadReports();
  }

  async function loadReports() {
    const wrap = bodyEl.querySelector('[data-rp-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/reports', {
        status: reportState.status,
        category: reportState.category,
        search: reportState.search,
        limit: reportState.limit,
        offset: reportState.offset,
      });
      if (disposed || activeTab !== 'reports') return;
      reportState.items = res.items || [];
      reportState.total = Number(res.total) || 0;
      if (!reportState.items.length) {
        wrap.innerHTML = `<div class="empty-state">暂无符合条件的举报工单</div>`;
        return;
      }

      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>工单号 / 分类</th><th>举报人 → 被举报对象</th><th>原因说明</th><th>状态</th><th>提交时间</th><th style="text-align:right;">处置</th></tr></thead>
            <tbody>
              ${reportState.items.map((r) => `
                <tr>
                  <td>
                    <span class="lz-kbd">#${r.id}</span>
                    <span class="pill pill-info" style="margin-left:4px;">${esc(r.category)}</span>
                  </td>
                  <td>
                    <div>${esc(r.reporterNick || r.reporterUserId || '游客')} → <strong>${esc(r.targetNick || r.targetUserId || '(系统/Bug)')}</strong></div>
                    ${r.targetUserId ? `<div class="mono" style="font-size:11px;color:var(--adm-text-muted);">${esc(r.targetUserId)}</div>` : ''}
                  </td>
                  <td style="max-width:300px;word-break:break-word;font-weight:700;">${esc(r.reason)}</td>
                  <td>
                    ${r.status === 'open' ? '<span class="pill pill-warning">待处理</span>' : r.status === 'resolved' ? '<span class="pill pill-success">已结案</span>' : '<span class="pill pill-neutral">已驳回</span>'}
                    ${r.handledBy ? `<div style="font-size:11px;color:var(--adm-text-muted);margin-top:2px;">${esc(r.handledBy)}</div>` : ''}
                  </td>
                  <td class="tabular" style="font-size:12px;">${fmtTime(r.createdAt, { short: true })}</td>
                  <td style="text-align:right;">
                    <button type="button" class="btn btn-xs ${r.status === 'open' ? 'btn-primary' : 'btn-ghost'}" data-rp-handle="${r.id}">${r.status === 'open' ? '查证与结案' : '查看详情'}</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${renderPagination(reportState)}
      `;

      wrap.querySelectorAll('[data-rp-handle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = reportState.items.find((x) => String(x.id) === btn.dataset.rpHandle);
          if (r) openReportModal(r);
        });
      });
      wrap.querySelector('[data-page-prev]')?.addEventListener('click', () => {
        reportState.offset = Math.max(0, reportState.offset - reportState.limit);
        loadReports();
      });
      wrap.querySelector('[data-page-next]')?.addEventListener('click', () => {
        reportState.offset += reportState.limit;
        loadReports();
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  function openReportModal(r) {
    openModal({
      title: `工单 #${r.id} · ${r.category}`,
      wide: true,
      bodyHtml: `
        <div class="stack-sm">
          <div class="form-grid">
            <div class="flag-item"><div><div class="flag-key">举报人</div><div style="font-weight:800;">${esc(r.reporterNick || '游客')} <span class="mono" style="font-size:11px;color:var(--adm-text-muted);">${esc(r.reporterUserId || '')}</span></div></div></div>
            <div class="flag-item"><div><div class="flag-key">被举报对象</div><div style="font-weight:800;">${esc(r.targetNick || '(无特定玩家)')} <span class="mono" style="font-size:11px;color:var(--adm-text-muted);">${esc(r.targetUserId || '')}</span></div></div></div>
          </div>
          <div class="diff-panel before">
            <div class="diff-panel-head"><span>举报 / 反馈描述</span><span class="lz-kbd light">${esc(r.category)}</span></div>
            <div class="code-box">${esc(r.reason)}</div>
          </div>
          <div class="diff-panel after">
            <div class="diff-panel-head"><span>现场证据 JSON（坐标 / 聊天摘要 / 构建版本）</span><span class="lz-kbd light">EVIDENCE</span></div>
            <div class="code-box">${esc(JSON.stringify(r.evidence || {}, null, 2))}</div>
          </div>

          <form class="stack-sm" data-rp-form style="padding-top:12px;border-top:2px solid var(--adm-border);">
            <div class="form-grid">
              <div class="field">
                <label class="field-label">结案结论</label>
                <select class="select" name="status">
                  <option value="resolved" ${r.status === 'resolved' ? 'selected' : ''}>核实结案 (resolved)</option>
                  <option value="dismissed" ${r.status === 'dismissed' ? 'selected' : ''}>证据不足/驳回 (dismissed)</option>
                  <option value="open" ${r.status === 'open' ? 'selected' : ''}>保持待处理 (open)</option>
                </select>
              </div>
              <div class="field">
                <label class="field-label">联动处罚被举报人（可选）</label>
                <select class="select" name="penaltyType" ${!r.targetUserId ? 'disabled' : ''}>
                  <option value="">不附加处罚</option>
                  <option value="mute_15">禁言 15 分钟</option>
                  <option value="mute_1440">禁言 24 小时</option>
                  <option value="ban_24">封禁 24 小时</option>
                  <option value="ban_168">封禁 7 天 (高危)</option>
                  <option value="force_rename">强制重置违规昵称</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label class="field-label">处理备注 (resolutionNote)</label>
              <input type="text" class="input" name="resolutionNote" value="${esc(r.resolutionNote || '')}" placeholder="记录核查过程与处置结果" />
            </div>
            ${r.reporterUserId ? `
              <label class="switch">
                <input type="checkbox" name="sendReply" />
                <span class="switch-track"></span>
                <span style="font-size:12.5px;">自动向举报人发送系统回执邮件</span>
              </label>
              <div class="field" data-reply-box style="display:none;">
                <input type="text" class="input" name="replyTitle" value="举报反馈处理通知" style="margin-bottom:6px;" />
                <textarea class="textarea" name="replyBody" style="min-height:60px;">感谢你维护网上柳州的良好秩序，你提交的工单 #${r.id} 已核查完毕并处理。</textarea>
              </div>
            ` : ''}
          </form>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-primary" data-rp-submit>提交处理结果</button>`,
      onMount: ({ el, close }) => {
        const form = el.querySelector('[data-rp-form]');
        const replyCheck = form.querySelector('[name="sendReply"]');
        const replyBox = form.querySelector('[data-reply-box]');
        replyCheck?.addEventListener('change', () => {
          if (replyBox) replyBox.style.display = replyCheck.checked ? '' : 'none';
        });

        el.querySelector('[data-rp-submit]').addEventListener('click', async () => {
          const fd = new FormData(form);
          const pt = String(fd.get('penaltyType') || '');
          let penalty = null;
          const note = String(fd.get('resolutionNote') || '').trim();
          if (pt === 'mute_15') penalty = { type: 'mute', minutes: 15, reason: note || `举报工单 #${r.id} 处罚` };
          else if (pt === 'mute_1440') penalty = { type: 'mute', minutes: 1440, reason: note || `举报工单 #${r.id} 处罚` };
          else if (pt === 'ban_24') penalty = { type: 'ban', hours: 24, reason: note || `举报工单 #${r.id} 处罚` };
          else if (pt === 'ban_168') penalty = { type: 'ban', hours: 168, reason: note || `举报工单 #${r.id} 处罚` };
          else if (pt === 'force_rename') penalty = { type: 'force_rename', reason: note || `举报工单 #${r.id} 昵称违规` };

          const replyMail = fd.get('sendReply') === 'on'
            ? { title: String(fd.get('replyTitle') || '').trim(), body: String(fd.get('replyBody') || '').trim() }
            : undefined;

          const payload = { status: fd.get('status'), resolutionNote: note, penalty, replyMail };
          const exec = async (creds = {}) => {
            await api.patch(`/api/admin/reports/${r.id}`, { ...payload, ...creds });
            toast(`工单 #${r.id} 已更新`, 'success');
            close();
            loadReports();
          };
          try {
            if (pt === 'ban_168') {
              await withHighRiskConfirm({
                title: '确认工单联动 7 天封禁',
                description: `即将对被举报玩家「${r.targetNick || r.targetUserId}」封禁 7 天。`,
                confirmLabel: '确认结案并封禁',
              }, exec);
            } else {
              await exec();
            }
          } catch (err) {
            if (err.code !== 'cancelled') toast(err.message, 'error');
          }
        });
      },
    });
  }

  function renderActiveTab() {
    if (activeTab === 'chat') renderChatTab();
    else if (activeTab === 'words') renderWordsTab();
    else if (activeTab === 'logs') renderLogsTab();
    else if (activeTab === 'reports') renderReportsTab();
  }

  renderActiveTab();

  return {
    refresh: renderActiveTab,
    destroy: () => {
      disposed = true;
      stopChatTimer();
    },
  };
}
