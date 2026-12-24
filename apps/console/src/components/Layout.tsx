import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  MessageSquare,
  Globe,
  BookOpen,
  ExternalLink,
  Bot,
  Sparkles,
  Settings,
  UserPlus,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { ActorInfo, apiFetch, HealthStatus, OverviewResponse, setStoredToken } from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

interface SubTabItem {
  path: string;
  label: string;
  badge?: number | string;
  badgeWarn?: boolean;
}

interface NavSectionGroup {
  key: string;
  title: string;
  defaultPath: string;
  matchPaths: string[];
  isGlobal?: boolean;
  tabs: SubTabItem[];
  extraLink?: { label: string; href: string };
}

interface LayoutProps {
  children: React.ReactNode;
  toolbarActions?: React.ReactNode;
  fullHeight?: boolean;
}

export function Layout({ children, toolbarActions, fullHeight }: LayoutProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { sites, selectedSiteId, selectedSite, setSelectedSiteId } = useSiteContext();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  const { data: meData } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ actor: ActorInfo | null }>('/api/v1/auth/me'),
    staleTime: 60_000,
  });

  const { data: overview } = useQuery({
    queryKey: ['overview-counts', selectedSiteId],
    queryFn: () =>
      apiFetch<OverviewResponse>(
        `/api/v1/dashboard/overview?range=7d${
          selectedSiteId !== 'all' ? `&siteId=${encodeURIComponent(selectedSiteId)}` : ''
        }`,
      ),
    refetchInterval: 15_000,
  });

  const { data: health } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => apiFetch<HealthStatus>('/api/health'),
    refetchInterval: 20_000,
  });

  const counts = overview?.summaryCounts;
  const moduleFlags = overview?.moduleFlags;
  const faqModuleEnabled = moduleFlags?.faqModuleEnabled !== false;
  const hideFaqMenu = !faqModuleEnabled && Boolean(moduleFlags?.faqHideMenuWhenDisabled);
  const allHealthy = health?.status === 'ok' && health?.dependencies?.aiEngine === 'ok';
  const actorName = meData?.actor?.name || '管理员';
  const canAccessCli = meData?.actor?.role !== 'agent';
  const isGlobalPlatformPage = pathname === '/cli' || pathname === '/users';

  const buildScopedPath = (targetPath: string, isGlobal = false) => {
    if (isGlobal || selectedSiteId === 'all') return targetPath;
    return `${targetPath}?siteId=${encodeURIComponent(selectedSiteId)}`;
  };

  const navGroups: NavSectionGroup[] = [
    {
      key: 'overview',
      title: '总览看板',
      defaultPath: '/',
      matchPaths: ['/', '/analytics'],
      tabs: [
        { path: '/', label: '运营总览' },
        {
          path: '/analytics',
          label: '质检分析',
          badge: (counts?.knowledgeGaps ?? 0) > 0 ? counts!.knowledgeGaps : undefined,
          badgeWarn: (counts?.knowledgeGaps ?? 0) > 0,
        },
      ],
    },
    {
      key: 'inbox',
      title: '会话协同',
      defaultPath: '/inbox',
      matchPaths: ['/inbox'],
      tabs: [],
    },
    {
      key: 'leads',
      title: '线索管理',
      defaultPath: '/leads',
      matchPaths: ['/leads'],
      tabs: [],
    },
    {
      key: 'sites',
      title: '站点接入',
      defaultPath: '/sites',
      matchPaths: ['/sites', '/sandbox'],
      tabs: [
        { path: '/sites', label: '站点配置', badge: counts?.totalSites },
        { path: '/sandbox', label: '嵌入沙盒' },
      ],
    },
    {
      key: 'knowledge',
      title: '知识中心',
      defaultPath: '/knowledge',
      matchPaths: ['/knowledge', '/faqs', '/keywords'],
      tabs: [
        { path: '/knowledge', label: '知识管理', badge: counts?.totalKnowledgeSources },
        ...(!hideFaqMenu || pathname === '/faqs'
          ? [
              {
                path: '/faqs',
                label: 'FAQ 中心',
                badge: !faqModuleEnabled
                  ? '已停用'
                  : (counts?.pendingFaqReviews ?? 0) > 0
                    ? counts!.pendingFaqReviews
                    : counts?.totalFaqs,
                badgeWarn: faqModuleEnabled && (counts?.pendingFaqReviews ?? 0) > 0,
              },
            ]
          : []),
        { path: '/keywords', label: '关键词库', badge: counts?.totalKeywords },
      ],
    },
    {
      key: 'ai',
      title: '智能配置',
      defaultPath: '/ai-providers',
      matchPaths: ['/ai-providers', '/prompts', '/ai'],
      tabs: [
        { path: '/ai-providers', label: '模型配置', badge: counts ? counts.aiProviders ?? 0 : undefined },
        {
          path: '/prompts',
          label: '提示词管理',
          badge:
            (counts?.pendingPromptProposals ?? 0) > 0
              ? counts!.pendingPromptProposals
              : counts?.totalPrompts,
          badgeWarn: (counts?.pendingPromptProposals ?? 0) > 0,
        },
        { path: '/ai', label: '流程护栏', badge: counts?.activeProcedures },
      ],
    },
    {
      key: 'system',
      title: '系统运维',
      defaultPath: '/users',
      matchPaths: ['/users', '/cli'],
      isGlobal: true,
      tabs: [
        {
          path: '/users',
          label: '用户管理',
          badge: (counts?.totalUsers ?? 0) > 0 ? counts!.totalUsers : undefined,
        },
        ...(canAccessCli
          ? [
              {
                path: '/cli',
                label: 'CLI 发布',
                badge: (counts?.cliDevices ?? 0) > 0 ? counts!.cliDevices : undefined,
              },
            ]
          : []),
      ],
      extraLink: { label: '接口文档', href: '/api/docs' },
    },
  ];

  const activeGroup = navGroups.find((g) => g.matchPaths.includes(pathname));
  const toolbarTitle = activeGroup?.title || '猎看Agent客服系统';
  const showSubNav = Boolean(activeGroup && (activeGroup.tabs.length > 1 || activeGroup.extraLink));

  const handleLogout = async () => {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST', body: '{}' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    navigate('/login', { replace: true });
  };

  return (
    <div className={`shell ${mobileNavOpen ? 'nav-open' : ''}`}>
      {mobileNavOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside className={`sidebar ${mobileNavOpen ? 'is-open' : ''}`}>
        <div className="brand-header">
          <div className="brand-icon">
            <Bot size={18} />
          </div>
          <div className="brand-title">
            <strong>猎看Agent客服系统</strong>
            <small>AIChat</small>
          </div>
          <button
            type="button"
            className="sidebar-close-btn"
            aria-label="关闭导航菜单"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="site-switcher-wrap" title="切换全局站点视角">
          <span
            className="site-switcher-dot"
            style={{ background: selectedSite ? selectedSite.themeColor : '#64748B' }}
          />
          <select
            className="site-switcher-select"
            aria-label="切换全局站点视角"
            value={selectedSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
          >
            <option value="all">全部站点（{sites.length}）</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.shortName || s.name}
                {s.isDemo ? ' [示例]' : ''}
              </option>
            ))}
          </select>
        </div>

        <nav className="nav-wrap">
          <div className="nav-group">运营协同</div>
          <NavLink
            to={buildScopedPath('/')}
            className={() => `nav-link ${pathname === '/' || pathname === '/analytics' ? 'active' : ''}`}
          >
            <LayoutDashboard size={16} />
            <span>总览看板</span>
            {counts && (counts.knowledgeGaps ?? 0) > 0 && (
              <span className="nav-badge warn num">{counts.knowledgeGaps}</span>
            )}
          </NavLink>
          <NavLink
            to={buildScopedPath('/inbox')}
            className={() => `nav-link ${pathname === '/inbox' ? 'active' : ''}`}
          >
            <MessageSquare size={16} />
            <span>会话协同</span>
            {counts && counts.pendingHandoff > 0 && (
              <span className="nav-badge warn num">{counts.pendingHandoff}</span>
            )}
          </NavLink>
          <NavLink
            to={buildScopedPath('/leads')}
            className={() => `nav-link ${pathname === '/leads' ? 'active' : ''}`}
          >
            <UserPlus size={16} />
            <span>线索管理</span>
            {counts && (counts.newLeads ?? 0) > 0 ? (
              <span className="nav-badge warn num">{counts.newLeads}</span>
            ) : (
              counts && (counts.totalLeads ?? 0) > 0 && (
                <span className="nav-badge num">{counts.totalLeads}</span>
              )
            )}
          </NavLink>

          <div className="nav-group">接入与智能</div>
          <NavLink
            to={buildScopedPath('/sites')}
            className={() => `nav-link ${pathname === '/sites' || pathname === '/sandbox' ? 'active' : ''}`}
          >
            <Globe size={16} />
            <span>站点接入</span>
            {counts && <span className="nav-badge num">{counts.totalSites}</span>}
          </NavLink>
          <NavLink
            to={buildScopedPath('/knowledge')}
            className={() =>
              `nav-link ${['/knowledge', '/faqs', '/keywords'].includes(pathname) ? 'active' : ''}`
            }
          >
            <BookOpen size={16} />
            <span>知识中心</span>
            {!hideFaqMenu && faqModuleEnabled && counts && (counts.pendingFaqReviews ?? 0) > 0 && (
              <span className="nav-badge warn num">{counts.pendingFaqReviews}</span>
            )}
          </NavLink>
          <NavLink
            to={buildScopedPath('/ai-providers')}
            className={() =>
              `nav-link ${['/ai-providers', '/prompts', '/ai'].includes(pathname) ? 'active' : ''}`
            }
          >
            <Sparkles size={16} />
            <span>智能配置</span>
          </NavLink>

          <div className="nav-group">系统管理</div>
          <NavLink
            to="/users"
            className={() => `nav-link ${pathname === '/users' || pathname === '/cli' ? 'active' : ''}`}
          >
            <Settings size={16} />
            <span>系统运维</span>
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div className="health-strip" title="PostgreSQL / Redis / MinIO / AI Engine 实时连通状态">
            <span>
              <i className={`dot ${allHealthy ? 'dot-green' : 'dot-amber'}`} />
              {allHealthy ? '全栈服务在线' : '检测服务中'}
            </span>
            <span className="num" style={{ color: 'var(--color-faint)' }}>
              {health?.dependencies?.aiEngineMode?.includes('llm') ? 'LLM' : 'RAG'}
            </span>
          </div>
          <div className="account-row" style={{ justifyContent: 'space-between' }}>
            <button
              type="button"
              onClick={() => navigate('/users')}
              title="前往用户管理与密码设置"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div className="avatar">{actorName.slice(0, 2)}</div>
              <div style={{ lineHeight: 1.25 }}>
                <div style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--color-ink)' }}>{actorName}</div>
                <div style={{ fontSize: 11, color: 'var(--status-green)' }}>在线</div>
              </div>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              title="退出登录"
              onClick={handleLogout}
              style={{ padding: '4px 6px' }}
            >
              <LogOut size={13} />
            </button>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className={`toolbar ${showSubNav ? 'has-subnav' : ''}`}>
          <div className="toolbar-head-row">
            <div className="toolbar-left">
              <button
                type="button"
                className="mobile-menu-btn"
                aria-label="打开导航菜单"
                aria-expanded={mobileNavOpen}
                onClick={() => setMobileNavOpen(true)}
              >
                <Menu size={18} />
              </button>
              <h1>{toolbarTitle}</h1>
              {isGlobalPlatformPage ? (
                <span className="site-context-pill global">平台全局运维</span>
              ) : selectedSite ? (
                <span className="site-context-pill">
                  <i className="dot" style={{ background: selectedSite.themeColor, marginRight: 0 }} />
                  <span className="site-context-name">{selectedSite.name}</span>
                  {selectedSite.isDemo && <em className="demo-mini-tag">示例</em>}
                  <button
                    type="button"
                    className="site-context-clear"
                    title="切回全部站点视角"
                    onClick={() => setSelectedSiteId('all')}
                  >
                    <X size={12} />
                  </button>
                </span>
              ) : null}
            </div>
            {showSubNav && activeGroup?.extraLink && (
              <a
                className="subnav-extra-link mobile-only-extra"
                href={activeGroup.extraLink.href}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={13} />
                <span>{activeGroup.extraLink.label}</span>
              </a>
            )}
          </div>
          {showSubNav && activeGroup ? (
            <div className="toolbar-subnav-zone">
              {activeGroup.tabs.length > 0 && <span className="subnav-divider" aria-hidden="true" />}
              <nav className="subnav-tabs" aria-label={`${activeGroup.title}二级导航`}>
                {activeGroup.tabs.map((t) => {
                  const isTabActive = pathname === t.path;
                  return (
                    <NavLink
                      key={t.path}
                      to={buildScopedPath(t.path, activeGroup.isGlobal)}
                      className={() => `subnav-tab ${isTabActive ? 'active' : ''}`}
                    >
                      <span>{t.label}</span>
                      {t.badge !== undefined && (
                        <span className={`subnav-badge num ${t.badgeWarn ? 'warn' : ''}`}>{t.badge}</span>
                      )}
                    </NavLink>
                  );
                })}
              </nav>
              {activeGroup.extraLink && (
                <a
                  className="subnav-extra-link desktop-only-extra"
                  href={activeGroup.extraLink.href}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={13} />
                  <span>{activeGroup.extraLink.label}</span>
                </a>
              )}
            </div>
          ) : (
            toolbarActions && <div className="toolbar-actions">{toolbarActions}</div>
          )}
        </header>
        {showSubNav && toolbarActions && (
          <div className="subtoolbar">
            <div className="toolbar-actions">{toolbarActions}</div>
          </div>
        )}
        <main className={`main-scroll ${fullHeight ? 'is-full' : ''}`}>
          <div className={`main-container ${fullHeight ? 'full' : ''}`}>{children}</div>
        </main>
      </div>
    </div>
  );
}
