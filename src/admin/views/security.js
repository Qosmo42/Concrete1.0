/**
 * Module 8: 管理员账号与操作审计日志 (5-Role Neo-Pop RBAC Badges & Crisp Before/After JSON Diff Cards)
 */
import { api, withHighRiskConfirm } from '../api.js';
import {
  AUDIT_MODULE_LABELS,
  citizenKbd,
  coinPill,
  esc,
  fmtNum,
  fmtTime,
  icon,
  openModal,
  renderPagination,
  ROLE_META,
  roleBadge,
  toast,
} from '../ui.js';

function prettyJson(raw) {
  if (!raw) return '(无)';
  if (typeof raw === 'object') return JSON.stringify(raw, null, 2);
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return String(raw);
  }
}

export function mountSecurityView(container, ctx) {
  let disposed = false;
  const isSuper = ctx.admin?.role === 'super_admin';
  let activeTab = isSuper ? (ctx.params?.tab || 'admins') : 'audit';
  let auditState = { items: [], total: 0, limit: 30, offset: 0, module: '', adminUsername: '', search: '' };
  let expandedIds = new Set();

  const tabs = [
    { id: 'wealth_anomalies', label: '异常富豪核查与反刷币拦截', icon: 'shield' },
    isSuper ? { id: 'admins', label: '管理员子账号与角色 (RBAC)', icon: 'lock' } : null,
    { id: 'audit', label: '全量操作审计日志', icon: 'shield' },
  ].filter(Boolean);

  if (!tabs.some((t) => t.id === activeTab)) activeTab = tabs[0].id;

  container.innerHTML = `
    <div>
      <div class="tabs" data-sec-tabs>
        ${tabs.map((t) => `<button type="button" class="tab-btn ${t.id === activeTab ? 'active' : ''}" data-tab="${t.id}">${icon(t.icon, 'icon-sm')}<span>${esc(t.label)}</span></button>`).join('')}
      </div>
      <div data-sec-body></div>
    </div>
  `;

  const tabBar = container.querySelector('[data-sec-tabs]');
  const bodyEl = container.querySelector('[data-sec-body]');

  tabBar.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      tabBar.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
      renderActiveTab();
    });
  });

  // ==================== TAB 1: ADMIN USERS (super_admin) ====================
  async function renderAdminsTab() {
    bodyEl.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon('lock')} 后台管理员子账号与 5 级角色权限</h3>
            <p class="card-subtitle">支持 超级城主 / 运维官 / GM 客服 / 审核官 / O2O 运营 最小权限隔离；改权、禁用与重置密码需二次确认</p>
          </div>
          <button type="button" class="btn btn-sm btn-primary" data-adm-new>${icon('plus', 'icon-sm')} 创建子账号</button>
        </div>
        <div data-adm-table><div class="loading-line">加载管理员账号...</div></div>
      </div>
    `;
    bodyEl.querySelector('[data-adm-new]').addEventListener('click', () => openAdminModal(null));
    await loadAdmins();
  }

  async function loadAdmins() {
    const wrap = bodyEl.querySelector('[data-adm-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/users');
      if (disposed || activeTab !== 'admins') return;
      const items = res.items || [];
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>登录账号 / 称呼</th><th>RBAC 角色</th><th>状态</th><th>最近登录时间 / IP</th><th style="text-align:right;">管理</th></tr></thead>
            <tbody>
              ${items.map((a) => `
                <tr>
                  <td>
                    <div class="row" style="gap:7px;">
                      <strong>${esc(a.displayName)}</strong>
                      <span class="lz-kbd light">${esc(a.username)}</span>
                    </div>
                    <div class="mono" style="font-size:11px;color:var(--adm-text-muted);margin-top:2px;">${esc(a.id)}</div>
                  </td>
                  <td>${roleBadge(a.role)}</td>
                  <td>
                    <div class="row" style="gap:5px;">
                      ${a.disabled ? '<span class="pill pill-danger">已停用</span>' : '<span class="pill pill-success">正常</span>'}
                      ${a.mustChangePassword ? '<span class="pill pill-warning">待改初始密码</span>' : ''}
                    </div>
                  </td>
                  <td style="font-size:12px;">
                    <div class="tabular">${fmtTime(a.lastLoginAt, { short: true })}</div>
                    <div class="mono" style="color:var(--adm-text-muted);">${esc(a.lastIp || '—')}</div>
                  </td>
                  <td style="text-align:right;">
                    <button type="button" class="btn btn-xs btn-primary" data-adm-edit="${esc(a.id)}">编辑 / 改权 / 重置密码</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
      wrap.querySelectorAll('[data-adm-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = items.find((x) => x.id === btn.dataset.admEdit);
          if (item) openAdminModal(item);
        });
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载管理员列表失败：${esc(err.message)}</div>`;
    }
  }

  function openAdminModal(existing) {
    const a = existing || { username: '', displayName: '', role: 'ops', disabled: false, mustChangePassword: true };
    const roleOpts = Object.entries(ROLE_META).map(([k, m]) => `<option value="${k}" ${a.role === k ? 'selected' : ''}>${esc(m.label)} (${k})</option>`).join('');

    openModal({
      title: existing ? `编辑管理员 · ${a.username}` : '创建后台管理员子账号',
      bodyHtml: `
        <form class="stack-sm" data-adm-form>
          <div class="form-grid">
            <div class="field">
              <label class="field-label">登录用户名</label>
              <input type="text" class="input mono" name="username" required value="${esc(a.username)}" ${existing ? 'disabled' : ''} placeholder="仅字母数字下划线" />
            </div>
            <div class="field">
              <label class="field-label">显示名称</label>
              <input type="text" class="input" name="displayName" required value="${esc(a.displayName)}" placeholder="如 运维小张" />
            </div>
          </div>
          <div class="field">
            <label class="field-label">RBAC 权限角色</label>
            <select class="select" name="role">${roleOpts}</select>
          </div>
          <div class="field">
            <label class="field-label">${existing ? '重置登录密码（留空则不修改）' : '初始登录密码（至少 8 位）'}</label>
            <input type="password" class="input" name="password" ${existing ? '' : 'required minlength="8"'} placeholder="${existing ? '输入新密码以重置并强制下线' : '建议大小写+数字组合'}" />
          </div>
          ${existing ? `
            <div class="row" style="gap:18px;padding-top:4px;">
              <label class="switch danger"><input type="checkbox" name="disabled" ${a.disabled ? 'checked' : ''} /><span class="switch-track"></span><span>停用此账号</span></label>
              <label class="switch"><input type="checkbox" name="mustChangePassword" ${a.mustChangePassword ? 'checked' : ''} /><span class="switch-track"></span><span>下次登录强制改密</span></label>
            </div>
          ` : ''}
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-primary" data-adm-save>${existing ? '保存变更' : '创建账号'}</button>`,
      onMount: ({ el, close }) => {
        el.querySelector('[data-adm-save]').addEventListener('click', async () => {
          const form = el.querySelector('[data-adm-form]');
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const pw = String(fd.get('password') || '');
          if (pw && pw.length < 8) {
            toast('密码长度不能少于 8 位', 'warning');
            return;
          }

          if (!existing) {
            try {
              await api.post('/api/admin/users', {
                username: String(fd.get('username') || '').trim(),
                displayName: String(fd.get('displayName') || '').trim(),
                role: fd.get('role'),
                password: pw,
              });
              toast('管理员子账号创建成功', 'success');
              close();
              loadAdmins();
            } catch (err) { toast(err.message, 'error'); }
            return;
          }

          const payload = {
            displayName: String(fd.get('displayName') || '').trim(),
            role: fd.get('role'),
            disabled: fd.get('disabled') === 'on',
            mustChangePassword: fd.get('mustChangePassword') === 'on',
          };
          if (pw) payload.password = pw;

          const isSecuritySensitive = payload.role !== existing.role || payload.disabled !== existing.disabled || Boolean(pw);
          const doPatch = async (creds = {}) => {
            await api.patch(`/api/admin/users/${encodeURIComponent(existing.id)}`, { ...payload, ...creds });
            toast('管理员账号已更新', 'success');
            close();
            loadAdmins();
          };
          try {
            if (isSecuritySensitive) {
              await withHighRiskConfirm({
                title: '确认修改管理员安全权限',
                description: `即将变更管理员「${existing.username}」的角色/状态或重置密码（相关会话将立即失效）。`,
                confirmLabel: '确认修改',
              }, doPatch);
            } else {
              await doPatch();
            }
          } catch (err) {
            if (err.code !== 'cancelled') toast(err.message, 'error');
          }
        });
      },
    });
  }

  // ==================== TAB 2: AUDIT LOGS ====================
  function renderAuditTab() {
    bodyEl.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon('shield')} 后台全量操作审计日志</h3>
            <p class="card-subtitle">记录每一次写操作的操作人、角色、来源 IP 与前后快照差异，点击行展开 Neo-Pop JSON 对比卡</p>
          </div>
          <div class="row" style="gap:8px;">
            <select class="select select-sm" style="width:142px;" data-au-mod>
              <option value="">全部模块</option>
              ${Object.entries(AUDIT_MODULE_LABELS).map(([k, v]) => `<option value="${k}" ${auditState.module === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>
            <input type="text" class="input input-sm" style="width:130px;" placeholder="操作人账号" value="${esc(auditState.adminUsername)}" data-au-actor />
            <input type="search" class="input input-sm" style="width:200px;" placeholder="搜索摘要 / 目标 ID / 动作" value="${esc(auditState.search)}" data-au-search />
            <button type="button" class="btn btn-sm btn-primary" data-au-go>查询</button>
          </div>
        </div>
        <div data-au-table><div class="loading-line">加载操作审计日志...</div></div>
      </div>
    `;

    const modSel = bodyEl.querySelector('[data-au-mod]');
    const actorInp = bodyEl.querySelector('[data-au-actor]');
    const searchInp = bodyEl.querySelector('[data-au-search]');
    const go = () => {
      auditState.module = modSel.value;
      auditState.adminUsername = actorInp.value.trim();
      auditState.search = searchInp.value.trim();
      auditState.offset = 0;
      loadAuditLogs();
    };
    modSel.addEventListener('change', go);
    bodyEl.querySelector('[data-au-go]').addEventListener('click', go);
    searchInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    actorInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    loadAuditLogs();
  }

  async function loadAuditLogs() {
    const wrap = bodyEl.querySelector('[data-au-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/audit-logs', {
        module: auditState.module,
        adminUsername: auditState.adminUsername,
        search: auditState.search,
        limit: auditState.limit,
        offset: auditState.offset,
      });
      if (disposed || activeTab !== 'audit') return;
      auditState.items = res.items || [];
      auditState.total = Number(res.total) || 0;
      if (!auditState.items.length) {
        wrap.innerHTML = `<div class="empty-state">暂无匹配的审计日志</div>`;
        return;
      }

      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>时间</th><th>操作人 / 角色</th><th>模块 / 动作</th><th>目标与变更摘要</th><th>来源 IP</th><th style="text-align:right;">差异</th></tr></thead>
            <tbody>
              ${auditState.items.map((l) => {
                const open = expandedIds.has(l.id);
                return `
                  <tr class="clickable" data-au-row="${l.id}">
                    <td class="tabular" style="font-size:12px;white-space:nowrap;">${fmtTime(l.createdAt, { short: true })}</td>
                    <td>
                      <strong>${esc(l.adminUsername)}</strong>
                      <div style="margin-top:3px;">${roleBadge(l.adminRole)}</div>
                    </td>
                    <td>
                      <span class="pill pill-lime">${esc(AUDIT_MODULE_LABELS[l.module] || l.module)}</span>
                      <div class="mono" style="font-size:11px;color:var(--adm-text-muted);margin-top:3px;">${esc(l.action)}</div>
                    </td>
                    <td style="max-width:340px;word-break:break-word;">
                      <div style="font-weight:700;">${esc(l.summary || '—')}</div>
                      ${l.targetId ? `<div class="mono" style="font-size:11px;color:var(--adm-text-muted);margin-top:2px;">${esc(l.targetType)}: ${esc(l.targetId)}</div>` : ''}
                    </td>
                    <td class="mono" style="font-size:12px;">${esc(l.ip || '—')}</td>
                    <td style="text-align:right;"><button type="button" class="btn btn-xs ${open ? 'btn-primary' : 'btn-ghost'}">${open ? '收起对比' : 'JSON 对比'}</button></td>
                  </tr>
                  ${open ? `
                    <tr>
                      <td colspan="6" style="background:var(--lz-surface-soft);padding:14px 16px;">
                        <div class="diff-grid">
                          <div class="diff-panel before">
                            <div class="diff-panel-head"><span>BEFORE · 变更前快照</span><span class="lz-kbd light">before_json</span></div>
                            <div class="code-box">${esc(prettyJson(l.beforeJson))}</div>
                          </div>
                          <div class="diff-panel after">
                            <div class="diff-panel-head"><span>AFTER · 变更后快照</span><span class="lz-kbd">after_json</span></div>
                            <div class="code-box">${esc(prettyJson(l.afterJson))}</div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ` : ''}
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        ${renderPagination(auditState)}
      `;

      wrap.querySelectorAll('[data-au-row]').forEach((tr) => {
        tr.addEventListener('click', () => {
          const id = Number(tr.dataset.auRow);
          if (expandedIds.has(id)) expandedIds.delete(id);
          else expandedIds.add(id);
          loadAuditLogs();
        });
      });

      wrap.querySelector('[data-page-prev]')?.addEventListener('click', () => {
        auditState.offset = Math.max(0, auditState.offset - auditState.limit);
        loadAuditLogs();
      });
      wrap.querySelector('[data-page-next]')?.addEventListener('click', () => {
        auditState.offset += auditState.limit;
        loadAuditLogs();
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载审计日志失败：${esc(err.message)}</div>`;
    }
  }

  // ==================== TAB 3: WEALTH ANOMALY INSPECTOR & SANITIZER ====================
  async function renderWealthAnomaliesTab() {
    bodyEl.innerHTML = `<div class="loading-line">正在扫描全服异常富豪与反刷币拦截日志...</div>`;
    let report = null;
    try {
      report = await api.get('/api/admin/security/wealth-anomalies', { limit: 80, logLimit: 80 });
      if (disposed || activeTab !== 'wealth_anomalies') return;
    } catch (err) {
      if (!disposed) {
        bodyEl.innerHTML = `<div class="empty-state">加载异常财富核查数据失败：${esc(err.message)}</div>`;
      }
      return;
    }

    const suspicious = Array.isArray(report.suspiciousPlayers) ? report.suspiciousPlayers : [];
    const logs = Array.isArray(report.recentLogs) ? report.recentLogs : [];
    const summary = report.summary || { suspiciousCount: 0, totalAnomalyLogs: 0, last24hLogs: 0 };

    bodyEl.innerHTML = `
      <div class="stack">
        <div class="grid grid-3">
          <div class="card">
            <div class="card-body" style="padding:14px 16px;">
              <div style="font-size:12px;font-weight:800;color:var(--adm-text-muted);">疑似异常高危账号</div>
              <div class="tabular" style="font-size:28px;font-weight:900;margin-top:4px;color:${summary.suspiciousCount > 0 ? '#ff4d5a' : '#00b894'};">${fmtNum(summary.suspiciousCount)}</div>
            </div>
          </div>
          <div class="card">
            <div class="card-body" style="padding:14px 16px;">
              <div style="font-size:12px;font-weight:800;color:var(--adm-text-muted);">近 24 小时防火墙拦截</div>
              <div class="tabular" style="font-size:28px;font-weight:900;margin-top:4px;">${fmtNum(summary.last24hLogs)}</div>
            </div>
          </div>
          <div class="card">
            <div class="card-body" style="padding:14px 16px;">
              <div style="font-size:12px;font-weight:800;color:var(--adm-text-muted);">累计拦截记录总数</div>
              <div class="tabular" style="font-size:28px;font-weight:900;margin-top:4px;">${fmtNum(summary.totalAnomalyLogs)}</div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('shield')} 异常富豪核查与一键财富清洗</h3>
              <p class="card-subtitle">自动筛查「身价 ≥ ¥80,000 且身价/等级比 ≥ ¥2,400」或命中反刷币防火墙的非作者账号，清洗前自动留存可回档快照</p>
            </div>
            <button type="button" class="btn btn-sm btn-ghost" data-wa-refresh>重新扫描</button>
          </div>
          <div class="table-wrap">
            ${suspicious.length === 0 ? `<div class="empty-state">当前全服未检出异常高危富豪账号</div>` : `
              <table class="table">
                <thead>
                  <tr>
                    <th>市民 / 桂B编号</th>
                    <th>等级与身价 2.0</th>
                    <th>身价/级 · 车库</th>
                    <th>异常原因与拦截数</th>
                    <th>榜单状态</th>
                    <th style="text-align:right;">处置</th>
                  </tr>
                </thead>
                <tbody>
                  ${suspicious.map((p) => `
                    <tr>
                      <td>
                        <div class="row" style="gap:6px;">
                          <strong>${esc(p.nick)}</strong>
                          ${citizenKbd(p.residentNo)}
                        </div>
                        <div class="mono" style="font-size:11px;color:var(--adm-text-muted);margin-top:2px;">${esc(p.username)} · ${esc(p.userId)}</div>
                      </td>
                      <td>
                        <div class="row" style="gap:6px;">
                          <span class="lz-kbd light">Lv.${p.level}</span>
                          <span class="pill pill-lime">${esc(p.tierBadge)}</span>
                        </div>
                        <div style="margin-top:4px;">${coinPill(p.totalNetWorth)} <span style="font-size:11px;color:var(--adm-text-muted);">现 ¥${fmtNum(p.coins)}</span></div>
                      </td>
                      <td class="tabular" style="font-size:12px;">
                        <div><strong>¥${fmtNum(p.nwPerLevel)}</strong> / 级</div>
                        <div style="color:var(--adm-text-muted);">${p.vehicleCount} 车 · 车库 ¥${fmtNum(p.garageValue)}</div>
                      </td>
                      <td>
                        <div class="row" style="gap:5px;flex-wrap:wrap;">
                          <span class="pill pill-danger">风险分 ${fmtNum(p.anomalyScore)}</span>
                          ${(p.reasons || []).map((r) => `<span class="pill pill-warning">${esc(r)}</span>`).join('')}
                        </div>
                      </td>
                      <td>
                        ${p.leaderboardExcluded
                          ? '<span class="pill pill-neutral">已移出富豪榜</span>'
                          : '<span class="pill pill-success">榜上正常</span>'}
                      </td>
                      <td style="text-align:right;">
                        <button type="button" class="btn btn-xs btn-danger-soft" data-wa-sanitize="${esc(p.userId)}">一键财富清洗</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('shield')} 反刷币增量防火墙实时拦截日志 (${logs.length})</h3>
              <p class="card-subtitle">每次客户端异常注入柳币、未付费白嫖超跑或篡改经验值时，服务端实时回正并写入此审计表</p>
            </div>
          </div>
          <div class="table-wrap">
            ${logs.length === 0 ? `<div class="empty-state">暂无反刷币防火墙拦截记录</div>` : `
              <table class="table">
                <thead><tr><th>时间</th><th>账号 / 编号</th><th>拦截类型</th><th>篡改前后身价与差额</th><th>阈值 / 耗时</th><th>来源与 IP</th></tr></thead>
                <tbody>
                  ${logs.map((l) => `
                    <tr>
                      <td class="tabular" style="font-size:12px;white-space:nowrap;">${fmtTime(l.createdAt, { short: true })}</td>
                      <td>
                        <strong>${esc(l.username || l.userId)}</strong>
                        ${l.residentNo ? `<div style="margin-top:2px;">${citizenKbd(l.residentNo)}</div>` : ''}
                      </td>
                      <td><span class="pill pill-danger">${esc(l.kind)}</span></td>
                      <td class="tabular" style="font-size:12px;">
                        <div>¥${fmtNum(l.prevNetWorth)} -&gt; <strong>¥${fmtNum(l.incomingNetWorth)}</strong></div>
                        <div style="color:#ff4d5a;font-weight:800;">+¥${fmtNum(l.deltaNetWorth)}</div>
                      </td>
                      <td class="tabular" style="font-size:12px;">
                        <div>上限 ¥${fmtNum(l.maxAllowed)}</div>
                        <div style="color:var(--adm-text-muted);">${l.elapsedSec}s</div>
                      </td>
                      <td class="mono" style="font-size:11.5px;">
                        <div>${esc(l.details?.source || 'profile_save')}</div>
                        <div style="color:var(--adm-text-muted);">${esc(l.ip || '—')}</div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      </div>
    `;

    bodyEl.querySelector('[data-wa-refresh]')?.addEventListener('click', () => renderWealthAnomaliesTab());
    bodyEl.querySelectorAll('[data-wa-sanitize]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = suspicious.find((x) => x.userId === btn.dataset.waSanitize);
        if (target) openSanitizeWealthModal(target);
      });
    });
  }

  function openSanitizeWealthModal(target) {
    openModal({
      title: `一键财富清洗 · ${target.nick || target.username}`,
      bodyHtml: `
        <form class="stack-sm" data-wa-san-form>
          <div class="danger-callout" style="margin:0;">
            当前身价 ¥${fmtNum(target.totalNetWorth)}（现金 ¥${fmtNum(target.coins)} · 车库 ${target.vehicleCount} 台 · Lv.${target.level}）。清洗前将自动留存可回档快照，并立即递增修订号强制同步在线客户端。
          </div>
          <div class="form-grid">
            <div class="field">
              <label class="field-label">重置柳币余额 (coins)</label>
              <input type="number" class="input mono" name="coins" min="0" value="600" required />
            </div>
            <div class="field">
              <label class="field-label">重置经验值 (留空则不改动)</label>
              <input type="number" class="input mono" name="resetXp" min="0" placeholder="保持现状 (${target.xp})" />
            </div>
          </div>
          <label class="switch danger">
            <input type="checkbox" name="resetVehicles" checked />
            <span class="switch-track"></span>
            <span>回收违规解锁载具（仅保留初始免费九号电驴 ninebot）</span>
          </label>
          <label class="switch danger">
            <input type="checkbox" name="excludeNetWorth" checked />
            <span class="switch-track"></span>
            <span>移出「龙城富豪榜」（写入 leaderboard_exclusions）</span>
          </label>
          <div class="field">
            <label class="field-label">清洗处置原因（记入审计日志）</label>
            <input type="text" class="input" name="note" value="反刷币异常财富核查清洗" required />
          </div>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-danger" data-wa-san-go>下一步 · 二次确认执行</button>`,
      onMount: ({ el, close }) => {
        el.querySelector('[data-wa-san-go]').addEventListener('click', async () => {
          const form = el.querySelector('[data-wa-san-form]');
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
              title: `确认执行财富清洗 · ${target.username}`,
              description: `即将把玩家「${target.nick || target.username}」的柳币重置为 ¥${fmtNum(payload.coins)}${payload.resetVehicles ? '、回收非初始载具' : ''}${payload.excludeNetWorth ? '、并移出富豪榜' : ''}。`,
              confirmLabel: '确认清洗',
            }, async (creds = {}) => {
              await api.post(`/api/admin/players/${encodeURIComponent(target.userId)}/sanitize-wealth`, {
                ...payload,
                ...creds,
              });
              toast('已完成财富清洗并推送强制同步', 'success');
              close();
              renderWealthAnomaliesTab();
            });
          } catch (err) {
            if (err.code !== 'cancelled') toast(err.message, 'error');
          }
        });
      },
    });
  }

  function renderActiveTab() {
    if (activeTab === 'wealth_anomalies') renderWealthAnomaliesTab();
    else if (activeTab === 'admins') renderAdminsTab();
    else renderAuditTab();
  }

  renderActiveTab();

  return {
    refresh: renderActiveTab,
    destroy: () => { disposed = true; },
  };
}
