import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import {
  apiFetch,
  DisabledPortalAction,
  FaqAutomationSettings,
  FaqPortalThemeItem,
  SiteFaqConfig,
  SiteFaqDomainInfo,
  SiteItem,
} from '../lib/api';

interface SiteFaqPortalTabProps {
  site: SiteItem;
  onToast: (msg: string) => void;
  onRefreshSites: () => void;
}

const DNS_STATUS_META: Record<string, { label: string; cls: string }> = {
  verified: { label: 'DNS 已生效', cls: 'badge-green' },
  pending: { label: '待检测解析', cls: 'badge-amber' },
  failed: { label: '解析未命中', cls: 'badge-gray' },
};

export function SiteFaqPortalTab({ site, onToast, onRefreshSites }: SiteFaqPortalTabProps) {
  const queryClient = useQueryClient();

  const { data: platformData } = useQuery({
    queryKey: ['faq-settings'],
    queryFn: () => apiFetch<{ settings: FaqAutomationSettings }>('/api/v1/faqs/settings'),
  });

  const {
    data: siteFaqData,
    refetch: refetchSiteFaq,
    isError: isFaqError,
    error: faqError,
  } = useQuery({
    queryKey: ['site-faq-config', site.id],
    queryFn: () =>
      apiFetch<{
        siteId: string;
        siteKey: string;
        siteName: string;
        cnameTarget: string;
        faqConfig: SiteFaqConfig;
        domains: SiteFaqDomainInfo[];
      }>(`/api/v1/sites/${site.id}/faq-config`),
  });

  const { data: themesData } = useQuery({
    queryKey: ['faq-portal-themes'],
    queryFn: () => apiFetch<{ items: FaqPortalThemeItem[] }>('/api/v1/releases/faq-portal/themes'),
  });

  const [form, setForm] = useState<SiteFaqConfig | null>(null);
  const [newDomain, setNewDomain] = useState('');
  const [newProtocol, setNewProtocol] = useState<'https' | 'http'>('https');
  const [showTlsGuide, setShowTlsGuide] = useState(false);
  const [showCustomCss, setShowCustomCss] = useState(false);

  useEffect(() => {
    setNewDomain('');
    setShowTlsGuide(false);
    setShowCustomCss(false);
  }, [site.id]);

  useEffect(() => {
    if (siteFaqData?.faqConfig) {
      setForm(siteFaqData.faqConfig);
    } else if (site.faqConfig) {
      setForm(site.faqConfig);
    }
  }, [site.id, siteFaqData?.faqConfig]);

  const domains = siteFaqData?.domains || site.faqDomains || [];
  const primaryDomain = domains.find((d) => d.isPrimary) || domains[0] || null;
  const cnameTarget = siteFaqData?.cnameTarget || platformData?.settings?.cnameTarget || 'faq-edge.yourcompany.com';
  const themes = themesData?.items || [];
  const platformModuleOff = platformData?.settings?.moduleEnabled === false;
  const platformPortalOff = platformData?.settings?.publicPortalEnabled === false;

  const invalidate = () => {
    refetchSiteFaq();
    queryClient.invalidateQueries({ queryKey: ['sites'] });
    queryClient.invalidateQueries({ queryKey: ['faq-portal-themes'] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    onRefreshSites();
  };

  const reenablePlatformMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/v1/faqs/settings', {
        method: 'PUT',
        body: JSON.stringify({ moduleEnabled: true, publicPortalEnabled: true }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['faq-settings'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      onToast('已重新开启平台级 FAQ 模块与前台开关');
    },
    onError: (err: Error) => onToast(`开启失败：${err.message}`),
  });

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/sites/${site.id}/faq-config`, {
        method: 'PATCH',
        body: JSON.stringify(form),
      }),
    onSuccess: () => {
      invalidate();
      onToast('站点 FAQ 前台、跳转策略与主题配置已保存');
    },
    onError: (err: Error) => onToast(`保存失败：${err.message}`),
  });

  const addDomainMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/sites/${site.id}/faq-domains`, {
        method: 'POST',
        body: JSON.stringify({
          domain: newDomain.trim(),
          protocol: newProtocol,
          isPrimary: domains.length === 0,
        }),
      }),
    onSuccess: () => {
      setNewDomain('');
      invalidate();
      onToast('自定义 FAQ 域名已绑定，请在 DNS 服务商添加 CNAME 记录后点击检测');
    },
    onError: (err: Error) => onToast(`绑定失败：${err.message}`),
  });

  const verifyDomainMutation = useMutation({
    mutationFn: (domainId: string) =>
      apiFetch<{ verified: boolean; item: SiteFaqDomainInfo }>(
        `/api/v1/sites/${site.id}/faq-domains/${domainId}/verify`,
        { method: 'POST', body: '{}' },
      ),
    onSuccess: (res) => {
      invalidate();
      onToast(
        res.verified
          ? `DNS 核验通过：${res.item.domain} 已指向目标地址`
          : `DNS 暂未命中：${res.item.lastError || '请确认解析已生效'}`,
      );
    },
    onError: (err: Error) => onToast(`检测失败：${err.message}`),
  });

  const setPrimaryMutation = useMutation({
    mutationFn: (domainId: string) =>
      apiFetch(`/api/v1/sites/${site.id}/faq-domains/${domainId}/set-primary`, {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: () => {
      invalidate();
      onToast('已切换为本站 FAQ 主域名');
    },
    onError: (err: Error) => onToast(`设置失败：${err.message}`),
  });

  const deleteDomainMutation = useMutation({
    mutationFn: (domainId: string) =>
      apiFetch(`/api/v1/sites/${site.id}/faq-domains/${domainId}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidate();
      onToast('已解绑自定义 FAQ 域名');
    },
    onError: (err: Error) => onToast(`解绑失败：${err.message}`),
  });

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(
      () => onToast(`已复制${label}`),
      () => onToast('复制失败，请手动选中复制'),
    );
  };

  if (!form) {
    if (isFaqError) {
      return (
        <div
          style={{
            padding: 16,
            borderRadius: 10,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span>
            加载站点 FAQ 配置失败：{faqError instanceof Error ? faqError.message : '网络异常'}
          </span>
          <button type="button" className="btn btn-sm" onClick={() => void refetchSiteFaq()}>
            <RefreshCw size={12} /> 重试
          </button>
        </div>
      );
    }
    return <div style={{ padding: 20, color: 'var(--color-sub)' }}>正在加载站点 FAQ 配置…</div>;
  }

  const defaultBase = `/faq/site/${site.siteKey}`;
  const previewBase = primaryDomain ? `${primaryDomain.protocol}://${primaryDomain.domain}` : defaultBase;
  const aiThemePrompt = `请使用 omnidesk-admin Skill 帮我迭代改造站点「${site.name}」(siteId=${site.id}, siteKey=${site.siteKey}) 的 FAQ 前台 UI（首页 / 列表页 / 详情页）：
1. 先执行 \`omnidesk auth status --json\` 与 \`omnidesk faq-portal themes --json\` 核对连接和主题列表。
2. 执行 \`omnidesk faq-portal pull --theme ${form.themeKey || 'default'} --out ./faq-ui-${site.siteKey} --json\` 拉取当前模板到本地目录。
3. 参照 \`references/faq-portal-ui-workflow.md\` 改造首页(home.hbs)、列表页(list.hbs)、详情页(detail.hbs)与样式(assets/portal.css)，保持 SEO/GEO 区块完整。
4. 执行 \`omnidesk web deploy --target faq-portal --theme ${form.themeKey || 'default'} --dir ./faq-ui-${site.siteKey} --dry-run --json\` 预检，通过后正式发版上线并验收。`;

  const caddySnippet = `{
  on_demand_tls {
    ask http://127.0.0.1:8788/api/v1/public/faq-domain/allow-tls
  }
}

https:// {
  tls {
    on_demand
  }
  reverse_proxy 127.0.0.1:8788 {
    header_up Host {http.request.host}
    header_up X-Forwarded-Proto https
  }
}`;

  const nginxSnippet = `server {
  listen 443 ssl http2;
  server_name ${primaryDomain?.domain || 'help.your-client.com'};
  ssl_certificate     /etc/ssl/certs/${primaryDomain?.domain || 'help.your-client.com'}.pem;
  ssl_certificate_key /etc/ssl/private/${primaryDomain?.domain || 'help.your-client.com'}.key;

  location / {
    proxy_pass http://127.0.0.1:8788;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {(platformModuleOff || platformPortalOff) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 14px',
            borderRadius: 10,
            background: '#fff7ed',
            border: '1px solid #fed7aa',
            color: '#9a3412',
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={16} />
            <span>
              {platformModuleOff
                ? '平台级「FAQ 模块总开关」当前处于关闭状态，所有站点前台与自动沉淀均已暂停。'
                : '平台级「前台公开 FAQ 页面开关」当前处于关闭状态，单站前台暂不对外开放。'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={reenablePlatformMutation.isPending}
            onClick={() => reenablePlatformMutation.mutate()}
          >
            一键重新开启全局 FAQ
          </button>
        </div>
      )}

      {/* Section 1: Switches & Disabled Fallback */}
      <div style={{ border: '1px solid var(--color-line)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <strong style={{ fontSize: 14 }}>1. 本站 FAQ 模块与前台开关</strong>
          <div style={{ display: 'flex', gap: 6 }}>
            <a className="btn btn-sm" href={defaultBase} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
              <ExternalLink size={12} /> 默认路径首页
            </a>
            <a className="btn btn-sm" href={`${defaultBase}/list`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
              列表页
            </a>
            {primaryDomain && (
              <a className="btn btn-sm btn-primary" href={previewBase} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
                <Globe size={12} /> 访问主域名
              </a>
            )}
          </div>
        </div>

        <div className="grid-2">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 10, border: '1px solid var(--color-line)', borderRadius: 9, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.faqEnabled}
              onChange={(e) => setForm({ ...form, faqEnabled: e.target.checked })}
            />
            <span style={{ fontWeight: 600, fontSize: 13 }}>启用本站 FAQ 能力</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 10, border: '1px solid var(--color-line)', borderRadius: 9, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.portalEnabled}
              onChange={(e) => setForm({ ...form, portalEnabled: e.target.checked })}
            />
            <span style={{ fontWeight: 600, fontSize: 13 }}>开放本站前台 FAQ 页面</span>
          </label>
        </div>

        <div style={{ padding: 12, borderRadius: 10, background: 'var(--color-wash)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600 }}>前台未开放（关闭）时的处理策略</div>
          <div className="grid-2">
            <div>
              <label className="field-label">关闭响应动作</label>
              <select
                className="select"
                value={form.disabledAction}
                onChange={(e) => setForm({ ...form, disabledAction: e.target.value as DisabledPortalAction })}
              >
                <option value="not_found">返回 404（禁止搜索引擎收录）</option>
                <option value="redirect">跳转到其他域名 / 外部帮助中心（301/302）</option>
                <option value="maintenance">显示品牌化「暂未开放」提示页（HTTP 503）</option>
              </select>
            </div>
            {form.disabledAction === 'redirect' && (
              <div>
                <label className="field-label">重定向状态码</label>
                <select
                  className="select"
                  value={String(form.redirectStatus)}
                  onChange={(e) => setForm({ ...form, redirectStatus: Number(e.target.value) === 301 ? 301 : 302 })}
                >
                  <option value="302">302 临时跳转（推荐，方便后续随时重开）</option>
                  <option value="301">301 永久跳转（将权重转移至目标域名）</option>
                </select>
              </div>
            )}
          </div>
          {form.disabledAction === 'redirect' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div>
                <label className="field-label">跳转目标域名 / URL *</label>
                <input
                  className="input"
                  value={form.redirectUrl}
                  onChange={(e) => setForm({ ...form, redirectUrl: e.target.value })}
                  placeholder="例如：https://help.client-site.com 或 https://www.client-site.com/support"
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--color-sub)' }}>
                <input
                  type="checkbox"
                  checked={form.preservePathOnRedirect}
                  onChange={(e) => setForm({ ...form, preservePathOnRedirect: e.target.checked })}
                />
                <span>跳转时透传原路径与查询参数（例如 /p/slug → 目标域名/p/slug）</span>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Section 2: Custom Domain Binding & DNS Wizard */}
      <div style={{ border: '1px solid var(--color-line)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <strong style={{ fontSize: 14 }}>2. 独立前台 FAQ 域名绑定</strong>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 9,
            background: '#f8fafc',
            border: '1px dashed #cbd5e1',
            fontSize: 12.5,
          }}
        >
          <div>
            DNS 接入指引：请添加 <strong>CNAME</strong> 记录指向目标主机名{' '}
            <code style={{ padding: '2px 6px', background: '#e2e8f0', borderRadius: 5 }}>{cnameTarget}</code>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => copyText(cnameTarget, 'CNAME 目标值')}>
            <Copy size={12} /> 复制 CNAME 目标
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 220 }}
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            placeholder="输入要绑定的域名，例如 help.brand-a.com"
          />
          <select
            className="select"
            style={{ width: 110 }}
            value={newProtocol}
            onChange={(e) => setNewProtocol(e.target.value as 'https' | 'http')}
          >
            <option value="https">HTTPS</option>
            <option value="http">HTTP</option>
          </select>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!newDomain.trim() || addDomainMutation.isPending}
            onClick={() => addDomainMutation.mutate()}
          >
            <Plus size={14} /> 绑定域名
          </button>
        </div>

        {domains.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {domains.map((d) => {
              const st = DNS_STATUS_META[d.verificationStatus] || DNS_STATUS_META.pending;
              return (
                <div
                  key={d.id}
                  style={{
                    border: '1px solid var(--color-line)',
                    borderRadius: 10,
                    padding: '10px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13.5 }}>{d.protocol}://{d.domain}</strong>
                      {d.isPrimary && <span className="badge badge-blue">主域名</span>}
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </div>
                    {d.lastError && (
                      <div style={{ fontSize: 11.5, color: '#b45309' }}>{d.lastError}</div>
                    )}
                    {d.resolvedTargets.length > 0 && (
                      <div style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>
                        当前解析：{d.resolvedTargets.join(', ')}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={verifyDomainMutation.isPending}
                      onClick={() => verifyDomainMutation.mutate(d.id)}
                    >
                      <RefreshCw size={12} /> 检测 DNS
                    </button>
                    {!d.isPrimary && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setPrimaryMutation.mutate(d.id)}
                      >
                        <Star size={12} /> 设为主域
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="解绑域名"
                      onClick={() => deleteDomainMutation.mutate(d.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ fontSize: 12.5, color: 'var(--color-sub)' }}>
            暂未绑定自定义域名，当前可通过默认路径 <code>{defaultBase}</code> 访问本站 FAQ。
          </div>
        )}

        <div className="grid-2">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={form.allowDefaultPathAccess}
              onChange={(e) => setForm({ ...form, allowDefaultPathAccess: e.target.checked })}
            />
            <span>允许通过系统默认路径（/faq/site/{site.siteKey}）访问</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={form.forcePrimaryDomain}
              onChange={(e) => setForm({ ...form, forcePrimaryDomain: e.target.checked })}
            />
            <span>绑定主域名后，自动 301 重定向副域名与默认路径至主域名</span>
          </label>
        </div>

        <div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowTlsGuide((v) => !v)}
          >
            {showTlsGuide ? '收起 HTTPS 证书反代配置模板' : '查看 Caddy 自动 HTTPS / Nginx SSL 反代配置模板'}
          </button>
          {showTlsGuide && (
            <div className="grid-2" style={{ marginTop: 10 }}>
              <div style={{ border: '1px solid var(--color-line)', borderRadius: 9, padding: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ fontSize: 12 }}>方案 A：Caddy 自动签发证书（推荐）</strong>
                  <button type="button" className="btn btn-sm" onClick={() => copyText(caddySnippet, 'Caddyfile')}>
                    <Copy size={11} /> 复制
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>{caddySnippet}</pre>
              </div>
              <div style={{ border: '1px solid var(--color-line)', borderRadius: 9, padding: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ fontSize: 12 }}>方案 B：Nginx 手动证书反代</strong>
                  <button type="button" className="btn btn-sm" onClick={() => copyText(nginxSnippet, 'Nginx SSL 配置')}>
                    <Copy size={11} /> 复制
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>{nginxSnippet}</pre>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Section 3: Brand, SEO & CLI UI Theme */}
      <div style={{ border: '1px solid var(--color-line)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <strong style={{ fontSize: 14 }}>3. 品牌白标、SEO 与 CLI 主题 UI 绑定</strong>
          <button
            type="button"
            className="btn btn-sm btn-soft"
            onClick={() => copyText(aiThemePrompt, 'AI 改造 FAQ UI 提示词')}
          >
            <Sparkles size={12} /> 复制 AI 改造本站 FAQ UI 提示词
          </button>
        </div>

        <div className="grid-2">
          <div>
            <label className="field-label">前台 UI 主题包</label>
            <select
              className="select"
              value={form.themeKey}
              onChange={(e) => setForm({ ...form, themeKey: e.target.value })}
            >
              {themes.length === 0 && <option value="default">default · AIChat 经典帮助中心</option>}
              {themes.map((t) => (
                <option key={t.themeKey} value={t.themeKey}>
                  {t.themeKey} · {t.name}
                </option>
              ))}
              {form.themeKey && !themes.some((t) => t.themeKey === form.themeKey) && (
                <option value={form.themeKey}>{form.themeKey}（自定义主题）</option>
              )}
            </select>
          </div>
          <div>
            <label className="field-label">列表页每页条数</label>
            <input
              className="input"
              type="number"
              min={6}
              max={50}
              value={form.pageSize}
              onChange={(e) => setForm({ ...form, pageSize: Number(e.target.value) || 12 })}
            />
          </div>
        </div>

        <div className="grid-2">
          <div>
            <label className="field-label">帮助中心标题</label>
            <input
              className="input"
              value={form.portalTitle}
              onChange={(e) => setForm({ ...form, portalTitle: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">「返回官网」跳转链接</label>
            <input
              className="input"
              value={form.homeUrl}
              onChange={(e) => setForm({ ...form, homeUrl: e.target.value })}
              placeholder="https://www.example.com"
            />
          </div>
        </div>

        <div>
          <label className="field-label">首页 Hero 副标题</label>
          <input
            className="input"
            value={form.portalSubtitle}
            onChange={(e) => setForm({ ...form, portalSubtitle: e.target.value })}
          />
        </div>

        <div className="grid-2">
          <div>
            <label className="field-label">品牌 Logo URL（选填）</label>
            <input
              className="input"
              value={form.logoUrl}
              onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
              placeholder="https://cdn.example.com/logo.svg"
            />
          </div>
          <div>
            <label className="field-label">页脚版权声明</label>
            <input
              className="input"
              value={form.footerText}
              onChange={(e) => setForm({ ...form, footerText: e.target.value })}
            />
          </div>
        </div>

        <div>
          <label className="field-label">默认 SEO Description</label>
          <input
            className="input"
            value={form.seoDescription}
            onChange={(e) => setForm({ ...form, seoDescription: e.target.value })}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label className="field-label" style={{ marginBottom: 0 }}>
              顶部自定义导航链接（最多 6 条）
            </label>
            {(form.headerLinks || []).length < 6 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  setForm({
                    ...form,
                    headerLinks: [
                      ...(form.headerLinks || []),
                      { label: '产品文档', url: form.homeUrl || 'https://www.example.com', external: true },
                    ],
                  })
                }
              >
                <Plus size={12} /> 添加导航链接
              </button>
            )}
          </div>
          {(form.headerLinks || []).map((link, idx) => (
            <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input"
                style={{ width: 150 }}
                value={link.label}
                placeholder="导航名称"
                onChange={(e) => {
                  const next = [...form.headerLinks];
                  next[idx] = { ...next[idx], label: e.target.value };
                  setForm({ ...form, headerLinks: next });
                }}
              />
              <input
                className="input"
                style={{ flex: 1 }}
                value={link.url}
                placeholder="https://..."
                onChange={(e) => {
                  const next = [...form.headerLinks];
                  next[idx] = { ...next[idx], url: e.target.value };
                  setForm({ ...form, headerLinks: next });
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                title="删除"
                onClick={() =>
                  setForm({
                    ...form,
                    headerLinks: form.headerLinks.filter((_, i) => i !== idx),
                  })
                }
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 13 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={form.includeGlobalFaqs}
              onChange={(e) => setForm({ ...form, includeGlobalFaqs: e.target.checked })}
            />
            <span>展示「全部站点通用」FAQ</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={form.embedWidget}
              onChange={(e) => setForm({ ...form, embedWidget: e.target.checked })}
            />
            <span>在 FAQ 页面自动挂载本站 AI 客服浮窗</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={form.seoRobotsIndex}
              onChange={(e) => setForm({ ...form, seoRobotsIndex: e.target.checked })}
            />
            <span>允许搜索引擎收录（SEO Index）</span>
          </label>
        </div>

        <div>
          <button type="button" className="btn btn-sm" onClick={() => setShowCustomCss((v) => !v)}>
            {showCustomCss ? '收起自定义 CSS' : '展开自定义 CSS'}
          </button>
          {showCustomCss && (
            <textarea
              className="textarea"
              rows={4}
              style={{ marginTop: 8, fontFamily: 'ui-monospace, monospace', fontSize: 12 }}
              value={form.customCss}
              onChange={(e) => setForm({ ...form, customCss: e.target.value })}
              placeholder="/* 示例：微调背景色或卡片圆角 */\n.od-hero-card { border-radius: 24px; }"
            />
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4 }}>
          <div style={{ fontSize: 12, color: 'var(--color-sub)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={13} color="var(--status-green)" />
            <span>三页完整结构：首页 / 列表页 / 详情页（自动附带 Sitemap、robots.txt、llms.txt）</span>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saveConfigMutation.isPending}
            onClick={() => saveConfigMutation.mutate()}
          >
            <Save size={15} /> {saveConfigMutation.isPending ? '保存中…' : '保存 FAQ 前台配置'}
          </button>
        </div>
      </div>
    </div>
  );
}
