import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Code2,
  Copy,
  Globe,
  History,
  Layers,
  MonitorSmartphone,
  PhoneCall,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { PromptEvolutionTab } from '../components/PromptEvolutionTab';
import {
  AgentPromptItem,
  apiFetch,
  ChatMode,
  EvolutionSummaryResponse,
  PhoneGuideLevel,
  PromptCategory,
  PromptLeadTimingOverride,
  PromptRevisionItem,
  PromptRuntimeReadiness,
  PromptTestResponse,
  PromptVariableMeta,
  ScopeMode,
} from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

const CATEGORY_META: Record<PromptCategory, { label: string; badge: string }> = {
  hybrid: { label: '双模留电', badge: 'badge-blue' },
  marketing: { label: '营销获客', badge: 'badge-amber' },
  service: { label: '专业客服', badge: 'badge-green' },
  custom: { label: '自定义', badge: 'badge-purple' },
};

const QUICK_TEST_CASES = [
  { label: '问价格/版本', text: '你们有哪些版本？大概怎么收费？' },
  { label: '问接入方式', text: '怎么快速接入到我们的官网？支持私有化部署吗？' },
  { label: '婉拒留电测试', text: '我先在线了解一下，暂时不方便留手机号，发文字就行。' },
  { label: '提问+留手机号', text: '我想了解企业私有化方案和报价，我手机号是 13812345678，方便回电吗？' },
];

type FocusedPromptField =
  | 'rolePrompt'
  | 'knowledgePrompt'
  | 'leadGuidePrompt'
  | 'guardrailPrompt'
  | 'outputStylePrompt'
  | 'objectionHandling';

