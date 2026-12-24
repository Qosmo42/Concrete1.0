import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Layers,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  apiFetch,
  ChatDomainMode,
  ChatLaunchMode,
  ChatLayoutMode,
  ChatMobileLaunchMode,
  ChatOpenTarget,
  ChatSidebarSlide,
  PlatformChatSettings,
  SiteChatPageConfig,
  SiteItem,
} from '../lib/api';
import type { SiteFaqDomainInfo } from '../lib/faq-types';

interface SiteChatPageTabProps {
  site: SiteItem;
  onToast: (msg: string) => void;
  onRefreshSites: () => void;
}

const DNS_STATUS_META: Record<string, { label: string; cls: string }> = {
  verified: { label: 'DNS 已生效', cls: 'badge-green' },
  pending: { label: '待检测解析', cls: 'badge-amber' },
  failed: { label: '解析未命中', cls: 'badge-gray' },
};

function buildFallbackChatPageConfig(site: SiteItem): SiteChatPageConfig {
  return {
    enabled: true,
    launchMode: 'embedded',
    openTarget: 'new_tab',
    mobileLaunchMode: 'same_tab',
    showPopoutButtonInWidget: true,
    domainMode: 'platform',
    customUrl: '',
    allowPlatformPathAccess: true,
    forcePrimaryDomain: false,
    layoutMode: 'centered_card',
    pageTitle: `${site.name} - 在线咨询`,
    headerTitle: `${site.name}正在为您服务`,
    headerColor: '',
    logoUrl: '',
    hotlinePhone: '',
    soundEnabledDefault: true,
    showPoweredBy: true,
    poweredByText: '',
    showNoticeBanner: true,
    noticeText: `您好！欢迎光临${site.name}，我们为您提供专业产品咨询与 1 对 1 专属解决方案。`,
    showStatusTip: true,
    statusTipText: '当前由专属 AI 顾问实时在线接待 · 沟通记录严格保密',
    openingMessage: site.welcome || '',
    showQuickPromptsBar: true,
    quickPrompts: [],
    showInlinePhoneBar: site.chatMode !== 'service',
    inlinePhonePlaceholder: '输入电话号码',
    inlinePhoneButtonText: '电话联系',
    showSidebar: true,
    sidebarSlides: [],
    companyIntro: `欢迎来到${site.name}！我们致力于为客户提供高效可靠的整体解决方案，详情欢迎随时咨询在线顾问。`,
    wechatQrUrl: '',
    wechatQrCaption: '微信扫码添加专属顾问',
    showSidebarHotline: true,
    showSidebarFaqs: true,
  };
}

