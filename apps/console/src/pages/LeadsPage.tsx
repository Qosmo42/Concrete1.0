import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  History,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  UserRound,
  Wand2,
  X,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import {
  apiFetch,
  downloadWithAuth,
  getStoredToken,
  LeadCleanPreview,
  LeadDetailResponse,
  LeadItem,
  LeadsListResponse,
} from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

const CLEAN_STATUS_META: Record<string, { label: string; cls: string }> = {
  cleaned: { label: 'AI 已清洗', cls: 'badge-green' },
  pending: { label: '待清洗', cls: 'badge-amber' },
  needs_review: { label: '待复核', cls: 'badge-blue' },
  invalid: { label: '疑似无效', cls: 'badge-red' },
};

const INTENT_LEVEL_META: Record<string, { label: string; cls: string }> = {
  A: { label: 'A 高意向', cls: 'badge-green' },
  B: { label: 'B 中意向', cls: 'badge-blue' },
  C: { label: 'C 待培育', cls: 'badge-gray' },
};

const CHANNEL_LABELS: Record<string, string> = {
  inline_card: '内联留电卡',
  chat_auto_extract: '对话自动识别',
  quick_button: '快捷预约按钮',
  standalone_bar: '独立页极速留电',
  webhook_ingest: '外部表单/Agent',
  ai_paste: 'AI 文本解析',
  manual: '人工录入',
};

const ENTRY_LABELS: Record<string, string> = {
  widget_embedded: '页内悬浮窗',
  widget_redirect: '官网跳独立页',
  widget_popout: '浮窗切独立页',
  standalone_direct: '独立页直链',
  faq_portal: 'FAQ 门户',
};

const ACTIVITY_LABELS: Record<string, string> = {
  created: '新建线索',
  merged: '重复合并',
  ai_cleaned: 'AI 结构化清洗',
  status_changed: '状态变更',
  note_added: '备注更新',
  edited: '档案编辑',
};

