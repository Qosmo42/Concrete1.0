/**
 * Module 3: 运维与发布控制 (Maintenance Command Deck, Version Check, 15 Cartridge Feature Flags,
 * Live Neo-Pop Marquee/Popup Preview, System Mails with Stylized Reward Chips)
 */
import { api, uploadMediaFile, withHighRiskConfirm } from '../api.js';
import {
  coinPill,
  confirmDialog,
  esc,
  FEATURE_FLAG_DEFS,
  fmtNum,
  fmtTime,
  fromDatetimeLocalValue,
  hasPermission,
  icon,
  openModal,
  renderPagination,
  toast,
  toDatetimeLocalValue,
  VEHICLE_CATALOG,
} from '../ui.js';

function parseListInput(str) {
  return Array.from(new Set(
    String(str || '')
      .split(/[\n,，;；]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  ));
}

export function mountOpsView(container, ctx) {
  let disposed = false;
  let activeTab = ctx.params?.tab || 'control';
  let opsConfig = null;
  let buildVersion = 'dev';
  let countdownTimer = null;

  let annState = { items: [], total: 0, limit: 20, offset: 0, type: '' };
  let mailState = { items: [], total: 0, limit: 20, offset: 0 };

  const canOps = hasPermission(ctx.admin, 'ops');
  const canAnn = hasPermission(ctx.admin, 'announcements');
  const canMails = hasPermission(ctx.admin, 'mails');

  const tabs = [
    canOps ? { id: 'control', label: '停服维护 · 版本 · 赞助 · 开关', icon: 'ops' } : null,
    canAnn ? { id: 'announcements', label: '公告与实时跑马灯', icon: 'broadcast' } : null,
    canMails ? { id: 'mails', label: '系统邮件与补偿箱', icon: 'mail' } : null,
  ].filter(Boolean);

  if (tabs.length && !tabs.some((t) => t.id === activeTab)) {
    activeTab = tabs[0].id;
  }

  container.innerHTML = `
    <div>
      <div class="tabs" data-ops-tabs>
        ${tabs.map((t) => `<button type="button" class="tab-btn ${t.id === activeTab ? 'active' : ''}" data-tab="${t.id}">${icon(t.icon, 'icon-sm')}<span>${esc(t.label)}</span></button>`).join('')}
      </div>
      <div data-ops-body></div>
    </div>
  `;

  const tabBar = container.querySelector('[data-ops-tabs]');
  const bodyEl = container.querySelector('[data-ops-body]');

  tabBar.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      tabBar.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
      renderActiveTab();
    });
  });

  function clearCountdownTicker() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  // ==================== TAB 1: MAINTENANCE, VERSION, FEATURE FLAGS ====================
  async function renderControlTab() {
    clearCountdownTicker();
    bodyEl.innerHTML = `<div class="loading-line">正在加载运维配置...</div>`;
    try {
      const res = await api.get('/api/admin/ops/config');
      if (disposed || activeTab !== 'control') return;
      opsConfig = res.config || {};
      buildVersion = res.buildVersion || 'dev';
      ctx.updateLiveHeader?.({ buildVersion });
    } catch (err) {
      if (!disposed) bodyEl.innerHTML = `<div class="empty-state">加载配置失败：${esc(err.message)}</div>`;
      return;
    }

    const maint = opsConfig.maintenance || {};
    const ver = opsConfig.version || {};
    const sp = opsConfig.sponsor || {};
    const flags = opsConfig.feature_flags || {};
    const gameFlags = FEATURE_FLAG_DEFS.filter((f) => f.key !== 'o2o_coupons');
    const disabledCount = gameFlags.filter((f) => flags[f.key] === false).length;

    bodyEl.innerHTML = `
      <div class="stack">
        <div class="grid grid-2">
          <!-- Maintenance Command Deck -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">${icon('lock')} 停服维护指挥台</h3>
                <p class="card-subtitle">支持全服公告倒计时、白名单免拦截登录、优雅存档请离</p>
              </div>
              <span class="pill ${maint.enabled ? 'pill-danger' : 'pill-success'}" data-maint-pill>${maint.enabled ? '维护锁屏中' : '全城正常开放'}</span>
            </div>
            <div class="card-body stack-sm">
              <div class="hazard-ribbon ${maint.enabled ? 'active' : ''}" data-maint-ribbon>
                <div class="row" style="gap:8px;">
                  ${icon(maint.enabled ? 'alert' : 'check', 'icon-sm')}
                  <div>
                    <div style="font-weight:900;font-size:13px;" data-maint-ribbon-title>${maint.enabled ? '停服维护门禁已生效' : '全城实时开放运行中'}</div>
                    <div style="font-size:11.5px;opacity:0.86;" data-m-countdown-preview>无进行中倒计时</div>
                  </div>
                </div>
                <span class="display-num" style="font-size:26px;line-height:1;" data-m-countdown-clock>${maint.enabled ? 'LOCKED' : 'ONLINE'}</span>
              </div>

              <div class="row-between" style="padding:10px 13px;border-radius:10px;background:var(--lz-surface-soft);border:1.5px solid var(--adm-border);">
                <div>
                  <div style="font-weight:800;">启用停服维护门禁</div>
                  <div class="field-help">开启后非白名单玩家无法登录/连接 WS，触发高危二次确认</div>
                </div>
                <label class="switch danger">
                  <input type="checkbox" data-m-enabled ${maint.enabled ? 'checked' : ''} />
                  <span class="switch-track"></span>
                </label>
              </div>

              <div class="form-grid">
                <div class="field">
                  <label class="field-label">维护标题</label>
                  <input type="text" class="input" data-m-title value="${esc(maint.title || '系统停服维护中')}" />
                </div>
                <div class="field">
                  <label class="field-label">预计恢复时间 (ETA)</label>
                  <input type="text" class="input" data-m-eta placeholder="例如：预计 14:30 恢复开放" value="${esc(maint.etaText || '')}" />
                </div>
                <div class="field col-span-2">
                  <label class="field-label">维护公告正文</label>
                  <textarea class="textarea" style="min-height:60px;" data-m-msg>${esc(maint.message || '')}</textarea>
                </div>
              </div>

              <div class="field">
                <label class="field-label"><span>倒计时广播快捷指令</span></label>
                <div class="row" style="gap:6px;">
                  <button type="button" class="btn btn-sm btn-warning-soft" data-m-cd="15">15 分钟倒计时</button>
                  <button type="button" class="btn btn-sm btn-warning-soft" data-m-cd="5">5 分钟倒计时</button>
                  <button type="button" class="btn btn-sm btn-warning-soft" data-m-cd="1">1 分钟倒计时</button>
                  <button type="button" class="btn btn-sm btn-ghost" data-m-cd="0">取消倒计时</button>
                </div>
              </div>

              <div class="form-grid-3">
                <div class="field">
                  <label class="field-label">白名单用户名</label>
                  <textarea class="textarea mono" style="min-height:58px;" data-m-wl-users placeholder="逗号或换行分隔">${esc((maint.whitelistUsernames || []).join(', '))}</textarea>
                </div>
                <div class="field">
                  <label class="field-label">白名单 UID</label>
                  <textarea class="textarea mono" style="min-height:58px;" data-m-wl-uids placeholder="逗号或换行分隔">${esc((maint.whitelistUserIds || []).join(', '))}</textarea>
                </div>
                <div class="field">
                  <label class="field-label">白名单 IP</label>
                  <textarea class="textarea mono" style="min-height:58px;" data-m-wl-ips placeholder="127.0.0.1, ::1">${esc((maint.whitelistIps || []).join(', '))}</textarea>
                </div>
              </div>

              <div class="row-between" style="padding-top:10px;border-top:2px solid var(--adm-border);">
                <button type="button" class="btn btn-danger-soft" data-m-kick-all>${icon('alert', 'icon-sm')} 立即优雅存档踢人</button>
                <button type="button" class="btn btn-primary" data-m-save>保存维护配置</button>
              </div>
            </div>
          </div>

          <!-- Version Check Card -->
          <div class="card">
            <div class="card-header">
              <div>
                <h3 class="card-title">${icon('refresh')} 客户端版本提醒与强更控制</h3>
                <p class="card-subtitle">当前服务端构建版本 <span class="lz-kbd">${esc(buildVersion)}</span></p>
              </div>
              <button type="button" class="btn btn-sm btn-ghost" data-v-fill-cur>填入当前构建版本</button>
            </div>
            <div class="card-body stack-sm">
              <div class="form-grid">
                <div class="field">
                  <label class="field-label">推荐最新版本 (latestVersion)</label>
                  <input type="text" class="input mono" data-v-latest value="${esc(ver.latestVersion || '')}" placeholder="如 v20261206-a1b2c3d4" />
                </div>
                <div class="field">
                  <label class="field-label">最低兼容版本 (minVersion)</label>
                  <input type="text" class="input mono" data-v-min value="${esc(ver.minVersion || '')}" placeholder="留空表示不强制" />
                </div>
                <div class="field col-span-2">
                  <label class="field-label">客户端刷新提示文案</label>
                  <textarea class="textarea" style="min-height:84px;" data-v-msg>${esc(ver.message || '')}</textarea>
                </div>
              </div>

              <div class="row-between" style="padding:11px 13px;border-radius:10px;background:var(--lz-surface-soft);border:1.5px solid var(--adm-border);">
                <div>
                  <div style="font-weight:800;">强制刷新模式 (forceRefresh)</div>
                  <div class="field-help">开启后客户端提示将变为高优先级不可忽略更新条</div>
                </div>
                <label class="switch">
                  <input type="checkbox" data-v-force ${ver.forceRefresh ? 'checked' : ''} />
                  <span class="switch-track"></span>
                </label>
              </div>

              <div class="row" style="justify-content:flex-end;margin-top:auto;padding-top:12px;border-top:2px solid var(--adm-border);">
                <button type="button" class="btn btn-primary" data-v-save>${icon('send', 'icon-sm')} 保存并下发版本提醒</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Sponsor / Voluntary Support QR Config Card -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('gift')} 为爱发电 · 请作者嗦粉赞助配置（二维码热更新）</h3>
              <p class="card-subtitle">同时控制「更新公告顶部折叠卡」与游戏右上角「请作者嗦粉 (Z)」快捷弹窗，上传新二维码保存即全服生效</p>
            </div>
            <div class="row" style="gap:10px;align-items:center;">
              <span class="pill ${sp.enabled !== false ? 'pill-success' : 'pill-muted'}" data-sp-pill>${sp.enabled !== false ? '入口已开启' : '入口已隐藏'}</span>
              <label class="switch success" title="总开关：关闭后公告赞助卡与右上角入口同步隐藏">
                <input type="checkbox" data-sp-enabled ${sp.enabled !== false ? 'checked' : ''} />
                <span class="switch-track"></span>
              </label>
            </div>
          </div>
          <div class="card-body stack-sm">
            <div class="grid grid-2">
              <!-- WeChat QR -->
              <div style="padding:13px;border-radius:12px;background:var(--lz-surface-soft);border:1.5px solid var(--adm-border);display:flex;flex-direction:column;gap:10px;">
                <div class="row-between">
                  <strong style="font-size:13.5px;">微信赞赏码 / 收款码</strong>
                  <div class="row" style="gap:6px;">
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none;" data-sp-file="wechat" />
                    <button type="button" class="btn btn-sm btn-primary" data-sp-upload="wechat">${icon('upload', 'icon-sm')} 上传图片</button>
                    <button type="button" class="btn btn-sm btn-ghost" data-sp-clear="wechat">清空</button>
                  </div>
                </div>
                <div class="row" style="gap:12px;align-items:flex-start;">
                  <div data-sp-preview="wechat" style="width:108px;height:108px;flex:none;border-radius:10px;border:1.5px dashed var(--adm-border);background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:11px;color:var(--lz-muted);text-align:center;padding:6px;">
                    ${sp.wechatQrUrl ? `<img src="${esc(sp.wechatQrUrl)}" alt="微信赞赏码" style="width:100%;height:100%;object-fit:contain;" />` : '未上传<br/>微信码'}
                  </div>
                  <div class="stack-sm" style="flex:1;min-width:0;">
                    <div class="field">
                      <label class="field-label">图片地址 (wechatQrUrl)</label>
                      <input type="text" class="input mono" data-sp-wechat-url value="${esc(sp.wechatQrUrl || '')}" placeholder="点上方上传按钮自动填入 /media/uploads/..." />
                    </div>
                    <div class="field">
                      <label class="field-label">二维码下方提示语</label>
                      <input type="text" class="input" data-sp-wechat-hint value="${esc(sp.wechatHint || '微信扫码 · 随缘请嗦碗粉')}" maxlength="60" />
                    </div>
                  </div>
                </div>
              </div>

              <!-- Alipay QR -->
              <div style="padding:13px;border-radius:12px;background:var(--lz-surface-soft);border:1.5px solid var(--adm-border);display:flex;flex-direction:column;gap:10px;">
                <div class="row-between">
                  <strong style="font-size:13.5px;">支付宝收款码（可选，仅传微信则单码居中）</strong>
                  <div class="row" style="gap:6px;">
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none;" data-sp-file="alipay" />
                    <button type="button" class="btn btn-sm btn-primary" data-sp-upload="alipay">${icon('upload', 'icon-sm')} 上传图片</button>
                    <button type="button" class="btn btn-sm btn-ghost" data-sp-clear="alipay">清空</button>
                  </div>
                </div>
                <div class="row" style="gap:12px;align-items:flex-start;">
                  <div data-sp-preview="alipay" style="width:108px;height:108px;flex:none;border-radius:10px;border:1.5px dashed var(--adm-border);background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:11px;color:var(--lz-muted);text-align:center;padding:6px;">
                    ${sp.alipayQrUrl ? `<img src="${esc(sp.alipayQrUrl)}" alt="支付宝收款码" style="width:100%;height:100%;object-fit:contain;" />` : '未上传<br/>支付宝码'}
                  </div>
                  <div class="stack-sm" style="flex:1;min-width:0;">
                    <div class="field">
                      <label class="field-label">图片地址 (alipayQrUrl)</label>
                      <input type="text" class="input mono" data-sp-alipay-url value="${esc(sp.alipayQrUrl || '')}" placeholder="留空则只显示微信赞赏码" />
                    </div>
                    <div class="field">
                      <label class="field-label">二维码下方提示语</label>
                      <input type="text" class="input" data-sp-alipay-hint value="${esc(sp.alipayHint || '支付宝扫码 · 帮服务器续一天')}" maxlength="60" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="form-grid">
              <div class="field">
                <label class="field-label">暖心角标 (badge)</label>
                <input type="text" class="input" data-sp-badge value="${esc(sp.badge || '为爱发电 · 完全自愿')}" maxlength="40" />
              </div>
              <div class="field">
                <label class="field-label">按钮文案 (ctaLabel)</label>
                <input type="text" class="input" data-sp-cta value="${esc(sp.ctaLabel || '请作者嗦碗粉')}" maxlength="24" />
              </div>
              <div class="field col-span-2">
                <label class="field-label">自愿说明文案 (message)</label>
                <textarea class="textarea" style="min-height:66px;" data-sp-msg maxlength="360">${esc(sp.message || '')}</textarea>
              </div>
              <div class="field">
                <label class="field-label">展开后承诺横条 (promiseText)</label>
                <input type="text" class="input" data-sp-promise value="${esc(sp.promiseText || '不设门槛 · 一份心意也是莫大鼓励 · 全部玩法永久免费开放')}" maxlength="120" />
              </div>
              <div class="field">
                <label class="field-label">底部落款说明 (footnote)</label>
                <input type="text" class="input" data-sp-footnote value="${esc(sp.footnote || '所有赞助仅用于续费香港服务器、带宽扩容与更多柳州地标开发，感谢每一份善意。')}" maxlength="200" />
              </div>
            </div>

            <div class="row-between" style="padding-top:10px;border-top:2px solid var(--adm-border);">
              <span class="field-help">提示：图片保存在服务器 <code>/media/uploads/</code> 持久化目录，后续发版升级不会被覆盖</span>
              <button type="button" class="btn btn-primary" data-sp-save>${icon('send', 'icon-sm')} 保存并实时同步全服</button>
            </div>
          </div>
        </div>

        <!-- 15 Feature Flags Game Cartridges -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('ops')} 玩法与商户展示开关</h3>
              <p class="card-subtitle">调整后全服立即生效。商户展示默认关闭，单独开启后才会公开商户、领券与广告。</p>
            </div>
            <div class="row" style="gap:8px;">
              <span class="pill ${disabledCount > 0 ? 'pill-danger' : 'pill-success'}" data-flags-summary>
                ${disabledCount > 0 ? `已熔断 ${disabledCount} 项` : '常规玩法全部开启'}
              </span>
              <button type="button" class="btn btn-sm btn-ghost" data-flags-reset-all>恢复常规玩法</button>
            </div>
          </div>
          <div class="card-body">
            <div class="grid grid-flags" data-flags-grid>
              ${FEATURE_FLAG_DEFS.map((f) => {
                const on = f.key === 'o2o_coupons' ? flags[f.key] === true : flags[f.key] !== false;
                return `
                  <div class="flag-item cartridge ${on ? '' : 'off'}" data-flag-card="${f.key}">
                    <div class="row" style="gap:10px;flex-wrap:nowrap;min-width:0;">
                      <span class="flag-ico-box">${icon(f.icon, 'icon-sm')}</span>
                      <div style="min-width:0;">
                        <div class="flag-name">${esc(f.label)}</div>
                        <div class="flag-key">${esc(f.key)} · ${esc(f.group)}</div>
                      </div>
                    </div>
                    <label class="switch success">
                      <input type="checkbox" data-flag-input="${f.key}" ${on ? 'checked' : ''} />
                      <span class="switch-track"></span>
                    </label>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    // Live countdown preview ticker
    let activeCountdownEndsAtMs = Number(maint.countdownEndsAtMs) || 0;
    const ribbonEl = bodyEl.querySelector('[data-maint-ribbon]');
    const ribbonTitleEl = bodyEl.querySelector('[data-maint-ribbon-title]');
    const cdPreviewEl = bodyEl.querySelector('[data-m-countdown-preview]');
    const cdClockEl = bodyEl.querySelector('[data-m-countdown-clock]');

    const updateCdPreview = () => {
      if (!cdPreviewEl || !ribbonEl) return;
      const rem = activeCountdownEndsAtMs - Date.now();
      if (activeCountdownEndsAtMs > 0 && rem > 0) {
        const s = Math.ceil(rem / 1000);
        const mm = String(Math.floor(s / 60)).padStart(2, '0');
        const ss = String(s % 60).padStart(2, '0');
        ribbonEl.className = 'hazard-ribbon countdown';
        ribbonTitleEl.textContent = '停服维护倒计时播报中';
        cdPreviewEl.textContent = '倒计时结束将自动落盘并请离非白名单玩家';
        cdClockEl.textContent = `${mm}:${ss}`;
      } else if (maint.enabled) {
        ribbonEl.className = 'hazard-ribbon active';
        ribbonTitleEl.textContent = '停服维护门禁已生效';
        cdPreviewEl.textContent = '仅白名单账号 / IP 可放行进入柳州城';
        cdClockEl.textContent = 'LOCKED';
      } else {
        ribbonEl.className = 'hazard-ribbon';
        ribbonTitleEl.textContent = '全城实时开放运行中';
        cdPreviewEl.textContent = '无进行中停服倒计时';
        cdClockEl.textContent = 'ONLINE';
      }
    };
    updateCdPreview();
    countdownTimer = setInterval(updateCdPreview, 1000);

    const readMaintForm = (extra = {}) => ({
      enabled: bodyEl.querySelector('[data-m-enabled]').checked,
      title: bodyEl.querySelector('[data-m-title]').value.trim(),
      message: bodyEl.querySelector('[data-m-msg]').value.trim(),
      etaText: bodyEl.querySelector('[data-m-eta]').value.trim(),
      whitelistUsernames: parseListInput(bodyEl.querySelector('[data-m-wl-users]').value),
      whitelistUserIds: parseListInput(bodyEl.querySelector('[data-m-wl-uids]').value),
      whitelistIps: parseListInput(bodyEl.querySelector('[data-m-wl-ips]').value),
      ...extra,
    });

    async function saveMaintenance(extra = {}) {
      const payload = readMaintForm(extra);
      const needsConfirm = payload.enabled && !maint.enabled;
      const run = async (creds = {}) => {
        const res = await api.put('/api/admin/ops/maintenance', { ...payload, ...creds });
        opsConfig.maintenance = res.maintenance || res.config || payload;
        activeCountdownEndsAtMs = Number(opsConfig.maintenance.countdownEndsAtMs) || 0;
        maint.enabled = Boolean(opsConfig.maintenance.enabled);
        const pill = bodyEl.querySelector('[data-maint-pill]');
        if (pill) {
          pill.className = `pill ${maint.enabled ? 'pill-danger' : 'pill-success'}`;
          pill.textContent = maint.enabled ? '维护锁屏中' : '全城正常开放';
        }
        updateCdPreview();
        ctx.updateLiveHeader?.({ maintenanceEnabled: maint.enabled });
        toast('停服维护配置已更新并广播', 'success');
      };
      try {
        if (needsConfirm) {
          await withHighRiskConfirm({
            title: '确认开启停服维护模式',
            description: '开启后所有非白名单玩家将无法登录或连接多人服务器。',
            dangerText: `白名单账号：${payload.whitelistUsernames.join(', ') || '无'}`,
            confirmLabel: '确认开启维护',
          }, run);
        } else {
          await run();
        }
      } catch (err) {
        if (err.code !== 'cancelled') toast(err.message, 'error');
      }
    }

    bodyEl.querySelector('[data-m-save]').addEventListener('click', () => saveMaintenance());

    bodyEl.querySelectorAll('[data-m-cd]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mins = Number(btn.dataset.mCd);
        if (mins > 0) {
          await saveMaintenance({ countdownMinutes: mins, countdownEndsAtMs: Date.now() + mins * 60 * 1000 });
        } else {
          await saveMaintenance({ countdownMinutes: 0, countdownEndsAtMs: 0 });
        }
      });
    });

    bodyEl.querySelector('[data-m-kick-all]').addEventListener('click', async () => {
      try {
        await withHighRiskConfirm({
          title: '立即优雅存档并请离全服玩家',
          description: '系统将先落盘所有在线玩家脏存档，然后断开全部非白名单玩家的 WebSocket 连接（错误码 4005）。',
          dangerText: '建议先确认已开启维护模式，防止玩家立刻重连。',
          confirmLabel: '执行优雅踢人',
        }, async (creds) => {
          const res = await api.post('/api/admin/ops/maintenance/kick-all', creds);
          toast(`已优雅请离 ${fmtNum(res.kickedCount)} 名玩家（保留白名单 ${fmtNum(res.sparedCount)} 人）`, 'success', 5000);
        });
      } catch (err) {
        if (err.code !== 'cancelled') toast(err.message, 'error');
      }
    });

    // Version controls
    bodyEl.querySelector('[data-v-fill-cur]').addEventListener('click', () => {
      bodyEl.querySelector('[data-v-latest]').value = buildVersion;
    });

    bodyEl.querySelector('[data-v-save]').addEventListener('click', async () => {
      try {
        const payload = {
          latestVersion: bodyEl.querySelector('[data-v-latest]').value.trim(),
          minVersion: bodyEl.querySelector('[data-v-min]').value.trim(),
          message: bodyEl.querySelector('[data-v-msg]').value.trim(),
          forceRefresh: bodyEl.querySelector('[data-v-force]').checked,
        };
        await api.put('/api/admin/ops/version', payload);
        toast('版本提醒配置已保存并广播', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Sponsor QR & Copy controls
    const syncSponsorPreview = (channel, url) => {
      const box = bodyEl.querySelector(`[data-sp-preview="${channel}"]`);
      if (!box) return;
      const clean = String(url || '').trim();
      if (clean) {
        box.innerHTML = `<img src="${esc(clean)}" alt="${channel === 'alipay' ? '支付宝收款码' : '微信赞赏码'}" style="width:100%;height:100%;object-fit:contain;" />`;
      } else {
        box.innerHTML = channel === 'alipay' ? '未上传<br/>支付宝码' : '未上传<br/>微信码';
      }
    };

    const spEnabledInput = bodyEl.querySelector('[data-sp-enabled]');
    const spPillEl = bodyEl.querySelector('[data-sp-pill]');
    spEnabledInput?.addEventListener('change', () => {
      if (spPillEl) {
        spPillEl.className = `pill ${spEnabledInput.checked ? 'pill-success' : 'pill-muted'}`;
        spPillEl.textContent = spEnabledInput.checked ? '入口已开启' : '入口已隐藏';
      }
    });

    for (const ch of ['wechat', 'alipay']) {
      const fileInput = bodyEl.querySelector(`[data-sp-file="${ch}"]`);
      const uploadBtn = bodyEl.querySelector(`[data-sp-upload="${ch}"]`);
      const clearBtn = bodyEl.querySelector(`[data-sp-clear="${ch}"]`);
      const urlInput = bodyEl.querySelector(ch === 'wechat' ? '[data-sp-wechat-url]' : '[data-sp-alipay-url]');

      urlInput?.addEventListener('input', () => syncSponsorPreview(ch, urlInput.value));
      uploadBtn?.addEventListener('click', () => fileInput?.click());
      clearBtn?.addEventListener('click', () => {
        if (urlInput) urlInput.value = '';
        syncSponsorPreview(ch, '');
      });
      fileInput?.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        fileInput.value = '';
        if (!file) return;
        const prevText = uploadBtn.innerHTML;
        uploadBtn.disabled = true;
        uploadBtn.textContent = '上传中…';
        try {
          const uploaded = await uploadMediaFile(file);
          if (urlInput) urlInput.value = uploaded.url || '';
          syncSponsorPreview(ch, uploaded.url || '');
          toast(`${ch === 'wechat' ? '微信赞赏码' : '支付宝收款码'}上传成功，请点击「保存并实时同步全服」生效`, 'success', 3200);
        } catch (err) {
          toast(`上传失败：${err.message}`, 'error');
        } finally {
          uploadBtn.disabled = false;
          uploadBtn.innerHTML = prevText;
        }
      });
    }

    bodyEl.querySelector('[data-sp-save]')?.addEventListener('click', async () => {
      const btn = bodyEl.querySelector('[data-sp-save]');
      btn.disabled = true;
      try {
        const payload = {
          enabled: Boolean(bodyEl.querySelector('[data-sp-enabled]')?.checked),
          badge: bodyEl.querySelector('[data-sp-badge]')?.value.trim() || '为爱发电 · 完全自愿',
          ctaLabel: bodyEl.querySelector('[data-sp-cta]')?.value.trim() || '请作者嗦碗粉',
          message: bodyEl.querySelector('[data-sp-msg]')?.value.trim() || '',
          promiseText: bodyEl.querySelector('[data-sp-promise]')?.value.trim() || '',
          footnote: bodyEl.querySelector('[data-sp-footnote]')?.value.trim() || '',
          wechatQrUrl: bodyEl.querySelector('[data-sp-wechat-url]')?.value.trim() || '',
          wechatHint: bodyEl.querySelector('[data-sp-wechat-hint]')?.value.trim() || '',
          alipayQrUrl: bodyEl.querySelector('[data-sp-alipay-url]')?.value.trim() || '',
          alipayHint: bodyEl.querySelector('[data-sp-alipay-hint]')?.value.trim() || '',
        };
        await api.put('/api/admin/ops/sponsor', payload);
        toast('赞助配置已保存并实时同步至全服玩家！', 'success', 2800);
      } catch (err) {
        toast(`保存失败：${err.message}`, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    // Feature Flags instant save
    const currentFlags = { ...flags };
    const updateFlagsSummary = () => {
      const offCnt = gameFlags.filter((f) => currentFlags[f.key] === false).length;
      const el = bodyEl.querySelector('[data-flags-summary]');
      if (el) {
        el.className = `pill ${offCnt > 0 ? 'pill-danger' : 'pill-success'}`;
        el.textContent = offCnt > 0 ? `已熔断 ${offCnt} 项` : '常规玩法全部开启';
      }
    };

    async function persistFlags(patch) {
      try {
        await api.put('/api/admin/ops/feature-flags', { flags: patch });
        updateFlagsSummary();
        toast('玩法开关已实时同步至全服', 'success', 2200);
      } catch (err) {
        toast(`开关保存失败：${err.message}`, 'error');
        renderControlTab();
      }
    }

    bodyEl.querySelectorAll('[data-flag-input]').forEach((input) => {
      input.addEventListener('change', () => {
        const k = input.dataset.flagInput;
        currentFlags[k] = input.checked;
        const card = bodyEl.querySelector(`[data-flag-card="${k}"]`);
        card?.classList.toggle('off', !input.checked);
        persistFlags({ [k]: input.checked });
      });
    });

    bodyEl.querySelector('[data-flags-reset-all]').addEventListener('click', async () => {
      const ok = await confirmDialog({ title: '恢复常规玩法', message: '确定开启所有常规玩法吗？商户展示开关将保持不变。' });
      if (!ok) return;
      for (const f of gameFlags) {
        currentFlags[f.key] = true;
        const inp = bodyEl.querySelector(`[data-flag-input="${f.key}"]`);
        if (inp) inp.checked = true;
        bodyEl.querySelector(`[data-flag-card="${f.key}"]`)?.classList.remove('off');
      }
      persistFlags(Object.fromEntries(gameFlags.map(({ key }) => [key, true])));
    });
  }

  // ==================== TAB 2: ANNOUNCEMENTS & LIVE MARQUEE ====================
  async function renderAnnouncementsTab() {
    clearCountdownTicker();
    bodyEl.innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('broadcast')} 实时全服跑马灯一键广播</h3>
              <p class="card-subtitle">通过 WebSocket 即时推送至所有在线玩家顶部 HUD 横幅，下方为游戏内实景预览</p>
            </div>
            <span class="lz-kbd">LIVE HUD PREVIEW</span>
          </div>
          <div class="card-body stack-sm">
            <div class="hud-marquee-preview" data-mq-preview>
              <span class="hud-marquee-badge" data-mq-prev-badge>系统广播</span>
              <span class="hud-marquee-text" data-mq-prev-text>【柳州城全城播报】在此输入广播内容，实时预览玩家端顶栏效果...</span>
            </div>

            <form class="form-grid-3" data-marquee-form>
              <div class="field">
                <label class="field-label">角标徽章 (badge)</label>
                <input type="text" class="input" name="badge" value="系统广播" maxlength="20" />
              </div>
              <div class="field">
                <label class="field-label">广播标题 (可选)</label>
                <input type="text" class="input" name="title" placeholder="例如：柳江鱼王潮开启" maxlength="60" />
              </div>
              <div class="field">
                <label class="field-label">持续显示秒数</label>
                <input type="number" class="input" name="durationSec" value="18" min="5" max="180" />
              </div>
              <div class="field col-span-3">
                <label class="field-label">跑马灯正文内容</label>
                <input type="text" class="input" name="content" required placeholder="输入要向全服广播的内容..." maxlength="300" />
              </div>
              <div class="col-span-3 row-between">
                <label class="switch">
                  <input type="checkbox" name="saveRecord" checked />
                  <span class="switch-track"></span>
                  <span style="font-size:12.5px;">同时归档到公告记录表</span>
                </label>
                <button type="submit" class="btn btn-primary">${icon('send', 'icon-sm')} 立即全服广播</button>
              </div>
            </form>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('ops')} 登录弹窗公告与历史广播列表</h3>
              <p class="card-subtitle">支持置顶、优先级排序、生效起止时间及展示频率控制</p>
            </div>
            <div class="row" style="gap:8px;">
              <select class="select select-sm" style="width:132px;" data-ann-type>
                <option value="">全部类型</option>
                <option value="popup">登录弹窗</option>
                <option value="marquee">跑马灯记录</option>
              </select>
              <button type="button" class="btn btn-sm btn-primary" data-ann-new>${icon('plus', 'icon-sm')} 新建登录公告</button>
            </div>
          </div>
          <div data-ann-table><div class="loading-line">加载公告列表...</div></div>
        </div>
      </div>
    `;

    const marqueeForm = bodyEl.querySelector('[data-marquee-form]');
    const prevBadge = bodyEl.querySelector('[data-mq-prev-badge]');
    const prevText = bodyEl.querySelector('[data-mq-prev-text]');
    const syncMarqueePreview = () => {
      const b = marqueeForm.querySelector('[name="badge"]').value.trim() || '系统广播';
      const t = marqueeForm.querySelector('[name="title"]').value.trim();
      const c = marqueeForm.querySelector('[name="content"]').value.trim();
      prevBadge.textContent = b;
      prevText.textContent = t && c ? `【${t}】${c}` : (c || t || '【柳州城全城播报】在此输入广播内容，实时预览玩家端顶栏效果...');
    };
    marqueeForm.addEventListener('input', syncMarqueePreview);
    syncMarqueePreview();

    marqueeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(marqueeForm);
      try {
        const res = await api.post('/api/admin/announcements/broadcast-marquee', {
          badge: String(fd.get('badge') || '').trim(),
          title: String(fd.get('title') || '').trim(),
          content: String(fd.get('content') || '').trim(),
          durationSec: Number(fd.get('durationSec')) || 18,
          saveRecord: fd.get('saveRecord') === 'on',
        });
        toast(`跑马灯已广播（触达 ${fmtNum(res.delivered ?? res.deliveredCount ?? 0)} 名在线玩家）`, 'success');
        marqueeForm.querySelector('[name="content"]').value = '';
        syncMarqueePreview();
        loadAnnouncements();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    const typeSel = bodyEl.querySelector('[data-ann-type]');
    typeSel.value = annState.type;
    typeSel.addEventListener('change', () => {
      annState.type = typeSel.value;
      annState.offset = 0;
      loadAnnouncements();
    });

    bodyEl.querySelector('[data-ann-new]').addEventListener('click', () => openAnnouncementModal(null));
    await loadAnnouncements();
  }

  async function loadAnnouncements() {
    const wrap = bodyEl.querySelector('[data-ann-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/announcements', {
        type: annState.type,
        limit: annState.limit,
        offset: annState.offset,
      });
      if (disposed || activeTab !== 'announcements') return;
      annState.items = res.items || [];
      annState.total = Number(res.total) || 0;

      if (!annState.items.length) {
        wrap.innerHTML = `<div class="empty-state">暂无公告记录</div>`;
        return;
      }

      const modeLabels = { once: '每账号仅弹一次', always: '每次登录均弹出', per_version: '每版本弹一次' };
      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>类型 / 标题</th>
                <th>展示策略</th>
                <th>生效排期</th>
                <th>状态</th>
                <th>优先级</th>
                <th style="text-align:right;">操作</th>
              </tr>
            </thead>
            <tbody>
              ${annState.items.map((a) => `
                <tr>
                  <td style="max-width:360px;">
                    <div class="row" style="gap:6px;">
                      <span class="pill ${a.type === 'marquee' ? 'pill-warning' : 'pill-lime'}">${a.type === 'marquee' ? '跑马灯' : '登录弹窗'}</span>
                      ${a.pinned ? '<span class="pill pill-danger">置顶</span>' : ''}
                      ${a.badge ? `<span class="lz-kbd light">${esc(a.badge)}</span>` : ''}
                      <strong>${esc(a.title || '(无标题)')}</strong>
                    </div>
                    <div style="font-size:12px;color:var(--adm-text-muted);margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(a.content)}</div>
                  </td>
                  <td>${esc(modeLabels[a.showMode] || a.showMode)}</td>
                  <td style="font-size:12px;" class="tabular">
                    <div>起：${a.startsAt ? fmtTime(a.startsAt, { short: true }) : '立即'}</div>
                    <div>止：${a.endsAt ? fmtTime(a.endsAt, { short: true }) : '长期'}</div>
                  </td>
                  <td>${a.active ? '<span class="pill pill-success">启用</span>' : '<span class="pill pill-neutral">停用</span>'}</td>
                  <td><span class="lz-kbd light">P${a.priority}</span></td>
                  <td style="text-align:right;white-space:nowrap;">
                    <button type="button" class="btn btn-xs btn-ghost" data-ann-edit="${esc(a.id)}">编辑</button>
                    <button type="button" class="btn btn-xs btn-danger-soft" data-ann-del="${esc(a.id)}">删除</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        ${renderPagination(annState)}
      `;

      wrap.querySelectorAll('[data-ann-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = annState.items.find((x) => x.id === btn.dataset.annEdit);
          if (found) openAnnouncementModal(found);
        });
      });

      wrap.querySelectorAll('[data-ann-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: '删除公告', message: '确定要删除这条公告吗？', danger: true, confirmLabel: '删除' });
          if (!ok) return;
          try {
            await api.del(`/api/admin/announcements/${encodeURIComponent(btn.dataset.annDel)}`);
            toast('公告已删除', 'success');
            loadAnnouncements();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      });

      wrap.querySelector('[data-page-prev]')?.addEventListener('click', () => {
        annState.offset = Math.max(0, annState.offset - annState.limit);
        loadAnnouncements();
      });
      wrap.querySelector('[data-page-next]')?.addEventListener('click', () => {
        annState.offset += annState.limit;
        loadAnnouncements();
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  function openAnnouncementModal(existing) {
    const a = existing || { type: 'popup', title: '', content: '', badge: '活动公告', pinned: false, priority: 10, showMode: 'once', active: true, startsAt: 0, endsAt: 0 };
    openModal({
      title: existing ? '编辑公告' : '新建登录弹窗公告',
      wide: true,
      bodyHtml: `
        <div class="card" style="margin-bottom:14px;background:var(--lz-bg);">
          <div class="card-body" style="padding:12px 14px;">
            <div class="row" style="gap:8px;margin-bottom:5px;">
              <span class="pill pill-lime" data-ap-badge>${esc(a.badge || '官方公告')}</span>
              <strong style="font-size:14.5px;" data-ap-title>${esc(a.title || '公告标题实时预览')}</strong>
            </div>
            <div style="font-size:12px;color:var(--adm-text-secondary);white-space:pre-wrap;" data-ap-content>${esc(a.content || '公告正文将在玩家进入柳州时以 Neo-Pop 卡片弹出展示...')}</div>
          </div>
        </div>
        <form class="form-grid" data-ann-form>
          <div class="field">
            <label class="field-label">公告类型</label>
            <select class="select" name="type">
              <option value="popup" ${a.type === 'popup' ? 'selected' : ''}>登录弹窗 (popup)</option>
              <option value="marquee" ${a.type === 'marquee' ? 'selected' : ''}>跑马灯 (marquee)</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label">展示模式 (show_mode)</label>
            <select class="select" name="showMode">
              <option value="once" ${a.showMode === 'once' ? 'selected' : ''}>每账号仅弹一次 (once)</option>
              <option value="always" ${a.showMode === 'always' ? 'selected' : ''}>每次登录都弹 (always)</option>
              <option value="per_version" ${a.showMode === 'per_version' ? 'selected' : ''}>每版本弹一次 (per_version)</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label">公告标题</label>
            <input type="text" class="input" name="title" required value="${esc(a.title)}" />
          </div>
          <div class="field">
            <label class="field-label">标签徽章</label>
            <input type="text" class="input" name="badge" value="${esc(a.badge)}" placeholder="如 更新 / 活动 / 重要" />
          </div>
          <div class="field col-span-2">
            <label class="field-label">公告正文（支持多行）</label>
            <textarea class="textarea" style="min-height:105px;" name="content" required>${esc(a.content)}</textarea>
          </div>
          <div class="field">
            <label class="field-label">生效开始时间（留空立即）</label>
            <input type="datetime-local" class="input" name="startsAt" value="${toDatetimeLocalValue(a.startsAt)}" />
          </div>
          <div class="field">
            <label class="field-label">生效结束时间（留空长期）</label>
            <input type="datetime-local" class="input" name="endsAt" value="${toDatetimeLocalValue(a.endsAt)}" />
          </div>
          <div class="field">
            <label class="field-label">排序优先级（越大越靠前）</label>
            <input type="number" class="input" name="priority" value="${Number(a.priority) || 0}" />
          </div>
          <div class="field" style="justify-content:flex-end;">
            <div class="row" style="gap:16px;padding-top:18px;">
              <label class="switch"><input type="checkbox" name="pinned" ${a.pinned ? 'checked' : ''} /><span class="switch-track"></span><span>置顶</span></label>
              <label class="switch success"><input type="checkbox" name="active" ${a.active ? 'checked' : ''} /><span class="switch-track"></span><span>启用</span></label>
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-ghost" data-modal-close>取消</button>
        <button type="button" class="btn btn-primary" data-ann-submit>保存公告</button>
      `,
      onMount: ({ el, close }) => {
        const form = el.querySelector('[data-ann-form]');
        const syncPrev = () => {
          el.querySelector('[data-ap-badge]').textContent = form.querySelector('[name="badge"]').value.trim() || '官方公告';
          el.querySelector('[data-ap-title]').textContent = form.querySelector('[name="title"]').value.trim() || '公告标题实时预览';
          el.querySelector('[data-ap-content]').textContent = form.querySelector('[name="content"]').value.trim() || '公告正文将在玩家进入柳州时以 Neo-Pop 卡片弹出展示...';
        };
        form.addEventListener('input', syncPrev);

        el.querySelector('[data-ann-submit]').addEventListener('click', async () => {
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const payload = {
            type: fd.get('type'),
            showMode: fd.get('showMode'),
            title: String(fd.get('title') || '').trim(),
            badge: String(fd.get('badge') || '').trim(),
            content: String(fd.get('content') || '').trim(),
            startsAt: fromDatetimeLocalValue(fd.get('startsAt')),
            endsAt: fromDatetimeLocalValue(fd.get('endsAt')),
            priority: Number(fd.get('priority')) || 0,
            pinned: fd.get('pinned') === 'on',
            active: fd.get('active') === 'on',
          };
          try {
            if (existing) {
              await api.put(`/api/admin/announcements/${encodeURIComponent(existing.id)}`, payload);
              toast('公告已更新', 'success');
            } else {
              await api.post('/api/admin/announcements', payload);
              toast('公告已发布', 'success');
            }
            close();
            loadAnnouncements();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      },
    });
  }

  // ==================== TAB 3: SYSTEM MAIL & COMPENSATION ====================
  async function renderMailsTab() {
    clearCountdownTicker();
    bodyEl.innerHTML = `
      <div class="stack">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('mail')} 发送系统邮件与补偿礼包</h3>
              <p class="card-subtitle">支持全服或指定 UID 精准发放柳币、经验、载具、背包道具与 O2O 优惠券；全服发放需二次确认</p>
            </div>
          </div>
          <div class="card-body">
            <form class="form-grid" data-mail-form>
              <div class="field">
                <label class="field-label">发放范围</label>
                <select class="select" name="scope" data-mail-scope>
                  <option value="targeted">指定玩家 UID 列表</option>
                  <option value="all">全服所有注册玩家（高危）</option>
                </select>
              </div>
              <div class="field">
                <label class="field-label">发件人署名</label>
                <input type="text" class="input" name="senderName" value="网上柳州运营团队" />
              </div>
              <div class="field col-span-2" data-mail-targets-box>
                <label class="field-label">目标玩家 UID 列表（逗号或换行分隔）</label>
                <textarea class="textarea mono" style="min-height:54px;" name="targetUserIds" placeholder="例如：u_abc123, u_def456"></textarea>
              </div>
              <div class="field">
                <label class="field-label">邮件标题</label>
                <input type="text" class="input" name="title" required placeholder="例如：停服维护更新补偿" />
              </div>
              <div class="field">
                <label class="field-label">过期时间（留空永不过期）</label>
                <input type="datetime-local" class="input" name="expiresAt" />
              </div>
              <div class="field col-span-2">
                <label class="field-label">邮件正文</label>
                <textarea class="textarea" name="body" required placeholder="向玩家说明补偿或活动详情..."></textarea>
              </div>

              <div class="field">
                <label class="field-label">附件 · 柳币 (coins)</label>
                <input type="number" class="input" name="coins" min="0" value="0" />
              </div>
              <div class="field">
                <label class="field-label">附件 · 市民经验 (xp)</label>
                <input type="number" class="input" name="xp" min="0" value="0" />
              </div>
              <div class="field col-span-2">
                <label class="field-label">附件 · 解锁载具（可多选）</label>
                <div class="chip-grid" style="max-height:118px;overflow-y:auto;padding:4px 0;">
                  ${VEHICLE_CATALOG.map((v) => `
                    <label class="veh-check">
                      <input type="checkbox" name="vehicles" value="${v.id}" />
                      <span>${esc(v.name)}</span>
                    </label>
                  `).join('')}
                </div>
              </div>
              <div class="field">
                <label class="field-label">附件 · 道具 JSON（{"itemId": 数量}）</label>
                <textarea class="textarea mono" style="min-height:58px;" name="itemsJson" placeholder='{"luosifen_pack": 2}'></textarea>
              </div>
              <div class="field">
                <label class="field-label">附件 · 优惠券 ID 列表（逗号分隔）</label>
                <textarea class="textarea mono" style="min-height:58px;" name="couponsList" placeholder="coupon_binjiang_tongshui_01"></textarea>
              </div>
              <div class="col-span-2 row-between" style="padding-top:10px;border-top:2px solid var(--adm-border);">
                <div class="row" style="gap:6px;" data-mail-reward-preview>
                  <span class="field-help">纯文本通知（填写上方附件即可生成奖励芯片）</span>
                </div>
                <button type="submit" class="btn btn-primary">${icon('send', 'icon-sm')} 发送系统邮件</button>
              </div>
            </form>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('mail', 'icon-sm')} 历史系统邮件记录</h3>
            <button type="button" class="btn btn-sm btn-ghost" data-mail-refresh>${icon('refresh', 'icon-sm')} 刷新</button>
          </div>
          <div data-mail-table><div class="loading-line">加载邮件记录...</div></div>
        </div>
      </div>
    `;

    const form = bodyEl.querySelector('[data-mail-form]');
    const scopeSel = bodyEl.querySelector('[data-mail-scope]');
    const targetsBox = bodyEl.querySelector('[data-mail-targets-box]');
    const previewEl = bodyEl.querySelector('[data-mail-reward-preview]');

    const updateRewardPreview = () => {
      const fd = new FormData(form);
      const chips = [];
      const coins = Math.max(0, Math.floor(Number(fd.get('coins')) || 0));
      const xp = Math.max(0, Math.floor(Number(fd.get('xp')) || 0));
      const vehs = fd.getAll('vehicles');
      const cps = parseListInput(fd.get('couponsList'));
      if (coins > 0) chips.push(coinPill(coins));
      if (xp > 0) chips.push(`<span class="pill pill-success">+${fmtNum(xp)} XP</span>`);
      if (vehs.length) chips.push(`<span class="pill pill-ink">${icon('car', 'icon-sm')} ${vehs.length} 款载具</span>`);
      if (cps.length) chips.push(`<span class="pill pill-warning">${icon('ticket', 'icon-sm')} ${cps.length} 张券</span>`);
      previewEl.innerHTML = chips.length ? chips.join('') : `<span class="field-help">纯文本通知（填写上方附件即可生成奖励芯片）</span>`;
    };
    form.addEventListener('input', updateRewardPreview);
    form.addEventListener('change', updateRewardPreview);

    scopeSel.addEventListener('change', () => {
      targetsBox.style.display = scopeSel.value === 'all' ? 'none' : '';
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const scope = fd.get('scope');
      const targetUserIds = scope === 'targeted' ? parseListInput(fd.get('targetUserIds')) : [];
      if (scope === 'targeted' && targetUserIds.length === 0) {
        toast('指定发放模式下至少需要填写一个玩家 UID', 'warning');
        return;
      }

      let items = {};
      const rawItems = String(fd.get('itemsJson') || '').trim();
      if (rawItems) {
        try {
          items = JSON.parse(rawItems);
        } catch {
          toast('道具 JSON 格式不正确，请检查语法', 'error');
          return;
        }
      }
      const vehicles = fd.getAll('vehicles').map(String);
      const coupons = parseListInput(fd.get('couponsList'));

      const payload = {
        scope,
        targetUserIds,
        senderName: String(fd.get('senderName') || '').trim() || '网上柳州运营团队',
        title: String(fd.get('title') || '').trim(),
        body: String(fd.get('body') || '').trim(),
        expiresAt: fromDatetimeLocalValue(fd.get('expiresAt')),
        attachments: {
          coins: Math.max(0, Math.floor(Number(fd.get('coins')) || 0)),
          xp: Math.max(0, Math.floor(Number(fd.get('xp')) || 0)),
          vehicles,
          items,
          coupons,
        },
      };

      const doSend = async (creds = {}) => {
        await api.post('/api/admin/mails', { ...payload, ...creds });
        toast('系统邮件已发送并推送红点通知', 'success');
        form.reset();
        targetsBox.style.display = '';
        updateRewardPreview();
        loadMails();
      };

      try {
        if (scope === 'all') {
          await withHighRiskConfirm({
            title: '确认向全服发送系统邮件',
            description: `即将向全服所有注册玩家发送邮件「${payload.title}」。`,
            dangerText: `附件：柳币 ¥${payload.attachments.coins} / 经验 ${payload.attachments.xp} / 载具 ${vehicles.length} 款`,
            confirmLabel: '确认全服发放',
          }, doSend);
        } else {
          await doSend();
        }
      } catch (err) {
        if (err.code !== 'cancelled') toast(err.message, 'error');
      }
    });

    bodyEl.querySelector('[data-mail-refresh]').addEventListener('click', loadMails);
    await loadMails();
  }

  async function loadMails() {
    const wrap = bodyEl.querySelector('[data-mail-table]');
    if (!wrap) return;
    try {
      const res = await api.get('/api/admin/mails', { limit: mailState.limit, offset: mailState.offset });
      if (disposed || activeTab !== 'mails') return;
      mailState.items = res.items || [];
      mailState.total = Number(res.total) || 0;

      if (!mailState.items.length) {
        wrap.innerHTML = `<div class="empty-state">暂无系统邮件发送记录</div>`;
        return;
      }

      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>范围 / 标题</th>
                <th>附件奖励芯片</th>
                <th>已读 / 已领</th>
                <th>发送时间 / 操作人</th>
                <th style="text-align:right;">操作</th>
              </tr>
            </thead>
            <tbody>
              ${mailState.items.map((m) => {
                const att = m.attachments || {};
                const chips = [];
                if (att.coins > 0) chips.push(coinPill(att.coins));
                if (att.xp > 0) chips.push(`<span class="pill pill-success">+${fmtNum(att.xp)} XP</span>`);
                if (att.vehicles?.length) chips.push(`<span class="pill pill-ink">${icon('car', 'icon-sm')} ${esc(att.vehicles.join(','))}</span>`);
                if (att.items && Object.keys(att.items).length) chips.push(`<span class="pill pill-lime">道具 ×${Object.keys(att.items).length}</span>`);
                if (att.coupons?.length) chips.push(`<span class="pill pill-warning">${icon('ticket', 'icon-sm')} 券 ×${att.coupons.length}</span>`);
                return `
                  <tr>
                    <td style="max-width:300px;">
                      <div class="row" style="gap:6px;">
                        <span class="pill ${m.scope === 'all' ? 'pill-danger' : 'pill-info'}">${m.scope === 'all' ? '全服' : `定向 (${m.targetUserIds?.length || 0}人)`}</span>
                        <strong>${esc(m.title)}</strong>
                      </div>
                      <div style="font-size:12px;color:var(--adm-text-muted);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(m.body)}</div>
                    </td>
                    <td><div class="row" style="gap:5px;">${chips.length ? chips.join('') : '<span class="field-help">纯文本通知</span>'}</div></td>
                    <td class="tabular">${fmtNum(m.readCount)} / <strong>${fmtNum(m.claimedCount)}</strong></td>
                    <td style="font-size:12px;" class="tabular">
                      <div>${fmtTime(m.createdAt, { short: true })}</div>
                      <div style="color:var(--adm-text-muted);">${esc(m.createdBy || m.senderName)}</div>
                    </td>
                    <td style="text-align:right;">
                      <button type="button" class="btn btn-xs btn-danger-soft" data-mail-del="${esc(m.id)}">撤回删除</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        ${renderPagination(mailState)}
      `;

      wrap.querySelectorAll('[data-mail-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: '删除系统邮件', message: '删除后未领取的玩家将不再看到此邮件，确定继续？', danger: true, confirmLabel: '删除' });
          if (!ok) return;
          try {
            await api.del(`/api/admin/mails/${encodeURIComponent(btn.dataset.mailDel)}`);
            toast('邮件已删除', 'success');
            loadMails();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      });
      wrap.querySelector('[data-page-prev]')?.addEventListener('click', () => {
        mailState.offset = Math.max(0, mailState.offset - mailState.limit);
        loadMails();
      });
      wrap.querySelector('[data-page-next]')?.addEventListener('click', () => {
        mailState.offset += mailState.limit;
        loadMails();
      });
    } catch (err) {
      wrap.innerHTML = `<div class="empty-state">加载失败：${esc(err.message)}</div>`;
    }
  }

  function renderActiveTab() {
    if (activeTab === 'control') renderControlTab();
    else if (activeTab === 'announcements') renderAnnouncementsTab();
    else if (activeTab === 'mails') renderMailsTab();
  }

  renderActiveTab();

  return {
    refresh: renderActiveTab,
    destroy: () => {
      disposed = true;
      clearCountdownTicker();
    },
  };
}