export function SiteChatPageTab({ site, onToast, onRefreshSites }: SiteChatPageTabProps) {
  const queryClient = useQueryClient();

  const { data: platformData, refetch: refetchPlatform } = useQuery({
    queryKey: ['platform-chat-settings'],
    queryFn: () =>
      apiFetch<{ settings: PlatformChatSettings }>('/api/v1/sites/platform-chat-settings'),
  });

  const { data: domainsData, refetch: refetchDomains } = useQuery({
    queryKey: ['site-chat-domains', site.id],
    queryFn: () =>
      apiFetch<{ siteId: string; cnameTarget: string; items: SiteFaqDomainInfo[] }>(
        `/api/v1/sites/${site.id}/chat-domains`,
      ),
  });

  const [form, setForm] = useState<SiteChatPageConfig>(
    () => site.chatPageConfig || buildFallbackChatPageConfig(site),
  );
  const [quickPromptsText, setQuickPromptsText] = useState('');
  const [showPlatformEditor, setShowPlatformEditor] = useState(false);
  const [platformBaseUrl, setPlatformBaseUrl] = useState('');
  const [platformCname, setPlatformCname] = useState('');
  const [platformFooter, setPlatformFooter] = useState('');

  const [newDomain, setNewDomain] = useState('');
  const [newProtocol, setNewProtocol] = useState<'https' | 'http'>('https');
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cfg = site.chatPageConfig || buildFallbackChatPageConfig(site);
    setForm(cfg);
    setQuickPromptsText((cfg.quickPrompts || []).join('\n'));
    setNewDomain('');
  }, [site.id, site.chatPageConfig]);

  useEffect(() => {
    if (platformData?.settings) {
      setPlatformBaseUrl(platformData.settings.publicBaseUrl || '');
      setPlatformCname(platformData.settings.cnameTarget || '');
      setPlatformFooter(platformData.settings.defaultFooterText || '');
    }
  }, [platformData?.settings]);

  const domains = domainsData?.items || site.chatDomains || [];
  const primaryChatDomain = domains.find((d) => d.isPrimary) || domains[0] || null;
  const cnameTarget =
    domainsData?.cnameTarget || platformData?.settings?.cnameTarget || 'chat-edge.yourcompany.com';

  const resolvedUrl = useMemo(() => {
    if (form.domainMode === 'custom_url' && form.customUrl.trim()) {
      return form.customUrl.trim();
    }
    if (form.domainMode === 'custom_domain' && primaryChatDomain) {
      return `${primaryChatDomain.protocol}://${primaryChatDomain.domain}/`;
    }
    const base = (
      platformData?.settings?.publicBaseUrl ||
      (typeof window !== 'undefined' ? window.location.origin : '')
    ).replace(/\/+$/, '');
    return `${base}/chat/${encodeURIComponent(site.siteKey)}`;
  }, [
    form.domainMode,
    form.customUrl,
    primaryChatDomain,
    platformData?.settings?.publicBaseUrl,
    site.siteKey,
  ]);

  useEffect(() => {
    if (!resolvedUrl) return;
    QRCode.toDataURL(resolvedUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [resolvedUrl]);

  const directButtonCode = useMemo(() => {
    return `<a href="${resolvedUrl}" target="_blank" rel="noopener noreferrer">在线咨询</a>`;
  }, [resolvedUrl]);

  const copyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(msg);
    } catch {
      onToast('复制失败，请手动复制');
    }
  };

  const downloadQrPng = async () => {
    if (!resolvedUrl) return;
    try {
      const canvas = qrCanvasRef.current || document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 560;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const qrTmp = document.createElement('canvas');
      await QRCode.toCanvas(qrTmp, resolvedUrl, {
        width: 380,
        margin: 2,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      ctx.drawImage(qrTmp, 50, 36);

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(site.name, 240, 464);

      ctx.fillStyle = '#64748B';
      ctx.font = '16px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText('微信 / 手机扫码 · 立即进入专属在线咨询', 240, 504);

      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${site.siteKey}-chat-qr.png`;
      a.click();
      onToast('高清推广二维码 PNG 已下载');
    } catch {
      onToast('二维码生成失败');
    }
  };

  const saveConfigMutation = useMutation({
    mutationFn: () => {
      const parsedPrompts = quickPromptsText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 6);
      return apiFetch(`/api/v1/sites/${site.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          chatPageConfigJson: {
            ...form,
            quickPrompts: parsedPrompts,
          },
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      queryClient.invalidateQueries({ queryKey: ['site-diagnostics', site.id] });
      onRefreshSites();
      onToast('独立对话页配置已保存并热生效');
    },
    onError: (err: Error) => onToast(`保存失败：${err.message}`),
  });

  const savePlatformMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/sites/platform-chat-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          publicBaseUrl: platformBaseUrl.trim(),
          cnameTarget: platformCname.trim(),
          defaultFooterText: platformFooter.trim(),
        }),
      }),
    onSuccess: () => {
      refetchPlatform();
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      onRefreshSites();
      onToast('平台 Agent 客服独立域名设置已保存');
      setShowPlatformEditor(false);
    },
    onError: (err: Error) => onToast(`保存失败：${err.message}`),
  });

  const addDomainMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/sites/${site.id}/chat-domains`, {
        method: 'POST',
        body: JSON.stringify({
          domain: newDomain.trim(),
          protocol: newProtocol,
          dnsRecordType: 'CNAME',
        }),
      }),
    onSuccess: () => {
      setNewDomain('');
      refetchDomains();
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      onToast('独立客服域名已添加，请按指引配置 DNS CNAME 后点击检测');
    },
    onError: (err: Error) => onToast(`添加失败：${err.message}`),
  });

  const verifyDomainMutation = useMutation({
    mutationFn: (domainId: string) =>
      apiFetch<{ verified: boolean; expectedTarget: string }>(
        `/api/v1/sites/${site.id}/chat-domains/${domainId}/verify`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      refetchDomains();
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      onToast(
        res.verified
          ? 'DNS 解析验证通过，独立客服域名已就绪'
          : `DNS 暂未命中目标 ${res.expectedTarget}，请核对解析生效情况`,
      );
    },
    onError: (err: Error) => onToast(`检测失败：${err.message}`),
  });

  const setPrimaryDomainMutation = useMutation({
    mutationFn: (domainId: string) =>
      apiFetch(`/api/v1/sites/${site.id}/chat-domains/${domainId}/set-primary`, {
        method: 'POST',
      }),
    onSuccess: () => {
      refetchDomains();
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      onToast('已切换独立客服主域名');
    },
    onError: (err: Error) => onToast(`切换失败：${err.message}`),
  });

  const deleteDomainMutation = useMutation({
    mutationFn: (domainId: string) =>
      apiFetch(`/api/v1/sites/${site.id}/chat-domains/${domainId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      refetchDomains();
      queryClient.invalidateQueries({ queryKey: ['sites'] });
      onToast('已解绑该独立客服域名');
    },
    onError: (err: Error) => onToast(`解绑失败：${err.message}`),
  });

  const handleImageUpload = async (
    slot: 'logo' | 'qr' | 'slide',
    file: File | undefined,
    slideIndex?: number,
  ) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onToast('图片体积不能超过 2MB');
      return;
    }
    setUploadingSlot(slot + (slideIndex !== undefined ? `_${slideIndex}` : ''));
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch<{ url: string }>(`/api/v1/sites/${site.id}/assets/upload`, {
        method: 'POST',
        body: fd,
      });
      if (slot === 'logo') {
        setForm((prev) => ({ ...prev, logoUrl: res.url }));
      } else if (slot === 'qr') {
        setForm((prev) => ({ ...prev, wechatQrUrl: res.url }));
      } else if (slot === 'slide') {
        setForm((prev) => {
          const next = [...(prev.sidebarSlides || [])];
          if (slideIndex !== undefined && next[slideIndex]) {
            next[slideIndex] = { ...next[slideIndex], imageUrl: res.url };
          } else if (next.length < 5) {
            next.push({ id: `slide_${Date.now()}`, imageUrl: res.url, caption: '' });
          }
          return { ...prev, sidebarSlides: next };
        });
      }
      onToast('图片上传成功，记得点击底部「保存独立对话页配置」生效');
    } catch (err) {
      onToast(`上传失败：${err instanceof Error ? err.message : '请检查图片格式'}`);
    } finally {
      setUploadingSlot(null);
    }
  };

  const previewBrand = form.headerColor || site.themeColor || '#0F62FE';
  const previewHeaderFg = useMemo(() => {
    const clean = previewBrand.replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return '#FFFFFF';
    const yiq = (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
    return yiq >= 195 ? '#111827' : '#FFFFFF';
  }, [previewBrand]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <canvas ref={qrCanvasRef} style={{ display: 'none' }} />

      {/* 1. Platform Agent Chat Domain Banner */}
      <div
        style={{
          border: '1px solid var(--color-line)',
          borderRadius: 12,
          padding: '12px 14px',
          background: '#FAFBFD',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <Globe size={15} style={{ color: 'var(--color-brand)' }} />
            <strong>平台 Agent 客服默认域名：</strong>
            <code style={{ fontSize: 12, color: 'var(--color-ink)' }}>
              {platformData?.settings?.publicBaseUrl || `${window.location.origin}（默认跟随当前系统域名）`}
            </code>
          </div>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => setShowPlatformEditor((v) => !v)}
          >
            <Settings2 size={13} /> {showPlatformEditor ? '收起平台域名设置' : '设置 Agent 客服域名'}
          </button>
        </div>

        {showPlatformEditor && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 10,
              paddingTop: 10,
              borderTop: '1px dashed var(--color-line)',
            }}
          >
            <div className="field">
              <label>独立客服对话页公共域名（可选）</label>
              <input
                className="input"
                placeholder="例如 https://chat.yourcompany.com（留空跟随当前域名）"
                value={platformBaseUrl}
                onChange={(e) => setPlatformBaseUrl(e.target.value)}
              />
            </div>
            <div className="field">
              <label>客户独立域 CNAME 目标</label>
              <input
                className="input"
                placeholder="例如 chat-edge.yourcompany.com"
                value={platformCname}
                onChange={(e) => setPlatformCname(e.target.value)}
              />
            </div>
            <div className="field">
              <label>默认底部技术支持文案</label>
              <input
                className="input"
                placeholder="猎看Agent客服提供智能咨询支持"
                value={platformFooter}
                onChange={(e) => setPlatformFooter(e.target.value)}
              />
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={savePlatformMutation.isPending}
                onClick={() => savePlatformMutation.mutate()}
              >
                <Save size={13} /> {savePlatformMutation.isPending ? '保存中…' : '保存全局域名设置'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. Enable Toggle + Click Launch Mode Selector */}
      <div
        style={{
          border: '1px solid var(--color-line)',
          borderRadius: 12,
          padding: 16,
          background: '#fff',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--color-ink)' }}>
            独立 AI 客服对话页与官网点击行为
          </div>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm((p) => ({ ...p, enabled: e.target.checked }))}
            />
            启用独立对话页
          </label>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 10,
          }}
        >
          {(
            [
              {
                id: 'embedded',
                title: '页内悬浮窗（默认）',
                desc: '点击官网气泡在当前页右下角展开浮窗；适合 SaaS 后台与文档站边看边问。',
              },
              {
                id: 'standalone_redirect',
                title: '跳转独立对话页（推荐获客）',
                desc: '点击官网按钮/迎宾卡直接打开 Agent 域名独立大窗；沉浸双栏+常驻极速留电转化更高。',
              },
              {
                id: 'responsive_hybrid',
                title: 'PC / 移动双端智能分流',
                desc: 'PC 端跳转独立大窗，移动端按设置当前页打开或展开全屏浮窗，兼顾各端体验。',
              },
            ] as Array<{ id: ChatLaunchMode; title: string; desc: string }>
          ).map((opt) => {
            const active = form.launchMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setForm((p) => ({ ...p, launchMode: opt.id }))}
                style={{
                  textAlign: 'left',
                  padding: '12px 13px',
                  borderRadius: 10,
                  border: active ? '1.5px solid var(--color-brand)' : '1px solid var(--color-line)',
                  background: active ? 'rgba(15, 98, 254, 0.05)' : '#fff',
                  cursor: 'pointer',
                }}
              >
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: active ? 'var(--color-brand)' : 'var(--color-ink)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>{opt.title}</span>
                  {active && <CheckCircle2 size={14} />}
                </div>
                <div style={{ fontSize: 12, color: 'var(--color-sub)', marginTop: 5, lineHeight: 1.5 }}>
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: 12,
          }}
        >
          <div className="field">
            <label>PC 端跳转打开方式</label>
            <select
              className="select"
              value={form.openTarget}
              onChange={(e) => setForm((p) => ({ ...p, openTarget: e.target.value as ChatOpenTarget }))}
            >
              <option value="new_tab">新标签页打开（推荐，保留原官网）</option>
              <option value="popup_window">居中独立小窗（1080×760 桌面客服感）</option>
              <option value="same_tab">当前标签页直接跳转</option>
            </select>
          </div>
          <div className="field">
            <label>移动端 / 微信浏览器策略</label>
            <select
              className="select"
              value={form.mobileLaunchMode}
              onChange={(e) =>
                setForm((p) => ({ ...p, mobileLaunchMode: e.target.value as ChatMobileLaunchMode }))
              }
            >
              <option value="same_tab">当前页打开独立对话页（防拦截推荐）</option>
              <option value="new_tab">新标签页打开</option>
              <option value="embedded">保持页内全屏悬浮窗</option>
            </select>
          </div>
          <div className="field">
            <label>目标地址来源</label>
            <select
              className="select"
              value={form.domainMode}
              onChange={(e) => setForm((p) => ({ ...p, domainMode: e.target.value as ChatDomainMode }))}
            >
              <option value="platform">平台 Agent 域名（/chat/{site.siteKey}）</option>
              <option value="custom_domain">使用本站独立客服域名（下方绑定）</option>
              <option value="custom_url">自定义外部咨询链接</option>
            </select>
          </div>
          <div className="field">
            <label>桌面端页面布局</label>
            <select
              className="select"
              value={form.layoutMode}
              onChange={(e) => setForm((p) => ({ ...p, layoutMode: e.target.value as ChatLayoutMode }))}
            >
              <option value="centered_card">居中大卡片（经典爱番番/商桥风格）</option>
              <option value="fullscreen">浏览器全屏铺满</option>
            </select>
          </div>
        </div>

        {form.domainMode === 'custom_url' && (
          <div className="field">
            <label>外部跳转 URL（须以 https:// 或 http:// 开头）</label>
            <input
              className="input"
              placeholder="https://kf.example.com/consult"
              value={form.customUrl}
              onChange={(e) => setForm((p) => ({ ...p, customUrl: e.target.value }))}
            />
          </div>
        )}

        {form.domainMode === 'custom_domain' && domains.length === 0 && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 8,
              background: '#FFFBEB',
              border: '1px solid #FDE68A',
              color: '#92400E',
              fontSize: 12,
            }}
          >
            当前尚未绑定独立客服域名，请在页面底部「独立客服自定义域名绑定」中添加域名；未绑定前将自动回退使用平台域名路径。
          </div>
        )}

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12.5,
            color: 'var(--color-sub)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={form.showPopoutButtonInWidget}
            onChange={(e) => setForm((p) => ({ ...p, showPopoutButtonInWidget: e.target.checked }))}
          />
          悬浮窗顶栏显示「切独立大窗」按钮
        </label>
      </div>

      {/* 3. Direct Link, QR Code & Zero-SDK Promotion Card */}
      <div
        style={{
          border: '1px solid var(--color-line)',
          borderRadius: 12,
          padding: 16,
          background: '#fff',
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 172px',
          gap: 16,
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={15} style={{ color: 'var(--color-brand)' }} />
            <strong style={{ fontSize: 14 }}>独立对话页直达链接 & 免 SDK 推广物料</strong>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="input" readOnly value={resolvedUrl} style={{ flex: 1, minWidth: 220 }} />
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => copyText(resolvedUrl, '独立对话页直链已复制')}
            >
              <Copy size={13} /> 复制直链
            </button>
            <a
              className="btn btn-primary btn-sm"
              href={resolvedUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: 'none' }}
            >
              <ExternalLink size={13} /> 立即体验
            </a>
          </div>

          <div style={{ fontSize: 12, color: 'var(--color-sub)' }}>免 SDK 按钮代码</div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <code
              style={{
                flex: 1,
                background: '#F8FAFC',
                border: '1px solid var(--color-line)',
                borderRadius: 8,
                padding: '7px 10px',
                fontSize: 12,
                overflowX: 'auto',
                whiteSpace: 'nowrap',
              }}
            >
              {directButtonCode}
            </code>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => copyText(directButtonCode, '按钮超链接代码已复制')}
            >
              <Copy size={13} /> 复制
            </button>
          </div>
        </div>

        <div
          style={{
            border: '1px solid var(--color-line)',
            borderRadius: 12,
            padding: 10,
            textAlign: 'center',
            background: '#FAFBFD',
          }}
        >
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="独立对话页二维码"
              style={{ width: 126, height: 126, borderRadius: 8, display: 'block', margin: '0 auto' }}
            />
          ) : (
            <div style={{ height: 126, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <QrCode size={32} style={{ color: 'var(--color-sub)' }} />
            </div>
          )}
          <button
            type="button"
            className="btn btn-soft btn-sm"
            style={{ width: '100%', marginTop: 8, justifyContent: 'center' }}
            onClick={downloadQrPng}
          >
            <Download size={13} /> 下载二维码 PNG
          </button>
        </div>
      </div>

      {/* 4. Visual Branding, Conversion Components & Live Mini Preview */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.35fr) minmax(280px, 0.9fr)',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <div
          style={{
            border: '1px solid var(--color-line)',
            borderRadius: 12,
            padding: 16,
            background: '#fff',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Layers size={15} style={{ color: 'var(--color-brand)' }} />
            页面视觉、公告话术与极速留电配置
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            <div className="field">
              <label>浏览器标签页标题</label>
              <input
                className="input"
                value={form.pageTitle}
                onChange={(e) => setForm((p) => ({ ...p, pageTitle: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>顶栏主标题</label>
              <input
                className="input"
                placeholder="例如：精工智造装备科技有限公司正在为您服务"
                value={form.headerTitle}
                onChange={(e) => setForm((p) => ({ ...p, headerTitle: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>官方服务热线（顶栏 & 侧栏展示）</label>
              <input
                className="input"
                placeholder="例如：400-800-8820"
                value={form.hotlinePhone}
                onChange={(e) => setForm((p) => ({ ...p, hotlinePhone: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>顶栏主题色（留空自动跟随站点品牌色）</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="color"
                  value={previewBrand}
                  onChange={(e) => setForm((p) => ({ ...p, headerColor: e.target.value }))}
                  style={{ width: 40, height: 34, border: '1px solid var(--color-line)', borderRadius: 8, padding: 2 }}
                />
                <input
                  className="input"
                  placeholder="例如 #F5A623（暖橙）"
                  value={form.headerColor}
                  onChange={(e) => setForm((p) => ({ ...p, headerColor: e.target.value }))}
                />
                {form.headerColor && (
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => setForm((p) => ({ ...p, headerColor: '' }))}
                  >
                    继承
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Logo Upload */}
          <div className="field">
            <label>企业 Logo</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input"
                placeholder="/api/v1/public/site-assets/... 或 https://..."
                value={form.logoUrl}
                onChange={(e) => setForm((p) => ({ ...p, logoUrl: e.target.value }))}
              />
              <label className="btn btn-soft btn-sm" style={{ cursor: 'pointer', flexShrink: 0 }}>
                <Upload size={13} /> {uploadingSlot === 'logo' ? '上传中…' : '上传 Logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    void handleImageUpload('logo', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {/* Top Notice & Opening Message */}
          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label>顶部置顶公告</label>
              <label style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.showNoticeBanner}
                  onChange={(e) => setForm((p) => ({ ...p, showNoticeBanner: e.target.checked }))}
                />
                显示公告
              </label>
            </div>
            <textarea
              className="textarea"
              rows={2}
              value={form.noticeText}
              onChange={(e) => setForm((p) => ({ ...p, noticeText: e.target.value }))}
            />
          </div>

          <div className="field">
            <label>首条欢迎消息</label>
            <textarea
              className="textarea"
              rows={3}
              placeholder="例如：您好！欢迎光临，我们为您提供 ==精密装备定制== 方案，请拨打 ==400-800-8820== 免费获取方案。"
              value={form.openingMessage}
              onChange={(e) => setForm((p) => ({ ...p, openingMessage: e.target.value }))}
            />
          </div>

          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label>快捷问题胶囊</label>
              <label style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.showQuickPromptsBar}
                  onChange={(e) => setForm((p) => ({ ...p, showQuickPromptsBar: e.target.checked }))}
                />
                显示胶囊条
              </label>
            </div>
            <textarea
              className="textarea"
              rows={2}
              placeholder={'可以介绍下你们的产品么?\n你们是怎么收费的呢?\n现在有优惠活动么?'}
              value={quickPromptsText}
              onChange={(e) => setQuickPromptsText(e.target.value)}
            />
          </div>

          {/* Inline Phone Bar & Status Tip & Powered By */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label>常驻极速留电栏（按钮文案）</label>
                <label style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.showInlinePhoneBar}
                    onChange={(e) => setForm((p) => ({ ...p, showInlinePhoneBar: e.target.checked }))}
                  />
                  启用
                </label>
              </div>
              <input
                className="input"
                value={form.inlinePhoneButtonText}
                onChange={(e) => setForm((p) => ({ ...p, inlinePhoneButtonText: e.target.value }))}
              />
            </div>
            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label>底部技术支持署名（白标可配）</label>
                <label style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={form.showPoweredBy}
                    onChange={(e) => setForm((p) => ({ ...p, showPoweredBy: e.target.checked }))}
                  />
                  显示
                </label>
              </div>
              <input
                className="input"
                placeholder="留空使用平台默认文案"
                value={form.poweredByText}
                onChange={(e) => setForm((p) => ({ ...p, poweredByText: e.target.value }))}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12.5 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.soundEnabledDefault}
                onChange={(e) => setForm((p) => ({ ...p, soundEnabledDefault: e.target.checked }))}
              />
              默认开启新消息提示音
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.showStatusTip}
                onChange={(e) => setForm((p) => ({ ...p, showStatusTip: e.target.checked }))}
              />
              显示会话状态轻提示条
            </label>
          </div>

          {/* Right Brand Sidebar Config */}
          <div style={{ borderTop: '1px solid var(--color-line)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13.5 }}>右侧企业品牌名片栏（桌面端显示）</strong>
              <label style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.showSidebar}
                  onChange={(e) => setForm((p) => ({ ...p, showSidebar: e.target.checked }))}
                />
                显示右侧品牌栏
              </label>
            </div>

            <div className="field">
              <label>企业简介与核心优势</label>
              <textarea
                className="textarea"
                rows={3}
                value={form.companyIntro}
                onChange={(e) => setForm((p) => ({ ...p, companyIntro: e.target.value }))}
              />
            </div>

            {/* Carousel Slides */}
            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label>右侧品牌形象 / 宣传海报轮播（最多 5 张）</label>
                {form.sidebarSlides.length < 5 && (
                  <label className="btn btn-soft btn-sm" style={{ cursor: 'pointer' }}>
                    <ImageIcon size={13} /> {uploadingSlot === 'slide' ? '上传中…' : '上传海报图'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        void handleImageUpload('slide', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
              {form.sidebarSlides.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                  {form.sidebarSlides.map((slide: ChatSidebarSlide, idx: number) => (
                    <div
                      key={slide.id || idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: 8,
                        borderRadius: 8,
                        border: '1px solid var(--color-line)',
                        background: '#FAFBFD',
                      }}
                    >
                      <img
                        src={slide.imageUrl}
                        alt=""
                        style={{ width: 44, height: 36, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--color-line)' }}
                      />
                      <input
                        className="input"
                        placeholder="图片说明（选填）"
                        value={slide.caption || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setForm((p) => {
                            const next = [...p.sidebarSlides];
                            next[idx] = { ...next[idx], caption: val };
                            return { ...p, sidebarSlides: next };
                          });
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            sidebarSlides: p.sidebarSlides.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* WeChat QR */}
            <div className="field">
              <label>顾问微信二维码（选填，展示在右侧名片栏）</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  className="input"
                  placeholder="上传二维码图片或填写 URL"
                  value={form.wechatQrUrl}
                  onChange={(e) => setForm((p) => ({ ...p, wechatQrUrl: e.target.value }))}
                />
                <label className="btn btn-soft btn-sm" style={{ cursor: 'pointer', flexShrink: 0 }}>
                  <Upload size={13} /> {uploadingSlot === 'qr' ? '上传中…' : '上传微信码'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      void handleImageUpload('qr', e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12.5 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.showSidebarHotline}
                  onChange={(e) => setForm((p) => ({ ...p, showSidebarHotline: e.target.checked }))}
                />
                右侧显示热线一键拨打卡
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.showSidebarFaqs}
                  onChange={(e) => setForm((p) => ({ ...p, showSidebarFaqs: e.target.checked }))}
                />
                右侧自动展示本站热门 FAQ
              </label>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 6 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saveConfigMutation.isPending}
              onClick={() => saveConfigMutation.mutate()}
            >
              <Save size={15} /> {saveConfigMutation.isPending ? '保存中…' : '保存独立对话页配置'}
            </button>
          </div>
        </div>

        {/* Live Compact Preview Card */}
        <div
          style={{
            border: '1px solid var(--color-line)',
            borderRadius: 12,
            overflow: 'hidden',
            background: '#F1F5F9',
            position: 'sticky',
            top: 12,
          }}
        >
          <div
            style={{
              padding: '9px 12px',
              background: '#fff',
              borderBottom: '1px solid var(--color-line)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <span>所见即所得缩略预览</span>
            <a
              href={resolvedUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--color-brand)', textDecoration: 'none', fontSize: 11.5 }}
            >
              真机全屏打开 ↗
            </a>
          </div>
          <div style={{ padding: 12 }}>
            <div
              style={{
                background: '#fff',
                borderRadius: 10,
                overflow: 'hidden',
                boxShadow: '0 8px 24px rgba(15,23,42,.10)',
                border: '1px solid rgba(15,23,42,.06)',
              }}
            >
              <div
                style={{
                  background: previewBrand,
                  color: previewHeaderFg,
                  padding: '9px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 999,
                    background: 'rgba(255,255,255,.92)',
                    color: previewBrand,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 800,
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  {form.logoUrl ? (
                    <img src={form.logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    site.name.slice(0, 1)
                  )}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {form.headerTitle || `${site.name}正在为您服务`}
                  </div>
                  {form.hotlinePhone && <div style={{ fontSize: 10, opacity: 0.9 }}>{form.hotlinePhone}</div>}
                </div>
              </div>

              <div style={{ display: 'flex', minHeight: 240 }}>
                <div style={{ flex: 1, padding: 10, display: 'flex', flexDirection: 'column', gap: 7, background: '#FAFBFC' }}>
                  {form.showNoticeBanner && (
                    <div
                      style={{
                        background: '#fff',
                        border: '1px solid #E5EAF2',
                        borderRadius: 6,
                        padding: '6px 8px',
                        fontSize: 10,
                        color: '#475569',
                        lineHeight: 1.45,
                      }}
                    >
                      {(form.noticeText || '').replace(/==/g, '').slice(0, 68)}
                    </div>
                  )}
                  <div
                    style={{
                      background: '#EFF2F7',
                      borderRadius: 7,
                      padding: '7px 9px',
                      fontSize: 10.5,
                      color: '#111827',
                      lineHeight: 1.5,
                    }}
                  >
                    {(form.openingMessage || site.welcome || '').replace(/==|\*\*/g, '').slice(0, 88)}
                  </div>
                  <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {form.showInlinePhoneBar && (
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <div
                          style={{
                            display: 'inline-flex',
                            border: '1px solid #D8E0EB',
                            borderRadius: 5,
                            overflow: 'hidden',
                            fontSize: 10,
                          }}
                        >
                          <span style={{ padding: '3px 7px', color: '#94A3B8', background: '#fff' }}>
                            {form.inlinePhonePlaceholder || '输入电话号码'}
                          </span>
                          <span style={{ padding: '3px 7px', background: previewBrand, color: '#fff', fontWeight: 600 }}>
                            {form.inlinePhoneButtonText || '电话联系'}
                          </span>
                        </div>
                      </div>
                    )}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        borderTop: '1px solid #E5EAF2',
                        paddingTop: 6,
                      }}
                    >
                      <span style={{ fontSize: 9.5, color: '#94A3B8' }}>
                        {form.showPoweredBy ? form.poweredByText || '猎看Agent客服提供支持' : ''}
                      </span>
                      <span
                        style={{
                          padding: '3px 10px',
                          borderRadius: 5,
                          background: previewBrand,
                          color: '#fff',
                          fontSize: 10,
                          fontWeight: 600,
                        }}
                      >
                        发送
                      </span>
                    </div>
                  </div>
                </div>

                {form.showSidebar && (
                  <div
                    style={{
                      width: 104,
                      borderLeft: '1px solid #E5EAF2',
                      padding: 9,
                      background: '#fff',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 7,
                      textAlign: 'center',
                    }}
                  >
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        background: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        fontWeight: 700,
                        color: previewBrand,
                        fontSize: 14,
                      }}
                    >
                      {form.sidebarSlides[0]?.imageUrl || form.logoUrl ? (
                        <img
                          src={form.sidebarSlides[0]?.imageUrl || form.logoUrl}
                          alt=""
                          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        />
                      ) : (
                        site.name.slice(0, 2)
                      )}
                    </div>
                    <div style={{ width: 12, height: 4, borderRadius: 99, background: previewBrand }} />
                    <div style={{ fontSize: 9.5, color: '#475569', lineHeight: 1.45, textAlign: 'left' }}>
                      {(form.companyIntro || '').slice(0, 56)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Custom Standalone Chat Domain Binding */}
      <div
        style={{
          border: '1px solid var(--color-line)',
          borderRadius: 12,
          padding: 16,
          background: '#fff',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>独立客服自定义域名绑定</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span style={{ color: 'var(--color-sub)' }}>CNAME 目标：</span>
            <code style={{ padding: '2px 6px', background: '#F1F5F9', borderRadius: 5 }}>{cnameTarget}</code>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => copyText(cnameTarget, 'CNAME 目标已复制')}
            >
              <Copy size={12} /> 复制
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            className="select"
            style={{ width: 106 }}
            value={newProtocol}
            onChange={(e) => setNewProtocol(e.target.value === 'http' ? 'http' : 'https')}
          >
            <option value="https">https://</option>
            <option value="http">http://</option>
          </select>
          <input
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="输入要绑定的独立客服域名，例如 kf.brand.com"
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!newDomain.trim() || addDomainMutation.isPending}
            onClick={() => addDomainMutation.mutate()}
          >
            <Plus size={14} /> 绑定域名
          </button>
        </div>

        {domains.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {domains.map((dom) => {
              const st = DNS_STATUS_META[dom.verificationStatus] || DNS_STATUS_META.pending;
              return (
                <div
                  key={dom.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--color-line)',
                    background: '#FAFBFD',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <code style={{ fontSize: 13, fontWeight: 600 }}>
                      {dom.protocol}://{dom.domain}
                    </code>
                    {dom.isPrimary && <span className="badge badge-blue">主域名</span>}
                    <span className={`badge ${st.cls}`}>{st.label}</span>
                    {dom.lastError && (
                      <span style={{ fontSize: 11.5, color: '#B45309' }}>{dom.lastError}</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      disabled={verifyDomainMutation.isPending}
                      onClick={() => verifyDomainMutation.mutate(dom.id)}
                    >
                      <RefreshCw size={12} /> 检测 DNS
                    </button>
                    {!dom.isPrimary && (
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => setPrimaryDomainMutation.mutate(dom.id)}
                      >
                        <Star size={12} /> 设为主域
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => deleteDomainMutation.mutate(dom.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            fontSize: 12.5,
            color: 'var(--color-sub)',
            paddingTop: 6,
            borderTop: '1px dashed var(--color-line)',
          }}
        >
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.forcePrimaryDomain}
                onChange={(e) => setForm((p) => ({ ...p, forcePrimaryDomain: e.target.checked }))}
              />
              访问默认路径 /chat/{site.siteKey} 时自动跳转主客服域名（保留来源参数）
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.allowPlatformPathAccess}
                onChange={(e) => setForm((p) => ({ ...p, allowPlatformPathAccess: e.target.checked }))}
              />
              允许通过平台默认路径访问
            </label>
          </div>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            disabled={saveConfigMutation.isPending}
            onClick={() => saveConfigMutation.mutate()}
          >
            <Save size={13} /> {saveConfigMutation.isPending ? '保存中…' : '保存域名访问策略'}
          </button>
        </div>
      </div>
    </div>
  );
}