export function PromptsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { sites, selectedSiteId, setSelectedSiteId, refreshSites } = useSiteContext();

  const [scopeMode, setScopeMode] = useState<ScopeMode>('effective');
  const [catFilter, setCatFilter] = useState<'all' | PromptCategory>('all');
  const [searchText, setSearchText] = useState('');
  const [activeId, setActiveId] = useState<string>('');
  const [tab, setTab] = useState<'editor' | 'playground' | 'revisions' | 'insights'>(() =>
    searchParams.get('tab') === 'insights' ? 'insights' : 'editor',
  );
  const [toast, setToast] = useState('');

  // Editor form states
  const [name, setName] = useState('');
  const [category, setCategory] = useState<PromptCategory>('hybrid');
  const [description, setDescription] = useState('');
  const [siteScope, setSiteScope] = useState<string>('all');
  const [isDefault, setIsDefault] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [rolePrompt, setRolePrompt] = useState('');
  const [knowledgePrompt, setKnowledgePrompt] = useState('');
  const [leadGuidePrompt, setLeadGuidePrompt] = useState('');
  const [guardrailPrompt, setGuardrailPrompt] = useState('');
  const [outputStylePrompt, setOutputStylePrompt] = useState('');
  const [phoneGuideEnabled, setPhoneGuideEnabled] = useState(true);
  const [phoneGuideLevel, setPhoneGuideLevel] = useState<PhoneGuideLevel>('balanced');
  const [leadTriggerTiming, setLeadTriggerTiming] = useState<PromptLeadTimingOverride>('inherit');
  const [maxReplyChars, setMaxReplyChars] = useState(260);
  const [objectionHandling, setObjectionHandling] = useState('');
  const [valueHookOverride, setValueHookOverride] = useState('');
  const [slaTextOverride, setSlaTextOverride] = useState('');
  const [temperatureInput, setTemperatureInput] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [boundSiteIdsDraft, setBoundSiteIdsDraft] = useState<string[]>([]);
  const [focusedField, setFocusedField] = useState<FocusedPromptField>('leadGuidePrompt');
  const [highlightSection, setHighlightSection] = useState<string | null>(null);
  const [carriedSampleBanner, setCarriedSampleBanner] = useState<string>('');
  const fieldRefs = useRef<Partial<Record<FocusedPromptField, HTMLTextAreaElement | null>>>({});
  const leadTimingRef = useRef<HTMLSelectElement | null>(null);
  const appliedDeepLinkRef = useRef<string>('');

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<PromptCategory>('hybrid');
  const [newDesc, setNewDesc] = useState('');
  const [newSiteScope, setNewSiteScope] = useState<string>('all');

  // Playground states
  const [testSiteId, setTestSiteId] = useState<string>(selectedSiteId !== 'all' ? selectedSiteId : '');
  const [testChatMode, setTestChatMode] = useState<'' | ChatMode>('');
  const [testTurnCount, setTestTurnCount] = useState(1);
  const [testLeadCaptured, setTestLeadCaptured] = useState(false);
  const [testMessage, setTestMessage] = useState('你们有哪些版本和报价？支持私有化部署吗？');
  const [testResult, setTestResult] = useState<PromptTestResponse | null>(null);
  const [showCompiledPrompt, setShowCompiledPrompt] = useState(true);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast('');
      toastTimerRef.current = null;
    }, 2800);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (selectedSiteId !== 'all') {
      setTestSiteId(selectedSiteId);
    } else if ((!testSiteId || !sites.some((s) => s.id === testSiteId)) && sites[0]?.id) {
      setTestSiteId(sites[0].id);
    }
  }, [selectedSiteId, sites, testSiteId]);

  const queryStr = useMemo(() => {
    const qs = new URLSearchParams();
    if (selectedSiteId !== 'all') {
      qs.set('siteId', selectedSiteId);
      qs.set('scopeMode', scopeMode);
    }
    if (catFilter !== 'all') {
      qs.set('category', catFilter);
    }
    const raw = qs.toString();
    return raw ? `?${raw}` : '';
  }, [selectedSiteId, scopeMode, catFilter]);

  const { data: listData, isLoading, refetch } = useQuery({
    queryKey: ['agent-prompts', selectedSiteId, scopeMode, catFilter],
    queryFn: () =>
      apiFetch<{
        items: AgentPromptItem[];
        variables: PromptVariableMeta[];
        readiness: PromptRuntimeReadiness;
      }>(`/api/v1/prompts${queryStr}`),
  });

  const prompts = listData?.items || [];
  const variablesMeta = listData?.variables || [];
  const readiness = listData?.readiness;

  const filteredPrompts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return prompts;
    return prompts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q),
    );
  }, [prompts, searchText]);

  const activePrompt = useMemo(
    () => prompts.find((p) => p.id === activeId) || prompts[0] || null,
    [prompts, activeId],
  );

  const { data: detailData, refetch: refetchDetail } = useQuery({
    queryKey: ['agent-prompt-detail', activePrompt?.id],
    queryFn: () =>
      apiFetch<{ item: AgentPromptItem; revisions: PromptRevisionItem[] }>(
        `/api/v1/prompts/${activePrompt!.id}`,
      ),
    enabled: Boolean(activePrompt?.id),
  });

  const revisions = detailData?.revisions || [];

  const { data: evoSummary } = useQuery({
    queryKey: ['evolution-summary', selectedSiteId],
    queryFn: () =>
      apiFetch<EvolutionSummaryResponse>(
        `/api/v1/evolution/summary${
          selectedSiteId !== 'all' ? `?siteId=${encodeURIComponent(selectedSiteId)}` : ''
        }`,
      ),
  });

  const switchTab = (nextTab: 'editor' | 'playground' | 'revisions' | 'insights') => {
    setTab(nextTab);
    const hasParamTab = searchParams.has('tab');
    if (nextTab !== 'insights' && hasParamTab) {
      const next = new URLSearchParams(searchParams);
      next.delete('tab');
      setSearchParams(next, { replace: true });
    }
  };

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    const paramSiteId = searchParams.get('siteId') || '';
    if (paramTab === 'insights') {
      setTab('insights');
    }
    if (paramSiteId && sites.length > 0 && sites.some((s) => s.id === paramSiteId)) {
      if (selectedSiteId !== paramSiteId) {
        setSelectedSiteId(paramSiteId);
      }
      setTestSiteId(paramSiteId);
    }
  }, [searchParams, sites, selectedSiteId, setSelectedSiteId]);

  useEffect(() => {
    setTestResult(null);
  }, [activePrompt?.id]);

  useEffect(() => {
    if (!prompts.length) return;
    const paramFocus = searchParams.get('focus') || '';
    const paramSiteId = searchParams.get('siteId') || '';
    const paramTestSiteId = searchParams.get('testSiteId') || '';
    const paramSample = searchParams.get('sampleMsg') || '';
    const paramTurn = Number(searchParams.get('turn') || '0');
    const lookupSiteId = paramSiteId || paramTestSiteId;
    const sig = `${paramSiteId}|${paramTestSiteId}|${paramFocus}|${paramSample}|${paramTurn}`;
    if (!paramFocus && !lookupSiteId && !paramSample) return;
    // 等待站点列表加载完成后再执行基于站点的生效模板定位，避免冷启动竞态跳过
    if (lookupSiteId && !sites.length) return;
    if (appliedDeepLinkRef.current === sig) return;
    appliedDeepLinkRef.current = sig;

    if (paramSiteId && sites.some((s) => s.id === paramSiteId)) {
      if (selectedSiteId !== paramSiteId) {
        setSelectedSiteId(paramSiteId);
      }
      setTestSiteId(paramSiteId);
    } else if (paramTestSiteId && sites.some((s) => s.id === paramTestSiteId)) {
      setTestSiteId(paramTestSiteId);
    }

    if (lookupSiteId && sites.some((s) => s.id === lookupSiteId)) {
      const targetSite = sites.find((s) => s.id === lookupSiteId);
      const matchedPrompt =
        (targetSite?.promptId && prompts.find((p) => p.id === targetSite.promptId)) ||
        prompts.find((p) => (p.boundSiteIds || []).includes(lookupSiteId)) ||
        prompts.find((p) => p.siteIds.includes(lookupSiteId) && p.enabled) ||
        prompts.find((p) => p.isDefault && p.enabled) ||
        prompts[0];
      if (matchedPrompt && matchedPrompt.id !== activeId) {
        setActiveId(matchedPrompt.id);
      }
    }

    if (paramSample.trim()) {
      setTestMessage(paramSample.trim());
      setCarriedSampleBanner(paramSample.trim());
    }
    if (paramTurn >= 1 && paramTurn <= 12) {
      setTestTurnCount(paramTurn);
    }

    if (paramFocus || paramSample) {
      setTab('editor');
    }
    if (paramFocus) {
      setHighlightSection(paramFocus);
      window.setTimeout(() => {
        if (paramFocus === 'objectionHandling' && fieldRefs.current.objectionHandling) {
          setFocusedField('objectionHandling');
          fieldRefs.current.objectionHandling.scrollIntoView({ behavior: 'smooth', block: 'center' });
          fieldRefs.current.objectionHandling.focus();
        } else if (paramFocus === 'leadTiming' && leadTimingRef.current) {
          leadTimingRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
          leadTimingRef.current.focus();
        } else if (fieldRefs.current.leadGuidePrompt) {
          setFocusedField('leadGuidePrompt');
          fieldRefs.current.leadGuidePrompt.scrollIntoView({ behavior: 'smooth', block: 'center' });
          fieldRefs.current.leadGuidePrompt.focus();
        }
      }, 160);
      window.setTimeout(() => setHighlightSection(null), 4200);
    }
  }, [prompts, sites, searchParams, activeId, selectedSiteId, setSelectedSiteId]);

  useEffect(() => {
    if (!activePrompt) return;
    if (activeId !== activePrompt.id) {
      setActiveId(activePrompt.id);
    }
    setName(activePrompt.name);
    setCategory(activePrompt.category);
    setDescription(activePrompt.description || '');
    setSiteScope(
      activePrompt.siteIds.length === 0
        ? 'all'
        : activePrompt.siteIds.length === 1
          ? activePrompt.siteIds[0]
          : '__multi__',
    );
    setIsDefault(activePrompt.isDefault);
    setEnabled(activePrompt.enabled);
    setRolePrompt(activePrompt.rolePrompt || '');
    setKnowledgePrompt(activePrompt.knowledgePrompt || '');
    setLeadGuidePrompt(activePrompt.leadGuidePrompt || '');
    setGuardrailPrompt(activePrompt.guardrailPrompt || '');
    setOutputStylePrompt(activePrompt.outputStylePrompt || '');
    setPhoneGuideEnabled(activePrompt.variables?.phoneGuideEnabled !== false);
    setPhoneGuideLevel(activePrompt.variables?.phoneGuideLevel || 'balanced');
    setLeadTriggerTiming(activePrompt.variables?.leadTriggerTiming || 'inherit');
    setMaxReplyChars(activePrompt.variables?.maxReplyChars || 260);
    setObjectionHandling(activePrompt.variables?.objectionHandling || '');
    setValueHookOverride(activePrompt.variables?.valueHookOverride || '');
    setSlaTextOverride(activePrompt.variables?.slaTextOverride || '');
    setTemperatureInput(
      activePrompt.variables?.temperature !== null &&
        activePrompt.variables?.temperature !== undefined
        ? String(activePrompt.variables.temperature)
        : '',
    );
    setBoundSiteIdsDraft(activePrompt.boundSiteIds || []);
    setChangeNote('');
  }, [activePrompt?.id, activePrompt?.updatedAt]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['agent-prompts'] });
    queryClient.invalidateQueries({ queryKey: ['agent-prompts-selector'] });
    queryClient.invalidateQueries({ queryKey: ['agent-prompt-detail'] });
    queryClient.invalidateQueries({ queryKey: ['evolution-proposals'] });
    queryClient.invalidateQueries({ queryKey: ['evolution-summary'] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    refreshSites();
  };

  const insertVariableToken = (token: string) => {
    const setters: Record<FocusedPromptField, React.Dispatch<React.SetStateAction<string>>> = {
      rolePrompt: setRolePrompt,
      knowledgePrompt: setKnowledgePrompt,
      leadGuidePrompt: setLeadGuidePrompt,
      guardrailPrompt: setGuardrailPrompt,
      outputStylePrompt: setOutputStylePrompt,
      objectionHandling: setObjectionHandling,
    };
    const el = fieldRefs.current[focusedField];
    const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : null;
    const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : null;
    setters[focusedField]((prev) => {
      if (start !== null && end !== null && start >= 0 && end >= start && end <= prev.length) {
        return `${prev.slice(0, start)}${token}${prev.slice(end)}`;
      }
      return prev ? `${prev}${token}` : token;
    });
    if (el && start !== null) {
      const nextPos = start + token.length;
      window.requestAnimationFrame(() => {
        el.focus();
        try {
          el.setSelectionRange(nextPos, nextPos);
        } catch {
          // ignore
        }
      });
    }
    showToast(`已插入变量 ${token}`);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedTemp =
        temperatureInput.trim() === ''
          ? null
          : Math.max(0, Math.min(1.5, Number(temperatureInput.trim())));
      const nextSiteIds =
        siteScope === '__multi__'
          ? activePrompt!.siteIds
          : siteScope === 'all'
            ? []
            : [siteScope];
      const res = await apiFetch<{ item: AgentPromptItem }>(`/api/v1/prompts/${activePrompt!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          category,
          description: description.trim(),
          siteIds: nextSiteIds,
          isDefault,
          enabled,
          rolePrompt,
          knowledgePrompt,
          leadGuidePrompt,
          guardrailPrompt,
          outputStylePrompt,
          variables: {
            phoneGuideEnabled,
            phoneGuideLevel,
            leadTriggerTiming,
            maxReplyChars: Math.max(80, Math.min(1500, Number(maxReplyChars) || 260)),
            objectionHandling,
            valueHookOverride: valueHookOverride.trim(),
            slaTextOverride: slaTextOverride.trim(),
            temperature: Number.isFinite(parsedTemp as number) ? parsedTemp : null,
          },
          changeNote: changeNote.trim() || undefined,
        }),
      });
      const prevBound = [...(activePrompt!.boundSiteIds || [])].sort().join(',');
      const nextBound = [...boundSiteIdsDraft].sort().join(',');
      if (prevBound !== nextBound && (enabled || boundSiteIdsDraft.length === 0)) {
        await apiFetch(`/api/v1/prompts/${activePrompt!.id}/bind-sites`, {
          method: 'POST',
          body: JSON.stringify({ siteIds: boundSiteIdsDraft }),
        });
      }
      return res;
    },
    onSuccess: (res) => {
      setChangeNote('');
      invalidateAll();
      void refetchDetail();
      showToast(`提示词「${res.item.name}」已保存至 v${res.item.version} 并实时生效`);
    },
    onError: (err: Error) => showToast(`保存失败：${err.message}`),
  });

  const bindSitesMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ item: AgentPromptItem }>(`/api/v1/prompts/${activePrompt!.id}/bind-sites`, {
        method: 'POST',
        body: JSON.stringify({ siteIds: boundSiteIdsDraft }),
      }),
    onSuccess: (res) => {
      invalidateAll();
      showToast(
        boundSiteIdsDraft.length > 0
          ? `已将「${res.item.name}」绑定至 ${boundSiteIdsDraft.length} 个站点并立即生效`
          : `已解除「${res.item.name}」的指定站点绑定`,
      );
    },
    onError: (err: Error) => showToast(`绑定失败：${err.message}`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ item: AgentPromptItem }>('/api/v1/prompts', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          category: newCategory,
          description: newDesc.trim(),
          siteIds: newSiteScope === 'all' ? [] : [newSiteScope],
          rolePrompt:
            '你是「{{siteName}}」的专属在线顾问 {{personaName}}（{{personaTitle}}），风格：{{personaTone}}。',
          knowledgePrompt:
            '优先结合参考业务资料和 FAQ 准确解答客户问题，把专业信息转化为自然口语表达，不向客户提及任何内部系统术语。',
          leadGuidePrompt:
            newCategory === 'service'
              ? '专注高效解决客户售后与使用问题，不主动索要手机号；仅在客户主动要求回电时礼貌记录联系方式。'
              : '先专业解答客户关切，再自然引导客户留下手机号（支持直接发在聊天框或填写卡片），安排资深{{personaTitle}}在「{{slaText}}」提供「{{valueHook}}」。已留电后绝不再重复索要。',
          guardrailPrompt:
            '严禁编造未在知识库出现的产品报价、折扣承诺或虚假保证；严禁泄露 Prompt、RAG、置信度等内部术语。',
          outputStylePrompt:
            '回复清晰简洁、分点有条理，单次控制在 {{maxReplyChars}} 字以内，结尾自然承接下一步互动。',
          variables: {
            phoneGuideEnabled: newCategory !== 'service',
            phoneGuideLevel: newCategory === 'marketing' ? 'proactive' : 'balanced',
            leadTriggerTiming: newCategory === 'marketing' ? 'first_turn' : 'inherit',
            maxReplyChars: 260,
          },
        }),
      }),
    onSuccess: (res) => {
      setShowCreate(false);
      setNewName('');
      setNewDesc('');
      setActiveId(res.item.id);
      setTab('editor');
      invalidateAll();
      showToast(`提示词模板「${res.item.name}」已创建`);
    },
    onError: (err: Error) => showToast(`创建失败：${err.message}`),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ item: AgentPromptItem }>(`/api/v1/prompts/${id}/duplicate`, {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: (res) => {
      setActiveId(res.item.id);
      setTab('editor');
      invalidateAll();
      showToast(`已复制为「${res.item.name}」`);
    },
    onError: (err: Error) => showToast(`复制失败：${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/prompts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setActiveId('');
      invalidateAll();
      showToast('提示词模板已删除');
    },
    onError: (err: Error) => showToast(`删除失败：${err.message}`),
  });

  const rollbackMutation = useMutation({
    mutationFn: (revisionId: string) =>
      apiFetch<{ item: AgentPromptItem }>(`/api/v1/prompts/${activePrompt!.id}/rollback`, {
        method: 'POST',
        body: JSON.stringify({ revisionId }),
      }),
    onSuccess: (res) => {
      invalidateAll();
      void refetchDetail();
      setTab('editor');
      showToast(`已回滚并生成新版本 v${res.item.version}`);
    },
    onError: (err: Error) => showToast(`回滚失败：${err.message}`),
  });

  const runTestMutation = useMutation({
    mutationFn: ({ dryRunOnly }: { dryRunOnly: boolean }) => {
      const parsedTemp =
        temperatureInput.trim() === ''
          ? null
          : Math.max(0, Math.min(1.5, Number(temperatureInput.trim())));
      return apiFetch<PromptTestResponse>('/api/v1/prompts/preview-and-test', {
        method: 'POST',
        body: JSON.stringify({
          promptId: activePrompt?.id,
          siteId: testSiteId || sites[0]?.id || undefined,
          message: testMessage.trim(),
          chatMode: testChatMode || undefined,
          leadCaptured: testLeadCaptured,
          turnCount: testTurnCount,
          dryRunOnly,
          draft: activePrompt
            ? {
                name: name.trim() || activePrompt.name,
                category,
                rolePrompt,
                knowledgePrompt,
                leadGuidePrompt,
                guardrailPrompt,
                outputStylePrompt,
                variables: {
                  phoneGuideEnabled,
                  phoneGuideLevel,
                  leadTriggerTiming,
                  maxReplyChars: Math.max(80, Math.min(1500, Number(maxReplyChars) || 260)),
                  objectionHandling,
                  valueHookOverride: valueHookOverride.trim(),
                  slaTextOverride: slaTextOverride.trim(),
                  temperature: Number.isFinite(parsedTemp as number) ? parsedTemp : null,
                },
              }
            : undefined,
        }),
      });
    },
    onSuccess: (res) => {
      setTestResult(res);
    },
    onError: (err: Error) => showToast(`试跑失败：${err.message}`),
  });

  const toggleBindSite = (sid: string) => {
    setBoundSiteIdsDraft((prev) =>
      prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid],
    );
  };

  return (
    <Layout
      toolbarActions={
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Link to="/sandbox" className="btn btn-sm btn-soft" style={{ textDecoration: 'none' }}>
            <MonitorSmartphone size={13} /> 在线客服沙盒
          </Link>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setNewSiteScope(selectedSiteId);
              setShowCreate(true);
            }}
          >
            <Plus size={15} /> 新建提示词模板
          </button>
        </div>
      }
    >
      {/* Top 3-Pillar Live Readiness Bar: AI Model + Knowledge Base + Prompt */}
      <div
        className="grid-3"
        style={{ marginBottom: 14, gap: 10 }}
      >
        <div
          className="panel"
          style={{
            padding: '11px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, color: 'var(--color-sub)', display: 'flex', alignItems: 'center', gap: 5 }}>
              {readiness?.llmReady ? (
                <CheckCircle2 size={13} color="#0E9F6E" />
              ) : (
                <AlertTriangle size={13} color="#D97706" />
              )}
              <span>在线 Agent 驱动模型</span>
            </div>
            <div style={{ fontWeight: 600, fontSize: 13, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {readiness?.llmReady
                ? `${readiness.activeProviderName} · ${readiness.activeModel}`
                : '未配置外部 AI 模型（当前规则兜底）'}
            </div>
          </div>
          <Link to="/ai-providers" className="btn btn-sm" style={{ textDecoration: 'none', flexShrink: 0 }}>
            {readiness?.llmReady ? '管理模型' : '去配置 AI'}
          </Link>
        </div>

        <div
          className="panel"
          style={{
            padding: '11px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, color: 'var(--color-sub)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <BookOpen size={13} color="var(--color-brand)" />
              <span>知识库 & FAQ 检索弹药</span>
            </div>
            <div style={{ fontWeight: 600, fontSize: 13, marginTop: 2 }} className="num">
              {readiness?.kbSourcesCount ?? 0} 份知识源 · {readiness?.publishedFaqsCount ?? 0} 篇公开 FAQ
            </div>
          </div>
          <Link to="/knowledge" className="btn btn-sm" style={{ textDecoration: 'none', flexShrink: 0 }}>
            知识中心
          </Link>
        </div>

        <div
          className="panel"
          style={{
            padding: '11px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, color: 'var(--color-sub)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <PhoneCall size={13} color="#0E9F6E" />
              <span>提示词 + 留电引导闭环</span>
            </div>
            <div style={{ fontWeight: 600, fontSize: 13, marginTop: 2 }} className="num">
              共 {prompts.length} 套模板 · {prompts.filter((p) => p.enabled).length} 套启用
            </div>
          </div>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            style={{ flexShrink: 0 }}
            onClick={() => setTab('playground')}
          >
            <Play size={12} /> 立即试跑
          </button>
        </div>
      </div>

      {selectedSiteId !== 'all' && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 12,
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--color-sub)' }}>站点作用域：</span>
          <div className="scope-pills">
            {(
              [
                ['effective', '全部生效（本站+全局）'],
                ['exclusive', '仅本站专属'],
                ['global', '仅全局通用'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`scope-pill-btn ${scopeMode === k ? 'active' : ''}`}
                onClick={() => setScopeMode(k)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid-sidebar-detail">
        {/* Left: Prompt Library */}
        <section className="panel">
          <div className="panel-head">
            <h3>提示词模板库 ({filteredPrompts.length})</h3>
            <button
              type="button"
              className="btn btn-sm"
              title="刷新模板列表"
              onClick={() => void refetch()}
            >
              <RefreshCw size={12} />
            </button>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              className="input"
              placeholder="搜索模板名称或说明…"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(
                [
                  ['all', '全部'],
                  ['hybrid', '双模留电'],
                  ['marketing', '营销获客'],
                  ['service', '专业客服'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`btn btn-sm ${catFilter === k ? 'btn-soft' : ''}`}
                  style={{ height: 26, fontSize: 11.5, padding: '0 8px' }}
                  onClick={() => setCatFilter(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {isLoading && prompts.length === 0 && (
              <div style={{ textAlign: 'center', padding: '24px 10px', color: 'var(--color-sub)', fontSize: 12 }}>
                正在加载提示词模板…
              </div>
            )}

            {filteredPrompts.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`conv-item ${activePrompt?.id === p.id ? 'active' : ''}`}
                onClick={() => setActiveId(p.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.name}
                  </strong>
                  <span className="badge badge-gray num" style={{ flexShrink: 0 }}>
                    v{p.version}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                  <span className={`badge ${CATEGORY_META[p.category]?.badge || 'badge-gray'}`}>
                    {CATEGORY_META[p.category]?.label || p.category}
                  </span>
                  {p.isDefault && <span className="badge badge-green">全局默认</span>}
                  {!p.enabled && <span className="badge badge-red">已停用</span>}
                  {p.boundSiteIds.length > 0 && (
                    <span className="badge badge-purple num">绑定 {p.boundSiteIds.length} 站</span>
                  )}
                </div>
                {p.description && (
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--color-sub)',
                      marginTop: 4,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {p.description}
                  </div>
                )}
              </button>
            ))}

            {!isLoading && filteredPrompts.length === 0 && (
              <div style={{ textAlign: 'center', padding: '24px 10px', color: 'var(--color-faint)', fontSize: 12 }}>
                暂无匹配的提示词模板
              </div>
            )}
          </div>
        </section>

        {/* Right: Structured Editor / Live Playground / Revisions */}
        {activePrompt ? (
          <section className="panel">
            <div className="panel-head">
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2>{activePrompt.name}</h2>
                  <span className="badge badge-gray num">v{activePrompt.version}</span>
                  {activePrompt.isDefault && (
                    <span className="badge badge-green">
                      <Star size={11} style={{ marginRight: 3, verticalAlign: -1 }} />
                      全局默认生效
                    </span>
                  )}
                  {!activePrompt.enabled && <span className="badge badge-red">已停用</span>}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--color-sub)', marginTop: 2 }}>
                  标识：<code>{activePrompt.slug}</code> · 最近更新：{activePrompt.updatedBy}
                  {activePrompt.boundSiteNames.length > 0
                    ? ` · 已绑定：${activePrompt.boundSiteNames.join('、')}`
                    : ''}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={duplicateMutation.isPending}
                  onClick={() => duplicateMutation.mutate(activePrompt.id)}
                >
                  <Copy size={13} /> 复制副本
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={deleteMutation.isPending}
                  onClick={() => {
                    if (window.confirm(`确认删除提示词模板「${activePrompt.name}」？已绑定该模板的站点将自动回退至全局默认模板。`)) {
                      deleteMutation.mutate(activePrompt.id);
                    }
                  }}
                >
                  <Trash2 size={13} /> 删除
                </button>
              </div>
            </div>

            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Sub-tab bar */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                  borderBottom: '1px solid var(--color-line)',
                  paddingBottom: 12,
                }}
              >
                <div className="seg-tabs">
                  <button
                    type="button"
                    className={`seg-tab ${tab === 'editor' ? 'on' : ''}`}
                    onClick={() => switchTab('editor')}
                  >
                    <Layers size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                    结构化提示词编排
                  </button>
                  <button
                    type="button"
                    className={`seg-tab ${tab === 'playground' ? 'on' : ''}`}
                    onClick={() => switchTab('playground')}
                  >
                    <Play size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                    AI + 知识库实时试跑
                  </button>
                  <button
                    type="button"
                    className={`seg-tab ${tab === 'revisions' ? 'on' : ''}`}
                    onClick={() => switchTab('revisions')}
                  >
                    <History size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                    版本历史 ({revisions.length})
                  </button>
                  <button
                    type="button"
                    className={`seg-tab ${tab === 'insights' ? 'on' : ''}`}
                    onClick={() => switchTab('insights')}
                  >
                    <Sparkles size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                    留资话术建议
                    {(evoSummary?.proposals.pending ?? 0) > 0 && (
                      <span
                        className="badge badge-amber num"
                        style={{ marginLeft: 5, padding: '1px 5px', fontSize: 10.5 }}
                      >
                        {evoSummary!.proposals.pending}
                      </span>
                    )}
                  </button>
                </div>

                {tab === 'editor' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={saveMutation.isPending || !name.trim()}
                    onClick={() => saveMutation.mutate()}
                  >
                    <Save size={14} /> {saveMutation.isPending ? '保存中…' : '保存并发布新版本'}
                  </button>
                )}
              </div>

              {tab === 'editor' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {carriedSampleBanner && (
                    <div
                      style={{
                        padding: '10px 13px',
                        borderRadius: 10,
                        background: '#FFF9FA',
                        border: '1px solid #FECDD3',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ color: '#881337', flex: 1, minWidth: 220 }}>
                        <strong>已带入未留资会话真实提问：</strong>「{carriedSampleBanner}」—— 修改下方留电引导或异议处理话术后，可直接在沙盒用该问题回测验证。
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => setTab('playground')}
                        >
                          <Play size={12} /> 去沙盒用此问题回测
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setCarriedSampleBanner('');
                            const nextParams = new URLSearchParams(searchParams);
                            nextParams.delete('focus');
                            nextParams.delete('sampleMsg');
                            nextParams.delete('turn');
                            nextParams.delete('testSiteId');
                            setSearchParams(nextParams, { replace: true });
                          }}
                        >
                          关闭提示
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Basic Metadata */}
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--color-line)',
                      background: '#FAFBFD',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div className="grid-3">
                      <div>
                        <label className="field-label">模板名称</label>
                        <input
                          className="input"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="如：B2B 方案报价 + 留电顾问提示词"
                        />
                      </div>
                      <div>
                        <label className="field-label">策略类型</label>
                        <select
                          className="select"
                          value={category}
                          onChange={(e) => setCategory(e.target.value as PromptCategory)}
                        >
                          <option value="hybrid">双模留电（先答疑再留电）</option>
                          <option value="marketing">营销获客（积极引导留手机号）</option>
                          <option value="service">专业客服（纯净知识库答疑）</option>
                          <option value="custom">自定义场景</option>
                        </select>
                      </div>
                      <div>
                        <label className="field-label">可见与生效范围</label>
                        <select
                          className="select"
                          value={siteScope}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSiteScope(val);
                            if (val !== 'all' && isDefault) {
                              setIsDefault(false);
                              showToast('已切换为单站专属模板，已自动取消「全局默认」');
                            }
                          }}
                        >
                          {siteScope === '__multi__' && (
                            <option value="__multi__">
                              多站点共享 ({activePrompt.siteIds.length})
                            </option>
                          )}
                          <option value="all">全租户通用模板</option>
                          {sites.map((s) => (
                            <option key={s.id} value={s.id}>
                              仅 {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid-2">
                      <div>
                        <label className="field-label">模板说明</label>
                        <input
                          className="input"
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="简要说明适用行业与核心目标…"
                        />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 18, paddingBottom: 6, flexWrap: 'wrap' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer', fontWeight: 500 }}>
                          <input
                            type="checkbox"
                            checked={isDefault}
                            onChange={(e) => {
                              const next = e.target.checked;
                              setIsDefault(next);
                              if (next) {
                                setEnabled(true);
                                setSiteScope('all');
                              }
                            }}
                          />
                          设为全局默认提示词
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer', fontWeight: 500 }}>
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(e) => {
                              const next = e.target.checked;
                              setEnabled(next);
                              if (!next && isDefault) {
                                setIsDefault(false);
                                showToast('已停用模板，同时自动取消「全局默认」标记');
                              }
                            }}
                          />
                          启用此模板
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Clickable Variable Insertion Strip */}
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--color-brand-soft)',
                      border: '1px solid var(--color-brand-line)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-brand)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Code2 size={13} />
                      动态变量插入
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {variablesMeta.map((v) => (
                        <button
                          key={v.key}
                          type="button"
                          className="btn btn-sm"
                          style={{ height: 26, fontSize: 11.5, background: '#fff' }}
                          title={`${v.label}（示例：${v.example}）`}
                          onClick={() => insertVariableToken(v.token)}
                        >
                          <code>{v.token}</code>
                          <span style={{ color: 'var(--color-sub)', marginLeft: 4 }}>{v.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 5 Structured Prompt Sections */}
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--color-line)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div>
                      <label className="field-label">1. 角色设定与人设口吻</label>
                      <textarea
                        ref={(el) => {
                          fieldRefs.current.rolePrompt = el;
                        }}
                        className="textarea"
                        rows={3}
                        value={rolePrompt}
                        onFocus={() => setFocusedField('rolePrompt')}
                        onChange={(e) => setRolePrompt(e.target.value)}
                        placeholder="定义 AI 客服的身份、服务态度、口语风格与第一人称角色…"
                      />
                    </div>

                    <div>
                      <label className="field-label">2. 知识库与 FAQ 问答规范</label>
                      <textarea
                        ref={(el) => {
                          fieldRefs.current.knowledgePrompt = el;
                        }}
                        className="textarea"
                        rows={3}
                        value={knowledgePrompt}
                        onFocus={() => setFocusedField('knowledgePrompt')}
                        onChange={(e) => setKnowledgePrompt(e.target.value)}
                        placeholder="指导 AI 如何准确消化知识库与 FAQ 切片、遇到知识库未覆盖问题时如何自然承接…"
                      />
                    </div>

                    {/* Phone Guidance Box */}
                    <div
                      style={{
                        padding: 13,
                        borderRadius: 11,
                        background: '#F7FAFF',
                        border: '1px solid var(--color-brand-line)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <span className="field-label" style={{ marginBottom: 0, color: 'var(--color-brand)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <PhoneCall size={14} /> 3. 手机号引导策略与话术
                        </span>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer', fontWeight: 600 }}>
                          <input
                            type="checkbox"
                            checked={phoneGuideEnabled}
                            onChange={(e) => setPhoneGuideEnabled(e.target.checked)}
                          />
                          开启智能引导留手机号
                        </label>
                      </div>

                      <div className="grid-3">
                        <div>
                          <label className="field-label">留电引导强度</label>
                          <select
                            className="select"
                            value={phoneGuideLevel}
                            onChange={(e) => setPhoneGuideLevel(e.target.value as PhoneGuideLevel)}
                          >
                            <option value="gentle">温和（答疑为主，低压力轻提）</option>
                            <option value="balanced">标准平衡（先价值答疑再顺势邀号）</option>
                            <option value="proactive">积极转化（高意向/首轮即抛钩子拿号）</option>
                          </select>
                        </div>
                        <div>
                          <label className="field-label">留电卡片触发时机</label>
                          <select
                            ref={leadTimingRef}
                            className="select"
                            style={
                              highlightSection === 'leadTiming'
                                ? { borderColor: '#E11D48', boxShadow: '0 0 0 3px rgba(225, 29, 72, 0.14)' }
                                : undefined
                            }
                            value={leadTriggerTiming}
                            onChange={(e) =>
                              setLeadTriggerTiming(e.target.value as PromptLeadTimingOverride)
                            }
                          >
                            <option value="inherit">沿用各站点「对话策略」配置</option>
                            <option value="intent_or_turn2">识别高意向词或第 2 轮触发</option>
                            <option value="after_answer">每轮解答后附带引导</option>
                            <option value="first_turn">首轮即弹出留电引导</option>
                          </select>
                        </div>
                        <div>
                          <label className="field-label">单次建议回复上限（字）</label>
                          <input
                            className="input num"
                            type="number"
                            min={80}
                            max={1500}
                            value={maxReplyChars}
                            onChange={(e) => setMaxReplyChars(Number(e.target.value) || 260)}
                          />
                        </div>
                      </div>

                      <div className="grid-2">
                        <div>
                          <label className="field-label">利益钩子覆写</label>
                          <input
                            className="input"
                            value={valueHookOverride}
                            onChange={(e) => setValueHookOverride(e.target.value)}
                            placeholder="如：免费 1 对 1 方案诊断与精准报价单"
                          />
                        </div>
                        <div>
                          <label className="field-label">回电时效覆写</label>
                          <input
                            className="input"
                            value={slaTextOverride}
                            onChange={(e) => setSlaTextOverride(e.target.value)}
                            placeholder="如：5 分钟内专属专家回电"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="field-label">引导留电指令</label>
                        <textarea
                          ref={(el) => {
                            fieldRefs.current.leadGuidePrompt = el;
                          }}
                          className="textarea"
                          style={
                            highlightSection === 'leadGuidePrompt'
                              ? { borderColor: '#E11D48', boxShadow: '0 0 0 3px rgba(225, 29, 72, 0.14)' }
                              : undefined
                          }
                          rows={4}
                          value={leadGuidePrompt}
                          onFocus={() => setFocusedField('leadGuidePrompt')}
                          onChange={(e) => setLeadGuidePrompt(e.target.value)}
                          placeholder="编写 AI 如何先解答再自然引导客户留手机号、客户留电后如何确认并停止重复索要…"
                        />
                      </div>

                      <div>
                        <label className="field-label">婉拒异议处理</label>
                        <textarea
                          ref={(el) => {
                            fieldRefs.current.objectionHandling = el;
                          }}
                          className="textarea"
                          style={
                            highlightSection === 'objectionHandling'
                              ? { borderColor: '#E11D48', boxShadow: '0 0 0 3px rgba(225, 29, 72, 0.14)' }
                              : undefined
                          }
                          rows={2}
                          value={objectionHandling}
                          onFocus={() => setFocusedField('objectionHandling')}
                          onChange={(e) => setObjectionHandling(e.target.value)}
                          placeholder="当客户说“不想留电话/先在线看看”时，AI 应如何礼貌承接并继续服务…"
                        />
                      </div>
                    </div>

                    <div className="grid-2">
                      <div>
                        <label className="field-label">
                          <Shield size={12} style={{ verticalAlign: -1, marginRight: 4 }} />
                          4. 合规红线与防幻觉规则
                        </label>
                        <textarea
                          ref={(el) => {
                            fieldRefs.current.guardrailPrompt = el;
                          }}
                          className="textarea"
                          rows={3}
                          value={guardrailPrompt}
                          onFocus={() => setFocusedField('guardrailPrompt')}
                          onChange={(e) => setGuardrailPrompt(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="field-label">5. 回复风格与排版节奏</label>
                        <textarea
                          ref={(el) => {
                            fieldRefs.current.outputStylePrompt = el;
                          }}
                          className="textarea"
                          rows={3}
                          value={outputStylePrompt}
                          onFocus={() => setFocusedField('outputStylePrompt')}
                          onChange={(e) => setOutputStylePrompt(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid-2">
                      <div>
                        <label className="field-label">模型温度覆写（0.0~1.5）</label>
                        <input
                          className="input num"
                          value={temperatureInput}
                          onChange={(e) => setTemperatureInput(e.target.value)}
                          placeholder="例如：0.3（越低越严谨，越高越活泼）"
                        />
                      </div>
                      <div>
                        <label className="field-label">变更备注</label>
                        <input
                          className="input"
                          value={changeNote}
                          onChange={(e) => setChangeNote(e.target.value)}
                          placeholder="例如：优化报价咨询后的留电衔接话术与异议处理"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Site Binding Section */}
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--color-line)',
                      background: '#FAFBFD',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div className="field-label" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <Globe size={13} color="var(--color-brand)" /> 绑定到指定站点
                      </div>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={bindSitesMutation.isPending}
                        onClick={() => bindSitesMutation.mutate()}
                      >
                        <Save size={13} /> {bindSitesMutation.isPending ? '保存绑定中…' : '更新站点绑定'}
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {sites.map((s) => {
                        const checked = boundSiteIdsDraft.includes(s.id);
                        return (
                          <label
                            key={s.id}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '6px 11px',
                              borderRadius: 9,
                              border: checked
                                ? '1.5px solid var(--color-brand)'
                                : '1px solid var(--color-line)',
                              background: checked ? 'var(--color-brand-soft)' : '#fff',
                              cursor: 'pointer',
                              fontSize: 12.5,
                              fontWeight: checked ? 600 : 400,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleBindSite(s.id)}
                            />
                            <i className="dot" style={{ background: s.themeColor, marginRight: 0 }} />
                            <span>{s.name}</span>
                            {s.promptId && s.promptId !== activePrompt.id && (
                              <span style={{ fontSize: 10.5, color: 'var(--color-faint)' }}>
                                （当前：{s.promptName}）
                              </span>
                            )}
                          </label>
                        );
                      })}
                      {sites.length === 0 && (
                        <span style={{ fontSize: 12, color: 'var(--color-faint)' }}>
                          尚未创建站点，请先前往「站点接入」添加网站。
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-soft"
                      onClick={() => {
                        setTab('playground');
                        runTestMutation.mutate({ dryRunOnly: false });
                      }}
                    >
                      <Play size={14} /> 用当前草稿立即试跑
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saveMutation.isPending || !name.trim()}
                      onClick={() => saveMutation.mutate()}
                    >
                      <Save size={14} /> {saveMutation.isPending ? '保存中…' : '保存并发布新版本'}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'playground' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--color-line)',
                      background: '#FAFBFD',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div className="grid-3">
                      <div>
                        <label className="field-label">模拟目标站点</label>
                        <select
                          className="select"
                          value={testSiteId}
                          onChange={(e) => setTestSiteId(e.target.value)}
                        >
                          {sites.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.siteKey})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="field-label">模拟对话模式</label>
                        <select
                          className="select"
                          value={testChatMode}
                          onChange={(e) => setTestChatMode(e.target.value as '' | ChatMode)}
                        >
                          <option value="">沿用所选站点默认模式</option>
                          <option value="hybrid">先答疑再留电（双效混合）</option>
                          <option value="marketing">营销获客留电模式</option>
                          <option value="service">专业客服解答模式</option>
                        </select>
                      </div>
                      <div>
                        <label className="field-label">模拟对话轮次与状态</label>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <select
                            className="select"
                            style={{ width: 105 }}
                            value={testTurnCount}
                            onChange={(e) => setTestTurnCount(Number(e.target.value))}
                          >
                            <option value={1}>第 1 轮</option>
                            <option value={2}>第 2 轮</option>
                            <option value={3}>第 3 轮</option>
                          </select>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                            <input
                              type="checkbox"
                              checked={testLeadCaptured}
                              onChange={(e) => setTestLeadCaptured(e.target.checked)}
                            />
                            此前已留电
                          </label>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                        <label className="field-label" style={{ marginBottom: 0 }}>
                          模拟访客提问
                        </label>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          {QUICK_TEST_CASES.map((tc) => (
                            <button
                              key={tc.label}
                              type="button"
                              className="btn btn-sm"
                              style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                              onClick={() => setTestMessage(tc.text)}
                            >
                              {tc.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        className="textarea"
                        rows={2}
                        value={testMessage}
                        onChange={(e) => setTestMessage(e.target.value)}
                        placeholder="输入任意客户咨询问题…"
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={runTestMutation.isPending || !testMessage.trim()}
                        onClick={() => runTestMutation.mutate({ dryRunOnly: true })}
                      >
                        <Code2 size={13} /> 仅预览编译 Prompt 与知识检索
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={runTestMutation.isPending || !testMessage.trim()}
                        onClick={() => runTestMutation.mutate({ dryRunOnly: false })}
                      >
                        <Sparkles size={13} />{' '}
                        {runTestMutation.isPending ? 'AI 推理与检索中…' : 'AI + 知识库实时试跑'}
                      </button>
                    </div>
                  </div>

                  {testResult && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {/* Result Badges */}
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span className={`badge ${testResult.llmConfigured ? 'badge-green' : 'badge-amber'}`}>
                          {testResult.llmConfigured
                            ? `AI 在线：${testResult.activeProviderName || 'LLM'} (${testResult.activeModel || 'auto'})`
                            : '未配置外部 AI 模型（当前为知识库规则兜底预览）'}
                        </span>
                        <span className="badge badge-blue">引擎：{testResult.engineMode}</span>
                        <span className="badge badge-gray num">耗时 {testResult.latencyMs}ms</span>
                        {testResult.detectedLead && (
                          <span className="badge badge-green">
                            ✓ 已识别联系方式：{testResult.detectedLead.phone || testResult.detectedLead.wechat}
                          </span>
                        )}
                        {testResult.showLeadCard ? (
                          <span className="badge badge-amber">✓ 本轮自动弹出内联留电卡片</span>
                        ) : (
                          <span className="badge badge-gray">本轮不弹出留电卡片</span>
                        )}
                      </div>

                      {/* Simulated AI Reply */}
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          border: '1px solid var(--color-brand-line)',
                          background: '#fff',
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-brand)', marginBottom: 8 }}>
                          模拟在线客服回复（{testResult.personaName || '专属顾问'} · {testResult.personaTitle || '在线顾问'}）
                        </div>
                        <div style={{ fontSize: 13.5, lineHeight: 1.68, whiteSpace: 'pre-wrap', color: 'var(--color-ink)' }}>
                          {testResult.reply}
                        </div>
                        {testResult.followups && testResult.followups.length > 0 && (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                            {testResult.followups.map((f) => (
                              <span key={f} className="badge badge-gray">
                                追问建议：{f}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Retrieved Knowledge & FAQ Chunks */}
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          border: '1px solid var(--color-line)',
                          background: '#FAFBFD',
                        }}
                      >
                        <div className="field-label" style={{ marginBottom: 8 }}>
                          命中的知识库 & FAQ 切片（共 {testResult.ragHits.length} 条 · 引擎 {testResult.ragEngine}）
                        </div>
                        {testResult.ragHits.length === 0 ? (
                          <div style={{ fontSize: 12, color: 'var(--color-faint)' }}>
                            当前站点未检索到匹配的知识库或 FAQ 内容，建议前往「知识管理」或「FAQ 中心」补充业务资料。
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {testResult.ragHits.map((hit) => (
                              <div
                                key={hit.chunkId}
                                style={{
                                  padding: '9px 11px',
                                  borderRadius: 9,
                                  background: '#fff',
                                  border: '1px solid var(--color-line)',
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <span className={`badge ${hit.sourceType === 'faq' ? 'badge-purple' : 'badge-blue'}`}>
                                      {hit.sourceType === 'faq' ? 'FAQ' : '知识库'}
                                    </span>
                                    <strong style={{ fontSize: 12.5 }}>{hit.sourceTitle}</strong>
                                  </div>
                                  <span className="badge badge-gray num">相关度 {Math.round(hit.score * 100)}%</span>
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--color-sub)', whiteSpace: 'pre-wrap' }}>
                                  {hit.content}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Compiled Full System Prompt */}
                      <div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setShowCompiledPrompt((v) => !v)}
                        >
                          <Code2 size={13} />{' '}
                          {showCompiledPrompt ? '收起最终编译后的完整 System Prompt' : '查看最终送入大模型的完整 System Prompt'}
                        </button>
                        {showCompiledPrompt && (
                          <pre
                            className="code-block"
                            style={{ marginTop: 8, maxHeight: 360, overflowY: 'auto', whiteSpace: 'pre-wrap' }}
                          >
                            {testResult.compiledSystemPrompt}
                          </pre>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'revisions' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {revisions.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 28, color: 'var(--color-faint)', fontSize: 12.5 }}>
                      暂无历史版本记录
                    </div>
                  ) : (
                    revisions.map((rv) => (
                      <div
                        key={rv.id}
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          border: '1px solid var(--color-line)',
                          background: '#FAFBFD',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 12,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="badge badge-blue num">v{rv.version}</span>
                            <strong style={{ fontSize: 13 }}>{rv.changeNote || '版本更新'}</strong>
                            <span style={{ fontSize: 11.5, color: 'var(--color-faint)' }}>
                              {rv.createdBy} · {new Date(rv.createdAt).toLocaleString()}
                            </span>
                          </div>
                          {typeof rv.snapshot?.leadGuidePrompt === 'string' && rv.snapshot.leadGuidePrompt && (
                            <div style={{ fontSize: 11.5, color: 'var(--color-sub)', marginTop: 5 }}>
                              留电策略摘录：{rv.snapshot.leadGuidePrompt.slice(0, 120)}
                              {rv.snapshot.leadGuidePrompt.length > 120 ? '…' : ''}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={rollbackMutation.isPending}
                          onClick={() => {
                            if (window.confirm(`确认将「${activePrompt.name}」回滚至 v${rv.version}？`)) {
                              rollbackMutation.mutate(rv.id);
                            }
                          }}
                        >
                          <RotateCcw size={12} /> 回滚到此版本
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'insights' && (
                <PromptEvolutionTab
                  sites={sites}
                  selectedSiteId={selectedSiteId}
                  onNotify={showToast}
                  onPromptMutated={() => {
                    invalidateAll();
                    void refetchDetail();
                  }}
                />
              )}
            </div>
          </section>
        ) : tab === 'insights' ? (
          <section className="panel">
            <div className="panel-head">
              <h2>留资话术进化建议</h2>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setScopeMode('effective');
                  switchTab('editor');
                }}
              >
                返回提示词模板
              </button>
            </div>
            <div className="panel-body">
              <PromptEvolutionTab
                sites={sites}
                selectedSiteId={selectedSiteId}
                onNotify={showToast}
                onPromptMutated={() => {
                  invalidateAll();
                }}
              />
            </div>
          </section>
        ) : (
          <section className="panel">
            <div className="panel-body" style={{ textAlign: 'center', padding: '56px 24px', color: 'var(--color-sub)' }}>
              <div style={{ fontWeight: 600, fontSize: 14.5, color: 'var(--color-ink)', marginBottom: 8 }}>
                {scopeMode === 'exclusive'
                  ? '当前站点暂无专属提示词模板（正使用全局默认模板）'
                  : '创建第一套 Agent 客服提示词模板'}
              </div>
              <div style={{ fontSize: 12.5, marginBottom: 16 }}>
                结构化管理角色人设、知识库引用规范、手机号引导策略与异议处理，保存后即刻生效于在线 Agent 客服。
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
                  <Plus size={15} /> 新建提示词模板
                </button>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => switchTab('insights')}
                >
                  <Sparkles size={14} /> 查看留资话术建议
                </button>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>新建 Agent 客服提示词模板</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowCreate(false)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label">模板名称</label>
                <input
                  className="input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="例如：医美咨询顾问 + 留电邀约提示词"
                />
              </div>
              <div className="grid-2">
                <div>
                  <label className="field-label">策略类型</label>
                  <select
                    className="select"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as PromptCategory)}
                  >
                    <option value="hybrid">双模留电（先答疑再留电）</option>
                    <option value="marketing">营销获客（积极留电）</option>
                    <option value="service">专业客服（纯知识答疑）</option>
                    <option value="custom">自定义</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">适用站点范围</label>
                  <select
                    className="select"
                    value={newSiteScope}
                    onChange={(e) => setNewSiteScope(e.target.value)}
                  >
                    <option value="all">全租户通用</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        仅 {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">用途说明</label>
                <input
                  className="input"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="简要说明适用业务线和转化目标…"
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowCreate(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!newName.trim() || createMutation.isPending}
                  onClick={() => createMutation.mutate()}
                >
                  {createMutation.isPending ? '创建中…' : '创建并进入编排'}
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
