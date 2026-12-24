/**
 * Module 7: 3D 城市广告位与 O2O 商业运营
 * (16:9 Neo-Pop 3D Billboard Preview Frames, Perforated O2O Coupon Tickets,
 * Redemption Desk with LZCP Stamp, Spatial Funnel & Comic Trend Chart)
 */
import { renderO2OReport } from './O2OReport.js';
import { couponDateInput, couponValidity, formatCouponTime, parseCouponDate } from '../../game/CouponTerms.js';
import { api, uploadMediaFile } from '../api.js';
import {
  citizenKbd,
  confirmDialog,
  esc,
  fmtBytes,
  fmtNum,
  fmtTime,
  fromDatetimeLocalValue,
  icon,
  openDrawer,
  openModal,
  toast,
  toDatetimeLocalValue,
} from '../ui.js';

const SLOT_TYPE_LABELS = {
  atlas_rect: '万象城巨幕图集',
  shared_material: '全城公交灯箱',
  monorail_station: '云轨站台屏',
  venue_led: '场馆主屏',
  overlay_plane: '商圈裸眼 LED',
};

function isLightHex(hex) {
  const m = String(hex || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return false;
  let raw = m[1];
  if (raw.length === 3) raw = raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2];
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  // Perceived relative luminance (ITU-R BT.601) — light accents (#ccf73a, #f59e0b, #7cd4f0) always take #14181f ink
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma >= 0.55;
}

function renderMiniBillboardThumb(ad) {
  if (!ad) {
    return `<div style="width:64px;height:36px;border-radius:6px;border:1.5px solid #14181f;background:var(--lz-surface-soft);color:var(--adm-text-muted);font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;flex-shrink:0;">DEFAULT</div>`;
  }
  if (ad.mediaType === 'image' && ad.mediaUrl) {
    return `<img src="${esc(ad.mediaUrl)}" style="width:64px;height:36px;object-fit:cover;border-radius:6px;border:1.5px solid #14181f;flex-shrink:0;background:#14181f;" alt="" />`;
  }
  const bg = ad.accentColor || '#ff4d5a';
  const light = isLightHex(bg);
  const fg = light ? '#14181f' : '#ffffff';
  const shadow = light ? 'none' : '1px 1px 0 #14181f';
  return `<div style="width:64px;height:36px;border-radius:6px;border:1.5px solid #14181f;background:${esc(bg)};color:${fg};font-family:var(--font-mono);font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;flex-shrink:0;text-shadow:${shadow};">${esc((ad.mediaType || 'AD').toUpperCase())}</div>`;
}

