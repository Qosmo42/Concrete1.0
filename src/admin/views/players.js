/**
 * Module 4: 玩家与邀请码 GM 台 (桂B Citizen Badges, Gold ¥ Coin Pills, Garage Vehicle Tags,
 * Timeline Save Snapshots Drawer & Invites / Referral Ranking)
 */
import { api, withHighRiskConfirm } from '../api.js';
import {
  citizenKbd,
  coinPill,
  confirmDialog,
  esc,
  fmtBytes,
  fmtNum,
  fmtTime,
  fromDatetimeLocalValue,
  hasPermission,
  icon,
  openDrawer,
  openModal,
  renderPagination,
  toast,
  VEHICLE_CATALOG,
} from '../ui.js';

export function mountPlayersView(container, ctx) {
  let disposed = false;
  let activeTab = ctx.params?.tab || 'players';

  const canPlayers = hasPermission(ctx.admin, ['players', 'players_mod']);
  const canFullGM = hasPermission(ctx.admin, 'players');
  const canInvites = hasPermission(ctx.admin, 'invites');
  const canRegMode = hasPermission(ctx.admin, ['ops', 'invites']);

  let playerState = { items: [], total: 0, limit: 25, offset: 0, q: '', status: 'all' };
  let inviteState = { items: [], total: 0, limit: 25, offset: 0, search: '', type: '' };

  const tabs = [
    canPlayers ? { id: 'players', label: '市民检索与 GM 存档台', icon: 'players' } : null,
    canInvites ? { id: 'invites', label: '邀请码与注册管控', icon: 'key' } : null,
  ].filter(Boolean);

  if (tabs.length && !tabs.some((t) => t.id === activeTab)) {
    activeTab = tabs[0].id;
  }

  container.innerHTML = `
    <div>
      <div class="tabs" data-pl-tabs>
        ${tabs.map((t) => `<button type="button" class="tab-btn ${t.id === activeTab ? 'active' : ''}" data-tab="${t.id}">${icon(t.icon, 'icon-sm')}<span>${esc(t.label)}</span></button>`).join('')}
      </div>
      <div data-pl-body></div>
    </div>
  `;

  const tabBar = container.querySelector('[data-pl-tabs]');
  const bodyEl = container.querySelector('[data-pl-body]');

  tabBar.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      tabBar.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
      renderActiveTab();
    });
  });

  // ==================== TAB 1: PLAYERS ====================
  function renderPlayersTab() {
    bodyEl.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon('players')} 注册桂B市民档案与在线状态检索</h3>
            <p class="card-subtitle">点击任意市民打开右侧 GM 抽屉，查看实时坐标、执行风控或编辑/回档云端存档</p>
          </div>
          <div class="row" style="gap:8px;">
            <select class="select select-sm" style="width:132px;" data-p-status>
              <option value="all" ${playerState.status === 'all' ? 'selected' : ''}>全部状态</option>
              <option value="online" ${playerState.status === 'online' ? 'selected' : ''}>仅看在线</option>
              <option value="muted" ${playerState.status === 'muted' ? 'selected' : ''}>禁言中</option>
              <option value="banned" ${playerState.status === 'banned' ? 'selected' : ''}>封禁中</option>
              <option value="leaderboard_banned" ${playerState.status === 'leaderboard_banned' ? 'selected' : ''}>榜单拉黑</option>
            </select>
            <input type="search" class="input input-sm" style="width:244px;" placeholder="搜索 UID / 昵称 / 用户名 / 市民号" value="${esc(playerState.q)}" data-p-search />
            <button type="button" class="btn btn-sm btn-primary" data-p-go>${icon('search', 'icon-sm')} 查询</button>
          </div>
        </div>
        <div data-p-table><div class="loading-line">正在加载市民档案...</div></div>
      </div>
    `;

    const statusSel = bodyEl.querySelector('[data-p-status]');
    const searchInp = bodyEl.querySelector('[data-p-search]');
    const doSearch = () => {
      playerState.q = searchInp.value.trim();
      playerState.status = statusSel.value;
      playerState.offset = 0;
      loadPlayers();
    };

    statusSel.addEventListener('change', doSearch);
    bodyEl.querySelector('[data-p-go]').addEventListener('click', doSearch);
    searchInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
    loadPlayers();
  }

  async function loadPlayers() {
    const wrap = bodyEl.querySelector('[data-p-table]');
    if (!wrap) return;
    try {
      const isOnlineFilter = playerState.status === 'online';
      const res = await api.get('/api/admin/players', {
        q: playerState.q,
        status: isOnlineFilter ? 'all' : playerState.status,
        limit: isOnlineFilter ? 200 : playerState.limit,
        offset: isOnlineFilter ? 0 : playerState.offset,
      });
      if (disposed || activeTab !== 'players') return;
      const rawItems = res.items || [];
      playerState.items = isOnlineFilter ? rawItems.filter((x) => x.online) : rawItems;
      playerState.total = isOnlineFilter ? playerState.items.length : (Number(res.total) || 0);

      if (!playerState.items.length) {
        wrap.innerHTML = `<div class="empty-state">未检索到符合条件的市民账号</div>`;
        return;
      }

      const now = Date.now();
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>市民昵称 / 桂B编号</th>
                <th>在线与状态</th>
                <th>等级 / 柳币余额</th>
                <th>修订号 / 最近登录 IP</th>
                <th>注册时间</th>
                <th style="text-align:right;">操作</th>
              </tr>
            </thead>
            <tbody>
              ${playerState.items.map((p) => {
                const isMuted = Number(p.mutedUntil) > now;
                const isBanned = Number(p.bannedUntil) > now;
                return `
                  <tr class="clickable" data-open-uid="${esc(p.id)}">
                    <td>
                      <div class="row" style="gap:7px;">
                        <strong style="font-size:13.5px;">${esc(p.nick || p.username)}</strong>
                        ${p.role === 'author' ? '<span class="pill pill-ink">作者</span>' : ''}
                        ${citizenKbd(p.residentNo)}
                      </div>
                      <div class="mono" style="font-size:11px;color:var(--adm-text-muted);margin-top:3px;">${esc(p.username)} · ${esc(p.id)}</div>
                    </td>
                    <td>
                      <div class="row" style="gap:5px;">
                        ${p.online ? '<span class="pill pill-success">在线</span>' : '<span class="pill pill-neutral">离线</span>'}
                        ${isBanned ? '<span class="pill pill-danger">封禁</span>' : ''}
                        ${isMuted ? '<span class="pill pill-warning">禁言</span>' : ''}
                        ${p.leaderboardBanned ? '<span class="pill pill-orange">榜单拉黑</span>' : ''}
                      </div>
                    </td>
                    <td>
                      <div class="row" style="gap:7px;">
                        <span class="lz-kbd light">Lv.${p.level}</span>
                        ${coinPill(p.coins, p.infiniteCoins)}
                      </div>
                    </td>
                    <td style="font-size:12px;">
                      <div class="row" style="gap:6px;">
                        <span class="lz-kbd light">R#${p.saveRevision}</span>
                        <span class="mono">${esc(p.lastIp || '—')}</span>
                      </div>
                      <div style="color:var(--adm-text-muted);margin-top:2px;">${fmtTime(p.lastLoginAt || p.updatedAt, { short: true })}</div>
                    </td>
                    <td class="tabular" style="font-size:12px;">${fmtTime(p.createdAt, { short: true })}</td>
                    <td style="text-align:right;">
                      <button type="button" class="btn btn-xs btn-primary" data-open-uid="${esc(p.id)}">管理档案</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        ${renderPagination(playerState)}
      `;

      wrap.querySelectorAll('[data-open-uid]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          openPlayerDetailDrawer(el.dataset.openUid);
        });
      });

      wrap.querySelector('[data-page-prev]')?.addEventListener('click', () => {
        playerState.offset = Math.max(0, playerState.offset - playerState.limit);
        loadPlayers();
      });
      wrap.querySelector('[data-page-next]')?.addEventListener('click', () => {
        playerState.offset += playerState.limit;
        loadPlayers();
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载玩家列表失败：${esc(err.message)}</div>`;
    }
  }

  async function openPlayerDetailDrawer(userId) {
    let detail = null;
    const drawer = openDrawer({
      title: '桂B市民 GM 档案与云端存档台',
      subtitle: `UID: ${userId}`,
      bodyHtml: `<div class="loading-line">正在读取市民云端存档与快照...</div>`,
    });

    const loadDetail = async () => {
      try {
        const res = await api.get(`/api/admin/players/${encodeURIComponent(userId)}`);
        detail = res.detail || res;
        renderDrawerBody();
      } catch (err) {
        drawer.el.querySelector('.drawer-body').innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
      }
    };

    const renderDrawerBody = () => {
      if (!detail || !detail.user) return;
      const u = detail.user;
      const save = detail.save || {};
      const prog = save.progress || {};
      const snaps = detail.snapshots || [];
      const online = Boolean(detail.online);
      const onlineInfo = detail.onlineInfo || null;
      const now = Date.now();
      const isMuted = Number(u.mutedUntil) > now;
      const isBanned = Number(u.bannedUntil) > now;
      const unlockedSet = new Set(Array.isArray(prog.unlockedVehicles) ? prog.unlockedVehicles : ['ninebot']);

      const body = drawer.el.querySelector('.drawer-body');
      body.innerHTML = `
        <div class="stack">
          <!-- Identity Summary -->
          <div class="card">
            <div class="card-body stack-sm" style="padding:15px;">
              <div class="row-between">
                <div>
                  <div class="row" style="gap:8px;">
                    <span style="font-size:17px;font-weight:900;">${esc(prog.name || u.username)}</span>
                    ${citizenKbd(u.residentNo)}
                  </div>
                  <div class="mono" style="font-size:11.5px;color:var(--adm-text-muted);margin-top:3px;">账号：${esc(u.username)} · UID：${esc(u.id)}</div>
                </div>
                <div class="row" style="gap:5px;">
                  ${online ? '<span class="pill pill-success">在线</span>' : '<span class="pill pill-neutral">离线</span>'}
                  ${u.hasSecurityQuestion ? '<span class="pill pill-info" title="' + esc(u.securityQuestion || '') + '">已设密保</span>' : '<span class="pill pill-neutral">未设密保</span>'}
                  ${isBanned ? '<span class="pill pill-danger">封禁中</span>' : ''}
                  ${isMuted ? '<span class="pill pill-warning">禁言中</span>' : ''}
                </div>
              </div>
              <div class="form-grid-3" style="gap:8px;font-size:12px;">
                <div class="flag-item" style="padding:8px 10px;"><div><div class="flag-key">最近登录 IP</div><div class="mono" style="font-weight:800;">${esc(onlineInfo?.clientIp || u.lastIp || '—')}</div></div></div>
                <div class="flag-item" style="padding:8px 10px;"><div><div class="flag-key">身价 / 修订号</div><div class="row" style="gap:5px;margin-top:2px;">${coinPill(detail.netWorth)}<span class="lz-kbd light">R#${save.saveRevision || 1}</span></div></div></div>
                <div class="flag-item" style="padding:8px 10px;"><div><div class="flag-key">证件照 / 活跃会话</div><div class="tabular" style="font-weight:800;">${fmtBytes(save.photoBytes || 0)} · ${detail.activeSessionCount || 0} 会话</div></div></div>
              </div>
              ${isBanned ? `<div class="danger-callout" style="margin:0;">封禁至：${u.bannedUntil > 4000000000000 ? '永久封禁' : fmtTime(u.bannedUntil)} · 原因：${esc(u.banReason || '—')}</div>` : ''}
              ${isMuted ? `<div class="pill pill-warning">禁言至：${fmtTime(u.mutedUntil)}</div>` : ''}
            </div>
          </div>

          <!-- Risk Control Actions -->
          <div class="card">
            <div class="card-header" style="padding:11px 15px;">
              <h4 class="card-title">${icon('shield', 'icon-sm')} 快捷风控处置</h4>
            </div>
            <div class="card-body stack-sm" style="padding:14px;">
              <div class="row" style="gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm btn-danger-soft" data-gm-kick>强制踢下线</button>
                <button type="button" class="btn btn-sm btn-warning-soft" data-gm-rename>强制重置昵称</button>
                ${canFullGM && (u.role !== 'author' || ctx.admin?.role === 'super_admin') ? '<button type="button" class="btn btn-sm btn-secondary" data-gm-reset-pwd>重置密码</button>' : ''}
                ${canFullGM && u.role !== 'author' ? '<button type="button" class="btn btn-sm btn-danger" data-gm-sanitize-wealth>异常财富清洗</button>' : ''}
                <label class="switch danger" style="margin-left:auto;">
                  <input type="checkbox" data-gm-lb-ban ${u.leaderboardBanned ? 'checked' : ''} />
                  <span class="switch-track"></span>
                  <span style="font-size:12.5px;font-weight:800;">榜单拉黑</span>
                </label>
              </div>
              <div class="form-grid" style="gap:10px;padding-top:10px;border-top:1.5px solid var(--lz-border-soft);">
                <div class="row" style="gap:6px;">
                  <select class="select select-sm" style="width:124px;" data-gm-mute-min>
                    <option value="15">禁言 15 分钟</option>
                    <option value="60">禁言 1 小时</option>
                    <option value="1440">禁言 24 小时</option>
                    <option value="10080">禁言 7 天</option>
                    <option value="0">解除禁言</option>
                  </select>
                  <button type="button" class="btn btn-sm btn-warning-soft" data-gm-mute-btn>执行禁言</button>
                </div>
                <div class="row" style="gap:6px;">
                  <select class="select select-sm" style="width:136px;" data-gm-ban-opt>
                    <option value="24">封号 24 小时</option>
                    <option value="168">封号 7 天 (高危)</option>
                    <option value="720">封号 30 天 (高危)</option>
                    <option value="perm">永久封号 (高危)</option>
                    <option value="0">解除封号</option>
                  </select>
                  <button type="button" class="btn btn-sm btn-danger" data-gm-ban-btn>执行封禁</button>
                </div>
              </div>
            </div>
          </div>

          ${canFullGM ? `
          <!-- Save Editor -->
          <div class="card">
            <div class="card-header" style="padding:11px 15px;">
              <h4 class="card-title">${icon('edit', 'icon-sm')} 云端存档编辑器（改档前自动留存快照 + 二次确认）</h4>
            </div>
            <div class="card-body">
              <form class="form-grid" data-gm-save-form>
                <div class="field">
                  <label class="field-label">柳币 (coins)</label>
                  <input type="number" class="input" name="coins" value="${Number(prog.coins) || 0}" min="0" />
                </div>
                <div class="field">
                  <label class="field-label">游戏昵称 (name)</label>
                  <input type="text" class="input" name="name" value="${esc(prog.name || '')}" maxlength="16" />
                </div>
                <div class="field">
                  <label class="field-label">等级 (level)</label>
                  <input type="number" class="input" name="level" value="${Number(prog.level) || 1}" min="1" max="999" />
                </div>
                <div class="field">
                  <label class="field-label">经验值 (xp)</label>
                  <input type="number" class="input" name="xp" value="${Number(prog.xp) || 0}" min="0" />
                </div>
                <div class="field col-span-2">
                  <label class="field-label"><span>已解锁柳州车库载具 (${unlockedSet.size} / ${VEHICLE_CATALOG.length})</span></label>
                  <div class="chip-grid" style="max-height:136px;overflow-y:auto;padding:4px 0;">
                    ${VEHICLE_CATALOG.map((v) => `
                      <label class="veh-check">
                        <input type="checkbox" name="unlockedVehicles" value="${v.id}" ${unlockedSet.has(v.id) ? 'checked' : ''} ${v.id === 'ninebot' ? 'disabled' : ''} />
                        <span>${esc(v.name)}</span>
                      </label>
                    `).join('')}
                  </div>
                </div>
                <div class="field col-span-2">
                  <label class="field-label">背包道具 JSON (inventory)</label>
                  <textarea class="textarea mono" style="min-height:74px;" name="inventoryJson">${esc(JSON.stringify(prog.inventory || {}, null, 2))}</textarea>
                </div>
                <div class="field">
                  <label class="field-label">主线任务状态 JSON (day1)</label>
                  <textarea class="textarea mono" style="min-height:66px;" name="day1Json">${esc(JSON.stringify(prog.day1 || {}, null, 2))}</textarea>
                </div>
                <div class="field">
                  <label class="field-label">已完成支线 ID（逗号分隔）</label>
                  <textarea class="textarea mono" style="min-height:66px;" name="sideQuests">${esc((prog.completedSideQuests || []).join(', '))}</textarea>
                </div>
                <div class="field col-span-2">
                  <label class="field-label">操作原因备注（记入审计与快照）</label>
                  <input type="text" class="input" name="reason" placeholder="例如：补偿掉档柳币 / 修正任务卡死" required />
                </div>
                <div class="col-span-2 row" style="justify-content:flex-end;">
                  <button type="submit" class="btn btn-primary">${icon('check', 'icon-sm')} 保存并推送在线同步</button>
                </div>
              </form>
            </div>
          </div>

          <!-- Timeline-styled Save Snapshots & Rollback -->
          <div class="card">
            <div class="card-header" style="padding:11px 15px;">
              <h4 class="card-title">${icon('database', 'icon-sm')} 存档历史时间线快照 (${snaps.length})</h4>
              <button type="button" class="btn btn-xs btn-primary" data-gm-snap-create>${icon('plus', 'icon-sm')} 手动建快照</button>
            </div>
            <div class="card-body" style="padding:0;">
              ${snaps.length === 0 ? `<div class="empty-state" style="padding:20px;">暂无存档快照</div>` : `
                <div class="snap-timeline">
                  ${snaps.map((s) => `
                    <div class="snap-node">
                      <div style="min-width:0;flex:1;">
                        <div class="row" style="gap:6px;">
                          <span class="lz-kbd">#${s.id}</span>
                          <span class="lz-kbd light">R${s.saveRevision}</span>
                          ${s.coins !== null ? coinPill(s.coins) : ''}
                          <span class="pill pill-neutral">Lv.${s.level ?? '—'}</span>
                        </div>
                        <div style="font-size:12px;margin-top:4px;font-weight:700;">${esc(s.reason || 'manual')}</div>
                        <div style="font-size:11px;color:var(--adm-text-muted);margin-top:2px;">操作人：${esc(s.operator)} · ${fmtTime(s.createdAt, { short: true })}</div>
                      </div>
                      <button type="button" class="btn btn-xs btn-danger-soft" data-gm-rollback="${s.id}">一键回档</button>
                    </div>
                  `).join('')}
                </div>
              `}
            </div>
          </div>
          ` : ''}
        </div>
      `;

      // Wire risk-control buttons
      body.querySelector('[data-gm-kick]').addEventListener('click', async () => {
        const ok = await confirmDialog({ title: '踢下线', message: `确定将玩家「${u.username}」强制踢下线？`, danger: true, confirmLabel: '踢下线' });
        if (!ok) return;
        try {
          await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/kick`, { reason: 'GM 后台请离' });
          toast('已发送请离指令', 'success');
          loadDetail();
          loadPlayers();
        } catch (err) { toast(err.message, 'error'); }
      });

      body.querySelector('[data-gm-rename]').addEventListener('click', async () => {
        const ok = await confirmDialog({ title: '强制重置违规昵称', message: '将把该玩家昵称重置为默认安全编号并赠送 1 次免费改名机会。', danger: true, confirmLabel: '确认重置' });
        if (!ok) return;
        try {
          await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/force-rename`, { reason: '昵称不合规，管理员强制重置' });
          toast('已重置玩家昵称并实时同步', 'success');
          loadDetail();
          loadPlayers();
        } catch (err) { toast(err.message, 'error'); }
      });

      body.querySelector('[data-gm-reset-pwd]')?.addEventListener('click', () => {
        openModal({
          title: `重置玩家登录密码 · ${u.username}`,
          bodyHtml: `
            <form class="stack-sm" data-pl-pwd-form>
              <div class="flag-item" style="padding:10px 12px;">
                <div>
                  <div class="flag-key">重置后将自动注销该账号所有旧登录会话，并踢出在线连接。</div>
                  <div style="font-size:12px;color:var(--adm-text-muted);margin-top:3px;">当前密保状态：${u.hasSecurityQuestion ? `已设置（${esc(u.securityQuestion)}）` : '未设置密保'}</div>
                </div>
              </div>
              <div class="field">
                <label class="field-label">指定新密码（留空则自动生成 10 位安全临时密码）</label>
                <input type="text" class="input mono" name="password" minlength="6" maxlength="64" autocomplete="off" placeholder="留空自动生成，如 Lz8kM4p9Qx" />
              </div>
              <div class="field">
                <label class="field-label">操作原因（记入审计日志）</label>
                <input type="text" class="input" name="reason" value="玩家忘记密码，核实后后台重置" required />
              </div>
            </form>
          `,
          footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-primary" data-pl-pwd-go>确认重置密码</button>`,
          onMount: ({ el, close }) => {
            el.querySelector('[data-pl-pwd-go]').addEventListener('click', async () => {
              const form = el.querySelector('[data-pl-pwd-form]');
              const fd = new FormData(form);
              const password = String(fd.get('password') || '').trim();
              const reason = String(fd.get('reason') || '').trim();
              if (password && (password.length < 6 || password.length > 64)) {
                toast('指定密码长度需为 6–64 位', 'error');
                return;
              }
              try {
                const res = await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/reset-password`, {
                  password,
                  reason,
                });
                close();
                toast('玩家密码已重置', 'success');
                const copyPayload = `网上柳州账号：${res.username}\n临时新密码：${res.tempPassword}\n（登录后建议在「暂停菜单 → 账号密保」中设置密保问题）`;
                openModal({
                  title: '密码重置成功 · 请发送给玩家',
                  bodyHtml: `
                    <div class="stack-sm">
                      <div style="font-size:12.5px;color:var(--adm-text-muted);">
                        已注销 <b>${res.revokedSessions || 0}</b> 个旧会话${res.kicked ? '并踢出当前在线连接' : ''}。此临时密码仅展示本次，请及时复制发送给玩家：
                      </div>
                      <pre class="mono" style="padding:12px;border-radius:10px;background:#f8fafc;border:1.5px solid var(--lz-border-strong);font-size:13px;white-space:pre-wrap;margin:0;">${esc(copyPayload)}</pre>
                    </div>
                  `,
                  footerHtml: `<button type="button" class="btn btn-primary" data-pl-pwd-copy>一键复制发给玩家</button><button type="button" class="btn btn-ghost" data-modal-close>关闭</button>`,
                  onMount: ({ el: resEl }) => {
                    resEl.querySelector('[data-pl-pwd-copy]').addEventListener('click', async () => {
                      try {
                        await navigator.clipboard.writeText(copyPayload);
                        toast('已复制到剪贴板', 'success');
                      } catch {
                        toast('复制失败，请手动选中复制', 'error');
                      }
                    });
                  },
                });
                loadDetail();
              } catch (err) {
                toast(err.message, 'error');
              }
            });
          },
        });
      });

      body.querySelector('[data-gm-sanitize-wealth]')?.addEventListener('click', () => {
        openModal({
          title: `异常财富清洗 · ${prog.name || u.username}`,
          bodyHtml: `
            <form class="stack-sm" data-pl-san-form>
              <div class="danger-callout" style="margin:0;">
                当前身价 ¥${fmtNum(detail.netWorth || 0)}（柳币 ¥${fmtNum(prog.coins || 0)} · 已解锁 ${unlockedSet.size} 台载具）。清洗前会自动保存快照并递增修订号，在线玩家将立即回正。
              </div>
              <div class="form-grid">
                <div class="field">
                  <label class="field-label">重置柳币 (coins)</label>
                  <input type="number" class="input mono" name="coins" min="0" value="600" required />
                </div>
                <div class="field">
                  <label class="field-label">重置经验值（留空保持）</label>
                  <input type="number" class="input mono" name="resetXp" min="0" placeholder="当前 ${Number(prog.xp) || 0}" />
                </div>
              </div>
              <label class="switch danger">
                <input type="checkbox" name="resetVehicles" checked />
                <span class="switch-track"></span>
                <span>回收违规载具（仅保留免费九号 ninebot）</span>
              </label>
              <label class="switch danger">
                <input type="checkbox" name="excludeNetWorth" checked />
                <span class="switch-track"></span>
                <span>移出龙城富豪榜（leaderboard_exclusions）</span>
              </label>
              <div class="field">
                <label class="field-label">操作原因</label>
                <input type="text" class="input" name="note" value="玩家档案异常财富清洗" required />
              </div>
            </form>
          `,
          footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-danger" data-pl-san-go>二次确认执行清洗</button>`,
          onMount: ({ el, close }) => {
            el.querySelector('[data-pl-san-go]').addEventListener('click', async () => {
              const form = el.querySelector('[data-pl-san-form]');
              if (!form.reportValidity()) return;
              const fd = new FormData(form);
              const payload = {
                coins: Math.max(0, Math.floor(Number(fd.get('coins')) || 0)),
                resetVehicles: fd.get('resetVehicles') === 'on',
                excludeNetWorth: fd.get('excludeNetWorth') === 'on',
                note: String(fd.get('note') || '').trim(),
              };
              const rawXp = String(fd.get('resetXp') || '').trim();
              if (rawXp !== '') payload.resetXp = Math.max(0, Math.floor(Number(rawXp) || 0));
              try {
                await withHighRiskConfirm({
                  title: `确认清洗玩家财富 · ${u.username}`,
                  description: `即将对账号「${u.username}」执行财富清洗并推送在线回正。`,
                  confirmLabel: '确认清洗',
                }, async (creds = {}) => {
                  await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/sanitize-wealth`, {
                    ...payload,
                    ...creds,
                  });
                  toast('已完成异常财富清洗', 'success');
                  close();
                  loadDetail();
                  loadPlayers();
                });
              } catch (err) {
                if (err.code !== 'cancelled') toast(err.message, 'error');
              }
            });
          },
        });
      });

      body.querySelector('[data-gm-lb-ban]').addEventListener('change', async (e) => {
        const banned = e.target.checked;
        try {
          await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/leaderboard-ban`, { banned, reason: banned ? 'GM 后台榜单拉黑' : '解除榜单拉黑' });
          toast(banned ? '已拉黑榜单并清除现有成绩' : '已解除榜单拉黑', 'success');
          loadPlayers();
        } catch (err) {
          e.target.checked = !banned;
          toast(err.message, 'error');
        }
      });

      body.querySelector('[data-gm-mute-btn]').addEventListener('click', async () => {
        const minutes = Number(body.querySelector('[data-gm-mute-min]').value);
        try {
          await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/mute`, { minutes, reason: minutes > 0 ? `GM 禁言 ${minutes} 分钟` : 'GM 解除禁言' });
          toast(minutes > 0 ? `已禁言 ${minutes} 分钟` : '已解除禁言', 'success');
          loadDetail();
          loadPlayers();
        } catch (err) { toast(err.message, 'error'); }
      });

      body.querySelector('[data-gm-ban-btn]').addEventListener('click', async () => {
        const val = body.querySelector('[data-gm-ban-opt]').value;
        const permanent = val === 'perm';
        const hours = permanent ? 0 : Number(val);
        const isLong = permanent || hours >= 168;
        const runBan = async (creds = {}) => {
          await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/ban`, {
            hours,
            permanent,
            reason: permanent ? '严重违规永久封禁' : hours > 0 ? `违规封禁 ${hours} 小时` : '解除封禁',
            ...creds,
          });
          toast(permanent ? '已永久封禁该账号' : hours > 0 ? `已封禁 ${hours} 小时` : '已解除封禁', 'success');
          loadDetail();
          loadPlayers();
        };
        try {
          if (isLong) {
            await withHighRiskConfirm({
              title: permanent ? '确认永久封禁玩家' : `确认长期封禁 (${hours} 小时)`,
              description: `即将对账号「${u.username}」(${u.id}) 执行长期封禁，其登录会话将被立即吊销并踢出服务器。`,
              confirmLabel: '确认封禁',
            }, runBan);
          } else {
            await runBan();
          }
        } catch (err) {
          if (err.code !== 'cancelled') toast(err.message, 'error');
        }
      });

      const saveForm = body.querySelector('[data-gm-save-form]');
      saveForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(saveForm);
        let inventory;
        let day1;
        try {
          inventory = JSON.parse(String(fd.get('inventoryJson') || '{}'));
          day1 = JSON.parse(String(fd.get('day1Json') || '{}'));
        } catch {
          toast('背包或任务 JSON 格式错误，请检查', 'error');
          return;
        }
        const unlockedVehicles = ['ninebot', ...fd.getAll('unlockedVehicles').map(String)];
        const completedSideQuests = String(fd.get('sideQuests') || '').split(/[\n,，]+/).map((s) => s.trim()).filter(Boolean);
        const reason = String(fd.get('reason') || '').trim() || 'gm_edit';
        const patch = {
          coins: Math.max(0, Math.floor(Number(fd.get('coins')) || 0)),
          level: Math.max(1, Math.floor(Number(fd.get('level')) || 1)),
          xp: Math.max(0, Math.floor(Number(fd.get('xp')) || 0)),
          name: String(fd.get('name') || '').trim(),
          unlockedVehicles: Array.from(new Set(unlockedVehicles)),
          inventory,
          day1,
          completedSideQuests,
        };
        try {
          await withHighRiskConfirm({
            title: '确认修改玩家云端存档',
            description: `将修改玩家「${u.username}」的云端存档（系统会先自动保存回档快照，并向在线客户端推送热同步）。`,
            dangerText: `柳币=¥${patch.coins} · Lv.${patch.level} · 载具=${patch.unlockedVehicles.length}款`,
            confirmLabel: '确认写入存档',
          }, async (creds) => {
            await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/save`, { patch, reason, ...creds });
            toast('存档修改成功并已同步至玩家端', 'success');
            loadDetail();
            loadPlayers();
          });
        } catch (err) {
          if (err.code !== 'cancelled') toast(err.message, 'error');
        }
      });

      body.querySelector('[data-gm-snap-create]')?.addEventListener('click', async () => {
        try {
          await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/snapshots`, { reason: 'GM 手动备份快照' });
          toast('快照创建成功', 'success');
          loadDetail();
        } catch (err) { toast(err.message, 'error'); }
      });

      body.querySelectorAll('[data-gm-rollback]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const snapshotId = Number(btn.dataset.gmRollback);
          try {
            await withHighRiskConfirm({
              title: `确认回档至快照 #${snapshotId}`,
              description: `将把玩家「${u.username}」的存档回滚至快照 #${snapshotId}（回档前系统会自动保存一份安全快照）。`,
              confirmLabel: '执行一键回档',
            }, async (creds) => {
              await api.post(`/api/admin/players/${encodeURIComponent(u.id)}/rollback`, { snapshotId, ...creds });
              toast(`已成功回档至快照 #${snapshotId}`, 'success');
              loadDetail();
              loadPlayers();
            });
          } catch (err) {
            if (err.code !== 'cancelled') toast(err.message, 'error');
          }
        });
      });
    };

    loadDetail();
  }

  // ==================== TAB 2: INVITES & REGISTRATION ====================
  async function renderInvitesTab() {
    bodyEl.innerHTML = `
      <div class="stack">
        <div class="grid grid-2">
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">${icon('lock')} 注册模式与准入开关</h3>
                <p class="card-subtitle">控制新市民是否需要邀请码或临时关闭新注册通道</p>
              </div>
            </div>
            <div class="card-body stack-sm" data-reg-box>
              <div class="loading-line">加载注册配置...</div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">${icon('plus')} 批量生成邀请码</h3>
                <p class="card-subtitle">支持批量随机生成或创建运营定制码，设定次数上限与过期时间</p>
              </div>
            </div>
            <div class="card-body">
              <form class="form-grid" data-inv-gen-form>
                <div class="field">
                  <label class="field-label">生成数量 (1-100)</label>
                  <input type="number" class="input" name="count" value="10" min="1" max="100" />
                </div>
                <div class="field">
                  <label class="field-label">前缀 (prefix)</label>
                  <input type="text" class="input mono" name="prefix" value="LZ" maxlength="8" />
                </div>
                <div class="field">
                  <label class="field-label">单码可用次数</label>
                  <input type="number" class="input" name="maxUses" value="1" min="1" max="100000" />
                </div>
                <div class="field">
                  <label class="field-label">活动标签 / 渠道备注</label>
                  <input type="text" class="input" name="label" placeholder="如 柳州内测第二批" />
                </div>
                <div class="field">
                  <label class="field-label">自定义专属码（可选，填了只生成1个）</label>
                  <input type="text" class="input mono" name="customCode" placeholder="如 LIUZHOU2026" />
                </div>
                <div class="field">
                  <label class="field-label">过期时间（留空永不过期）</label>
                  <input type="datetime-local" class="input" name="expiresAt" />
                </div>
                <div class="col-span-2 row" style="justify-content:flex-end;">
                  <button type="submit" class="btn btn-primary">${icon('plus', 'icon-sm')} 生成邀请码</button>
                </div>
              </form>
              <div data-inv-gen-out style="margin-top:10px;"></div>
            </div>
          </div>
        </div>

        <div class="grid" style="grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);">
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">${icon('key', 'icon-sm')} 邀请码台账</h3>
              <div class="row" style="gap:6px;">
                <select class="select select-sm" style="width:116px;" data-inv-type>
                  <option value="">全部类型</option>
                  <option value="admin">后台生成</option>
                  <option value="personal">市民裂变</option>
                  <option value="seed">种子码</option>
                </select>
                <input type="search" class="input input-sm" style="width:170px;" placeholder="搜索码 / 标签 / 持有人" data-inv-search />
                <button type="button" class="btn btn-sm btn-primary" data-inv-go>搜索</button>
              </div>
            </div>
            <div data-inv-table><div class="loading-line">加载邀请码...</div></div>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">${icon('trophy', 'icon-sm')} 拉新裂变排行榜</h3>
            </div>
            <div data-inv-ranking><div class="loading-line">加载排行榜...</div></div>
          </div>
        </div>
      </div>
    `;

    const regBox = bodyEl.querySelector('[data-reg-box]');
    api.get('/api/admin/ops/config').then((res) => {
      if (disposed || activeTab !== 'invites') return;
      const reg = res.config?.registration || { mode: 'invite', closed: false, notice: '' };
      const curMode = reg.closed ? 'closed' : (reg.mode === 'open' ? 'open' : 'invite');
      regBox.innerHTML = `
        <div class="field">
          <label class="field-label">当前注册通道策略</label>
          <select class="select" data-reg-mode ${!canRegMode ? 'disabled' : ''}>
            <option value="invite" ${curMode === 'invite' ? 'selected' : ''}>仅邀请码注册（内测管控）</option>
            <option value="open" ${curMode === 'open' ? 'selected' : ''}>开放自由注册（邀请码选填）</option>
            <option value="closed" ${curMode === 'closed' ? 'selected' : ''}>暂停新用户注册</option>
          </select>
        </div>
        <div class="field">
          <label class="field-label">注册弹窗提示文案（如暂停原因或获取邀请码方式）</label>
          <textarea class="textarea" style="min-height:80px;" data-reg-notice ${!canRegMode ? 'disabled' : ''}>${esc(reg.notice || '')}</textarea>
        </div>
        ${canRegMode ? `<div class="row" style="justify-content:flex-end;"><button type="button" class="btn btn-primary" data-reg-save>保存注册策略</button></div>` : ''}
      `;
      regBox.querySelector('[data-reg-save]')?.addEventListener('click', async () => {
        const val = regBox.querySelector('[data-reg-mode]').value;
        const notice = regBox.querySelector('[data-reg-notice]').value.trim();
        try {
          await api.put('/api/admin/ops/registration', {
            mode: val === 'open' ? 'open' : 'invite',
            closed: val === 'closed',
            notice,
          });
          toast('注册策略已更新', 'success');
        } catch (err) { toast(err.message, 'error'); }
      });
    }).catch((err) => {
      regBox.innerHTML = `<div class="field-help">无法读取注册配置：${esc(err.message)}</div>`;
    });

    const genForm = bodyEl.querySelector('[data-inv-gen-form]');
    const genOut = bodyEl.querySelector('[data-inv-gen-out]');
    genForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(genForm);
      try {
        const res = await api.post('/api/admin/invites/batch', {
          count: Number(fd.get('count')) || 1,
          prefix: String(fd.get('prefix') || 'LZ').trim(),
          maxUses: Number(fd.get('maxUses')) || 1,
          label: String(fd.get('label') || '').trim(),
          customCode: String(fd.get('customCode') || '').trim(),
          expiresAt: fromDatetimeLocalValue(fd.get('expiresAt')),
        });
        const codes = (res.codes || []).map((c) => c.code);
        toast(`成功生成 ${codes.length} 个邀请码`, 'success');
        genOut.innerHTML = `
          <div class="code-box" style="max-height:110px;">${esc(codes.join('\n'))}</div>
          <div class="row" style="margin-top:7px;justify-content:flex-end;">
            <button type="button" class="btn btn-xs btn-ink" data-copy-codes>${icon('copy', 'icon-sm')} 复制全部邀请码</button>
          </div>
        `;
        genOut.querySelector('[data-copy-codes]')?.addEventListener('click', () => {
          navigator.clipboard?.writeText(codes.join('\n'));
          toast('已复制到剪贴板', 'success');
        });
        loadInvites();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    const typeSel = bodyEl.querySelector('[data-inv-type]');
    const searchInp = bodyEl.querySelector('[data-inv-search]');
    const doSearch = () => {
      inviteState.type = typeSel.value;
      inviteState.search = searchInp.value.trim();
      inviteState.offset = 0;
      loadInvites();
    };
    typeSel.addEventListener('change', doSearch);
    bodyEl.querySelector('[data-inv-go]').addEventListener('click', doSearch);
    searchInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });

    loadInvites();
    loadReferralRanking();
  }

  async function loadInvites() {
    const wrap = bodyEl.querySelector('[data-inv-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/invites', {
        search: inviteState.search,
        type: inviteState.type,
        limit: inviteState.limit,
        offset: inviteState.offset,
      });
      if (disposed || activeTab !== 'invites') return;
      inviteState.items = res.items || [];
      inviteState.total = Number(res.total) || 0;

      if (!inviteState.items.length) {
        wrap.innerHTML = `<div class="empty-state">暂无邀请码记录</div>`;
        return;
      }

      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>邀请码</th><th>类型 / 标签</th><th>已用 / 上限</th><th>状态</th><th style="text-align:right;">操作</th></tr></thead>
            <tbody>
              ${inviteState.items.map((inv) => `
                <tr>
                  <td><span class="lz-kbd">${esc(inv.code)}</span></td>
                  <td style="font-size:12px;">
                    <span class="pill pill-neutral">${esc(inv.type)}</span> ${esc(inv.label || '')}
                    <div style="color:var(--adm-text-muted);margin-top:2px;">${esc(inv.owner || '')}</div>
                  </td>
                  <td class="tabular"><strong>${inv.usedCount}</strong> / ${inv.maxUses}</td>
                  <td>${inv.disabled ? '<span class="pill pill-danger">已停用</span>' : (inv.expiresAt && inv.expiresAt < Date.now() ? '<span class="pill pill-warning">已过期</span>' : '<span class="pill pill-success">可用</span>')}</td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="btn btn-xs btn-ghost" data-inv-limit="${esc(inv.code)}" data-cur-max="${inv.maxUses}">改上限</button>
                    <button type="button" class="btn btn-xs ${inv.disabled ? 'btn-primary' : 'btn-danger-soft'}" data-inv-toggle="${esc(inv.code)}" data-next-dis="${inv.disabled ? '0' : '1'}">${inv.disabled ? '启用' : '停用'}</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${renderPagination(inviteState)}
      `;

      wrap.querySelectorAll('[data-inv-toggle]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const code = btn.dataset.invToggle;
          const disabled = btn.dataset.nextDis === '1';
          try {
            await api.patch(`/api/admin/invites/${encodeURIComponent(code)}`, { disabled });
            toast(disabled ? `已停用邀请码 ${code}` : `已启用邀请码 ${code}`, 'success');
            loadInvites();
          } catch (err) { toast(err.message, 'error'); }
        });
      });

      wrap.querySelectorAll('[data-inv-limit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const code = btn.dataset.invLimit;
          const curMax = Number(btn.dataset.curMax) || 1;
          openModal({
            title: `修改邀请码上限 · ${code}`,
            bodyHtml: `<div class="field"><label class="field-label">最大可用次数 (maxUses)</label><input type="number" class="input" data-new-max value="${curMax}" min="0" max="1000000" /></div>`,
            footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-primary" data-save-max>保存</button>`,
            onMount: ({ el, close }) => {
              el.querySelector('[data-save-max]').addEventListener('click', async () => {
                const maxUses = Number(el.querySelector('[data-new-max]').value);
                try {
                  await api.patch(`/api/admin/invites/${encodeURIComponent(code)}`, { maxUses });
                  toast('已更新邀请码上限', 'success');
                  close();
                  loadInvites();
                } catch (err) { toast(err.message, 'error'); }
              });
            },
          });
        });
      });

      wrap.querySelector('[data-page-prev]')?.addEventListener('click', () => {
        inviteState.offset = Math.max(0, inviteState.offset - inviteState.limit);
        loadInvites();
      });
      wrap.querySelector('[data-page-next]')?.addEventListener('click', () => {
        inviteState.offset += inviteState.limit;
        loadInvites();
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  async function loadReferralRanking() {
    const wrap = bodyEl.querySelector('[data-inv-ranking]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/invites/ranking', { limit: 20 });
      const items = res.items || [];
      if (!items.length) {
        wrap.innerHTML = `<div class="empty-state" style="padding:22px;">暂无拉新记录</div>`;
        return;
      }
      wrap.innerHTML = `
        <table class="table">
          <thead><tr><th>#</th><th>邀请码 / 持有人</th><th style="text-align:right;">成功拉新</th></tr></thead>
          <tbody>
            ${items.map((r, i) => `
              <tr>
                <td><span class="rank-medal ${i === 0 ? 'r1' : i === 1 ? 'r2' : i === 2 ? 'r3' : ''}">${i + 1}</span></td>
                <td><span class="lz-kbd light">${esc(r.code)}</span><div style="font-size:11.5px;color:var(--adm-text-muted);margin-top:2px;">${esc(r.owner || r.label)}</div></td>
                <td class="display-num" style="text-align:right;font-size:19px;">${fmtNum(r.invitedUsersCount || r.usedCount)} <small style="font-size:11px;font-weight:700;">人</small></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  function renderActiveTab() {
    if (activeTab === 'players') renderPlayersTab();
    else if (activeTab === 'invites') renderInvitesTab();
  }

  renderActiveTab();

  if (ctx.params?.uid && canPlayers) {
    setTimeout(() => openPlayerDetailDrawer(ctx.params.uid), 60);
  }

  return {
    refresh: renderActiveTab,
    destroy: () => { disposed = true; },
  };
}
