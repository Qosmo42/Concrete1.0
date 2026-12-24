import React, { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCode2,
  History,
  KeyRound,
  Laptop,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import {
  ActorInfo,
  apiFetch,
  AuditLogItem,
  CliDeviceItem,
  downloadWithAuth,
  FaqPortalThemeItem,
  PendingPairItem,
  SkillMetaResponse,
  WebReleaseItem,
} from '../lib/api';

const ALL_SCOPES = [
  {
    id: 'read',
    name: '只读查询',
    badgeClass: 'badge-blue',
    desc: '查看总览看板、站点配置、会话、线索、知识库、FAQ、质检与审计日志。',
    recommend: '所有设备必选',
  },
  {
    id: 'ops:write',
    name: '业务运维写操作',
    badgeClass: 'badge-purple',
    desc: '管理站点、回复/接管会话、AI 清洗线索、上传知识文档、审核发布 FAQ 与配置 AI 模型。',
    recommend: '日常 AI 运维推荐',
  },
  {
    id: 'web:deploy',
    name: '页面与代码发版/回滚',
    badgeClass: 'badge-green',
    desc: '推送管理中台 (console)、嵌入挂件 (widget)、FAQ 主题 (faq-portal) 零停机上线，或配合 auth:admin 在线热更新系统代码。',
    recommend: '研发迭代设备推荐',
  },
  {
    id: 'auth:admin',
    name: '管理员账号、设备与系统代码权限',
    badgeClass: 'badge-amber',
    desc: '管理后台账号、审批/吊销 CLI 设备，以及拉取或在线热更新服务端全栈系统代码 (system)。',
    recommend: '仅限超级管理员',
  },
];

const SCOPE_NAME_MAP: Record<string, string> = Object.fromEntries(
  ALL_SCOPES.map((s) => [s.id, s.name]),
);

const SKILL_FILES_OVERVIEW = [
  { file: 'SKILL.md', role: 'AI 客户端技能主定义、触发边界、凭据红线与命令路由' },
  { file: 'references/command-reference.md', role: '全量 CLI 子命令、参数与 --json 输出速查手册' },
  { file: 'references/web-iteration-workflow.md', role: '管理中台/挂件本地修改 → 预检 → 零停机发版 → 秒级回滚 SOP' },
  { file: 'references/faq-portal-ui-workflow.md', role: 'FAQ 前台三页 UI 模板契约（首页/列表/详情）+ CLI 拉取/预览/发布 SOP' },
  { file: 'cli/omnidesk.mjs', role: 'esbuild 打包的零依赖单文件 CLI（仅需 Node >= 20）' },
  { file: 'scripts/install.sh & install.ps1', role: 'macOS / Linux / Windows 一键安装 Skill 与全局命令' },
  { file: 'config.template.json & CHECKSUMS.sha256', role: '自动注入当前实例地址与文件完整性 SHA-256 清单' },
];

const AI_QUICK_PROMPTS = [
  {
    label: '巡检运营与待跟进线索',
    text: '请使用 omnidesk-admin Skill 先执行 omnidesk auth status --json 确认连接，再查看近 7 天总览数据、待人工接管会话以及未清洗的新增线索。',
  },
  {
    label: '从知识库自动生成并发布 FAQ',
    text: '请使用 omnidesk-admin Skill 列出当前知识源与待审核 FAQ，针对高缺口主题生成一批 FAQ 草稿并汇总给我确认后再发布。',
  },
  {
    label: '通过 CLI 改造 FAQ 前台三页 UI',
    text: '请使用 omnidesk-admin Skill 拉取默认 FAQ 主题（omnidesk faq-portal pull --theme default --out ./faq-ui），优化首页、列表页与详情页视觉排版并执行 --dry-run 校验通过后，零停机发布上线。',
  },
  {
    label: '在线拉取源码或全栈热更新代码与页面',
    text: '请使用 omnidesk-admin Skill 先执行 omnidesk system status --json 查看线上版本状态；如需在无仓库设备改代码可执行 omnidesk system pull --out ./omnidesk-src，修改完成后执行 omnidesk web deploy（仅页面）或 omnidesk system deploy（全栈代码）并验证健康状态。',
  },
];

function formatTime(value: string | null | undefined): string {
  if (!value) return '-';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

export function CliReleasePage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const pairCodeParam = searchParams.get('code')?.trim().toUpperCase() || '';

  const [tab, setTab] = useState<'skill' | 'devices' | 'releases' | 'audit'>(
    pairCodeParam ? 'devices' : 'skill',
  );
  const [platformTab, setPlatformTab] = useState<'unix' | 'windows'>('unix');
  const [deviceNameInput, setDeviceNameInput] = useState('Admin-Workstation');
  const [profileInput, setProfileInput] = useState('default');
  const [manualCodeInput, setManualCodeInput] = useState(pairCodeParam);
  const [deviceFilter, setDeviceFilter] = useState<'all' | 'active' | 'revoked'>('all');
  const [releaseTarget, setReleaseTarget] = useState<'console' | 'widget' | 'faq-portal' | 'system'>('console');
  const [releaseThemeFilter, setReleaseThemeFilter] = useState<string>('all');
  const [selectedScopes, setSelectedScopes] = useState<string[]>([
    'read',
    'ops:write',
    'web:deploy',
    'auth:admin',
  ]);
  const [downloading, setDownloading] = useState(false);
  const [showSecurityDocs, setShowSecurityDocs] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const { data: meData, isLoading: isMeLoading } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ actor: ActorInfo | null }>('/api/v1/auth/me'),
    staleTime: 60_000,
  });

  const isAgent = meData?.actor?.role === 'agent';
  const canQueryAdminCli = !isMeLoading && !isAgent;

  const { data: skillMeta } = useQuery({
    queryKey: ['cli-skill-meta'],
    queryFn: () => apiFetch<SkillMetaResponse>('/api/v1/cli/skill-meta'),
    enabled: canQueryAdminCli,
  });

  const {
    data: pairDetail,
    isError: isPairLookupError,
    error: pairLookupError,
  } = useQuery({
    queryKey: ['cli-pair-detail', pairCodeParam],
    queryFn: () => apiFetch<{ item: PendingPairItem }>(`/api/v1/cli/pair/${pairCodeParam}`),
    enabled: canQueryAdminCli && Boolean(pairCodeParam),
    retry: false,
  });

  useEffect(() => {
    if (pairCodeParam) {
      setManualCodeInput(pairCodeParam);
    }
  }, [pairCodeParam]);

  useEffect(() => {
    if (pairDetail?.item?.requestedScopes?.length) {
      setSelectedScopes(pairDetail.item.requestedScopes);
    }
  }, [pairDetail?.item?.code]);

  const { data: pendingPairs } = useQuery({
    queryKey: ['cli-pending-pairs'],
    queryFn: () => apiFetch<{ items: PendingPairItem[] }>('/api/v1/cli/pair/pending'),
    enabled: canQueryAdminCli,
    refetchInterval: 5000,
  });

  const { data: devicesData } = useQuery({
    queryKey: ['cli-devices'],
    queryFn: () => apiFetch<{ items: CliDeviceItem[] }>('/api/v1/cli/devices'),
    enabled: canQueryAdminCli,
  });

  const { data: releasesData } = useQuery({
    queryKey: ['web-releases', releaseTarget, releaseThemeFilter],
    queryFn: () =>
      apiFetch<{ activeReleaseNo: string | null; items: WebReleaseItem[] }>(
        `/api/v1/releases?target=${releaseTarget}${
          releaseTarget === 'faq-portal' && releaseThemeFilter !== 'all'
            ? `&theme=${encodeURIComponent(releaseThemeFilter)}`
            : ''
        }`,
      ),
    enabled: canQueryAdminCli && tab === 'releases',
  });

  const { data: faqThemesData } = useQuery({
    queryKey: ['faq-portal-themes'],
    queryFn: () => apiFetch<{ items: FaqPortalThemeItem[] }>('/api/v1/releases/faq-portal/themes'),
    enabled: canQueryAdminCli && tab === 'releases' && releaseTarget === 'faq-portal',
  });

  const { data: auditData } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch<{ items: AuditLogItem[] }>('/api/v1/audit?limit=60'),
    enabled: canQueryAdminCli && tab === 'audit',
  });

  const approveMutation = useMutation({
    mutationFn: (payload: { code: string; scopes: string[] }) =>
      apiFetch(`/api/v1/cli/pair/${payload.code}/approve`, {
        method: 'POST',
        body: JSON.stringify({ scopes: payload.scopes }),
      }),
    onSuccess: () => {
      setSearchParams({});
      setManualCodeInput('');
      queryClient.invalidateQueries({ queryKey: ['cli-pending-pairs'] });
      queryClient.invalidateQueries({ queryKey: ['cli-devices'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      showToast('已批准该 CLI 设备永久授权，终端将自动拉取并保存凭据');
    },
    onError: (err: Error) => showToast(`审批失败：${err.message}`),
  });

  const rejectMutation = useMutation({
    mutationFn: (code: string) =>
      apiFetch(`/api/v1/cli/pair/${code}/reject`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      setSearchParams({});
      setManualCodeInput('');
      queryClient.invalidateQueries({ queryKey: ['cli-pending-pairs'] });
      showToast('已拒绝该设备授权请求');
    },
    onError: (err: Error) => showToast(`操作失败：${err.message}`),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/cli/devices/${id}/revoke`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cli-devices'] });
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      showToast('设备令牌已立即吊销，Redis 黑名单已生效');
    },
    onError: (err: Error) => showToast(`吊销失败：${err.message}`),
  });

  const rollbackMutation = useMutation({
    mutationFn: (payload: { releaseNo: string; target: string }) =>
      apiFetch<{ activeReleaseNo: string }>(
        payload.target === 'system'
          ? `/api/v1/system/${payload.releaseNo}/rollback`
          : `/api/v1/releases/${payload.releaseNo}/rollback`,
        {
          method: 'POST',
          body: '{}',
        },
      ),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['web-releases'] });
      showToast(`已成功回滚至版本 ${res.activeReleaseNo}`);
    },
    onError: (err: Error) => showToast(`回滚失败：${err.message}`),
  });

  const handleDownloadSkill = async () => {
    setDownloading(true);
    try {
      await downloadWithAuth(
        '/api/v1/cli/skill-package',
        `omnidesk-admin-skill-v${skillMeta?.version || '1.2.0'}.zip`,
      );
      showToast('配套 Skill 安装包下载已开始');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '下载失败');
    } finally {
      setDownloading(false);
    }
  };

  const serverUrl = skillMeta?.serverUrl || window.location.origin;
  const webUrl = skillMeta?.webUrl || window.location.origin;
  const skillVersion = skillMeta?.version || '1.2.0';
  const safeDeviceName = (deviceNameInput.trim() || 'Admin-Workstation').replace(/"/g, '');
  const safeProfile = (profileInput.trim() || 'default').replace(/\s+/g, '-');

  const installCmdUnix = `unzip omnidesk-admin-skill-v${skillVersion}.zip
cd omnidesk-admin && bash scripts/install.sh all`;

  const installCmdWindows = `Expand-Archive -Path omnidesk-admin-skill-v${skillVersion}.zip -DestinationPath . -Force
cd omnidesk-admin
powershell -ExecutionPolicy Bypass -File .\\scripts\\install.ps1`;

  const loginCmd = `omnidesk auth login --profile "${safeProfile}" --server "${serverUrl}" --web-url "${webUrl}" --name "${safeDeviceName}" --scopes "read,ops:write,web:deploy,auth:admin"`;

  const verifyCmd = `omnidesk auth status --json
omnidesk dashboard --json
omnidesk leads list --json
omnidesk web deploy --target console --dry-run --json`;

  const aiGuidePrompt = `我已为你准备好 猎看Agent客服系统（AIChat）的 CLI 运维 Skill（omnidesk-admin v${skillVersion}）。
请按以下流程完成接入与绑定：
1. 先运行 \`omnidesk auth status --json\` 检查当前是否已绑定设备（如尚未安装全局命令，请先解压我发给你的 \`omnidesk-admin-skill-v${skillVersion}.zip\` 并执行 \`bash scripts/install.sh all\`）。
2. 若未绑定，请执行配对命令并保持终端等待：
   \`${loginCmd}\`
3. 把终端输出的 6 位配对短码（\`OMD-XXXXXX\`）和审批链接发给我，我在管理后台（${webUrl}/cli）核对设备与权限域并点击「批准永久授权」后，终端会自动完成绑定。
4. 绑定成功后，请再次运行 \`omnidesk auth status --json\` 确认连接正常与权限域无误。注意：严禁读取或打印本机 \`~/.omnidesk/credentials.json\` 凭据文件。`;

  const allDevices = devicesData?.items || [];
  const activeDevices = allDevices.filter((d) => d.status === 'active');
  const revokedDevices = allDevices.filter((d) => d.status !== 'active');
  const pendingList = pendingPairs?.items || [];

  const filteredDevices = allDevices.filter((d) => {
    if (deviceFilter === 'active') return d.status === 'active';
    if (deviceFilter === 'revoked') return d.status !== 'active';
    return true;
  });

  const latestActiveDevice = [...activeDevices].sort((a, b) => {
    const ta = a.lastUsedAt ? new Date(a.lastUsedAt).getTime() : 0;
    const tb = b.lastUsedAt ? new Date(b.lastUsedAt).getTime() : 0;
    return tb - ta;
  })[0];

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(
      () => showToast(`已复制${label}`),
      () => showToast('复制失败，请手动选中复制'),
    );
  };

  const toggleScope = (id: string) => {
    setSelectedScopes((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id],
    );
  };

  const handleLookupPairCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCodeInput.trim().toUpperCase();
    if (!cleaned) {
      showToast('请输入配对短码，例如 OMD-XXXXXX');
      return;
    }
    setSearchParams({ code: cleaned });
  };

  const handleRevokeDevice = (d: CliDeviceItem) => {
    if (
      !window.confirm(
        `确定吊销设备「${d.name}」（令牌前缀 ${d.tokenPrefix}...）吗？吊销后该设备的 CLI 请求会立即返回 401 失效。`,
      )
    ) {
      return;
    }
    revokeMutation.mutate(d.id);
  };

  if (isAgent) {
    return <Navigate to="/users" replace />;
  }

  return (
    <Layout
      toolbarActions={
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div className="seg-tabs">
            <button
              type="button"
              className={`seg-tab ${tab === 'skill' ? 'on' : ''}`}
              onClick={() => setTab('skill')}
            >
              Skill 下载与连接引导
            </button>
            <button
              type="button"
              className={`seg-tab ${tab === 'devices' ? 'on' : ''}`}
              onClick={() => setTab('devices')}
            >
              CLI 设备授权 ({activeDevices.length}
              {pendingList.length > 0 ? ` · ${pendingList.length}待审` : ''})
            </button>
            <button
              type="button"
              className={`seg-tab ${tab === 'releases' ? 'on' : ''}`}
              onClick={() => setTab('releases')}
            >
              页面发版与回滚
            </button>
            <button
              type="button"
              className={`seg-tab ${tab === 'audit' ? 'on' : ''}`}
              onClick={() => setTab('audit')}
            >
              操作审计日志
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={downloading}
            onClick={handleDownloadSkill}
          >
            <Download size={14} /> {downloading ? '打包中...' : `下载 Skill 包 (v${skillVersion})`}
          </button>
        </div>
      }
    >
      {/* Connection Status Summary KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>已绑定 CLI 设备</span>
            <KeyRound size={14} />
          </div>
          <div className="kpi-value num">{activeDevices.length}</div>
          {latestActiveDevice?.lastUsedAt && (
            <div className="kpi-sub">
              最近活跃：{latestActiveDevice.name} · {formatTime(latestActiveDevice.lastUsedAt)}
            </div>
          )}
        </div>

        <div
          className="kpi-card"
          style={
            pendingList.length > 0
              ? { borderColor: 'rgba(217, 119, 6, 0.45)', background: '#FFFDF5', cursor: 'pointer' }
              : { cursor: 'pointer' }
          }
          onClick={() => setTab('devices')}
        >
          <div className="kpi-label">
            <span>待审批配对申请</span>
            <Clock size={14} />
          </div>
          <div
            className="kpi-value num"
            style={{ color: pendingList.length > 0 ? '#D97706' : 'var(--color-ink)' }}
          >
            {pendingList.length}
          </div>
          {pendingList.length > 0 && <div className="kpi-sub">点击前往审批</div>}
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>配套 Skill 与 CLI 状态</span>
            <Terminal size={14} />
          </div>
          <div className="kpi-value num" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>v{skillVersion}</span>
            <span className={`badge ${skillMeta?.bundleAvailable ? 'badge-green' : 'badge-amber'}`}>
              {skillMeta?.bundleAvailable ? '单文件已就绪' : '待构建 CLI'}
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>当前实例接入地址</span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 22, padding: '0 7px', fontSize: 11 }}
              onClick={() => copyText(serverUrl, '实例地址')}
            >
              <Copy size={11} /> 复制
            </button>
          </div>
          <div
            style={{
              fontSize: 13.5,
              fontWeight: 700,
              color: 'var(--color-ink)',
              overflowWrap: 'anywhere',
              lineHeight: 1.35,
            }}
          >
            <code>{serverUrl}</code>
          </div>
        </div>
      </div>

      {/* Global Pending Pair Alert Strip (visible across all tabs when not viewing specific pair detail) */}
      {pendingList.length > 0 && !pairDetail?.item && (
        <div className="cli-alert-strip">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <ShieldCheck size={16} />
            <span>
              当前有 <strong>{pendingList.length}</strong> 台 CLI 设备正在终端等待授权审批（最新短码：
              <code>{pendingList[0].code}</code> · {pendingList[0].deviceName}）。
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                setTab('devices');
                setSearchParams({ code: pendingList[0].code });
              }}
            >
              立即核验并审批 <ArrowRight size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Pair code lookup error notice */}
      {pairCodeParam && isPairLookupError && (
        <div
          className="panel"
          style={{
            padding: '12px 16px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderColor: 'rgba(240, 68, 82, 0.35)',
            background: '#FFF5F6',
          }}
        >
          <span style={{ color: '#B42318' }}>
            未查到配对短码 <code>{pairCodeParam}</code>：
            {pairLookupError instanceof Error ? pairLookupError.message : '请检查短码是否拼写正确或已过期'}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setSearchParams({});
              setManualCodeInput('');
            }}
          >
            关闭
          </button>
        </div>
      )}

      {/* Direct pairing status notice when already processed or expired */}
      {pairDetail?.item && pairDetail.item.status !== 'pending' && (
        <div
          className="panel"
          style={{
            padding: '12px 16px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>
            配对短码 <code>{pairDetail.item.code}</code>（{pairDetail.item.deviceName}）当前状态为{' '}
            <strong>{pairDetail.item.status}</strong>，无需重复审批。
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setSearchParams({});
              setManualCodeInput('');
            }}
          >
            关闭提示
          </button>
        </div>
      )}

      {/* Direct pairing approval banner when opened via /cli?code=OMD-XXXXXX or manual lookup */}
      {pairDetail?.item && pairDetail.item.status === 'pending' && (
        <section
          className="panel"
          style={{ borderColor: 'var(--color-brand)', background: '#F4F8FF' }}
        >
          <div className="panel-head">
            <h3>
              <ShieldCheck size={16} style={{ verticalAlign: -3, marginRight: 6 }} />
              待审批 CLI 设备配对请求：{pairDetail.item.code}
            </h3>
            <span className="badge badge-amber">
              有效期至 {formatTime(pairDetail.item.expiresAt)}
            </span>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 13 }}>
              设备名称：<strong>{pairDetail.item.deviceName}</strong> · 主机：
              <code>{pairDetail.item.hostname || 'unknown'}</code> · 平台：
              <code>{pairDetail.item.platform || 'unknown'}</code> · 来源 IP：
              <code>{pairDetail.item.clientIp || 'unknown'}</code>
            </div>
            <div>
              <div className="field-label">请核对并勾选授予该设备的权限域（至少选择 1 项）：</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 8 }}>
                {ALL_SCOPES.map((sc) => (
                  <label
                    key={sc.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: selectedScopes.includes(sc.id)
                        ? '1px solid var(--color-brand)'
                        : '1px solid var(--color-line)',
                      background: '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      style={{ marginTop: 2 }}
                      checked={selectedScopes.includes(sc.id)}
                      onChange={() => toggleScope(sc.id)}
                    />
                    <div style={{ lineHeight: 1.4 }}>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                        {sc.name} <code>({sc.id})</code>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>{sc.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={approveMutation.isPending || selectedScopes.length === 0}
                onClick={() =>
                  approveMutation.mutate({ code: pairDetail.item.code, scopes: selectedScopes })
                }
              >
                <CheckCircle2 size={14} /> 批准永久授权
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={rejectMutation.isPending}
                onClick={() => rejectMutation.mutate(pairDetail.item.code)}
              >
                <XCircle size={14} /> 拒绝本次申请
              </button>
              <span style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>
                批准后终端将在 2–3 秒内自动拉取并保存永久令牌，后续可随时在设备台账一键吊销。
              </span>
            </div>
          </div>
        </section>
      )}

      {/* TAB 1: Skill Download & Connection Guide */}
      {tab === 'skill' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* 4-step end-to-end visual connection roadmap */}
          <section className="panel">
            <div className="panel-head">
              <h2>
                <Sparkles size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                CLI 与 AI Skill 连接流程
              </h2>
              <button
                type="button"
                className="btn btn-sm btn-soft"
                onClick={() => setTab('devices')}
              >
                查看当前授权绑定 ({activeDevices.length}) <ArrowRight size={13} />
              </button>
            </div>
            <div className="panel-body">
              <div className="cli-steps-grid">
                <div className="cli-step-card">
                  <div className="cli-step-head">
                    <span className="cli-step-num">1</span>
                    <span className="cli-step-title">下载配套 Skill 包</span>
                  </div>
                  <p className="cli-step-desc">
                    <code>omnidesk-admin-skill.zip</code>
                  </p>
                </div>
                <div className="cli-step-card">
                  <div className="cli-step-head">
                    <span className="cli-step-num">2</span>
                    <span className="cli-step-title">一键安装到本机</span>
                  </div>
                  <p className="cli-step-desc">
                    <code>bash scripts/install.sh all</code>
                  </p>
                </div>
                <div className="cli-step-card">
                  <div className="cli-step-head">
                    <span className="cli-step-num">3</span>
                    <span className="cli-step-title">终端发起设备配对</span>
                  </div>
                  <p className="cli-step-desc">
                    <code>omnidesk auth login</code>
                  </p>
                </div>
                <div className="cli-step-card">
                  <div className="cli-step-head">
                    <span className="cli-step-num">4</span>
                    <span className="cli-step-title">后台审批绑定令牌</span>
                  </div>
                  <p className="cli-step-desc">
                    <code>~/.omnidesk/credentials.json</code>
                  </p>
                </div>
              </div>
            </div>
          </section>

          <div className="grid-2">
            {/* Left Column: Package Download + AI Assistant Prompt Guide */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <FileCode2 size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                    AIChat 运维 Skill 安装包
                  </h2>
                  <span className="badge badge-green">v{skillVersion}</span>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="cli-meta-grid">
                    <div className="cli-meta-item">
                      <span>实例 API 地址</span>
                      <code>{serverUrl}</code>
                    </div>
                    <div className="cli-meta-item">
                      <span>管理后台地址</span>
                      <code>{webUrl}</code>
                    </div>
                    <div className="cli-meta-item">
                      <span>CLI 单文件状态</span>
                      <code>{skillMeta?.bundleAvailable ? '已就绪 (零 npm 依赖)' : '未构建，请先运行 npm run build:cli'}</code>
                    </div>
                    <div className="cli-meta-item">
                      <span>CLI 完整性校验 (SHA-256)</span>
                      <code>{skillMeta?.cliBundleSha256 ? `${skillMeta.cliBundleSha256.slice(0, 20)}...` : '-'}</code>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <div className="field-label" style={{ marginBottom: 2 }}>压缩包内含核心文件：</div>
                    {SKILL_FILES_OVERVIEW.map((item) => (
                      <div
                        key={item.file}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 10,
                          fontSize: 12,
                          padding: '4px 0',
                          borderBottom: '1px dashed var(--color-line)',
                        }}
                      >
                        <code style={{ fontWeight: 600, flexShrink: 0 }}>{item.file}</code>
                        <span style={{ color: 'var(--color-sub)', textAlign: 'right' }}>{item.role}</span>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={downloading}
                      onClick={handleDownloadSkill}
                    >
                      <Download size={14} /> 下载 omnidesk-admin-skill-v{skillVersion}.zip
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => setTab('devices')}
                    >
                      <KeyRound size={14} /> 前往授权绑定管理
                    </button>
                  </div>
                </div>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <Bot size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                    发给 AI 助手的接入引导文案
                  </h2>
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => copyText(aiGuidePrompt, 'AI 接入引导文案')}
                  >
                    <Copy size={12} /> 复制引导文案
                  </button>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="cli-prompt-box">{aiGuidePrompt}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div className="field-label" style={{ marginBottom: 0 }}>
                      绑定成功后，可直接复制给 AI 的常用运维指令：
                    </div>
                    {AI_QUICK_PROMPTS.map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        className="cli-sample-pill"
                        onClick={() => copyText(sample.text, `「${sample.label}」提示词`)}
                      >
                        <div>
                          <div style={{ fontWeight: 600, marginBottom: 2 }}>{sample.label}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>{sample.text}</div>
                        </div>
                        <Copy size={13} style={{ flexShrink: 0, color: 'var(--color-brand)' }} />
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            </div>

            {/* Right Column: Interactive Command Generator + Current Binding Preview */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <Terminal size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                    本地安装与设备绑定命令指引
                  </h2>
                  <div className="seg-tabs">
                    <button
                      type="button"
                      className={`seg-tab ${platformTab === 'unix' ? 'on' : ''}`}
                      onClick={() => setPlatformTab('unix')}
                    >
                      macOS / Linux
                    </button>
                    <button
                      type="button"
                      className={`seg-tab ${platformTab === 'windows' ? 'on' : ''}`}
                      onClick={() => setPlatformTab('windows')}
                    >
                      Windows PowerShell
                    </button>
                  </div>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="grid-2" style={{ gap: 10 }}>
                    <div>
                      <label className="field-label">设备名称</label>
                      <input
                        className="input"
                        value={deviceNameInput}
                        onChange={(e) => setDeviceNameInput(e.target.value)}
                        placeholder="如 Admin-MacBook-Pro"
                      />
                    </div>
                    <div>
                      <label className="field-label">Profile 名称</label>
                      <input
                        className="input"
                        value={profileInput}
                        onChange={(e) => setProfileInput(e.target.value)}
                        placeholder="default / prod / staging"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="field-label">
                      第 1 步：解压并安装 Skill 与全局 <code>omnidesk</code> 命令
                    </div>
                    <div className="cli-code-wrap">
                      <div className="cli-code-bar">
                        <span>{platformTab === 'unix' ? 'Bash / Zsh（免 sudo 安装至 ~/.local/bin）' : 'PowerShell（安装至 ~/.local/bin）'}</span>
                        <button
                          type="button"
                          className="cli-copy-dark"
                          onClick={() =>
                            copyText(
                              platformTab === 'unix' ? installCmdUnix : installCmdWindows,
                              '安装命令',
                            )
                          }
                        >
                          <Copy size={11} /> 复制
                        </button>
                      </div>
                      <pre className="cli-code-pre">
                        {platformTab === 'unix' ? installCmdUnix : installCmdWindows}
                      </pre>
                    </div>
                  </div>

                  <div>
                    <div className="field-label">第 2 步：终端发起设备配对</div>
                    <div className="cli-code-wrap">
                      <div className="cli-code-bar">
                        <span>执行后输出 OMD-XXXXXX 短码并自动轮询等待批准</span>
                        <button
                          type="button"
                          className="cli-copy-dark"
                          onClick={() => copyText(loginCmd, '配对命令')}
                        >
                          <Copy size={11} /> 复制
                        </button>
                      </div>
                      <pre className="cli-code-pre">{loginCmd}</pre>
                    </div>
                  </div>

                  <div>
                    <div className="field-label">第 3 步：核验绑定状态并试跑常用命令</div>
                    <div className="cli-code-wrap">
                      <div className="cli-code-bar">
                        <span>自动化调用推荐统一携带 --json 参数</span>
                        <button
                          type="button"
                          className="cli-copy-dark"
                          onClick={() => copyText(verifyCmd, '验证命令')}
                        >
                          <Copy size={11} /> 复制
                        </button>
                      </div>
                      <pre className="cli-code-pre">{verifyCmd}</pre>
                    </div>
                  </div>
                </div>
              </section>

              {/* Live Binding Status Preview Card */}
              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <Laptop size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                    当前设备绑定状态速览
                  </h2>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setTab('devices')}
                  >
                    管理设备与权限说明
                  </button>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {activeDevices.length > 0 ? (
                    <>
                      {activeDevices.slice(0, 3).map((d) => (
                        <div key={d.id} className="cli-scope-card">
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>
                              {d.name}{' '}
                              <code style={{ fontSize: 11, color: 'var(--color-sub)' }}>
                                {d.tokenPrefix}...
                              </code>
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--color-faint)', marginTop: 2 }}>
                              {d.hostname || 'unknown'} · {d.platform || 'unknown'} · 最近调用：
                              {d.lastUsedAt ? formatTime(d.lastUsedAt) : '尚未调用'}
                            </div>
                          </div>
                          <span className="badge badge-green">已绑定生效</span>
                        </div>
                      ))}
                      {activeDevices.length > 3 && (
                        <div style={{ fontSize: 12, color: 'var(--color-sub)', textAlign: 'right' }}>
                          另有 {activeDevices.length - 3} 台已绑定设备，请前往「CLI 设备授权」查看全部。
                        </div>
                      )}
                    </>
                  ) : (
                    <div style={{ fontSize: 12.5, color: 'var(--color-sub)', lineHeight: 1.6 }}>
                      当前尚无已绑定的 CLI 设备。复制上方「第 2 步」配对命令在终端运行后，本页顶部会自动弹出待审批提醒，也可以切到「CLI 设备授权」直接输入短码审批。
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CLI Device Authorization & Binding Explanation */}
      {tab === 'devices' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Manual Pair Code Lookup Bar */}
          <section className="panel">
            <div className="panel-head">
              <h2>
                <Search size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                输入配对短码快速核验与授权
              </h2>
            </div>
            <div className="panel-body">
              <form
                onSubmit={handleLookupPairCode}
                style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}
              >
                <input
                  className="input"
                  style={{ maxWidth: 320, textTransform: 'uppercase', fontFamily: 'monospace' }}
                  placeholder="输入终端输出的短码，如 OMD-7K4P9Q"
                  value={manualCodeInput}
                  onChange={(e) => setManualCodeInput(e.target.value)}
                />
                <button type="submit" className="btn btn-primary">
                  <ShieldCheck size={14} /> 核验并审批短码
                </button>
              </form>
            </div>
          </section>

          {/* Pending Pair Requests Table */}
          {pendingList.length > 0 && (
            <section className="panel" style={{ borderColor: 'rgba(217, 119, 6, 0.35)' }}>
              <div className="panel-head">
                <h2>
                  <Clock size={15} style={{ verticalAlign: -2, marginRight: 6, color: '#D97706' }} />
                  待审批配对申请 ({pendingList.length})
                </h2>
                <span className="badge badge-amber">每 5 秒自动刷新</span>
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>配对码</th>
                    <th>设备名称 / 主机平台</th>
                    <th>来源 IP</th>
                    <th>申请权限域</th>
                    <th>有效期至</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingList.map((p) => (
                    <tr key={p.code}>
                      <td>
                        <strong>
                          <code>{p.code}</code>
                        </strong>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.deviceName}</div>
                        <div style={{ color: 'var(--color-faint)', fontSize: 11 }}>
                          {p.hostname || 'unknown'} · {p.platform || 'unknown'}
                        </div>
                      </td>
                      <td>
                        <code>{p.clientIp || '-'}</code>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {p.requestedScopes.map((sc) => (
                            <span key={sc} className="badge badge-blue" title={sc}>
                              {SCOPE_NAME_MAP[sc] || sc}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="num" style={{ fontSize: 11.5 }}>
                        {formatTime(p.expiresAt)}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-soft"
                            onClick={() => setSearchParams({ code: p.code })}
                          >
                            调整权限
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={approveMutation.isPending}
                            onClick={() =>
                              approveMutation.mutate({ code: p.code, scopes: p.requestedScopes })
                            }
                          >
                            按申请批准
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={rejectMutation.isPending}
                            onClick={() => rejectMutation.mutate(p.code)}
                          >
                            拒绝
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Authorized CLI Devices Table */}
          <section className="panel">
            <div className="panel-head">
              <h2>
                <KeyRound size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                已授权绑定 CLI 设备台账
              </h2>
              <div className="seg-tabs">
                <button
                  type="button"
                  className={`seg-tab ${deviceFilter === 'all' ? 'on' : ''}`}
                  onClick={() => setDeviceFilter('all')}
                >
                  全部 ({allDevices.length})
                </button>
                <button
                  type="button"
                  className={`seg-tab ${deviceFilter === 'active' ? 'on' : ''}`}
                  onClick={() => setDeviceFilter('active')}
                >
                  生效中 ({activeDevices.length})
                </button>
                <button
                  type="button"
                  className={`seg-tab ${deviceFilter === 'revoked' ? 'on' : ''}`}
                  onClick={() => setDeviceFilter('revoked')}
                >
                  已吊销 ({revokedDevices.length})
                </button>
              </div>
            </div>
            {filteredDevices.length > 0 ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>设备名称 / 主机平台</th>
                    <th>令牌前缀</th>
                    <th>已授权限域</th>
                    <th>绑定时间</th>
                    <th>最近活跃 / IP</th>
                    <th>状态</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDevices.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{d.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                          {d.hostname || 'unknown'} · {d.platform || 'unknown'}
                        </div>
                      </td>
                      <td>
                        <code>{d.tokenPrefix}...</code>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {d.scopes.map((sc) => (
                            <span key={sc} className="badge badge-purple" title={sc}>
                              {SCOPE_NAME_MAP[sc] ? `${SCOPE_NAME_MAP[sc]} (${sc})` : sc}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="num" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                        {formatTime(d.createdAt)}
                      </td>
                      <td style={{ fontSize: 11.5 }}>
                        <div>{d.lastUsedAt ? formatTime(d.lastUsedAt) : '尚未发起调用'}</div>
                        <div style={{ color: 'var(--color-faint)' }}>{d.lastIp || '-'}</div>
                      </td>
                      <td>
                        {d.status === 'active' ? (
                          <span className="badge badge-green">已绑定生效</span>
                        ) : (
                          <div>
                            <span className="badge badge-gray">已吊销</span>
                            {d.revokedAt && (
                              <div style={{ fontSize: 10.5, color: 'var(--color-faint)', marginTop: 2 }}>
                                {formatTime(d.revokedAt)}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td>
                        {d.status === 'active' ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={revokeMutation.isPending}
                            onClick={() => handleRevokeDevice(d)}
                          >
                            吊销令牌
                          </button>
                        ) : (
                          <span style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>不可恢复</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="cli-empty-guide">
                <KeyRound size={26} style={{ color: 'var(--color-faint)' }} />
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                  {deviceFilter === 'revoked' ? '暂无已吊销的 CLI 设备记录' : '尚未绑定任何 CLI 设备'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--color-sub)', maxWidth: 520, lineHeight: 1.6 }}>
                  {deviceFilter === 'revoked'
                    ? '所有曾被吊销的设备令牌会保留在此用于安全溯源。'
                    : '在本地终端或 AI 工作台执行配对命令后，批准生成的 OMD-XXXXXX 配对请求，已绑定的永久授权设备就会实时展示在此台账中。'}
                </div>
                {deviceFilter !== 'revoked' && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => copyText(loginCmd, '配对命令')}
                    >
                      <Copy size={12} /> 复制设备配对命令
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setTab('skill')}
                    >
                      查看完整安装与 AI 引导
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Collapsible Authorization & Binding Mechanism Explanation */}
          <div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowSecurityDocs((v) => !v)}
            >
              <Lock size={13} />{' '}
              {showSecurityDocs ? '收起安全机制与 4 大权限域说明' : '查看安全机制与 4 大权限域说明'}
            </button>
          </div>

          {showSecurityDocs && (
            <div className="grid-2">
              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <Lock size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                    授权绑定工作机制与安全保障
                  </h2>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="cli-flow-list">
                    <div className="cli-flow-item">
                      <span className="cli-step-num">1</span>
                      <div style={{ fontSize: 12, lineHeight: 1.55 }}>
                        <strong>临时短码配对（免在终端输密码）</strong>
                        <div style={{ color: 'var(--color-sub)' }}>
                          终端执行 <code>omnidesk auth login</code> 后，仅申请 10 分钟有效的配对短码（<code>OMD-XXXXXX</code>）与一次性轮询密钥，管理员全程在已登录的后台网页中完成核验。
                        </div>
                      </div>
                    </div>
                    <div className="cli-flow-item">
                      <span className="cli-step-num">2</span>
                      <div style={{ fontSize: 12, lineHeight: 1.55 }}>
                        <strong>一次性签发永久令牌（omd_dev_）</strong>
                        <div style={{ color: 'var(--color-sub)' }}>
                          后台批准后，服务端签发 <code>omd_dev_</code> 前缀永久设备令牌；终端拉取成功后服务端立即清空临时密文，数据库仅永久保留令牌的 <strong>SHA-256 哈希值</strong>，明文永不落库。
                        </div>
                      </div>
                    </div>
                    <div className="cli-flow-item">
                      <span className="cli-step-num">3</span>
                      <div style={{ fontSize: 12, lineHeight: 1.55 }}>
                        <strong>本机 0600 隔离存储与多 Profile 切换</strong>
                        <div style={{ color: 'var(--color-sub)' }}>
                          凭据保存在本机 <code>~/.omnidesk/credentials.json</code>（文件权限强制 <code>0600</code>），支持多环境 Profile 隔离。AI Skill 内置红线，严禁读取或泄露该凭据文件。
                        </div>
                      </div>
                    </div>
                    <div className="cli-flow-item">
                      <span className="cli-step-num">4</span>
                      <div style={{ fontSize: 12, lineHeight: 1.55 }}>
                        <strong>全量审计留痕与秒级吊销拦截</strong>
                        <div style={{ color: 'var(--color-sub)' }}>
                          每条 CLI 写操作与发版均记录操作设备与来源 IP 至审计日志；点击「吊销令牌」后立即写入 Redis 黑名单，该设备请求秒级返回 <code>401</code> 失效。
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <h2>
                    <ShieldCheck size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
                    4 大权限域（Scopes）授权说明
                  </h2>
                </div>
                <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="cli-scope-list">
                    {ALL_SCOPES.map((sc) => (
                      <div key={sc.id} className="cli-scope-card">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className={`badge ${sc.badgeClass}`}>{sc.id}</span>
                            <strong style={{ fontSize: 12.5 }}>{sc.name}</strong>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--color-sub)', marginTop: 4, lineHeight: 1.5 }}>
                            {sc.desc}
                          </div>
                        </div>
                        <span className="badge badge-gray" style={{ flexShrink: 0 }}>
                          {sc.recommend}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="cli-security-note">
                    <strong>最小权限原则建议：</strong>仅需数据分析或报表巡检的设备，可只勾选 <code>read</code>；日常 AI 客服与知识库运营设备建议勾选 <code>read + ops:write</code>；仅在受信任的研发工作站开放 <code>web:deploy</code> 与 <code>auth:admin</code>。
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Web Releases & Instant Rollback */}
      {tab === 'releases' && (
        <section className="panel">
          <div className="panel-head">
            <h2>
              <History size={15} style={{ verticalAlign: -2, marginRight: 6 }} />
              页面与全栈代码发版记录及回滚
            </h2>
            <div className="seg-tabs">
              <button
                type="button"
                className={`seg-tab ${releaseTarget === 'console' ? 'on' : ''}`}
                onClick={() => setReleaseTarget('console')}
              >
                管理中台 (console)
              </button>
              <button
                type="button"
                className={`seg-tab ${releaseTarget === 'widget' ? 'on' : ''}`}
                onClick={() => setReleaseTarget('widget')}
              >
                嵌入挂件 (widget)
              </button>
              <button
                type="button"
                className={`seg-tab ${releaseTarget === 'faq-portal' ? 'on' : ''}`}
                onClick={() => setReleaseTarget('faq-portal')}
              >
                FAQ 前台主题 (faq-portal)
              </button>
              <button
                type="button"
                className={`seg-tab ${releaseTarget === 'system' ? 'on' : ''}`}
                onClick={() => setReleaseTarget('system')}
              >
                全栈系统代码 (system)
              </button>
            </div>
          </div>
          {releaseTarget === 'faq-portal' && (
            <div
              style={{
                padding: '12px 16px',
                borderBottom: '1px solid var(--color-line)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                background: 'var(--color-wash)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>已安装主题槽位：</span>
                {(faqThemesData?.items || []).map((t) => (
                  <button
                    key={t.themeKey}
                    type="button"
                    className={`btn btn-sm ${releaseThemeFilter === t.themeKey ? 'btn-primary' : ''}`}
                    onClick={() =>
                      setReleaseThemeFilter(releaseThemeFilter === t.themeKey ? 'all' : t.themeKey)
                    }
                  >
                    {t.themeKey} ({t.boundSites.length} 站)
                  </button>
                ))}
                {releaseThemeFilter !== 'all' && (
                  <button type="button" className="btn btn-sm" onClick={() => setReleaseThemeFilter('all')}>
                    显示全部主题
                  </button>
                )}
              </div>
              <code style={{ fontSize: 11.5 }}>
                omnidesk faq-portal pull --theme default --out ./faq-ui
              </code>
            </div>
          )}
          <table className="data-table">
            <thead>
              <tr>
                <th>发布号</th>
                <th>迭代说明</th>
                <th>文件 / SHA-256</th>
                <th>发布人 / 时间</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {(releasesData?.items || []).map((rel) => (
                <tr key={rel.id}>
                  <td>
                    <strong>
                      <code>{rel.releaseNo}</code>
                    </strong>
                    {rel.target === 'faq-portal' && (
                      <div style={{ marginTop: 2 }}>
                        <span className="badge badge-blue">theme: {rel.themeKey || 'default'}</span>
                      </div>
                    )}
                  </td>
                  <td>
                    <div>{rel.note}</div>
                    {rel.gitCommit && (
                      <div style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                        commit: {rel.gitCommit}
                      </div>
                    )}
                  </td>
                  <td className="num" style={{ fontSize: 11.5 }}>
                    <div>
                      {rel.fileCount} 文件 · {(rel.totalBytes / 1024).toFixed(1)} KB
                    </div>
                    <code>{rel.sha256.slice(0, 16)}...</code>
                  </td>
                  <td style={{ fontSize: 11.5 }}>
                    <div>{rel.deployedByLabel || rel.deployedByType}</div>
                    <div style={{ color: 'var(--color-faint)' }}>{formatTime(rel.createdAt)}</div>
                  </td>
                  <td>
                    {rel.isActive ? (
                      <span className="badge badge-green">线上生效中</span>
                    ) : (
                      <span className="badge badge-gray">历史归档</span>
                    )}
                  </td>
                  <td>
                    {!rel.isActive && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={rollbackMutation.isPending}
                        onClick={() =>
                          rollbackMutation.mutate({ releaseNo: rel.releaseNo, target: rel.target })
                        }
                      >
                        <RotateCcw size={13} /> 回滚到此版本
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {(!releasesData || releasesData.items.length === 0) && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 26, color: 'var(--color-faint)' }}>
                    尚无通过 CLI 推送的发布记录。在本地执行{' '}
                    <code>
                      {releaseTarget === 'system'
                        ? 'omnidesk system deploy --note "首次系统代码发布"'
                        : `omnidesk web deploy --target ${releaseTarget} --note "首次发布"`}
                    </code>{' '}
                    即可触发在线上线。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* TAB 4: Audit Logs */}
      {tab === 'audit' && (
        <section className="panel">
          <div className="panel-head">
            <h2>操作审计日志</h2>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>操作者</th>
                <th>动作</th>
                <th>摘要</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {(auditData?.items || []).map((a) => (
                <tr key={a.id}>
                  <td className="num" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                    {formatTime(a.createdAt)}
                  </td>
                  <td>
                    <span className={`badge ${a.actorType === 'cli_device' ? 'badge-purple' : 'badge-blue'}`}>
                      {a.actorLabel}
                    </span>
                  </td>
                  <td>
                    <code style={{ fontSize: 11.5 }}>{a.action}</code>
                  </td>
                  <td style={{ fontSize: 12.5 }}>{a.summary}</td>
                  <td>
                    <code style={{ fontSize: 11 }}>{a.ip || '-'}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {toast && <div className="toast">{toast}</div>}
    </Layout>
  );
}