function formatLeadShortId(id: string): string {
  const clean = String(id || '').replace(/-/g, '').trim();
  if (!clean) return '#------';
  return `#${clean.slice(0, 8).toUpperCase()}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatLeadDateTime(iso?: string | null): { compact: string; full: string; relative: string } {
  if (!iso) return { compact: '-', full: '-', relative: '' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { compact: String(iso), full: String(iso), relative: '' };

  const y = d.getFullYear();
  const m = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  const hh = pad2(d.getHours());
  const mm = pad2(d.getMinutes());
  const ss = pad2(d.getSeconds());

  const diffMs = Date.now() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  let relative = '';
  if (diffMs < 60_000 && diffMs >= -60_000) {
    relative = '刚刚';
  } else if (diffMin > 0 && diffMin < 60) {
    relative = `${diffMin} 分钟前`;
  } else if (diffMin >= 60 && diffMin < 60 * 24) {
    relative = `${Math.floor(diffMin / 60)} 小时前`;
  } else if (diffMin >= 60 * 24 && diffMin < 60 * 24 * 30) {
    relative = `${Math.floor(diffMin / (60 * 24))} 天前`;
  } else {
    relative = `${y}-${m}-${day}`;
  }

  return {
    compact: `${y}-${m}-${day} ${hh}:${mm}`,
    full: `${y}-${m}-${day} ${hh}:${mm}:${ss}`,
    relative,
  };
}

function toLocalDateTimeInputValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function isSafeHttpUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function clampLeadScore(raw: unknown, fallback = 60): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function getLeadAvatarText(name?: string, phone?: string, wechat?: string): string {
  const trimmed = (name || '').trim();
  if (trimmed) return trimmed.slice(0, 1).toUpperCase();
  const fallback = (phone || wechat || '').trim();
  return fallback ? fallback.slice(-2) : '客';
}

export function LeadsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { sites, selectedSiteId, selectedSite } = useSiteContext();

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [intentFilter, setIntentFilter] = useState('all');
  const [cleanFilter, setCleanFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Active lead detail modal
  const [activeLeadId, setActiveLeadId] = useState<string>(searchParams.get('id') || '');
  const [showRawJson, setShowRawJson] = useState(false);
  const [cleaningLeadIds, setCleaningLeadIds] = useState<Set<string>>(() => new Set());
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    name: string;
    phone: string;
    wechat: string;
  } | null>(null);

  // Editable drawer form state
  const [editForm, setEditForm] = useState({
    phone: '',
    wechat: '',
    name: '',
    company: '',
    city: '',
    email: '',
    budget: '',
    intentLevel: 'B' as 'A' | 'B' | 'C',
    leadScore: 60,
    ownerName: '',
    nextFollowUpAt: '',
    status: 'new',
    cleanStatus: 'cleaned' as 'pending' | 'cleaned' | 'needs_review' | 'invalid',
    tagsText: '',
    intentSummary: '',
    notes: '',
    customFields: {} as Record<string, string>,
  });

  // Create / AI Paste modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createSiteId, setCreateSiteId] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [previewResult, setPreviewResult] = useState<LeadCleanPreview | null>(null);
  const [manualPhone, setManualPhone] = useState('');
  const [manualWechat, setManualWechat] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualCompany, setManualCompany] = useState('');
  const [manualCity, setManualCity] = useState('');
  const [manualBudget, setManualBudget] = useState('');
  const [manualSummary, setManualSummary] = useState('');
  const [manualUseAi, setManualUseAi] = useState(true);

  // Webhook ingest guide modal
  const [showWebhookModal, setShowWebhookModal] = useState(false);

  const [toast, setToast] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const clearLeadIdParam = useCallback(() => {
    setSearchParams((prev) => {
      if (!prev.has('id')) return prev;
      const next = new URLSearchParams(prev);
      next.delete('id');
      return next;
    });
  }, [setSearchParams]);

  const openLeadDetail = useCallback(
    (leadId: string) => {
      setActiveLeadId(leadId);
      setShowRawJson(false);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('id', leadId);
        return next;
      });
    },
    [setSearchParams],
  );

  const closeLeadDetail = useCallback(() => {
    setActiveLeadId('');
    setShowRawJson(false);
    clearLeadIdParam();
  }, [clearLeadIdParam]);

  useEffect(() => {
    const paramId = searchParams.get('id') || '';
    setActiveLeadId(paramId);
    if (!paramId) {
      setShowRawJson(false);
    }
  }, [searchParams]);

  useEffect(() => {
    if (selectedSiteId !== 'all') {
      setCreateSiteId(selectedSiteId);
    } else if (!createSiteId && sites.length > 0) {
      setCreateSiteId(sites[0].id);
    }
  }, [selectedSiteId, sites, createSiteId]);

  useEffect(() => {
    const token = getStoredToken();
    const socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      auth: token ? { token } : undefined,
    });
    socket.on(
      'lead:captured',
      (payload: { siteName?: string; phone?: string; wechat?: string; cleaned?: boolean }) => {
        queryClient.invalidateQueries({ queryKey: ['leads'] });
        queryClient.invalidateQueries({ queryKey: ['lead-detail'] });
        queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
        if (payload?.cleaned) {
          showToast(`AI 已完成线索结构化清洗：${payload.phone || payload.wechat || '客户档案'}`);
        } else {
          showToast(
            `新线索入库：${payload?.phone || payload?.wechat || '客户留资'} (${payload?.siteName || '站点'})`,
          );
        }
      },
    );
    return () => {
      socket.disconnect();
    };
  }, [queryClient]);

  const { data: leadsData, isLoading } = useQuery({
    queryKey: ['leads', selectedSiteId, statusFilter, intentFilter, cleanFilter, channelFilter, search],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (selectedSiteId !== 'all') qs.set('siteId', selectedSiteId);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (intentFilter !== 'all') qs.set('intentLevel', intentFilter);
      if (cleanFilter !== 'all') qs.set('cleanStatus', cleanFilter);
      if (channelFilter !== 'all') qs.set('captureChannel', channelFilter);
      if (search.trim()) qs.set('q', search.trim());
      return apiFetch<LeadsListResponse>(`/api/v1/leads?${qs.toString()}`);
    },
  });

  const {
    data: detailData,
    isFetching: detailFetching,
    isError: detailIsError,
    error: detailError,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['lead-detail', activeLeadId],
    queryFn: () => apiFetch<LeadDetailResponse>(`/api/v1/leads/${activeLeadId}`),
    enabled: Boolean(activeLeadId),
    retry: false,
  });

  useEffect(() => {
    const item = detailData?.item;
    if (!item) return;
    setEditForm({
      phone: item.phone || '',
      wechat: item.wechat || '',
      name: item.name || '',
      company: item.company || '',
      city: item.city || '',
      email: item.email || '',
      budget: item.budget || '',
      intentLevel: item.intentLevel || 'B',
      leadScore: clampLeadScore(item.leadScore, 60),
      ownerName: item.ownerName || '',
      nextFollowUpAt: toLocalDateTimeInputValue(item.nextFollowUpAt),
      status: item.status || 'new',
      cleanStatus: item.cleanStatus || 'pending',
      tagsText: (item.tags || []).join(', '),
      intentSummary: item.intentSummary || '',
      notes: item.notes || '',
      customFields: { ...(item.customFields || {}) },
    });
  }, [detailData?.item]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['leads'] });
    queryClient.invalidateQueries({ queryKey: ['lead-detail'] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    queryClient.invalidateQueries({ queryKey: ['evolution-summary'] });
    queryClient.invalidateQueries({ queryKey: ['evolution-insights'] });
    queryClient.invalidateQueries({ queryKey: ['sites'] });
  };

  const quickStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch<{ item: LeadItem }>(`/api/v1/leads/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      invalidateAll();
      showToast('跟进状态已更新');
    },
    onError: (err: Error) => showToast(err.message),
  });

  const saveDetailMutation = useMutation({
    mutationFn: () => {
      const tags = editForm.tagsText
        .split(/[,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8);
      let nextFollowUpIso: string | null = null;
      if (editForm.nextFollowUpAt) {
        const parsedFollowUp = new Date(editForm.nextFollowUpAt);
        if (!Number.isNaN(parsedFollowUp.getTime())) {
          nextFollowUpIso = parsedFollowUp.toISOString();
        }
      }
      return apiFetch<{ item: LeadItem }>(`/api/v1/leads/${activeLeadId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          phone: editForm.phone,
          wechat: editForm.wechat,
          name: editForm.name,
          company: editForm.company,
          city: editForm.city,
          email: editForm.email,
          budget: editForm.budget,
          intentLevel: editForm.intentLevel,
          leadScore: clampLeadScore(editForm.leadScore, 60),
          ownerName: editForm.ownerName,
          nextFollowUpAt: nextFollowUpIso,
          status: editForm.status,
          cleanStatus: editForm.cleanStatus,
          tags,
          intentSummary: editForm.intentSummary,
          notes: editForm.notes,
          customFields: editForm.customFields,
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      showToast('线索结构化档案已保存');
    },
    onError: (err: Error) => showToast(`保存失败：${err.message}`),
  });

  const cleanSingleMutation = useMutation({
    mutationFn: (id: string) => {
      setCleaningLeadIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      return apiFetch<{ item: LeadItem }>(`/api/v1/leads/${id}/clean`, {
        method: 'POST',
        body: '{}',
      });
    },
    onSuccess: () => {
      invalidateAll();
      showToast('AI 结构化清洗已完成并更新档案');
    },
    onError: (err: Error) => showToast(`清洗失败：${err.message}`),
    onSettled: (_, __, id) => {
      setCleaningLeadIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    },
  });

  const pendingCount = (leadsData?.summary?.pendingCleanCount ?? 0) + (leadsData?.summary?.needsReviewCount ?? 0);

  const batchCleanMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ total: number; cleanedCount: number }>('/api/v1/leads/batch-clean', {
        method: 'POST',
        body: JSON.stringify({
          siteId: selectedSiteId !== 'all' ? selectedSiteId : undefined,
          onlyPending: pendingCount > 0,
        }),
      }),
    onSuccess: (res) => {
      invalidateAll();
      showToast(`批量 AI 清洗完成：成功处理 ${res.cleanedCount}/${res.total} 条线索`);
    },
    onError: (err: Error) => showToast(`批量清洗失败：${err.message}`),
  });

  const parsePreviewMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ result: LeadCleanPreview }>('/api/v1/leads/parse-preview', {
        method: 'POST',
        body: JSON.stringify({
          siteId: createSiteId || undefined,
          rawText: pasteText,
          rawForm: {
            phone: manualPhone || undefined,
            wechat: manualWechat || undefined,
            name: manualName || undefined,
            company: manualCompany || undefined,
            city: manualCity || undefined,
            budget: manualBudget || undefined,
            intentSummary: manualSummary || undefined,
          },
        }),
      }),
    onSuccess: (res) => {
      const r = res.result;
      setPreviewResult(r);
      if (r.phone) setManualPhone(r.phone);
      if (r.wechat) setManualWechat(r.wechat);
      if (r.name) setManualName(r.name);
      if (r.company) setManualCompany(r.company);
      if (r.city) setManualCity(r.city);
      if (r.budget) setManualBudget(r.budget);
      if (r.intentSummary) setManualSummary(r.intentSummary);
      showToast(`AI 解析完成（${r.intentLevel} 类 / ${r.leadScore} 分）`);
    },
    onError: (err: Error) => showToast(`AI 解析失败：${err.message}`),
  });

  const createLeadMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ item: LeadItem }>('/api/v1/leads', {
        method: 'POST',
        body: JSON.stringify({
          siteId: createSiteId,
          phone: manualPhone || undefined,
          wechat: manualWechat || undefined,
          name: manualName || undefined,
          company: manualCompany || undefined,
          city: manualCity || undefined,
          budget: manualBudget || undefined,
          intentSummary: manualSummary || undefined,
          customFields: previewResult?.customFields || undefined,
          rawText: pasteText.trim() || undefined,
          captureChannel: pasteText.trim() ? 'ai_paste' : 'manual',
          useAiClean: manualUseAi,
        }),
      }),
    onSuccess: (res) => {
      invalidateAll();
      setShowCreateModal(false);
      setPasteText('');
      setPreviewResult(null);
      setManualPhone('');
      setManualWechat('');
      setManualName('');
      setManualCompany('');
      setManualCity('');
      setManualBudget('');
      setManualSummary('');
      if (res.item?.id) {
        openLeadDetail(res.item.id);
      }
      showToast('线索已结构化入库');
    },
    onError: (err: Error) => showToast(`录入失败：${err.message}`),
  });

  const deleteLeadMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/leads/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      if (activeLeadId === id) {
        closeLeadDetail();
      }
      setDeleteTarget(null);
      invalidateAll();
      showToast('线索已删除');
    },
    onError: (err: Error) => showToast(err.message),
  });

  const leadEvolutionMutation = useMutation({
    mutationFn: ({
      conversationId,
      generateProposalImmediate,
    }: {
      conversationId: string;
      siteId: string;
      generateProposalImmediate: boolean;
    }) =>
      apiFetch<{
        skippedByLock?: boolean;
        faqMutatedCount: number;
        generatedProposals: Array<{ id: string }>;
      }>(`/api/v1/evolution/conversations/${conversationId}/extract`, {
        method: 'POST',
        body: JSON.stringify({ force: true, generateProposalImmediate }),
      }),
    onSuccess: (res, vars) => {
      if (res.skippedByLock) {
        showToast('当前会话正在后台提炼中，请稍候再试');
        return;
      }
      void refetchDetail();
      queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
      queryClient.invalidateQueries({ queryKey: ['faqs-list'] });
      queryClient.invalidateQueries({ queryKey: ['faqs-pending-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['faqs-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['evolution-summary'] });
      queryClient.invalidateQueries({ queryKey: ['evolution-proposals'] });
      queryClient.invalidateQueries({ queryKey: ['evolution-insights'] });
      if (vars.generateProposalImmediate) {
        showToast(`已生成 ${res.generatedProposals.length} 条话术优化建议，正在前往审阅…`);
        navigate(`/prompts?tab=insights&siteId=${encodeURIComponent(vars.siteId)}`);
      } else {
        showToast(`已复盘本通留资对话（同步沉淀 FAQ ${res.faqMutatedCount} 条）`);
      }
    },
    onError: (err: Error) => showToast(`提炼失败：${err.message}`),
  });

  useEffect(() => {
    if (!activeLeadId && !deleteTarget && !showCreateModal && !showWebhookModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteTarget) {
        if (!deleteLeadMutation.isPending) {
          setDeleteTarget(null);
        }
        return;
      }
      if (showCreateModal) {
        setShowCreateModal(false);
        return;
      }
      if (showWebhookModal) {
        setShowWebhookModal(false);
        return;
      }
      if (activeLeadId) {
        closeLeadDetail();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeLeadId, deleteTarget, deleteLeadMutation.isPending, showCreateModal, showWebhookModal, closeLeadDetail]);

  const copyText = (value: string, label: string) => {
    if (!value) return;
    const fallbackCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        showToast(ok ? `已复制${label}` : `复制${label}失败，请手动复制`);
      } catch {
        showToast(`复制${label}失败，请手动复制`);
      }
    };

    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(value)
        .then(() => showToast(`已复制${label}`))
        .catch(() => fallbackCopy());
    } else {
      fallbackCopy();
    }
  };

  const items = leadsData?.items || [];
  const summary = leadsData?.summary || {
    total: 0,
    newCount: 0,
    contactedCount: 0,
    qualifiedCount: 0,
    wonCount: 0,
    invalidCount: 0,
    highIntentCount: 0,
    cleanedCount: 0,
    pendingCleanCount: 0,
    needsReviewCount: 0,
  };

  const activeSiteForCurl = selectedSite || sites[0];
  const sampleCurl = `curl -X POST "${window.location.origin}/api/v1/leads/ingest" \\
  -H "Content-Type: application/json" \\
  -d '{
    "siteKey": "${activeSiteForCurl?.siteKey || 'sk_your_site_key'}",
    "rawText": "我姓张，深圳智造科技，想了解私有化部署，预算15万左右，手机138 0013 9988微信同号",
    "form": {
      "sourceUrl": "https://your-site.com/pricing",
      "customFields": { "team_size": "50-200人" }
    },
    "syncClean": true
  }'`;

  const detailItem = detailData?.item;
  const customFieldDefs = detailData?.customFieldDefs || [];
  const customFieldKeys = Array.from(
    new Set([
      ...customFieldDefs.map((d) => d.key),
      ...Object.keys(editForm.customFields || {}),
    ]),
  );

  return (
    <Layout
      toolbarActions={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setPreviewResult(null);
              setShowCreateModal(true);
            }}
          >
            <Plus size={14} /> AI 文本 / 表单录入
          </button>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            disabled={batchCleanMutation.isPending || summary.total === 0}
            onClick={() => batchCleanMutation.mutate()}
          >
            <Wand2 size={14} />{' '}
            {batchCleanMutation.isPending
              ? '批量清洗中…'
              : pendingCount > 0
                ? `批量 AI 清洗 (${pendingCount})`
                : '批量 AI 清洗'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowWebhookModal(true)}
          >
            <Code2 size={14} /> 外部接入
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              const qs = selectedSiteId !== 'all' ? `?siteId=${selectedSiteId}` : '';
              void downloadWithAuth(`/api/v1/leads/export${qs}`, 'omnidesk-leads.csv')
                .then(() => showToast('结构化线索 CSV 已导出'))
                .catch((err: Error) => showToast(err.message));
            }}
          >
            <Download size={14} /> 导出 CSV
          </button>
        </div>
      }
    >
      {/* KPI Funnel Cards */}
      <section className="leads-kpi-grid">
        <button
          type="button"
          className={`leads-kpi-card ${
            statusFilter === 'all' && intentFilter === 'all' && cleanFilter === 'all' ? 'is-active' : ''
          }`}
          onClick={() => {
            setStatusFilter('all');
            setIntentFilter('all');
            setCleanFilter('all');
          }}
        >
          <div className="metric-top">
            <span>线索池总量</span>
            <span className="badge badge-blue">全渠道</span>
          </div>
          <div className="metric-val num">{summary.total}</div>
          <div className="metric-foot">
            已联系 {summary.contactedCount} · 已成交 {summary.wonCount}
          </div>
        </button>

        <button
          type="button"
          className={`leads-kpi-card ${statusFilter === 'new' ? 'is-active' : ''}`}
          onClick={() => {
            setStatusFilter('new');
            setIntentFilter('all');
            setCleanFilter('all');
          }}
        >
          <div className="metric-top">
            <span>待回电跟进</span>
            <span className="badge badge-amber">优先</span>
          </div>
          <div className="metric-val num">{summary.newCount}</div>
        </button>

        <button
          type="button"
          className={`leads-kpi-card ${intentFilter === 'A' ? 'is-active' : ''}`}
          onClick={() => {
            setStatusFilter('all');
            setIntentFilter('A');
            setCleanFilter('all');
          }}
        >
          <div className="metric-top">
            <span>A 类高意向</span>
            <span className="badge badge-green">AI 评级</span>
          </div>
          <div className="metric-val num">{summary.highIntentCount ?? 0}</div>
        </button>

        <button
          type="button"
          className={`leads-kpi-card ${cleanFilter === 'cleaned' ? 'is-active' : ''}`}
          onClick={() => {
            setStatusFilter('all');
            setIntentFilter('all');
            setCleanFilter('cleaned');
          }}
        >
          <div className="metric-top">
            <span>AI 已结构化清洗</span>
            <span className="badge badge-green">
              {summary.total > 0
                ? `${Math.round(((summary.cleanedCount ?? 0) / summary.total) * 100)}%`
                : '0%'}
            </span>
          </div>
          <div className="metric-val num">{summary.cleanedCount ?? 0}</div>
          <div className="metric-foot">待清洗 {summary.pendingCleanCount ?? 0} 条</div>
        </button>

        <button
          type="button"
          className={`leads-kpi-card ${cleanFilter === 'invalid' ? 'is-active' : ''}`}
          onClick={() => {
            setStatusFilter('all');
            setIntentFilter('all');
            setCleanFilter('invalid');
          }}
        >
          <div className="metric-top">
            <span>待复核 / 疑似无效</span>
            <span className="badge badge-red">质控</span>
          </div>
          <div className="metric-val num">
            {(summary.needsReviewCount ?? 0) + (summary.invalidCount ?? 0)}
          </div>
        </button>
      </section>

      {/* Main Leads Table Panel (full width; detail opens in centered widescreen modal) */}
      <section className="panel" style={{ minWidth: 0 }}>
        <div className="leads-filter-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>AI 结构化线索库</h3>
            <span className="badge badge-gray num">{items.length} 条结果</span>
          </div>
          <div className="leads-filter-controls">
            <select
              className="select"
              style={{ width: 104 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">全部状态</option>
              <option value="new">待回电</option>
              <option value="contacted">已联系</option>
              <option value="qualified">高意向</option>
              <option value="closed">已成交/归档</option>
              <option value="invalid">无效/过滤</option>
            </select>
            <select
              className="select"
              style={{ width: 104 }}
              value={intentFilter}
              onChange={(e) => setIntentFilter(e.target.value)}
            >
              <option value="all">全部评级</option>
              <option value="A">A 高意向</option>
              <option value="B">B 中意向</option>
              <option value="C">C 待培育</option>
            </select>
            <select
              className="select"
              style={{ width: 104 }}
              value={cleanFilter}
              onChange={(e) => setCleanFilter(e.target.value)}
            >
              <option value="all">全部清洗</option>
              <option value="cleaned">AI 已清洗</option>
              <option value="pending">待清洗</option>
              <option value="needs_review">待复核</option>
              <option value="invalid">疑似无效</option>
            </select>
            <select
              className="select"
              style={{ width: 112 }}
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
            >
              <option value="all">全部来源</option>
              <option value="inline_card">内联留电卡</option>
              <option value="chat_auto_extract">对话自动识别</option>
              <option value="quick_button">快捷预约按钮</option>
              <option value="standalone_bar">独立页极速留电</option>
              <option value="webhook_ingest">外部表单/Agent</option>
              <option value="ai_paste">AI 文本解析</option>
              <option value="manual">人工录入</option>
            </select>
            <input
              className="input"
              style={{ width: 204 }}
              placeholder="搜姓名、手机、微信、公司…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="desktop-table-only" style={{ overflowX: 'auto' }}>
          <table className="data-table data-table-compact leads-table">
            <thead>
              <tr>
                <th style={{ width: 112 }}>ID</th>
                <th style={{ width: '19%' }}>姓名</th>
                <th style={{ width: '14%' }}>意向评级</th>
                <th style={{ width: '24%' }}>需求摘要与清洗</th>
                <th style={{ width: '13%' }}>时间</th>
                <th style={{ width: 112 }}>跟进状态</th>
                <th style={{ width: 214, textAlign: 'right' }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && items.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--color-faint)' }}>
                    正在加载线索列表…
                  </td>
                </tr>
              )}
              {items.map((lead) => {
                const cl = CLEAN_STATUS_META[lead.cleanStatus] || {
                  label: lead.cleanStatus,
                  cls: 'badge-gray',
                };
                const il = INTENT_LEVEL_META[lead.intentLevel] || INTENT_LEVEL_META.B;
                const cfEntries = Object.entries(lead.customFields || {}).filter(([, v]) => v);
                const isSelected = activeLeadId === lead.id;
                const shortId = formatLeadShortId(lead.id);
                const timeInfo = formatLeadDateTime(lead.updatedAt || lead.createdAt);
                const isCleaningThis = cleaningLeadIds.has(lead.id);

                return (
                  <tr
                    key={lead.id}
                    className={`is-clickable ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => openLeadDetail(lead.id)}
                  >
                    <td onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="lead-id-chip"
                        title={`完整 ID：${lead.id}（点击复制）`}
                        onClick={() => copyText(lead.id, '线索 ID')}
                      >
                        <span className="num">{shortId}</span>
                        <Copy size={11} className="lead-id-chip-copy" />
                      </button>
                    </td>

                    <td>
                      <div className={`lead-name-primary ${!lead.name ? 'is-empty' : ''}`}>
                        <span>{lead.name || '未留称呼'}</span>
                        {lead.budget && (
                          <span className="badge badge-gray" style={{ fontSize: 10.5 }}>
                            预算 {lead.budget}
                          </span>
                        )}
                      </div>
                      <div className="lead-contact-line" onClick={(e) => e.stopPropagation()}>
                        <Phone size={11.5} style={{ color: 'var(--color-brand)', flexShrink: 0 }} />
                        <span className="num">{lead.phone || lead.wechat || '待补联系方式'}</span>
                        {(lead.phone || lead.wechat) && (
                          <button
                            type="button"
                            className="lead-inline-copy"
                            title="复制联系方式"
                            onClick={() => copyText(lead.phone || lead.wechat, '联系方式')}
                          >
                            <Copy size={11} />
                          </button>
                        )}
                      </div>
                      {(lead.company || lead.city) && (
                        <div
                          style={{
                            fontSize: 11,
                            color: 'var(--color-faint)',
                            marginTop: 3,
                            display: 'flex',
                            gap: 8,
                            flexWrap: 'wrap',
                            alignItems: 'center',
                          }}
                        >
                          {lead.company && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <Building2 size={10.5} /> {lead.company}
                            </span>
                          )}
                          {lead.city && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <MapPin size={10.5} /> {lead.city}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className={`badge ${il.cls}`}>{il.label}</span>
                        <span className="num" style={{ fontSize: 11.5, color: 'var(--color-sub)', fontWeight: 600 }}>
                          {lead.leadScore}分
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 11.5,
                          color: 'var(--color-sub)',
                          marginTop: 5,
                        }}
                      >
                        <i className="dot" style={{ background: lead.siteColor, marginRight: 0 }} />
                        <span>{lead.siteShortName}</span>
                      </div>
                      {lead.tags && lead.tags.length > 0 && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
                          {lead.tags.slice(0, 2).map((t) => (
                            <span key={t} className="badge badge-gray" style={{ fontSize: 10.5 }}>
                              {t}
                            </span>
                          ))}
                          {lead.tags.length > 2 && (
                            <span className="badge badge-gray" style={{ fontSize: 10.5 }}>
                              +{lead.tags.length - 2}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td>
                      <div className="lead-summary-clamp" title={lead.intentSummary || ''}>
                        {lead.intentSummary || '暂无需求摘要'}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                          marginTop: 6,
                        }}
                      >
                        <span className={`badge ${cl.cls}`}>{cl.label}</span>
                        <span style={{ fontSize: 11, color: 'var(--color-faint)' }}>
                          {CHANNEL_LABELS[lead.captureChannel] || lead.captureChannel} · {lead.submitCount}次
                        </span>
                        {cfEntries.slice(0, 2).map(([k, v]) => (
                          <span
                            key={k}
                            style={{
                              fontSize: 10.5,
                              padding: '1px 6px',
                              borderRadius: 5,
                              background: 'var(--color-wash)',
                              border: '1px solid var(--color-line)',
                              color: 'var(--color-sub)',
                            }}
                          >
                            {k}: {v}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td>
                      <div className="lead-time-cell" title={`更新时间：${timeInfo.full}`}>
                        <span className="lead-time-main num">{timeInfo.compact}</span>
                        <span className="lead-time-sub">{timeInfo.relative || '已记录'}</span>
                      </div>
                    </td>

                    <td onClick={(e) => e.stopPropagation()}>
                      <select
                        className="select leads-status-select"
                        value={lead.status}
                        onChange={(e) =>
                          quickStatusMutation.mutate({ id: lead.id, status: e.target.value })
                        }
                      >
                        <option value="new">待回电</option>
                        <option value="contacted">已联系</option>
                        <option value="qualified">高意向</option>
                        <option value="closed">已成交/归档</option>
                        <option value="invalid">无效/过滤</option>
                      </select>
                      {lead.ownerName && (
                        <div style={{ marginTop: 4, fontSize: 11, color: 'var(--color-faint)' }}>
                          负责人：{lead.ownerName}
                        </div>
                      )}
                    </td>

                    <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'right' }}>
                      <div className="lead-actions-bar">
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="查看与编辑线索详情"
                          onClick={() => openLeadDetail(lead.id)}
                        >
                          <Eye size={12} /> 详情
                        </button>
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          title="AI 重新结构化清洗"
                          disabled={isCleaningThis}
                          onClick={() => cleanSingleMutation.mutate(lead.id)}
                        >
                          <Sparkles size={12} /> {isCleaningThis ? '清洗中' : '清洗'}
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm lead-action-icon ${lead.conversationId ? '' : 'is-muted'}`}
                          disabled={!lead.conversationId}
                          title={lead.conversationId ? '跳转到关联会话' : '暂无关联会话'}
                          onClick={() => {
                            if (lead.conversationId) {
                              navigate(`/inbox?id=${lead.conversationId}`);
                            }
                          }}
                        >
                          <MessageSquare size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger lead-action-icon"
                          title="删除线索"
                          onClick={() =>
                            setDeleteTarget({
                              id: lead.id,
                              name: lead.name,
                              phone: lead.phone,
                              wechat: lead.wechat,
                            })
                          }
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!isLoading && items.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '52px 16px', color: 'var(--color-faint)' }}>
                    当前筛选条件下暂无线索。你可以点击右上角「AI 文本 / 表单录入」粘贴一段客户对话体验自动清洗，或在嵌入沙盒提交留电表单。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Native Lead Cards (<= 768px) */}
        <div className="mobile-card-list">
          {isLoading && items.length === 0 && (
            <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--color-faint)', fontSize: 13 }}>
              正在加载线索列表…
            </div>
          )}
          {items.map((lead) => {
            const cl = CLEAN_STATUS_META[lead.cleanStatus] || {
              label: lead.cleanStatus,
              cls: 'badge-gray',
            };
            const il = INTENT_LEVEL_META[lead.intentLevel] || INTENT_LEVEL_META.B;
            const cfEntries = Object.entries(lead.customFields || {}).filter(([, v]) => v);
            const isSelected = activeLeadId === lead.id;
            const shortId = formatLeadShortId(lead.id);
            const timeInfo = formatLeadDateTime(lead.updatedAt || lead.createdAt);
            const isCleaningThis = cleaningLeadIds.has(lead.id);

            return (
              <div
                key={lead.id}
                className={`mobile-data-card is-clickable ${isSelected ? 'is-selected' : ''}`}
                onClick={() => openLeadDetail(lead.id)}
              >
                <div className="mobile-card-head">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontWeight: 700, fontSize: 14, color: 'var(--color-ink)' }}>
                        {lead.name || '未留称呼'}
                      </strong>
                      <button
                        type="button"
                        className="lead-id-chip"
                        style={{ padding: '1px 6px', fontSize: 10.5 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          copyText(lead.id, '线索 ID');
                        }}
                      >
                        <span className="num">{shortId}</span>
                      </button>
                    </div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: 'var(--color-sub)',
                        marginTop: 4,
                        display: 'flex',
                        gap: 6,
                        flexWrap: 'wrap',
                        alignItems: 'center',
                      }}
                    >
                      <Phone size={12} style={{ color: 'var(--color-brand)', flexShrink: 0 }} />
                      <span className="num" style={{ fontWeight: 600, color: 'var(--color-ink)' }}>
                        {lead.phone || lead.wechat || '待补联系方式'}
                      </span>
                      {(lead.phone || lead.wechat) && (
                        <button
                          type="button"
                          className="lead-inline-copy"
                          title="复制联系方式"
                          onClick={(e) => {
                            e.stopPropagation();
                            copyText(lead.phone || lead.wechat, '联系方式');
                          }}
                        >
                          <Copy size={11} />
                        </button>
                      )}
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5 }}>
                        <i className="dot" style={{ background: lead.siteColor, marginRight: 0 }} />
                        {lead.siteShortName}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                    <span className={`badge ${il.cls}`}>{il.label} · {lead.leadScore}分</span>
                    <span className={`badge ${cl.cls}`}>{cl.label}</span>
                  </div>
                </div>

                {(lead.company || lead.city || lead.budget || (lead.tags && lead.tags.length > 0)) && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11.5, color: 'var(--color-sub)' }}>
                    {lead.company && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Building2 size={11} /> {lead.company}
                      </span>
                    )}
                    {lead.city && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <MapPin size={11} /> {lead.city}
                      </span>
                    )}
                    {lead.budget && <span className="badge badge-gray">预算 {lead.budget}</span>}
                    {lead.tags?.slice(0, 3).map((t) => (
                      <span key={t} className="badge badge-gray" style={{ fontSize: 10.5 }}>
                        {t}
                      </span>
                    ))}
                  </div>
                )}

                <div className="lead-summary-clamp">{lead.intentSummary || '暂无需求摘要'}</div>

                {cfEntries.length > 0 && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {cfEntries.slice(0, 4).map(([k, v]) => (
                      <span
                        key={k}
                        style={{
                          fontSize: 11,
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'var(--color-wash)',
                          border: '1px solid var(--color-line)',
                          color: 'var(--color-sub)',
                        }}
                      >
                        {k}: {v}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mobile-card-meta">
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--color-faint)' }}>来源与提交</div>
                    <div style={{ color: 'var(--color-ink)', marginTop: 2 }}>
                      {CHANNEL_LABELS[lead.captureChannel] || lead.captureChannel} · {lead.submitCount}次
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--color-faint)' }}>时间</div>
                    <div className="num" style={{ color: 'var(--color-ink)', marginTop: 2 }}>
                      {timeInfo.compact}
                    </div>
                  </div>
                </div>

                <div className="mobile-card-actions" onClick={(e) => e.stopPropagation()}>
                  <select
                    className="select leads-status-select"
                    style={{ width: 104 }}
                    value={lead.status}
                    onChange={(e) =>
                      quickStatusMutation.mutate({ id: lead.id, status: e.target.value })
                    }
                  >
                    <option value="new">待回电</option>
                    <option value="contacted">已联系</option>
                    <option value="qualified">高意向</option>
                    <option value="closed">已成交/归档</option>
                    <option value="invalid">无效/过滤</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => openLeadDetail(lead.id)}
                  >
                    <Eye size={12} /> 详情
                  </button>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    disabled={isCleaningThis}
                    onClick={() => cleanSingleMutation.mutate(lead.id)}
                  >
                    <Sparkles size={12} /> {isCleaningThis ? '清洗中' : '清洗'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm lead-action-icon ${lead.conversationId ? '' : 'is-muted'}`}
                    disabled={!lead.conversationId}
                    title={lead.conversationId ? '查看关联会话' : '暂无关联会话'}
                    onClick={() => {
                      if (lead.conversationId) {
                        navigate(`/inbox?id=${lead.conversationId}`);
                      }
                    }}
                  >
                    <MessageSquare size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger lead-action-icon"
                    style={{ marginLeft: 'auto' }}
                    title="删除线索"
                    onClick={() =>
                      setDeleteTarget({
                        id: lead.id,
                        name: lead.name,
                        phone: lead.phone,
                        wechat: lead.wechat,
                      })
                    }
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })}
          {!isLoading && items.length === 0 && (
            <div style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--color-faint)', fontSize: 13 }}>
              当前筛选条件下暂无线索。你可以点击上方「AI 文本 / 表单录入」粘贴一段客户对话体验自动清洗。
            </div>
          )}
        </div>
      </section>

      {/* Centered Widescreen Lead Detail Modal */}
      {activeLeadId && (
        <div className="modal-backdrop" onClick={closeLeadDetail}>
          <div
            className="modal-card lead-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-label="线索详情与结构化档案"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Modal Header */}
            <div className="lead-modal-header">
              <div className="lead-modal-identity">
                <div className="lead-modal-avatar">
                  {getLeadAvatarText(detailItem?.name, detailItem?.phone, detailItem?.wechat)}
                </div>
                <div className="lead-modal-title-wrap">
                  <div className="lead-modal-title-row">
                    <h3>{detailItem?.name || detailItem?.phone || detailItem?.wechat || '线索详情'}</h3>
                    <button
                      type="button"
                      className="lead-id-chip"
                      title={`完整 ID：${detailItem?.id || activeLeadId}（点击复制）`}
                      onClick={() => copyText(detailItem?.id || activeLeadId, '线索 ID')}
                    >
                      <span className="num">{formatLeadShortId(detailItem?.id || activeLeadId)}</span>
                      <Copy size={11} className="lead-id-chip-copy" />
                    </button>
                    {detailItem && (
                      <>
                        <span
                          className={`badge ${(INTENT_LEVEL_META[detailItem.intentLevel] || INTENT_LEVEL_META.B).cls}`}
                        >
                          {detailItem.intentLevel} 类 · {detailItem.leadScore}分
                        </span>
                        <span
                          className={`badge ${(CLEAN_STATUS_META[detailItem.cleanStatus] || CLEAN_STATUS_META.pending).cls}`}
                        >
                          {(CLEAN_STATUS_META[detailItem.cleanStatus] || CLEAN_STATUS_META.pending).label}
                        </span>
                      </>
                    )}
                  </div>
                  {detailItem && (
                    <div className="lead-modal-sub-row">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <i className="dot" style={{ background: detailItem.siteColor, marginRight: 0 }} />
                        {detailItem.siteName || detailItem.siteShortName}
                      </span>
                      <span>
                        {CHANNEL_LABELS[detailItem.captureChannel] || detailItem.captureChannel} · 提交{' '}
                        {detailItem.submitCount} 次
                      </span>
                      <span className="num" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={11} /> 更新于 {formatLeadDateTime(detailItem.updatedAt).compact}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="lead-modal-header-actions">
                {detailItem && (
                  <>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      disabled={cleaningLeadIds.has(detailItem.id)}
                      onClick={() => cleanSingleMutation.mutate(detailItem.id)}
                    >
                      <RefreshCw size={12} />{' '}
                      {cleaningLeadIds.has(detailItem.id)
                        ? '清洗中…'
                        : 'AI 重新清洗'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!detailItem.conversationId}
                      title={detailItem.conversationId ? '跳转到关联原会话' : '该线索暂无关联会话'}
                      onClick={() => {
                        if (detailItem.conversationId) {
                          navigate(`/inbox?id=${detailItem.conversationId}`);
                        }
                      }}
                    >
                      <ExternalLink size={12} /> 查看原会话
                    </button>
                  </>
                )}
                <button type="button" className="btn btn-sm" title="关闭窗口 (Esc)" onClick={closeLeadDetail}>
                  <X size={14} />
                </button>
              </div>
            </div>

            {/* Widescreen Split Body */}
            {detailFetching && !detailItem ? (
              <div
                style={{
                  flex: 1,
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--color-faint)',
                  fontSize: 13,
                }}
              >
                正在加载线索结构化档案…
              </div>
            ) : detailIsError || !detailItem ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  padding: 28,
                  textAlign: 'center',
                }}
              >
                <AlertTriangle size={22} style={{ color: 'var(--status-amber)' }} />
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-ink)' }}>
                  无法加载该线索详情
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--color-sub)', maxWidth: 420 }}>
                  {detailError instanceof Error ? detailError.message : '线索可能已被删除，或当前网络异常。'}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button type="button" className="btn btn-sm" onClick={() => void refetchDetail()}>
                    <RefreshCw size={12} /> 重新加载
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={closeLeadDetail}>
                    返回列表
                  </button>
                </div>
              </div>
            ) : (
              <div className="lead-modal-split">
                {/* Left Main Pane: Structured Lead Profile & Follow-up Editing */}
                <div className="lead-modal-main">
                  {/* Section 1: Contact & Profile */}
                  <div className="lead-section-block">
                    <div className="lead-section-head">
                      <span className="lead-section-title">
                        <UserRound size={14} style={{ color: 'var(--color-brand)' }} /> 基础画像与联系方式
                      </span>
                    </div>
                    <div className="grid-3" style={{ gap: 12 }}>
                      <div>
                        <label className="field-label">客户姓名 / 称呼</label>
                        <input
                          className="input"
                          placeholder="如：沈清岚 / 张先生"
                          value={editForm.name}
                          onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="field-label">手机号</label>
                        <div className="lead-input-with-copy">
                          <input
                            className="input num"
                            placeholder="11位手机号"
                            value={editForm.phone}
                            onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                          />
                          {editForm.phone && (
                            <button
                              type="button"
                              className="lead-input-copy-btn"
                              title="复制手机号"
                              onClick={() => copyText(editForm.phone, '手机号')}
                            >
                              <Copy size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div>
                        <label className="field-label">微信号</label>
                        <div className="lead-input-with-copy">
                          <input
                            className="input"
                            placeholder="微信号或同手机号"
                            value={editForm.wechat}
                            onChange={(e) => setEditForm((f) => ({ ...f, wechat: e.target.value }))}
                          />
                          {editForm.wechat && (
                            <button
                              type="button"
                              className="lead-input-copy-btn"
                              title="复制微信号"
                              onClick={() => copyText(editForm.wechat, '微信号')}
                            >
                              <Copy size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div>
                        <label className="field-label">公司 / 机构</label>
                        <input
                          className="input"
                          placeholder="公司或组织名称"
                          value={editForm.company}
                          onChange={(e) => setEditForm((f) => ({ ...f, company: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="field-label">所在城市</label>
                        <input
                          className="input"
                          placeholder="如：深圳 / 上海"
                          value={editForm.city}
                          onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="field-label">邮箱</label>
                        <input
                          className="input"
                          placeholder="name@company.com"
                          value={editForm.email}
                          onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="field-label">预算 / 规模</label>
                        <input
                          className="input"
                          placeholder="如：10-20万 / 50人"
                          value={editForm.budget}
                          onChange={(e) => setEditForm((f) => ({ ...f, budget: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="field-label">跟进负责人</label>
                        <input
                          className="input"
                          placeholder="如：陈顾问"
                          value={editForm.ownerName}
                          onChange={(e) => setEditForm((f) => ({ ...f, ownerName: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="field-label">下次跟进时间</label>
                        <input
                          className="input num"
                          type="datetime-local"
                          value={editForm.nextFollowUpAt}
                          onChange={(e) => setEditForm((f) => ({ ...f, nextFollowUpAt: e.target.value }))}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Intent & Status */}
                  <div className="lead-section-block">
                    <div className="lead-section-head">
                      <span className="lead-section-title">
                        <Sparkles size={14} style={{ color: 'var(--color-brand)' }} /> 意向评级与跟进状态
                      </span>
                    </div>
                    <div className="grid-3" style={{ gap: 12 }}>
                      <div>
                        <label className="field-label">跟进状态</label>
                        <select
                          className="select"
                          value={editForm.status}
                          onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
                        >
                          <option value="new">待回电</option>
                          <option value="contacted">已联系</option>
                          <option value="qualified">高意向</option>
                          <option value="closed">已成交/归档</option>
                          <option value="invalid">无效/过滤</option>
                        </select>
                      </div>
                      <div>
                        <label className="field-label">意向评级</label>
                        <select
                          className="select"
                          value={editForm.intentLevel}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, intentLevel: e.target.value as 'A' | 'B' | 'C' }))
                          }
                        >
                          <option value="A">A 高意向</option>
                          <option value="B">B 中意向</option>
                          <option value="C">C 待培育</option>
                        </select>
                      </div>
                      <div>
                        <label className="field-label">意向评分 (0-100)</label>
                        <input
                          className="input num"
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          value={editForm.leadScore}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditForm((f) => ({
                              ...f,
                              leadScore: val === '' ? 0 : clampLeadScore(val, f.leadScore),
                            }));
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="field-label">业务标签（逗号分隔）</label>
                      <input
                        className="input"
                        value={editForm.tagsText}
                        onChange={(e) => setEditForm((f) => ({ ...f, tagsText: e.target.value }))}
                        placeholder="私有化部署, 询价意向, 急需跟进"
                      />
                    </div>
                  </div>

                  {/* Section 3: Summary & Sales Notes */}
                  <div className="lead-section-block">
                    <div className="lead-section-head">
                      <span className="lead-section-title">
                        <FileText size={14} style={{ color: 'var(--color-brand)' }} /> 需求摘要与销售跟进
                      </span>
                    </div>
                    <div className="grid-2" style={{ gap: 12 }}>
                      <div>
                        <label className="field-label">AI 结构化需求摘要</label>
                        <textarea
                          className="textarea"
                          rows={3}
                          placeholder="提炼客户核心诉求、部署场景与关键顾虑…"
                          value={editForm.intentSummary}
                          onChange={(e) => setEditForm((f) => ({ ...f, intentSummary: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="field-label">销售跟进备注</label>
                        <textarea
                          className="textarea"
                          rows={3}
                          placeholder="记录回电情况、报价反馈与下一步计划…"
                          value={editForm.notes}
                          onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 4: Site Custom Fields */}
                  {customFieldKeys.length > 0 && (
                    <div className="lead-section-block">
                      <div className="lead-section-head">
                        <span className="lead-section-title">站点自定义业务字段</span>
                      </div>
                      <div className="grid-2" style={{ gap: 12 }}>
                        {customFieldKeys.map((key) => {
                          const def = customFieldDefs.find((d) => d.key === key);
                          return (
                            <div key={key}>
                              <label className="field-label" style={{ fontSize: 11.5 }}>
                                {def ? `${def.label} (${key})` : key}
                              </label>
                              <input
                                className="input"
                                value={editForm.customFields[key] || ''}
                                onChange={(e) =>
                                  setEditForm((f) => ({
                                    ...f,
                                    customFields: { ...f.customFields, [key]: e.target.value },
                                  }))
                                }
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Aside Pane: AI Cleaning Report, Attribution Metadata & Timeline */}
                <div className="lead-modal-aside">
                  {/* AI Cleaning Summary Card */}
                  <div className="lead-aside-card is-ai">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 12.5,
                          color: 'var(--color-brand)',
                        }}
                      >
                        <Sparkles size={13} /> AI 结构化清洗报告
                      </strong>
                      <span
                        className={`badge ${(CLEAN_STATUS_META[detailItem.cleanStatus] || CLEAN_STATUS_META.pending).cls}`}
                      >
                        {(CLEAN_STATUS_META[detailItem.cleanStatus] || CLEAN_STATUS_META.pending).label}
                      </span>
                    </div>
                    <div style={{ color: 'var(--color-ink)', fontSize: 12, lineHeight: 1.55 }}>
                      {detailItem.cleanNotes || '尚未执行 AI 清洗，点击右上角「AI 重新清洗」立即提取结构化字段。'}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 11,
                        color: 'var(--color-sub)',
                        paddingTop: 4,
                        borderTop: '1px solid rgba(15, 98, 254, 0.12)',
                      }}
                    >
                      <span>引擎：{detailItem.cleanMode || '未执行'}</span>
                      <span className="num">
                        置信度：
                        {detailItem.aiConfidence !== null
                          ? `${Math.round(detailItem.aiConfidence * 100)}%`
                          : '暂无'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ alignSelf: 'flex-start', height: 26, fontSize: 11.5 }}
                      onClick={() => setShowRawJson((v) => !v)}
                    >
                      {showRawJson ? '收起原始表单快照' : '对比原始表单 / 话术快照'}
                    </button>
                    {showRawJson && (
                      <pre
                        style={{
                          margin: 0,
                          padding: 10,
                          borderRadius: 8,
                          background: '#0F172A',
                          color: '#E2E8F0',
                          fontSize: 11,
                          overflowX: 'auto',
                          maxHeight: 180,
                          lineHeight: 1.5,
                        }}
                      >
                        {JSON.stringify(detailItem.rawPayload || {}, null, 2)}
                      </pre>
                    )}
                  </div>

                  {/* Attribution Metadata Card */}
                  {detailItem.conversationId && (
                    <div
                      className="lead-aside-card"
                      style={{
                        background: '#F4F8FF',
                        borderColor: 'var(--color-brand-line)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 12.5, color: 'var(--color-brand)', display: 'flex', alignItems: 'center', gap: 5 }}>
                          <Sparkles size={13} /> 留资对话制胜话术复盘
                        </strong>
                        {detailData?.leadInsight && (
                          <span className="badge badge-blue">
                            {detailData.leadInsight.attributionLabel}
                          </span>
                        )}
                      </div>

                      {detailData?.leadInsight ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                            <span className="badge badge-purple num">
                              第 {detailData.leadInsight.convertedAtTurn} 轮转化
                            </span>
                            {detailData.leadInsight.tacticTags.map((t) => (
                              <span key={t} className="badge badge-gray">
                                {t}
                              </span>
                            ))}
                          </div>
                          <div style={{ color: 'var(--color-ink)', lineHeight: 1.55 }}>
                            {detailData.leadInsight.coachingTakeaway}
                          </div>
                          {detailData.leadInsight.winningUtterance && (
                            <div
                              style={{
                                padding: '6px 8px',
                                borderRadius: 7,
                                background: '#FFFFFF',
                                border: '1px solid var(--color-line)',
                                fontSize: 11.5,
                                color: 'var(--color-sub)',
                              }}
                            >
                              促单话术：「{detailData.leadInsight.winningUtterance.slice(0, 96)}
                              {detailData.leadInsight.winningUtterance.length > 96 ? '…' : ''}」
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: 'var(--color-sub)', lineHeight: 1.5 }}>
                          可分析本通留资聊天记录，自动沉淀高优 FAQ 并生成提示词或利益钩子迭代建议供管理员拍板。
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 2 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ height: 26, fontSize: 11.5 }}
                          disabled={leadEvolutionMutation.isPending}
                          onClick={() =>
                            leadEvolutionMutation.mutate({
                              conversationId: detailItem.conversationId!,
                              siteId: detailItem.siteId,
                              generateProposalImmediate: false,
                            })
                          }
                        >
                          {leadEvolutionMutation.isPending ? '分析中…' : '复盘本通话术'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ height: 26, fontSize: 11.5 }}
                          disabled={leadEvolutionMutation.isPending}
                          onClick={() =>
                            leadEvolutionMutation.mutate({
                              conversationId: detailItem.conversationId!,
                              siteId: detailItem.siteId,
                              generateProposalImmediate: true,
                            })
                          }
                        >
                          生成话术建议去审批 →
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="lead-aside-card">
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-ink)' }}>线索归属与时间信息</div>
                    <div className="lead-meta-list">
                      <div className="lead-meta-item is-full">
                        <span className="lead-meta-label">完整线索 ID</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <code
                            className="num"
                            style={{
                              fontSize: 11,
                              color: 'var(--color-ink)',
                              background: 'var(--color-wash)',
                              padding: '2px 6px',
                              borderRadius: 5,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {detailItem.id}
                          </code>
                          <button
                            type="button"
                            className="lead-inline-copy"
                            title="复制完整 ID"
                            onClick={() => copyText(detailItem.id, '线索 ID')}
                          >
                            <Copy size={11} />
                          </button>
                        </div>
                      </div>
                      <div className="lead-meta-item">
                        <span className="lead-meta-label">捕获来源</span>
                        <span className="lead-meta-value">
                          {CHANNEL_LABELS[detailItem.captureChannel] || detailItem.captureChannel}
                          {detailItem.entryChannel && ENTRY_LABELS[detailItem.entryChannel]
                            ? ` · ${ENTRY_LABELS[detailItem.entryChannel]}`
                            : ''}
                        </span>
                      </div>
                      <div className="lead-meta-item">
                        <span className="lead-meta-label">累计提交</span>
                        <span className="lead-meta-value num">{detailItem.submitCount} 次</span>
                      </div>
                      <div className="lead-meta-item">
                        <span className="lead-meta-label">首次录入</span>
                        <span className="lead-meta-value num">{formatLeadDateTime(detailItem.createdAt).compact}</span>
                      </div>
                      <div className="lead-meta-item">
                        <span className="lead-meta-label">最近更新</span>
                        <span className="lead-meta-value num">{formatLeadDateTime(detailItem.updatedAt).compact}</span>
                      </div>
                      {detailItem.sourceUrl && (
                        <div className="lead-meta-item is-full">
                          <span className="lead-meta-label">来源页面</span>
                          {isSafeHttpUrl(detailItem.sourceUrl) ? (
                            <a
                              href={detailItem.sourceUrl.trim()}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                fontSize: 11.5,
                                color: 'var(--color-brand)',
                                textDecoration: 'none',
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {detailItem.sourceUrl}
                            </a>
                          ) : (
                            <span
                              style={{
                                fontSize: 11.5,
                                color: 'var(--color-sub)',
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {detailItem.sourceUrl}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Activity Timeline Card */}
                  <div className="lead-aside-card">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: 'var(--color-ink)',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <History size={13} style={{ color: 'var(--color-sub)' }} /> 清洗与跟进时间轴
                      </span>
                      <span className="badge badge-gray num">{(detailData?.activities || []).length}</span>
                    </div>
                    <div className="lead-timeline">
                      {(detailData?.activities || []).map((act) => (
                        <div key={act.id} className="lead-timeline-item">
                          <span className="lead-timeline-dot" />
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                              marginBottom: 2,
                            }}
                          >
                            <strong style={{ fontSize: 12, color: 'var(--color-ink)' }}>
                              {ACTIVITY_LABELS[act.activityType] || act.activityType}
                            </strong>
                            <span className="num" style={{ color: 'var(--color-faint)', fontSize: 10.5 }}>
                              {formatLeadDateTime(act.createdAt).compact}
                            </span>
                          </div>
                          <div style={{ color: 'var(--color-sub)', fontSize: 11.5, lineHeight: 1.48 }}>
                            {act.summary}
                          </div>
                        </div>
                      ))}
                      {(detailData?.activities || []).length === 0 && (
                        <div style={{ fontSize: 12, color: 'var(--color-faint)' }}>暂无时间轴记录</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Sticky Modal Footer */}
            <div className="lead-modal-footer">
              <div>
                {detailItem && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() =>
                      setDeleteTarget({
                        id: detailItem.id,
                        name: detailItem.name,
                        phone: detailItem.phone,
                        wechat: detailItem.wechat,
                      })
                    }
                  >
                    <Trash2 size={12} /> 删除线索
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={closeLeadDetail}>
                  关闭
                </button>
                {detailItem && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={saveDetailMutation.isPending}
                    onClick={() => saveDetailMutation.mutate()}
                  >
                    <Save size={12} /> {saveDetailMutation.isPending ? '保存中…' : '保存修改'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 1: AI Paste / Manual Create Lead */}
      {showCreateModal && (
        <div className="modal-backdrop" onClick={() => setShowCreateModal(false)}>
          <div
            className="modal-card"
            style={{ width: 'min(820px, 94vw)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={15} style={{ color: 'var(--color-brand)' }} /> AI 文本 / 表单智能录入线索
              </h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowCreateModal(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="grid-2" style={{ gap: 10 }}>
                <div>
                  <label className="field-label">归属站点</label>
                  <select
                    className="select"
                    value={createSiteId}
                    onChange={(e) => setCreateSiteId(e.target.value)}
                  >
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer', paddingBottom: 8 }}>
                    <input
                      type="checkbox"
                      checked={manualUseAi}
                      onChange={(e) => setManualUseAi(e.target.checked)}
                    />
                    入库时自动执行 AI 结构化清洗与评级
                  </label>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                  <label className="field-label" style={{ marginBottom: 0 }}>
                    粘贴客户聊天记录、表单或名片文本
                  </label>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    disabled={parsePreviewMutation.isPending || (!pasteText.trim() && !manualPhone && !manualWechat)}
                    onClick={() => parsePreviewMutation.mutate()}
                  >
                    <Wand2 size={12} /> {parsePreviewMutation.isPending ? 'AI 解析中…' : 'AI 智能解析预览'}
                  </button>
                </div>
                <textarea
                  className="textarea"
                  rows={3}
                  placeholder="例如：张总，深圳华数科技，50人团队想看私有化部署方案，预算15-20万，手机138 0013 9988微信同号，最好明天上午联系"
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                />
              </div>

              {previewResult && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: '#F0FDF4',
                    border: '1px solid #86EFAC',
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#15803D', fontWeight: 600, marginBottom: 4 }}>
                    <CheckCircle2 size={14} /> AI 已清洗并自动回填下方表单（{previewResult.intentLevel} 类 / {previewResult.leadScore} 分 · {previewResult.cleanMode}）
                  </div>
                  <div style={{ color: '#166534' }}>{previewResult.cleanNotes}</div>
                  {Object.keys(previewResult.customFields || {}).length > 0 && (
                    <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {Object.entries(previewResult.customFields).map(([k, v]) => (
                        <span key={k} className="badge badge-green">
                          {k}: {v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid-3" style={{ gap: 10 }}>
                <div>
                  <label className="field-label">手机号</label>
                  <input
                    className="input"
                    placeholder="11位手机号"
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">微信号</label>
                  <input
                    className="input"
                    placeholder="微信号或同手机号"
                    value={manualWechat}
                    onChange={(e) => setManualWechat(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">客户称呼</label>
                  <input
                    className="input"
                    placeholder="张先生 / 李女士"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">公司 / 机构</label>
                  <input
                    className="input"
                    value={manualCompany}
                    onChange={(e) => setManualCompany(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">城市</label>
                  <input
                    className="input"
                    value={manualCity}
                    onChange={(e) => setManualCity(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">预算 / 规模</label>
                  <input
                    className="input"
                    value={manualBudget}
                    onChange={(e) => setManualBudget(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="field-label">核心需求摘要</label>
                <input
                  className="input"
                  value={manualSummary}
                  onChange={(e) => setManualSummary(e.target.value)}
                  placeholder="可选，留空将由 AI 自动提炼"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button type="button" className="btn" onClick={() => setShowCreateModal(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={createLeadMutation.isPending || !createSiteId}
                  onClick={() => createLeadMutation.mutate()}
                >
                  {createLeadMutation.isPending ? '正在入库清洗…' : '确认录入线索库'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: External Agent / Form Ingest API Guide */}
      {showWebhookModal && (
        <div className="modal-backdrop" onClick={() => setShowWebhookModal(false)}>
          <div className="modal-card" style={{ width: 'min(760px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3 style={{ margin: 0 }}>外部表单 / Agent 线索自动清洗接入</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowWebhookModal(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 12.5, color: 'var(--color-sub)' }}>
                开放入库接口：<code>POST /api/v1/leads/ingest</code>（传入 <code>siteKey</code> 与表单字段或 <code>rawText</code>）
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: 10,
                  background: '#0F172A',
                  color: '#E2E8F0',
                  fontSize: 12,
                  overflowX: 'auto',
                  lineHeight: 1.55,
                }}
              >
                {sampleCurl}
              </pre>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => copyText(sampleCurl, '接入示例命令')}
                >
                  <Copy size={13} /> 复制命令
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setShowWebhookModal(false)}>
                  我知道了
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Centered Delete Lead Confirmation */}
      {deleteTarget && (
        <div
          className="modal-backdrop modal-confirm-backdrop"
          onClick={() => !deleteLeadMutation.isPending && setDeleteTarget(null)}
        >
          <div
            className="modal-card"
            role="alertdialog"
            aria-modal="true"
            aria-label="确认删除线索"
            style={{ width: 'min(440px, 92vw)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-head">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 7, color: 'var(--status-red)' }}>
                <AlertTriangle size={16} /> 确认删除线索
              </h3>
              <button
                type="button"
                className="btn btn-sm"
                disabled={deleteLeadMutation.isPending}
                onClick={() => setDeleteTarget(null)}
              >
                <X size={14} />
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 13, color: 'var(--color-ink)', lineHeight: 1.6 }}>
                确定永久删除以下线索及其清洗与跟进时间轴记录吗？此操作无法撤销。
              </div>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--color-wash)',
                  border: '1px solid var(--color-line)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  fontSize: 12.5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong>{deleteTarget.name || '未留称呼'}</strong>
                  <span className="badge badge-gray num" style={{ fontFamily: 'monospace' }}>
                    {formatLeadShortId(deleteTarget.id)}
                  </span>
                </div>
                <div className="num" style={{ color: 'var(--color-sub)', fontSize: 12 }}>
                  联系方式：{deleteTarget.phone || deleteTarget.wechat || '未留联系方式'}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={deleteLeadMutation.isPending}
                  onClick={() => setDeleteTarget(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{
                    background: 'var(--status-red)',
                    borderColor: 'var(--status-red)',
                    color: '#fff',
                  }}
                  disabled={deleteLeadMutation.isPending}
                  onClick={() => deleteLeadMutation.mutate(deleteTarget.id)}
                >
                  <Trash2 size={12} /> {deleteLeadMutation.isPending ? '删除中…' : '确认永久删除'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </Layout>
  );
}