export function mountO2OView(container, ctx) {
  let disposed = false;
  let activeTab = ctx.params?.tab || 'ads';
  let slots = [];
  let campaigns = [];
  let merchants = [];
  let selectedSlotId = '';
  let selectedMerchantId = '';
  let analyticsDays = 7;
  let analyticsRequest = 0;
  const redemptionHistory = [];
  const pendingRedemptions = new Set();

  const tabs = [
    { id: 'ads', label: '3D 城市广告屏位与排期 (16)', icon: 'broadcast' },
    { id: 'player_screens', label: '市民包屏审核与急停', icon: 'shield' },
    { id: 'merchants', label: '合作商户与优惠券', icon: 'store' },
    { id: 'redeem', label: '优惠券核销台', icon: 'ticket' },
    { id: 'analytics', label: '游戏内到访与核销对账', icon: 'activity' },
  ];

  if (!tabs.some((t) => t.id === activeTab)) activeTab = 'ads';

  container.innerHTML = `
    <div>
      <div class="tabs" data-o2o-tabs>
        ${tabs.map((t) => `<button type="button" class="tab-btn ${t.id === activeTab ? 'active' : ''}" data-tab="${t.id}">${icon(t.icon, 'icon-sm')}<span>${esc(t.label)}</span></button>`).join('')}
      </div>
      <div data-o2o-body></div>
    </div>
  `;

  const tabBar = container.querySelector('[data-o2o-tabs]');
  const bodyEl = container.querySelector('[data-o2o-body]');

  tabBar.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      tabBar.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
      renderActiveTab();
    });
  });

  // ==================== TAB 1: 16 3D AD SLOTS & CAMPAIGNS ====================
  async function renderAdsTab() {
    bodyEl.innerHTML = `<div class="loading-line">正在加载 3D 城市广告屏位与投放排期...</div>`;
    try {
      const [slotsRes, campRes, merchRes] = await Promise.all([
        api.get('/api/admin/ads/slots'),
        api.get('/api/admin/ads/campaigns', { limit: 200 }),
        api.get('/api/admin/o2o/merchants', { limit: 200 }),
      ]);
      if (disposed || activeTab !== 'ads') return;
      slots = slotsRes.items || slotsRes.slots || [];
      campaigns = campRes.items || [];
      merchants = merchRes.items || [];
    } catch (err) {
      if (!disposed && activeTab === 'ads') bodyEl.innerHTML = `<div class="empty-state">加载广告数据失败：${esc(err.message)}</div>`;
      return;
    }

    const now = Date.now();
    const activeWinnerBySlot = new Map();
    for (const c of campaigns) {
      if (!c.active) continue;
      if (c.startsAt > 0 && c.startsAt > now) continue;
      if (c.endsAt > 0 && c.endsAt < now) continue;
      if (!activeWinnerBySlot.has(c.slotId)) activeWinnerBySlot.set(c.slotId, c);
    }

    const filteredCamps = selectedSlotId ? campaigns.filter((c) => c.slotId === selectedSlotId) : campaigns;
    const selectedSlotObj = slots.find((s) => s.id === selectedSlotId);

    bodyEl.innerHTML = `
      <div class="split-panel">
        <!-- Left: 16 3D Slots -->
        <div class="card">
          <div class="card-header" style="padding:12px 14px;">
            <div>
              <h3 class="card-title">${icon('broadcast', 'icon-sm')} 全部 3D 广告屏位 (${slots.length})</h3>
              <p class="card-subtitle">点击屏位筛选排期，支持单独启停每块巨幕</p>
            </div>
            ${selectedSlotId ? `<button type="button" class="btn btn-xs btn-ghost" data-slot-clear>看全部</button>` : ''}
          </div>
          <div class="card-body" style="padding:10px;">
            <div class="slot-list">
              ${slots.map((s) => {
                const liveAd = activeWinnerBySlot.get(s.id);
                const isSel = s.id === selectedSlotId;
                return `
                  <div class="slot-card ${isSel ? 'active' : ''}" data-pick-slot="${esc(s.id)}">
                    <div class="row-between" style="margin-bottom:5px;">
                      <strong style="font-size:13px;">${esc(s.name)}</strong>
                      <label class="switch success" data-stop-prop>
                        <input type="checkbox" data-slot-enable="${esc(s.id)}" ${s.enabled ? 'checked' : ''} />
                        <span class="switch-track"></span>
                      </label>
                    </div>
                    <div class="row" style="gap:5px;font-size:11.5px;margin-bottom:7px;">
                      <span class="pill pill-info">${esc(s.district)}</span>
                      <span class="pill pill-neutral">${SLOT_TYPE_LABELS[s.slotType] || esc(s.slotType)}</span>
                      <span class="lz-kbd light">${s.widthM}×${s.heightM}m</span>
                    </div>
                    <div class="row" style="gap:9px;padding:7px;border-radius:8px;background:var(--lz-surface-soft);border:1.5px solid var(--lz-border-soft);flex-wrap:nowrap;">
                      ${renderMiniBillboardThumb(liveAd)}
                      <div style="min-width:0;flex:1;">
                        ${liveAd
                          ? `<div style="font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">播放中：${esc(liveAd.title || liveAd.headline)}</div>
                             <div style="font-size:11px;color:var(--adm-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(liveAd.headline || liveAd.subtitle || liveAd.mediaType)}</div>`
                          : `<div style="font-size:11.5px;color:var(--adm-text-muted);font-weight:700;">当前展示默认柳州城市画报</div>`}
                      </div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>

        <!-- Right: Campaigns -->
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${selectedSlotObj ? `${esc(selectedSlotObj.name)} · 投放排期` : '全城 3D 巨幕投放排期列表'}</h3>
              <p class="card-subtitle">支持图片 / MP4 / WebM 视频 / Neo-Pop 文案海报，保存即刻热推至在线玩家 3D 大屏</p>
            </div>
            <button type="button" class="btn btn-sm btn-primary" data-camp-new>${icon('plus', 'icon-sm')} 新建投放排期</button>
          </div>
          <div>
            ${filteredCamps.length === 0 ? `<div class="empty-state">该屏位暂无投放排期，点击右上角上传海报或视频即可上屏</div>` : `
              <div class="table-wrap">
                <table class="table">
                  <thead><tr><th>16:9 素材预览 / 标题</th><th>投放屏位</th><th>优先级 / 状态</th><th>排期时段</th><th style="text-align:right;">操作</th></tr></thead>
                  <tbody>
                    ${filteredCamps.map((c) => {
                      const sl = slots.find((s) => s.id === c.slotId);
                      return `
                        <tr>
                          <td style="max-width:300px;">
                            <div class="row" style="gap:10px;flex-wrap:nowrap;">
                              ${renderMiniBillboardThumb(c)}
                              <div style="min-width:0;">
                                <div style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.title || c.headline || '(未命名)')}</div>
                                <div style="font-size:11.5px;color:var(--adm-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(c.headline || c.subtitle || c.mediaUrl)}</div>
                              </div>
                            </div>
                          </td>
                          <td style="font-size:12px;font-weight:700;">${esc(sl?.name || c.slotId)}</td>
                          <td>
                            <div class="row" style="gap:5px;">
                              <span class="pill ${c.active ? 'pill-success' : 'pill-neutral'}">${c.active ? '上线' : '暂停'}</span>
                              <span class="lz-kbd light">P${c.priority}</span>
                            </div>
                          </td>
                          <td style="font-size:11.5px;" class="tabular">
                            <div>起：${c.startsAt ? fmtTime(c.startsAt, { short: true }) : '立即'}</div>
                            <div>止：${c.endsAt ? fmtTime(c.endsAt, { short: true }) : '长期'}</div>
                          </td>
                          <td style="text-align:right;white-space:nowrap;">
                            <button type="button" class="btn btn-xs btn-ghost" data-camp-edit="${esc(c.id)}">编辑</button>
                            <button type="button" class="btn btn-xs btn-danger-soft" data-camp-del="${esc(c.id)}">删除</button>
                          </td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            `}
          </div>
        </div>
      </div>
    `;

    bodyEl.querySelectorAll('[data-stop-prop]').forEach((el) => el.addEventListener('click', (e) => e.stopPropagation()));
    bodyEl.querySelectorAll('[data-pick-slot]').forEach((card) => {
      card.addEventListener('click', () => {
        selectedSlotId = card.dataset.pickSlot === selectedSlotId ? '' : card.dataset.pickSlot;
        renderAdsTab();
      });
    });
    bodyEl.querySelector('[data-slot-clear]')?.addEventListener('click', () => {
      selectedSlotId = '';
      renderAdsTab();
    });
    bodyEl.querySelectorAll('[data-slot-enable]').forEach((inp) => {
      inp.addEventListener('change', async () => {
        try {
          await api.patch(`/api/admin/ads/slots/${encodeURIComponent(inp.dataset.slotEnable)}`, { enabled: inp.checked });
          toast(inp.checked ? '屏位已开启投放' : '屏位已关闭（恢复默认画面）', 'success');
        } catch (err) {
          inp.checked = !inp.checked;
          toast(err.message, 'error');
        }
      });
    });

    bodyEl.querySelector('[data-camp-new]').addEventListener('click', () => openCampaignDrawer(null));
    bodyEl.querySelectorAll('[data-camp-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = campaigns.find((x) => x.id === btn.dataset.campEdit);
        if (found) openCampaignDrawer(found);
      });
    });
    bodyEl.querySelectorAll('[data-camp-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: '删除广告排期', message: '删除后 3D 城市大屏将立即刷新画面，确定继续？', danger: true, confirmLabel: '删除' });
        if (!ok) return;
        try {
          await api.del(`/api/admin/ads/campaigns/${encodeURIComponent(btn.dataset.campDel)}`);
          toast('排期已删除并热更新 3D 屏位', 'success');
          renderAdsTab();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  function openCampaignDrawer(existing) {
    const c = existing || {
      slotId: selectedSlotId || slots[0]?.id || 'mixc_west_led',
      title: '',
      mediaType: 'image',
      mediaUrl: '',
      posterUrl: '',
      headline: '',
      subtitle: '',
      accentColor: '#FF4D5A',
      merchantId: '',
      priority: 10,
      active: true,
      startsAt: 0,
      endsAt: 0,
    };

    openDrawer({
      title: existing ? '编辑 3D 巨幕广告排期' : '新建 3D 巨幕广告排期',
      subtitle: '16:9 漫画展台实时预览 · 支持本地上传图片/视频 (<=25MB)',
      bodyHtml: `
        <div class="stack-sm">
          <!-- 16:9 Neo-Pop 3D Billboard Live Preview Frame -->
          <div class="billboard-frame" data-cm-preview></div>

          <form class="stack-sm" data-camp-form>
            <div class="form-grid">
              <div class="field">
                <label class="field-label">目标 3D 屏位</label>
                <select class="select" name="slotId">
                  ${slots.map((s) => `<option value="${esc(s.id)}" ${c.slotId === s.id ? 'selected' : ''}>${esc(s.name)} (${s.widthM}×${s.heightM}m)</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label class="field-label">素材类型 (mediaType)</label>
                <select class="select" name="mediaType" data-cm-type>
                  <option value="image" ${c.mediaType === 'image' ? 'selected' : ''}>图片海报 (image)</option>
                  <option value="video" ${c.mediaType === 'video' ? 'selected' : ''}>视频广告 MP4/WebM (video)</option>
                  <option value="text" ${c.mediaType === 'text' ? 'selected' : ''}>纯文字 Neo-Pop 海报 (text)</option>
                </select>
              </div>
            </div>

            <div class="field">
              <label class="field-label">排期内部名称 (title)</label>
              <input type="text" class="input" name="title" required value="${esc(c.title)}" placeholder="例如：国庆螺蛳粉节万象城主屏投放" />
            </div>

            <div class="field" data-cm-upload-section style="display:${c.mediaType === 'text' ? 'none' : ''};">
              <label class="field-label">本地上传素材（拖拽或点击选择 PNG/JPG/WebP/GIF/MP4/WebM）</label>
              <div class="dropzone" data-cm-dropzone>
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm" style="display:none;" data-cm-file />
                <div class="row" style="justify-content:center;gap:6px;">${icon('upload', 'icon-sm')} <strong data-cm-upload-label>点击或拖拽素材至此立即上传</strong></div>
                <div class="field-help" style="margin-top:4px;">单文件最大 25MB，上传后自动填入 /media/uploads/... 地址</div>
              </div>
            </div>

            <div class="field" data-cm-url-section style="display:${c.mediaType === 'text' ? 'none' : ''};">
              <label class="field-label">素材 URL (mediaUrl)</label>
              <input type="text" class="input mono" name="mediaUrl" value="${esc(c.mediaUrl)}" placeholder="/media/uploads/... 或 https://..." />
            </div>

            <div class="field" data-cm-poster-section style="display:${c.mediaType === 'video' ? '' : 'none'};">
              <label class="field-label">视频静态封面图 URL（低端机/移动端自动降级展示）</label>
              <input type="text" class="input mono" name="posterUrl" value="${esc(c.posterUrl)}" placeholder="可选图片地址" />
            </div>

            <div class="form-grid">
              <div class="field">
                <label class="field-label">大屏主标语 (headline)</label>
                <input type="text" class="input" name="headline" value="${esc(c.headline)}" placeholder="如 柳州国庆美食狂欢季" />
              </div>
              <div class="field">
                <label class="field-label">大屏副标语 (subtitle)</label>
                <input type="text" class="input" name="subtitle" value="${esc(c.subtitle)}" placeholder="如 进店领满20减5元专属券" />
              </div>
              <div class="field">
                <label class="field-label">主题强调色 (accentColor)</label>
                <div class="row" style="gap:6px;">
                  <input type="color" data-cm-color-pick value="${esc(c.accentColor || '#FF4D5A')}" style="width:42px;height:38px;border:2px solid #14181f;border-radius:8px;padding:2px;cursor:pointer;" />
                  <input type="text" class="input mono" name="accentColor" value="${esc(c.accentColor || '#FF4D5A')}" />
                </div>
              </div>
              <div class="field">
                <label class="field-label">关联 O2O 商户（可选）</label>
                <select class="select" name="merchantId">
                  <option value="">不关联特定商户</option>
                  ${merchants.map((m) => `<option value="${esc(m.id)}" ${c.merchantId === m.id ? 'selected' : ''}>${esc(m.name)} (${esc(m.district)})</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label class="field-label">开始时间（留空立即）</label>
                <input type="datetime-local" class="input" name="startsAt" value="${toDatetimeLocalValue(c.startsAt)}" />
              </div>
              <div class="field">
                <label class="field-label">结束时间（留空长期）</label>
                <input type="datetime-local" class="input" name="endsAt" value="${toDatetimeLocalValue(c.endsAt)}" />
              </div>
              <div class="field">
                <label class="field-label">权重优先级 (priority)</label>
                <input type="number" class="input" name="priority" value="${Number(c.priority) || 10}" />
              </div>
              <div class="field" style="justify-content:flex-end;padding-top:18px;">
                <label class="switch success"><input type="checkbox" name="active" ${c.active ? 'checked' : ''} /><span class="switch-track"></span><span>立即启用上线</span></label>
              </div>
            </div>
          </form>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-drawer-close>取消</button><button type="button" class="btn btn-primary" data-camp-save>${icon('broadcast', 'icon-sm')} 保存并热推上屏</button>`,
      onMount: ({ el, close }) => {
        const form = el.querySelector('[data-camp-form]');
        const typeSel = el.querySelector('[data-cm-type]');
        const upSec = el.querySelector('[data-cm-upload-section]');
        const urlSec = el.querySelector('[data-cm-url-section]');
        const postSec = el.querySelector('[data-cm-poster-section]');
        const urlInp = form.querySelector('[name="mediaUrl"]');
        const headInp = form.querySelector('[name="headline"]');
        const subInp = form.querySelector('[name="subtitle"]');
        const previewEl = el.querySelector('[data-cm-preview]');
        const dropzone = el.querySelector('[data-cm-dropzone]');
        const fileInp = el.querySelector('[data-cm-file]');
        const upLabel = el.querySelector('[data-cm-upload-label]');
        const colorPick = el.querySelector('[data-cm-color-pick]');
        const colorTxt = form.querySelector('[name="accentColor"]');

        const renderPreview = () => {
          const url = urlInp.value.trim();
          const mt = typeSel.value;
          const hl = headInp.value.trim() || '网上柳州 · 3D 巨幕实景广告';
          const sl = subInp.value.trim() || 'LIUZHOU ONLINE 16:9 BILLBOARD';
          const acc = colorTxt.value.trim() || '#ff4d5a';

          if (mt === 'video' && url) {
            previewEl.innerHTML = `<span class="billboard-tag">LIVE 3D VIDEO</span><video class="media-preview" src="${esc(url)}" controls muted playsinline></video>`;
          } else if (mt === 'image' && url) {
            previewEl.innerHTML = `<span class="billboard-tag">LIVE 3D IMAGE</span><img class="media-preview" src="${esc(url)}" alt="广告预览" />`;
          } else {
            const lightAccent = isLightHex(acc);
            const posterBg = lightAccent
              ? `linear-gradient(135deg, ${esc(acc)} 0%, #f4f6f9 100%)`
              : `linear-gradient(135deg, ${esc(acc)} 0%, #14181f 100%)`;
            const headColor = lightAccent ? '#14181f' : '#ffffff';
            const headShadow = lightAccent ? '2px 2px 0 rgba(255,255,255,0.65)' : '3px 3px 0 #14181f';
            const subBg = lightAccent ? '#14181f' : '#ccf73a';
            const subColor = lightAccent ? '#ccf73a' : '#14181f';
            previewEl.innerHTML = `
              <span class="billboard-tag">16:9 NEO-POP POSTER</span>
              <div class="billboard-poster" style="background:${posterBg};color:${headColor};">
                <div style="font-family:var(--font-display);font-style:italic;font-size:32px;font-weight:900;line-height:1.05;color:${headColor};text-shadow:${headShadow};position:relative;z-index:2;">${esc(hl)}</div>
                <div style="margin-top:8px;padding:4px 12px;border-radius:999px;background:${subBg};color:${subColor};border:2px solid #14181f;font-size:12px;font-weight:900;position:relative;z-index:2;">${esc(sl)}</div>
              </div>
            `;
          }
        };

        colorPick.addEventListener('input', () => { colorTxt.value = colorPick.value; renderPreview(); });
        colorTxt.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(colorTxt.value)) colorPick.value = colorTxt.value; renderPreview(); });
        headInp.addEventListener('input', renderPreview);
        subInp.addEventListener('input', renderPreview);

        typeSel.addEventListener('change', () => {
          const mt = typeSel.value;
          upSec.style.display = mt === 'text' ? 'none' : '';
          urlSec.style.display = mt === 'text' ? 'none' : '';
          postSec.style.display = mt === 'video' ? '' : 'none';
          renderPreview();
        });
        urlInp.addEventListener('input', renderPreview);
        renderPreview();

        const handleFile = async (file) => {
          if (!file) return;
          upLabel.textContent = `正在上传 ${file.name} (${fmtBytes(file.size)})...`;
          try {
            const res = await uploadMediaFile(file);
            urlInp.value = res.url;
            if (file.type.startsWith('video/')) {
              typeSel.value = 'video';
              typeSel.dispatchEvent(new Event('change'));
            } else if (file.type.startsWith('image/')) {
              typeSel.value = 'image';
              typeSel.dispatchEvent(new Event('change'));
            }
            upLabel.textContent = `上传成功：${res.filename} (${fmtBytes(res.size)})`;
            renderPreview();
            toast('素材上传成功', 'success');
          } catch (err) {
            upLabel.textContent = '上传失败，点击重试';
            toast(err.message, 'error');
          }
        };

        dropzone.addEventListener('click', () => fileInp.click());
        fileInp.addEventListener('change', () => { if (fileInp.files?.[0]) handleFile(fileInp.files[0]); });
        dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
        dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
        dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          dropzone.classList.remove('dragover');
          if (e.dataTransfer?.files?.[0]) handleFile(e.dataTransfer.files[0]);
        });

        el.querySelector('[data-camp-save]').addEventListener('click', async () => {
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const payload = {
            slotId: fd.get('slotId'),
            title: String(fd.get('title') || '').trim(),
            mediaType: fd.get('mediaType'),
            mediaUrl: String(fd.get('mediaUrl') || '').trim(),
            posterUrl: String(fd.get('posterUrl') || '').trim(),
            headline: String(fd.get('headline') || '').trim(),
            subtitle: String(fd.get('subtitle') || '').trim(),
            accentColor: String(fd.get('accentColor') || '#FF4D5A').trim(),
            merchantId: String(fd.get('merchantId') || '').trim(),
            priority: Number(fd.get('priority')) || 0,
            startsAt: fromDatetimeLocalValue(fd.get('startsAt')),
            endsAt: fromDatetimeLocalValue(fd.get('endsAt')),
            active: fd.get('active') === 'on',
          };
          try {
            if (existing) await api.put(`/api/admin/ads/campaigns/${encodeURIComponent(existing.id)}`, payload);
            else await api.post('/api/admin/ads/campaigns', payload);
            toast('3D 广告排期已保存并推送至全服客户端', 'success');
            close();
            renderAdsTab();
          } catch (err) { toast(err.message, 'error'); }
        });
      },
    });
  }

  // ==================== TAB 2: MERCHANTS & COUPONS ====================
  async function renderMerchantsTab() {
    bodyEl.innerHTML = `<div class="loading-line">正在加载合作商户与优惠券...</div>`;
    try {
      const res = await api.get('/api/admin/o2o/merchants', { limit: 200 });
      if (disposed || activeTab !== 'merchants') return;
      merchants = res.items || [];
      if (merchants.length && !merchants.some((m) => m.id === selectedMerchantId)) {
        selectedMerchantId = merchants[0].id;
      }
    } catch (err) {
      if (!disposed && activeTab === 'merchants') bodyEl.innerHTML = `<div class="empty-state">加载商户失败：${esc(err.message)}</div>`;
      return;
    }

    const curMerch = merchants.find((m) => m.id === selectedMerchantId) || null;

    bodyEl.innerHTML = `
      <div class="split-panel">
        <div class="card">
          <div class="card-header" style="padding:12px 14px;">
            <h3 class="card-title">${icon('store', 'icon-sm')} 合作商户列表 (${merchants.length})</h3>
            <button type="button" class="btn btn-xs btn-primary" data-mch-new>${icon('plus', 'icon-sm')} 新增商户</button>
          </div>
          <div class="card-body" style="padding:10px;">
            <div class="slot-list">
              ${merchants.length === 0 ? `<div class="empty-state">暂无合作商户</div>` : merchants.map((m) => `
                <div class="slot-card ${m.id === selectedMerchantId ? 'active' : ''}" data-pick-mch="${esc(m.id)}">
                  <div class="row-between">
                    <strong>${esc(m.name)}</strong>
                    <span class="pill ${m.active ? 'pill-success' : 'pill-neutral'}">${m.active ? '营业中' : '已下架'}</span>
                  </div>
                  <div class="row" style="gap:5px;margin-top:5px;">
                    <span class="pill pill-warning">${esc(m.category)}</span>
                    <span class="pill pill-info">${esc(m.district)}</span>
                    <span class="lz-kbd light">券 ${(m.coupons || []).length}</span>
                  </div>
                  <div class="row-between" style="margin-top:7px;">
                    <span class="mono" style="font-size:11px;color:var(--adm-text-muted);">(${Math.round(m.x)}, ${Math.round(m.z)}) R=${m.radius}m</span>
                    <div class="row" style="gap:4px;" data-stop-prop>
                      <button type="button" class="btn btn-xs btn-ghost" data-mch-edit="${esc(m.id)}">编辑</button>
                      <button type="button" class="btn btn-xs btn-danger-soft" data-mch-del="${esc(m.id)}">删</button>
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${curMerch ? `${esc(curMerch.name)} · 门店福利优惠券` : '请选择合作商户'}</h3>
              <p class="card-subtitle">${curMerch ? `${esc(curMerch.address || curMerch.district)} · ${esc(curMerch.description)}` : '点击左侧门店即可配置发券库存与核销规则'}</p>
            </div>
            ${curMerch ? `<button type="button" class="btn btn-sm btn-primary" data-cp-new>${icon('plus', 'icon-sm')} 新建优惠券</button>` : ''}
          </div>
          <div class="card-body">
            ${!curMerch ? `<div class="empty-state">请先在左侧选择或新增合作商户</div>` : (
              !(curMerch.coupons || []).length ? `<div class="empty-state">该商户尚未配置优惠券，点击右上角创建撕票福利券</div>` : `
                <div class="stack-sm">
                  ${curMerch.coupons.map((cp) => {
                    const pct = cp.totalStock > 0 ? Math.min(100, Math.round((cp.claimedCount / cp.totalStock) * 100)) : 0;
                    return `
                      <div class="o2o-ticket">
                        <div class="o2o-ticket-stub ${cp.active ? '' : 'redeemed'}">
                          <span class="lz-kbd">O2O 福利</span>
                          <div class="o2o-ticket-discount">${esc(cp.discountText)}</div>
                          <div style="font-size:11px;font-weight:800;">${esc(cp.minSpendText || '到店核销可用')}</div>
                        </div>
                        <div class="o2o-ticket-body">
                          <div class="row-between">
                            <div>
                              <strong style="font-size:15px;">${esc(cp.title)}</strong>
                              <div style="font-size:12px;color:var(--adm-text-muted);margin-top:2px;">${esc(cp.subtitle || curMerch.name)}</div>
                            </div>
                            <span class="pill ${cp.active ? 'pill-success' : 'pill-neutral'}">${cp.active ? '发放中' : '已停发'}</span>
                          </div>
                          <div class="row-between" style="gap:12px;">
                            <div style="flex:1;min-width:160px;">
                              <div class="row-between" style="font-size:12px;margin-bottom:4px;">
                                <span>已领 <strong>${fmtNum(cp.claimedCount)}</strong> · 已核销 <strong>${fmtNum(cp.redeemedCount)}</strong></span>
                                <span class="mono">总库 ${cp.totalStock > 0 ? fmtNum(cp.totalStock) : '不限'}</span>
                              </div>
                              ${cp.totalStock > 0 ? `<div class="bar-track"><div class="bar-fill jade" style="width:${pct}%;"></div></div>` : ''}
                            </div>
                            <div class="row" style="gap:6px;">
                              ${cp.coinCost > 0
                                ? `<span class="pill pill-lime">柳币兑 ¥${fmtNum(cp.coinCost)}</span>`
                                : `<span class="pill pill-info">免费打卡券</span>`}
                              ${cp.minActiveMin > 0 ? `<span class="pill pill-neutral">满 ${cp.minActiveMin} 分钟</span>` : ''}
                              <span class="pill pill-neutral">限领 ${cp.perUserLimit} 张</span>
                              <button type="button" class="btn btn-xs btn-ghost" data-cp-edit="${esc(cp.id)}">编辑</button>
                              <button type="button" class="btn btn-xs btn-danger-soft" data-cp-del="${esc(cp.id)}">删除</button>
                            </div>
                          </div>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              `
            )}
          </div>
        </div>
      </div>
    `;

    bodyEl.querySelectorAll('[data-stop-prop]').forEach((el) => el.addEventListener('click', (e) => e.stopPropagation()));
    bodyEl.querySelectorAll('[data-pick-mch]').forEach((card) => {
      card.addEventListener('click', () => {
        selectedMerchantId = card.dataset.pickMch;
        renderMerchantsTab();
      });
    });
    bodyEl.querySelector('[data-mch-new]').addEventListener('click', () => openMerchantModal(null));
    bodyEl.querySelectorAll('[data-mch-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = merchants.find((x) => x.id === btn.dataset.mchEdit);
        if (m) openMerchantModal(m);
      });
    });
    bodyEl.querySelectorAll('[data-mch-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: '删除合作商户', message: '删除会同时移除该商户的优惠券模板和门店标志。已有领券流水的商户请改为下架。', danger: true, confirmLabel: '删除' });
        if (!ok) return;
        try {
          await api.del(`/api/admin/o2o/merchants/${encodeURIComponent(btn.dataset.mchDel)}`);
          toast('商户已删除并同步全服', 'success');
          renderMerchantsTab();
        } catch (err) { toast(err.message, 'error'); }
      });
    });

    bodyEl.querySelector('[data-cp-new]')?.addEventListener('click', () => openCouponModal(curMerch.id, null));
    bodyEl.querySelectorAll('[data-cp-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cp = (curMerch?.coupons || []).find((x) => x.id === btn.dataset.cpEdit);
        if (cp) openCouponModal(curMerch.id, cp);
      });
    });
    bodyEl.querySelectorAll('[data-cp-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: '删除优惠券', message: '确定删除该优惠券模板吗？已有领券流水的模板请改为下架。', danger: true, confirmLabel: '删除' });
        if (!ok) return;
        try {
          await api.del(`/api/admin/o2o/coupons/${encodeURIComponent(btn.dataset.cpDel)}`);
          toast('优惠券已删除', 'success');
          renderMerchantsTab();
        } catch (err) { toast(err.message, 'error'); }
      });
    });
  }

  function openMerchantModal(existing) {
    const m = existing || { name: '', category: '柳州美食', district: '五星步行街', address: '', description: '', posterUrl: '', x: -390, y: 0, z: 140, radius: 14, accentColor: '#FF4D5A', active: true };
    openModal({
      title: existing ? '编辑 O2O 合作商户' : '新增 O2O 合作商户',
      wide: true,
      bodyHtml: `
        <form class="form-grid" data-mch-form>
          <div class="field"><label class="field-label">商户名称</label><input type="text" class="input" name="name" required value="${esc(m.name)}" /></div>
          <div class="field"><label class="field-label">业态品类</label><input type="text" class="input" name="category" value="${esc(m.category)}" placeholder="柳州美食 / 甜品饮品 / 咖啡潮玩" /></div>
          <div class="field"><label class="field-label">所属商圈</label><input type="text" class="input" name="district" value="${esc(m.district)}" /></div>
          <div class="field"><label class="field-label">线下门店地址</label><input type="text" class="input" name="address" value="${esc(m.address)}" /></div>
          <div class="field"><label class="field-label">3D 坐标 X</label><input type="number" step="0.5" class="input mono" name="x" value="${m.x}" /></div>
          <div class="field"><label class="field-label">3D 坐标 Z</label><input type="number" step="0.5" class="input mono" name="z" value="${m.z}" /></div>
          <div class="field"><label class="field-label">互动/客流半径 (m)</label><input type="number" class="input" name="radius" value="${m.radius}" min="4" max="80" /></div>
          <div class="field"><label class="field-label">品牌主题色</label><input type="text" class="input mono" name="accentColor" value="${esc(m.accentColor)}" /></div>
          <div class="field col-span-2">
            <label class="field-label">
              <span>门店海报图 URL</span>
              <label class="btn btn-xs btn-primary" style="cursor:pointer;"><input type="file" accept="image/*" style="display:none;" data-mch-poster-file />${icon('upload', 'icon-sm')} 上传封面图</label>
            </label>
            <input type="text" class="input mono" name="posterUrl" value="${esc(m.posterUrl)}" placeholder="/media/uploads/... 或 https://..." />
          </div>
          <div class="field col-span-2"><label class="field-label">门店介绍</label><textarea class="textarea" name="description" style="min-height:66px;">${esc(m.description)}</textarea></div>
          <div class="col-span-2"><label class="switch success"><input type="checkbox" name="active" ${m.active ? 'checked' : ''} /><span class="switch-track"></span><span>在 3D 城中展示并开放领券</span></label></div>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-primary" data-mch-save>保存商户</button>`,
      onMount: ({ el, close }) => {
        const form = el.querySelector('[data-mch-form]');
        const fileInp = el.querySelector('[data-mch-poster-file]');
        fileInp.addEventListener('change', async () => {
          if (!fileInp.files?.[0]) return;
          try {
            const res = await uploadMediaFile(fileInp.files[0]);
            form.querySelector('[name="posterUrl"]').value = res.url;
            toast('门店封面上传成功', 'success');
          } catch (err) { toast(err.message, 'error'); }
        });
        el.querySelector('[data-mch-save]').addEventListener('click', async () => {
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const payload = {
            name: String(fd.get('name') || '').trim(),
            category: String(fd.get('category') || '').trim(),
            district: String(fd.get('district') || '').trim(),
            address: String(fd.get('address') || '').trim(),
            description: String(fd.get('description') || '').trim(),
            posterUrl: String(fd.get('posterUrl') || '').trim(),
            x: Number(fd.get('x')) || 0,
            y: 0,
            z: Number(fd.get('z')) || 0,
            radius: Number(fd.get('radius')) || 14,
            accentColor: String(fd.get('accentColor') || '#FF4D5A').trim(),
            active: fd.get('active') === 'on',
          };
          try {
            if (existing) await api.put(`/api/admin/o2o/merchants/${encodeURIComponent(existing.id)}`, payload);
            else await api.post('/api/admin/o2o/merchants', payload);
            toast('商户信息已保存并广播', 'success');
            close();
            renderMerchantsTab();
          } catch (err) { toast(err.message, 'error'); }
        });
      },
    });
  }

  function openCouponModal(merchantId, existing) {
    const cp = existing || { title: '', subtitle: '', discountText: '满20减5元', minSpendText: '满 ¥20 可用', coinCost: 0, minActiveMin: 0, totalStock: 500, perUserLimit: 1, expiresAt: 0, active: true };
    openModal({
      title: existing ? '编辑门店优惠券' : '新建门店优惠券',
      bodyHtml: `
        <form class="form-grid" data-cp-form>
          <div class="field col-span-2"><label class="field-label">优惠券名称</label><input type="text" class="input" name="title" required value="${esc(cp.title)}" placeholder="如 招牌螺蛳粉立减 6 元券" /></div>
          <div class="field"><label class="field-label">核心优惠文案</label><input type="text" class="input" name="discountText" required value="${esc(cp.discountText)}" placeholder="满20减5元 / 第二杯半价" /></div>
          <div class="field"><label class="field-label">使用门槛说明</label><input type="text" class="input" name="minSpendText" value="${esc(cp.minSpendText)}" placeholder="满 ¥20 可用" /></div>
          <div class="field"><label class="field-label">柳币兑换价 (0=免费打卡领)</label><input type="number" class="input mono" name="coinCost" min="0" value="${Number(cp.coinCost) || 0}" /></div>
          <div class="field"><label class="field-label">防小号门槛 (入驻分钟, 0=不限)</label><input type="number" class="input mono" name="minActiveMin" min="0" value="${Number(cp.minActiveMin) || 0}" /></div>
          <div class="field col-span-2"><label class="field-label">适用范围副标题</label><input type="text" class="input" name="subtitle" value="${esc(cp.subtitle)}" /></div>
          <div class="field"><label class="field-label">总发放库存 (0=不限)</label><input type="number" class="input" name="totalStock" min="0" value="${cp.totalStock}" /></div>
          <div class="field"><label class="field-label">每账号限领张数</label><input type="number" class="input" name="perUserLimit" min="1" max="50" value="${cp.perUserLimit}" /></div>
          <div class="field col-span-2"><label class="field-label">过期时间（北京时间，留空长期有效）</label><input type="datetime-local" class="input" name="expiresAt" value="${couponDateInput(cp.expiresAt)}" /></div>
          <div class="col-span-2"><label class="switch success"><input type="checkbox" name="active" ${cp.active ? 'checked' : ''} /><span class="switch-track"></span><span>开启领券发放</span></label></div>
        </form>
      `,
      footerHtml: `<button type="button" class="btn btn-ghost" data-modal-close>取消</button><button type="button" class="btn btn-primary" data-cp-save>保存优惠券</button>`,
      onMount: ({ el, close }) => {
        const form = el.querySelector('[data-cp-form]');
        el.querySelector('[data-cp-save]').addEventListener('click', async () => {
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const payload = {
            merchantId,
            title: String(fd.get('title') || '').trim(),
            subtitle: String(fd.get('subtitle') || '').trim(),
            discountText: String(fd.get('discountText') || '').trim(),
            minSpendText: String(fd.get('minSpendText') || '').trim(),
            coinCost: Math.max(0, Math.floor(Number(fd.get('coinCost')) || 0)),
            minActiveMin: Math.max(0, Math.floor(Number(fd.get('minActiveMin')) || 0)),
            totalStock: Math.max(0, Math.floor(Number(fd.get('totalStock')) || 0)),
            perUserLimit: Math.max(1, Math.floor(Number(fd.get('perUserLimit')) || 1)),
            expiresAt: parseCouponDate(fd.get('expiresAt')),
            active: fd.get('active') === 'on',
          };
          try {
            if (existing) await api.put(`/api/admin/o2o/coupons/${encodeURIComponent(existing.id)}`, payload);
            else await api.post('/api/admin/o2o/coupons', payload);
            toast('优惠券已保存', 'success');
            close();
            renderMerchantsTab();
          } catch (err) { toast(err.message, 'error'); }
        });
      },
    });
  }

  // ==================== TAB 3: REDEMPTION DESK (Perforated Coupon Ticket) ====================
  function renderRedeemTab() {
    bodyEl.innerHTML = `
      <div class="grid grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${icon('ticket')} 线下核销码查验与撕票核销</h3>
              <p class="card-subtitle">输入或扫码枪录入市民出示的 12 位核销码（格式 LZCP-XXXX-XXXX）</p>
            </div>
          </div>
          <div class="card-body stack-sm">
            <div class="row" style="gap:9px;flex-wrap:nowrap;">
              <input type="text" class="input mono" style="font-size:17px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;" placeholder="LZCP-XXXX-XXXX" data-rd-code />
              <button type="button" class="btn btn-primary btn-lg" data-rd-lookup>查验券码</button>
            </div>
            <div data-rd-result>
              <div class="o2o-ticket" style="opacity:0.78;">
                <div class="o2o-ticket-stub">
                  <span class="lz-kbd">待查验</span>
                  <div class="o2o-ticket-discount">O2O</div>
                  <div style="font-size:11px;font-weight:800;">桂B 到店福利券</div>
                </div>
                <div class="o2o-ticket-body" style="justify-content:center;">
                  <div class="o2o-code-stamp">LZCP-XXXX-XXXX</div>
                  <div class="field-help">在上方输入市民出示的核销券码，点击「查验券码」即可呈现完整券面并一键核销。</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">${icon('check', 'icon-sm')} 本次会话核销流水 (${redemptionHistory.length})</h3>
          </div>
          <div data-rd-history>
            ${redemptionHistory.length === 0 ? `<div class="empty-state">暂无本次操作核销记录</div>` : `
              <table class="table">
                <thead><tr><th>核销码</th><th>商户 / 优惠</th><th>持券市民</th><th>核销时间</th></tr></thead>
                <tbody>
                  ${redemptionHistory.map((h) => `
                    <tr>
                      <td><span class="lz-kbd">${esc(h.code)}</span></td>
                      <td style="font-size:12px;"><strong>${esc(h.merchantName)}</strong> · <span class="pill pill-lime">${esc(h.discountText)}</span></td>
                      <td>${esc(h.nick || h.userId)}</td>
                      <td class="tabular" style="font-size:12px;">${formatCouponTime(h.redeemedAt)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </div>
      </div>
    `;

    const codeInp = bodyEl.querySelector('[data-rd-code]');
    const resEl = bodyEl.querySelector('[data-rd-result]');

    // 连续查验时，只有输入框里当前这一张券可以展示和提交。
    let lookupVersion = 0;
    const readCode = () => codeInp.value.trim().toUpperCase();
    codeInp.addEventListener('input', () => {
      lookupVersion++;
      resEl.replaceChildren();
    });
    const doLookup = async () => {
      const version = ++lookupVersion;
      const code = readCode();
      if (!code) return;
      const current = () => !disposed && activeTab === 'redeem' && codeInp.isConnected &&
        version === lookupVersion && code === readCode();
      resEl.innerHTML = `<div class="loading-line">正在查验核销码 ${esc(code)} ...</div>`;
      try {
        const res = await api.get('/api/admin/o2o/coupons/lookup', { code });
        if (!current()) return;
        const cl = res.claim;
        if (cl?.code !== code) {
          resEl.innerHTML = `<div class="danger-callout">未找到核销码 <span class="lz-kbd">${esc(code)}</span>，请核对是否输入有误。</div>`;
          return;
        }
        const expired = cl.expiresAt > 0 && cl.expiresAt <= Date.now();
        const canRedeem = cl.status === 'claimed' && !expired;
        const stubCls = cl.status === 'redeemed' ? 'redeemed' : expired ? 'expired' : '';
        resEl.innerHTML = `
          <div class="o2o-ticket">
            <div class="o2o-ticket-stub ${stubCls}">
              <span class="lz-kbd">${cl.status === 'redeemed' ? '已核销' : expired ? '已过期' : '有效券'}</span>
              <div class="o2o-ticket-discount">${esc(cl.discountText)}</div>
              <div style="font-size:11px;font-weight:800;">${esc(cl.district || '柳州')}</div>
            </div>
            <div class="o2o-ticket-body">
              <div class="row-between">
                <strong style="font-size:16px;">${esc(cl.title)}</strong>
                ${cl.status === 'redeemed' ? '<span class="pill pill-neutral">已核销</span>' : expired ? '<span class="pill pill-danger">已过期</span>' : '<span class="pill pill-success">待核销 · 有效</span>'}
              </div>
              <div><span class="o2o-code-stamp">${esc(cl.code)}</span></div>
              <div class="stack-sm" style="font-size:12.5px;gap:5px;">
                <div>${esc([cl.minSpendText, couponValidity(cl), '北京时间'].filter(Boolean).join(' · '))}</div>
                <div><span class="field-help">适用门店：</span><strong>${esc(cl.merchantName)}</strong>${cl.district ? ` <span class="pill pill-info" style="margin-left:4px;">${esc(cl.district)}</span>` : ''}</div>
                <div class="row" style="gap:6px;"><span class="field-help">持券市民：</span><strong>${esc(cl.nick)}</strong> ${citizenKbd(cl.residentNo || cl.userId)}</div>
                <div class="row" style="gap:14px;">
                  <span><span class="field-help">领券时间：</span><span class="tabular">${formatCouponTime(cl.claimedAt)}</span></span>
                  ${cl.status === 'redeemed' ? `<span><span class="field-help">核销人：</span>${esc(cl.redeemedBy)}</span>` : ''}
                </div>
              </div>
              ${canRedeem ? `<button type="button" class="btn btn-success btn-lg" data-rd-confirm>${icon('check', 'icon-sm')} 确认撕票核销该优惠券</button>` : ''}
            </div>
          </div>
        `;
        const confirm = resEl.querySelector('[data-rd-confirm]');
        confirm?.addEventListener('click', async () => {
          if (!current() || pendingRedemptions.has(code)) return;
          if (cl.expiresAt > 0 && cl.expiresAt <= Date.now()) {
            await doLookup();
            return;
          }
          pendingRedemptions.add(code);
          confirm.disabled = true;
          try {
            const r = await api.post('/api/admin/o2o/coupons/redeem', { code });
            if (disposed) return;
            if (r.claim?.status !== 'redeemed' || r.claim.code !== code) throw new Error('核销结果待确认，请重新查验');
            redemptionHistory.unshift(r.claim);
            toast(`优惠券 ${code} 核销成功，已同步更新玩家背包`, 'success', 4000);
            if (current()) renderRedeemTab();
          } catch (err) {
            if (!current()) return;
            toast(err.message, 'error');
            // 断网时核销可能已经写入，只重新查验，不自动重交。
            await doLookup();
          } finally {
            pendingRedemptions.delete(code);
          }
        });
      } catch (err) {
        if (!current()) return;
        resEl.innerHTML = `<div class="danger-callout">${esc(err.message)}</div>`;
      }
    };

    bodyEl.querySelector('[data-rd-lookup]').addEventListener('click', doLookup);
    codeInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') doLookup(); });
  }

  // ==================== TAB 4: SPATIAL ANALYTICS ====================
  async function renderAnalyticsTab() {
    const request = ++analyticsRequest;
    bodyEl.innerHTML = '<div class="loading-line">正在汇总游戏内到访、领券和核销记录…</div>';
    try {
      const res = await api.get('/api/admin/o2o/analytics', { days: analyticsDays });
      if (disposed || activeTab !== 'analytics' || request !== analyticsRequest) return;
      renderO2OReport(bodyEl, res.summary || res, (days) => {
        analyticsDays = days;
        renderAnalyticsTab();
      });
    } catch (err) {
      if (disposed || activeTab !== 'analytics' || request !== analyticsRequest) return;
      bodyEl.innerHTML = `<div class="empty-state">加载报表失败，${esc(err.message)}</div>`;
    }
  }

  async function renderPlayerScreensTab() {
    bodyEl.innerHTML = `<div class="loading-line">正在加载市民 16 屏预约队列...</div>`;
    let items = [];
    try {
      const res = await api.get('/api/admin/ads/player-bookings');
      if (disposed || activeTab !== 'player_screens') return;
      items = Array.isArray(res.items) ? res.items : [];
    } catch (err) {
      if (!disposed && activeTab === 'player_screens') bodyEl.innerHTML = `<div class="empty-state">加载市民包屏队列失败：${esc(err.message)}</div>`;
      return;
    }
    const now = Date.now();
    bodyEl.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">${icon('shield', 'icon-sm')} 市民 16 屏霸屏审核与一键急停</h3>
            <p class="card-subtitle">商业广告始终享有最高优先级；如发现违规或需紧急清屏，点击急停即刻从全城 3D 大屏撤下</p>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-ps-refresh>刷新队列</button>
        </div>
        <div class="table-wrap">
          ${items.length === 0 ? `<div class="empty-state">暂无市民包屏记录</div>` : `
            <table class="table">
              <thead><tr><th>市民 / 套餐</th><th>主标题与副标题</th><th>覆屏数量</th><th>消费 / 时段</th><th>状态</th><th style="text-align:right;">风控操作</th></tr></thead>
              <tbody>
                ${items.map((b) => {
                  const isLive = b.status === 'active' && b.startsAt <= now && b.endsAt >= now;
                  const isQueued = b.status === 'active' && b.startsAt > now;
                  const pillCls = b.status === 'stopped' ? 'pill-danger' : (isLive ? 'pill-lime' : (isQueued ? 'pill-info' : 'pill-neutral'));
                  const pillText = b.status === 'stopped' ? `已急停(${b.stoppedBy || '运营'})` : (isLive ? '正在霸屏' : (isQueued ? '排队候播' : '已结束'));
                  return `
                    <tr>
                      <td>
                        <div style="font-weight:800;">${esc(b.userNick)}</div>
                        <div style="font-size:11px;color:var(--adm-text-muted);">${esc(b.packageId)}</div>
                      </td>
                      <td style="max-width:260px;">
                        <div style="font-weight:900;">${esc(b.headline)}</div>
                        <div style="font-size:11.5px;color:var(--adm-text-muted);">${esc(b.subtitle || '-')}</div>
                      </td>
                      <td class="tabular"><strong>${(b.slotIds || []).length}</strong> 块屏</td>
                      <td class="tabular" style="font-size:11.5px;">
                        <div><strong>¥${fmtNum(b.cost)}</strong></div>
                        <div>${fmtTime(b.startsAt, { short: true })} ~ ${fmtTime(b.endsAt, { short: true })}</div>
                      </td>
                      <td><span class="pill ${pillCls}">${esc(pillText)}</span></td>
                      <td style="text-align:right;">
                        ${b.status === 'active' && b.endsAt >= now
                          ? `<button type="button" class="btn btn-xs btn-danger-soft" data-ps-stop="${esc(b.id)}">紧急下架</button>`
                          : `<span style="font-size:11px;color:var(--adm-text-muted);">-</span>`}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          `}
        </div>
      </div>
    `;
    bodyEl.querySelector('[data-ps-refresh]')?.addEventListener('click', () => renderPlayerScreensTab());
    bodyEl.querySelectorAll('[data-ps-stop]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '紧急下架市民包屏',
          message: '确认立即撤下该市民的 3D 大屏画面并广播清屏？',
          danger: true,
          confirmLabel: '立即下架',
        });
        if (!ok) return;
        try {
          await api.post(`/api/admin/ads/player-bookings/${encodeURIComponent(btn.dataset.psStop)}/stop`, {});
          toast('已急停并刷新全城 3D 大屏', 'success');
          renderPlayerScreensTab();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  function renderActiveTab() {
    if (activeTab === 'ads') renderAdsTab();
    else if (activeTab === 'player_screens') renderPlayerScreensTab();
    else if (activeTab === 'merchants') renderMerchantsTab();
    else if (activeTab === 'redeem') renderRedeemTab();
    else if (activeTab === 'analytics') renderAnalyticsTab();
  }

  renderActiveTab();

  return {
    refresh: renderActiveTab,
    destroy: () => { disposed = true; },
  };
}
