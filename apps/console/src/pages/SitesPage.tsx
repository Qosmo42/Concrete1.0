import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Sparkles,
  ExternalLink,
  BookOpen,
  FileText,
  Tags,
  MessageSquare,
  Cpu,
  Compass,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { SiteFaqPortalTab } from '../components/SiteFaqPortalTab';
import { SiteChatPageTab } from '../components/SiteChatPageTab';
import {
  AgentPromptItem,
  apiFetch,
  ChatMode,
  LeadCustomField,
  MarketingConfig,
  QuickActionButton,
  SiteDiagnosticsResponse,
  SiteItem,
} from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

function formatRelativeSeen(iso?: string | null): string {
  if (!iso) return '尚未收到加载信号';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '未知';
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return `${diffSec} 秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} 天前`;
}

function maskSecret(secret?: string): string {
  if (!secret) return '未生成';
  if (secret.length <= 10) return '••••••••';
  return `${secret.slice(0, 8)}••••••••••••${secret.slice(-4)}`;
}

function parseDomainsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,，\n\s]+/)) {
    let s = part.trim().toLowerCase();
    if (!s) continue;
    if (s !== '*') {
      s = s.replace(/^https?:\/\//i, '').split('/')[0].split('?')[0].split('#')[0].trim().replace(/\.+$/, '');
    }
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

const INDUSTRY_TEMPLATES: Array<{
  id: string;
  label: string;
  desc: string;
  chatMode: ChatMode;
  welcome: string;
  config: Partial<MarketingConfig>;
}> = [
  {
    id: 'law',
    label: '律所免费案件诊断',
    desc: '开场亲切承接，优先留电安排主办律师 1 对 1 评估',
    chatMode: 'marketing',
    welcome:
      '您好！我是王律师团队的专属法务顾问。无论是合同纠纷、劳动维权还是婚姻家事，您可以先简述情况，也可以直接留个手机号，安排主办律师免费为您做 1 对 1 案件诊断。',
    config: {
      personaName: '王律师',
      personaTitle: '资深执业律师',
      personaAvatar: 'lawyer',
      personaTone: '稳重专业、同理心强，先安抚焦虑并简明指出关键风险，再自然邀约留电由主办律师详聊',
      valueHook: '免费 1 对 1 案件胜诉率与维权方案诊断',
      slaText: '10 分钟内主办律师回电',
      leadTriggerTiming: 'first_turn',
      showCitations: false,
      persistVisitorHistory: false,
      customSystemPrompt:
        '你以律师助理/资深律师口吻沟通，先共情客户处境并指出 1~2 个核心法律关键点，不要一次性长篇大论，自然引导客户留下手机号安排主办律师免费做 1 对 1 案件评估。',
      leadFormConfig: {
        enabled: true,
        title: '留下手机号，安排主办律师免费诊断案情',
        subtitle: '律师一对一保密沟通，先评估方案再决定是否委托',
        phoneLabel: '手机号',
        phonePlaceholder: '请输入 11 位手机号',
        askName: true,
        askWechat: false,
        submitText: '预约律师免费诊断',
        privacyNote: '严格遵循律师执业保密义务，绝不外泄',
        customFields: [
          {
            key: 'case_type',
            label: '案件类型',
            type: 'select',
            options: ['劳动争议', '合同纠纷', '婚姻家事', '房产/债务', '其他咨询'],
            extractionHint: '从客户描述中判断所属法律纠纷类别',
          },
          {
            key: 'claim_amount',
            label: '涉案金额/诉求',
            type: 'text',
            placeholder: '如：拖欠工资约 8 万元（选填）',
            extractionHint: '提取客户提到的赔偿金、欠款或合同标的额',
          },
        ],
      },
      quickActions: [
        {
          id: 'qa_law_phone',
          label: '律所咨询电话',
          icon: 'phone',
          actionType: 'instant_reply',
          payload: '如需紧急法律援助或案件咨询，可直接拨打律所值班热线。',
          phoneNumber: '400-889-1234',
          serviceHours: '每日 08:30 - 22:00',
          enabled: true,
        },
        {
          id: 'qa_law_lead',
          label: '预约免费案件诊断',
          icon: 'spark',
          actionType: 'open_lead_card',
          payload: '',
          enabled: true,
        },
        {
          id: 'qa_law_fee',
          label: '律师费怎么收',
          icon: 'tag',
          actionType: 'send_question',
          payload: '请问委托律师大概怎么收费？',
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'edu',
    label: '教培老师 1 对 1 规划',
    desc: '亲切班主任口吻，答疑后引导预约免费试听与学习规划',
    chatMode: 'hybrid',
    welcome:
      '您好呀！我是林老师，专注课程选型与 1 对 1 学习规划。告诉我您的基础和目标，我先为您做初步建议，也可以免费预约专属测评与试听课。',
    config: {
      personaName: '林老师',
      personaTitle: '资深课程规划老师',
      personaAvatar: 'teacher',
      personaTone: '温暖亲切、耐心鼓励，像靠谱的班主任一样给清晰建议',
      valueHook: '免费 1 对 1 水平测评与定制学习规划',
      slaText: '15 分钟内课程老师回电',
      leadTriggerTiming: 'intent_or_turn2',
      showCitations: false,
      persistVisitorHistory: false,
      customSystemPrompt:
        '以亲切专业的课程规划老师口吻回复，先清晰解答课程体系、师资或学习周期问题，再顺势邀请留下手机号领取免费试听课与专属学习规划。',
      leadFormConfig: {
        enabled: true,
        title: '留下手机号，领取免费试听与 1 对 1 规划',
        subtitle: '老师将根据您的基础定制专属学习路径',
        phoneLabel: '手机号',
        phonePlaceholder: '请输入 11 位手机号',
        askName: true,
        askWechat: true,
        submitText: '免费领取试听规划',
        privacyNote: '仅用于发送试听名额与课程咨询，绝不骚扰',
        customFields: [
          {
            key: 'student_stage',
            label: '学员阶段/基础',
            type: 'select',
            options: ['零基础入门', '在校提升', '考证/冲刺', '在职进阶'],
            extractionHint: '提取学生年级、学习基础或在职身份',
          },
          {
            key: 'target_goal',
            label: '目标方向',
            type: 'text',
            placeholder: '如：3个月备考 / 雅思7分（选填）',
            extractionHint: '提取期望达成的目标分数、考试或技能方向',
          },
        ],
      },
      quickActions: [
        {
          id: 'qa_edu_phone',
          label: '招生热线',
          icon: 'phone',
          actionType: 'instant_reply',
          payload: '您可以直接拨打招生咨询专线了解最新开班与优惠名额。',
          phoneNumber: '400-668-9900',
          serviceHours: '每日 09:00 - 21:30',
          enabled: true,
        },
        {
          id: 'qa_edu_lead',
          label: '领免费试听课',
          icon: 'spark',
          actionType: 'open_lead_card',
          payload: '',
          enabled: true,
        },
        {
          id: 'qa_edu_price',
          label: '学费与班型',
          icon: 'tag',
          actionType: 'send_question',
          payload: '请问有哪些班型和学费标准？',
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'b2b',
    label: 'B2B 企业方案报价',
    desc: '先基于知识库解答产品与报价，高意向自然引导预约演示',
    chatMode: 'hybrid',
    welcome:
      '您好，欢迎咨询！我是陈顾问，可以为您解答版本报价、快速接入与私有化部署方案，也可为您安排 1 对 1 架构师免费评估。',
    config: {
      personaName: '陈顾问',
      personaTitle: '企业解决方案专家',
      personaAvatar: 'consultant',
      personaTone: '专业干练、条理清晰，先给方案干货再顺势提供专家评估',
      valueHook: '免费 1 对 1 专属方案诊断与选型报价',
      slaText: '10 分钟内专属专家回电',
      leadTriggerTiming: 'intent_or_turn2',
      showCitations: true,
      persistVisitorHistory: false,
      customSystemPrompt:
        '当客户咨询价格、版本差异、私有化部署或具体业务集成时，先结合知识库准确作答，再温和邀约留下手机号由架构师提供 1 对 1 方案评估与演示。',
      leadFormConfig: {
        enabled: true,
        title: '留下手机号，安排专家免费方案诊断',
        subtitle: '10 分钟内专属架构师回电，仅用于本次咨询',
        phoneLabel: '手机号',
        phonePlaceholder: '请输入 11 位手机号',
        askName: true,
        askWechat: false,
        submitText: '立即预约免费诊断',
        privacyNote: '严格隐私保护 · 绝不向第三方泄露联系方式',
        customFields: [
          {
            key: 'team_size',
            label: '团队规模',
            type: 'select',
            options: ['20人以下', '20-100人', '100-500人', '500人以上'],
            extractionHint: '提取公司人数、坐席规模或业务体量',
          },
          {
            key: 'deploy_mode',
            label: '部署偏好',
            type: 'select',
            options: ['SaaS 云端即开即用', '私有化独立部署', '混合/定制集成'],
            extractionHint: '判断客户偏好公有云 SaaS 还是私有化离线部署',
          },
        ],
      },
      quickActions: [
        {
          id: 'qa_b2b_phone',
          label: '咨询电话',
          icon: 'phone',
          actionType: 'instant_reply',
          payload: '欢迎随时致电企业服务专线，专属顾问为您提供 1 对 1 选型服务。',
          phoneNumber: '400-800-8820',
          serviceHours: '每日 09:00 - 21:00',
          enabled: true,
        },
        {
          id: 'qa_b2b_lead',
          label: '免费方案诊断',
          icon: 'spark',
          actionType: 'open_lead_card',
          payload: '',
          enabled: true,
        },
        {
          id: 'qa_b2b_price',
          label: '版本与报价',
          icon: 'tag',
          actionType: 'send_question',
          payload: '产品有哪些版本和报价？',
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'support',
    label: '标准售后客服',
    desc: '专注答疑与售后问题解决，不主动弹窗要电话',
    chatMode: 'service',
    welcome:
      '您好！我是专属客服顾问，可以为您解答账号使用、订单物流、账单发票与常见售后问题。请问有什么可以帮您？',
    config: {
      personaName: '客服顾问',
      personaTitle: '专属售后专员',
      personaAvatar: 'support',
      personaTone: '温和礼貌、高效直接，以快速解决客户问题为核心',
      valueHook: '专属售后 1 对 1 跟进',
      slaText: '15 分钟内人工坐席响应',
      leadTriggerTiming: 'intent_or_turn2',
      showCitations: true,
      persistVisitorHistory: false,
      customSystemPrompt:
        '以专业售后客服身份优先依据知识库清晰解决问题，不主动索要手机号；遇到需要人工处理的个案温和承接并转人工。',
      leadFormConfig: {
        enabled: false,
        title: '留下联系方式，方便售后专员回访',
        subtitle: '仅用于本次问题进度通知',
        phoneLabel: '手机号',
        phonePlaceholder: '请输入 11 位手机号',
        askName: false,
        askWechat: false,
        submitText: '提交联系方式',
        privacyNote: '仅用于本次售后服务跟进',
        customFields: [
          {
            key: 'order_no',
            label: '订单/账号编号',
            type: 'text',
            placeholder: '如：ORD-2026xxxx（选填）',
            extractionHint: '提取对话中出现的订单号或企业账号',
          },
        ],
      },
      quickActions: [
        {
          id: 'qa_sup_phone',
          label: '客服热线',
          icon: 'phone',
          actionType: 'instant_reply',
          payload: '如需电话协助，欢迎拨打官方售后热线。',
          phoneNumber: '400-800-8820',
          serviceHours: '每日 09:00 - 21:00',
          enabled: true,
        },
        {
          id: 'qa_sup_order',
          label: '查询订单/退款',
          icon: 'tag',
          actionType: 'send_question',
          payload: '请问退款或订单处理流程是怎样的？',
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'industrial',
    label: '工业制造 / 设备方案',
    desc: '经典商桥高转化打法，突出核心工艺与 400 热线，极速留电安排技术工程师回电',
    chatMode: 'marketing',
    welcome:
      '您好！欢迎光临，我们为您提供 ==金属镜面加工==、==应力检测分析==、==应力消除== 等整体解决方案。请拨打 ==400-800-8820== 或直接留下手机号，可 ==免费获取== 专属工艺方案与报价。',
    config: {
      personaName: '技术顾问',
      personaTitle: '资深工艺与设备专家',
      personaAvatar: 'consultant',
      personaTone: '务实专业、直接给核心参数与工艺方向，主动邀请留电由技术工程师提供免费试样与整体方案',
      valueHook: '免费获取整体工艺解决方案与选型报价',
      slaText: '10 分钟内技术工程师回电',
      leadTriggerTiming: 'first_turn',
      showCitations: false,
      persistVisitorHistory: false,
      customSystemPrompt:
        '你以工业设备与工艺技术顾问口吻沟通，先简明了解客户的工件材质、加工精度或应用场景，再自然邀请客户留下手机号，由资深工程师免费提供整体解决方案与报价。',
      leadFormConfig: {
        enabled: true,
        title: '留下手机号，免费获取整体解决方案与报价',
        subtitle: '资深技术工程师 1 对 1 沟通选型与试样安排',
        phoneLabel: '手机号',
        phonePlaceholder: '请输入 11 位手机号',
        askName: true,
        askWechat: false,
        submitText: '免费获取解决方案',
        privacyNote: '严格商业保密 · 仅用于本次技术咨询回访',
        customFields: [
          {
            key: 'workpiece',
            label: '工件材质/应用场景',
            type: 'text',
            placeholder: '如：轴类零件 / 模具钢表面强化（选填）',
            extractionHint: '提取客户提到的工件材料、工艺痛点或行业',
          },
        ],
      },
      quickActions: [
        {
          id: 'qa_ind_phone',
          label: '400 服务热线',
          icon: 'phone',
          actionType: 'instant_reply',
          payload: '欢迎随时致电官方技术服务热线，工程师为您一对一解答选型与工艺问题。',
          phoneNumber: '400-800-8820',
          serviceHours: '每日 08:30 - 21:00',
          enabled: true,
        },
        {
          id: 'qa_ind_lead',
          label: '免费获取方案报价',
          icon: 'spark',
          actionType: 'open_lead_card',
          payload: '',
          enabled: true,
        },
        {
          id: 'qa_ind_prod',
          label: '产品与工艺介绍',
          icon: 'tag',
          actionType: 'send_question',
          payload: '可以介绍下你们的产品和核心工艺么？',
          enabled: true,
        },
      ],
    },
  },
];

export function SitesPage() {
  const queryClient = useQueryClient();
  const {
    sites,
    isLoading,
    isFetching,
    isError,
    error,
    selectedSiteId,
    setSelectedSiteId,
    navigateWithSite,
    refreshSites,
  } = useSiteContext();
  const [activeId, setActiveId] = useState(selectedSiteId !== 'all' ? selectedSiteId : '');
  const [siteFilter, setSiteFilter] = useState('');
  const [tab, setTab] = useState<'embed' | 'chatpage' | 'theme' | 'strategy' | 'triggers' | 'faq'>('embed');
  const [snippetMode, setSnippetMode] = useState<'basic' | 'direct' | 'react' | 'vue' | 'hmac'>('basic');
  const [showSecret, setShowSecret] = useState(false);
  const [showCspGuide, setShowCspGuide] = useState(false);
  const [liveProbe, setLiveProbe] = useState<{
    running: boolean;
    ok?: boolean;
    httpStatus?: number;
    latencyMs?: number;
    detail?: string;
  }>({ running: false });
  const [showCreate, setShowCreate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SiteItem | null>(null);
  const [keepExclusiveGlobal, setKeepExclusiveGlobal] = useState(false);
  const [toast, setToast] = useState('');

  // Form states for active site edit
  const [siteName, setSiteName] = useState('');
  const [kbScope, setKbScope] = useState('');
  const [quickPromptsText, setQuickPromptsText] = useState('');
  const [brandTitle, setBrandTitle] = useState('');
  const [themeColor, setThemeColor] = useState('#0F62FE');
  const [position, setPosition] = useState<'right' | 'left'>('right');
  const [welcome, setWelcome] = useState('');
  const [domainsText, setDomainsText] = useState('');
  const [hmacEnabled, setHmacEnabled] = useState(false);
  const [spaTracking, setSpaTracking] = useState(true);

  // Strategy & Persona & Lead Capture form states
  const [chatMode, setChatMode] = useState<ChatMode>('hybrid');
  const [personaName, setPersonaName] = useState('专属顾问');
  const [personaTitle, setPersonaTitle] = useState('解决方案专家');
  const [personaAvatar, setPersonaAvatar] = useState('consultant');
  const [personaTone, setPersonaTone] = useState('');
  const [valueHook, setValueHook] = useState('');
  const [slaText, setSlaText] = useState('');
  const [leadTriggerTiming, setLeadTriggerTiming] = useState<
    'first_turn' | 'after_answer' | 'intent_or_turn2'
  >('intent_or_turn2');
  const [highIntentText, setHighIntentText] = useState('');
  const [selectedPromptId, setSelectedPromptId] = useState<string>('');
  const [customSystemPrompt, setCustomSystemPrompt] = useState('');
  const [leadFormEnabled, setLeadFormEnabled] = useState(true);
  const [leadFormTitle, setLeadFormTitle] = useState('');
  const [leadFormSubtitle, setLeadFormSubtitle] = useState('');
  const [leadFormPhonePlaceholder, setLeadFormPhonePlaceholder] = useState('请输入 11 位手机号');
  const [leadFormPrivacyNote, setLeadFormPrivacyNote] = useState('严格隐私保护 · 仅用于本次咨询');
  const [leadFormSubmitText, setLeadFormSubmitText] = useState('立即预约回电');
  const [leadAskName, setLeadAskName] = useState(true);
  const [leadAskWechat, setLeadAskWechat] = useState(false);
  const [leadCustomFields, setLeadCustomFields] = useState<LeadCustomField[]>([]);
  const [quickActions, setQuickActions] = useState<QuickActionButton[]>([]);
  const [persistVisitorHistory, setPersistVisitorHistory] = useState(false);
  const [showCitations, setShowCitations] = useState(true);

  // New site dialog state
  const [newName, setNewName] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [newColor, setNewColor] = useState('#0F62FE');
  const [newKbScope, setNewKbScope] = useState('公开产品与报价库');

  // New proactive rule state
  const [rulePath, setRulePath] = useState('/pricing');
  const [ruleDwell, setRuleDwell] = useState(20);
  const [ruleMsg, setRuleMsg] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  };

  // Sync right-pane focus when global switcher focuses a specific site
  useEffect(() => {
    if (selectedSiteId !== 'all') {
      setActiveId(selectedSiteId);
    }
  }, [selectedSiteId]);

  const activeSite = sites.find((s) => s.id === activeId) || sites[0];
  const hasDemoSite = sites.some((s) => s.isDemo);

  const filteredSites = useMemo(() => {
    const q = siteFilter.trim().toLowerCase();
    if (!q) return sites;
    return sites.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.domain.toLowerCase().includes(q) ||
        s.siteKey.toLowerCase().includes(q),
    );
  }, [sites, siteFilter]);

  const {
    data: diagnostics,
    isFetching: isDiagFetching,
    isError: isDiagError,
    error: diagError,
    refetch: refetchDiagnostics,
  } = useQuery({
    queryKey: ['site-diagnostics', activeSite?.id],
    queryFn: () => apiFetch<SiteDiagnosticsResponse>(`/api/v1/sites/${activeSite!.id}/diagnostics`),
    enabled: Boolean(activeSite?.id),
    staleTime: 15_000,
    retry: 1,
  });

  const copyToClipboard = (text: string, okMsg: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(okMsg),
        () => showToast('复制失败，请手动选中复制'),
      );
      return;
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      showToast(okMsg);
    } catch {
      showToast('复制失败，请手动选中复制');
    }
  };

  const { data: promptsData } = useQuery({
    queryKey: ['agent-prompts-selector', activeSite?.id],
    queryFn: () =>
      apiFetch<{ items: AgentPromptItem[] }>(
        `/api/v1/prompts${activeSite?.id ? `?siteId=${encodeURIComponent(activeSite.id)}&scopeMode=effective` : ''}`,
      ),
    enabled: Boolean(activeSite?.id),
    staleTime: 20_000,
  });
  const availablePrompts = (promptsData?.items || []).filter((p) => p.enabled);

  useEffect(() => {
    setShowSecret(false);
    setLiveProbe({ running: false });
  }, [activeSite?.id]);

  useEffect(() => {
    if (activeSite) {
      setSiteName(activeSite.name);
      setKbScope(activeSite.kbScope || '公开产品与报价库');
      setQuickPromptsText((activeSite.quickPrompts || []).join('\n'));
      setBrandTitle(activeSite.brandTitle);
      setThemeColor(activeSite.themeColor);
      setPosition(activeSite.position);
      setWelcome(activeSite.welcome);
      setDomainsText(activeSite.allowedDomains.join(', '));
      setHmacEnabled(activeSite.hmacEnabled);
      setSpaTracking(activeSite.spaTracking);
      const mode: ChatMode = activeSite.chatMode || 'hybrid';
      setChatMode(mode);
      setSelectedPromptId(activeSite.promptId || '');
      const mc = activeSite.marketingConfig;
      if (mc) {
        setPersonaName(mc.personaName || '专属顾问');
        setPersonaTitle(mc.personaTitle || '在线顾问');
        setPersonaAvatar(mc.personaAvatar || 'consultant');
        setPersonaTone(mc.personaTone || '');
        setValueHook(mc.valueHook || '');
        setSlaText(mc.slaText || '');
        setLeadTriggerTiming(mc.leadTriggerTiming || 'intent_or_turn2');
        setHighIntentText((mc.highIntentKeywords || []).join(', '));
        setCustomSystemPrompt(mc.customSystemPrompt || '');
        setLeadFormEnabled(mc.leadFormConfig?.enabled ?? mode !== 'service');
        setLeadFormTitle(mc.leadFormConfig?.title || '留下您的手机号，安排专家免费沟通');
        setLeadFormSubtitle(mc.leadFormConfig?.subtitle || '仅用于本次咨询回访，信息严格保密');
        setLeadFormPhonePlaceholder(mc.leadFormConfig?.phonePlaceholder || '请输入 11 位手机号');
        setLeadFormPrivacyNote(mc.leadFormConfig?.privacyNote || '严格隐私保护 · 仅用于本次咨询');
        setLeadFormSubmitText(mc.leadFormConfig?.submitText || '立即预约回电');
        setLeadAskName(mc.leadFormConfig?.askName ?? true);
        setLeadAskWechat(mc.leadFormConfig?.askWechat ?? false);
        setLeadCustomFields(
          Array.isArray(mc.leadFormConfig?.customFields) ? mc.leadFormConfig.customFields : [],
        );
        setQuickActions(Array.isArray(mc.quickActions) ? mc.quickActions : []);
        setPersistVisitorHistory(Boolean(mc.persistVisitorHistory));
        setShowCitations(mc.showCitations ?? mode !== 'marketing');
      }
    }
  }, [activeSite?.id, activeSite?.updatedAt]);

  const runLiveSelfCheck = async () => {
    if (!activeSite) return;
    setLiveProbe({ running: true });
    const t0 = performance.now();
    try {
      const [probeRes] = await Promise.all([
        fetch(
          `/api/v1/widget/bootstrap?siteKey=${encodeURIComponent(activeSite.siteKey)}&probe=1`,
        ),
        refetchDiagnostics(),
      ]);
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      const payload = (await probeRes.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
      };
      if (!probeRes.ok) {
        setLiveProbe({
          running: false,
          ok: false,
          httpStatus: probeRes.status,
          latencyMs,
          detail: payload.message || `Bootstrap 接口异常 (HTTP ${probeRes.status})`,
        });
      } else if (payload.status === 'paused') {
        setLiveProbe({
          running: false,
          ok: false,
          httpStatus: 200,
          latencyMs,
          detail: 'Bootstrap 连通正常，但站点处于「暂停」状态，前台挂件已自动隐藏',
        });
      } else {
        setLiveProbe({
          running: false,
          ok: true,
          httpStatus: 200,
          latencyMs,
          detail: `Bootstrap 200 OK · ${latencyMs}ms · 配置下发与来源白名单校验通过`,
        });
        refreshSites();
      }
    } catch (err) {
      setLiveProbe({
        running: false,
        ok: false,
        detail: err instanceof Error ? err.message : '网络探测失败',
      });
    }
  };

  const applyIndustryTemplate = (tpl: (typeof INDUSTRY_TEMPLATES)[number]) => {
    setChatMode(tpl.chatMode);
    setWelcome(tpl.welcome);
    const c = tpl.config;
    if (c.personaName) setPersonaName(c.personaName);
    if (c.personaTitle) setPersonaTitle(c.personaTitle);
    if (c.personaAvatar) setPersonaAvatar(c.personaAvatar);
    if (c.personaTone) setPersonaTone(c.personaTone);
    if (c.valueHook) setValueHook(c.valueHook);
    if (c.slaText) setSlaText(c.slaText);
    if (c.leadTriggerTiming) setLeadTriggerTiming(c.leadTriggerTiming);
    if (c.customSystemPrompt !== undefined) setCustomSystemPrompt(c.customSystemPrompt);
    if (c.leadFormConfig) {
      setLeadFormEnabled(c.leadFormConfig.enabled);
      setLeadFormTitle(c.leadFormConfig.title);
      setLeadFormSubtitle(c.leadFormConfig.subtitle);
      setLeadFormPhonePlaceholder(c.leadFormConfig.phonePlaceholder || '请输入 11 位手机号');
      setLeadFormPrivacyNote(c.leadFormConfig.privacyNote || '严格隐私保护 · 仅用于本次咨询');
      setLeadFormSubmitText(c.leadFormConfig.submitText);
      setLeadAskName(c.leadFormConfig.askName);
      setLeadAskWechat(c.leadFormConfig.askWechat);
      setLeadCustomFields(c.leadFormConfig.customFields || []);
    }
    if (c.quickActions) setQuickActions(c.quickActions);
    if (typeof c.persistVisitorHistory === 'boolean') setPersistVisitorHistory(c.persistVisitorHistory);
    if (typeof c.showCitations === 'boolean') setShowCitations(c.showCitations);
    showToast(`已套用「${tpl.label}」模板，点击底部「保存对话策略」即可生效`);
  };

  const invalidate = () => {
    refreshSites();
    queryClient.invalidateQueries({ queryKey: ['site-diagnostics'] });
    queryClient.invalidateQueries({ queryKey: ['overview'] });
    queryClient.invalidateQueries({ queryKey: ['overview-counts'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    queryClient.invalidateQueries({ queryKey: ['conversations'] });
    queryClient.invalidateQueries({ queryKey: ['knowledge-sources'] });
    queryClient.invalidateQueries({ queryKey: ['faqs-list'] });
    queryClient.invalidateQueries({ queryKey: ['keywords-list'] });
    queryClient.invalidateQueries({ queryKey: ['procedures'] });
    queryClient.invalidateQueries({ queryKey: ['connectors'] });
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const cleanedDomain = parseDomainsInput(newDomain)[0] || newDomain.trim();
      return apiFetch<{ item: SiteItem }>('/api/v1/sites', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          domain: cleanedDomain,
          themeColor: newColor,
          kbScope: newKbScope.trim(),
        }),
      });
    },
    onSuccess: (res) => {
      setShowCreate(false);
      setNewName('');
      setNewDomain('');
      setActiveId(res.item.id);
      invalidate();
      showToast(`站点「${res.item.name}」已创建并生成 Site Key`);
    },
    onError: (err: Error) => showToast(`创建失败：${err.message}`),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch(`/api/v1/sites/${activeSite!.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      invalidate();
      showToast('站点配置已保存并实时生效');
    },
    onError: (err: Error) => showToast(`保存失败：${err.message}`),
  });

  const rotateMutation = useMutation({
    mutationFn: () => apiFetch(`/api/v1/sites/${activeSite!.id}/rotate-secret`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidate();
      setShowSecret(true);
      showToast('HMAC 密钥已轮换，请同步更新业务服务端环境变量');
    },
    onError: (err: Error) => showToast(`密钥轮换失败：${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, exclusiveAssets }: { id: string; exclusiveAssets: 'delete' | 'keep_global' }) =>
      apiFetch(`/api/v1/sites/${id}?exclusiveAssets=${exclusiveAssets}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteTarget(null);
      setKeepExclusiveGlobal(false);
      setActiveId('');
      invalidate();
      showToast('站点及相关独占数据已安全清理');
    },
    onError: (err: Error) => showToast(`删除失败：${err.message}`),
  });

  const initDemoMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ siteId: string; siteName: string }>('/api/v1/sites/demo/init', {
        method: 'POST',
        body: '{}',
      }),
    onSuccess: (res) => {
      setActiveId(res.siteId);
      setSelectedSiteId(res.siteId);
      invalidate();
      showToast(`已初始化「${res.siteName}」及全链路闭环示例数据`);
    },
    onError: (err: Error) => showToast(`初始化失败：${err.message}`),
  });

  const clearDemoMutation = useMutation({
    mutationFn: () => apiFetch<{ message: string }>('/api/v1/sites/demo', { method: 'DELETE' }),
    onSuccess: (res) => {
      setActiveId('');
      setSelectedSiteId('all');
      invalidate();
      showToast(res.message || '示例站点及独占示例数据已无损清空');
    },
    onError: (err: Error) => showToast(`清理失败：${err.message}`),
  });

  const origin = window.location.origin;
  const activeStandaloneUrl = activeSite
    ? activeSite.standaloneChatUrl && activeSite.standaloneChatUrl.startsWith('http')
      ? activeSite.standaloneChatUrl
      : `${origin}${activeSite.standaloneChatUrl || `/chat/${encodeURIComponent(activeSite.siteKey)}`}`
    : '';
  const embedCode = activeSite
    ? snippetMode === 'basic'
      ? `<!-- 放置于网站 <head> 或 </body> 前（异步非阻塞；若后台开启了「跳转独立对话页」，点击气泡自动跳转） -->\n<script\n  async\n  src="${origin}/widget/omnidesk.js"\n  data-site-key="${activeSite.siteKey}"\n  data-api-base="${origin}/api/v1"\n></script>`
      : snippetMode === 'direct'
        ? `<!-- 零代码直链接入：直接挂在官网「在线咨询 / 获取报价」按钮、广告落地页或公众号菜单，无需引入 JS -->\n<a\n  href="${activeStandaloneUrl}"\n  target="_blank"\n  rel="noopener noreferrer"\n>在线咨询</a>\n\n<!-- 独立对话页完整直达地址： -->\n<!-- ${activeStandaloneUrl} -->`
      : snippetMode === 'react'
        ? `// React / Next.js 客户端组件（支持自动路由感知与登出清理）\nimport { useEffect } from 'react';\n\nexport function OmniDeskWidget() {\n  useEffect(() => {\n    const s = document.createElement('script');\n    s.src = '${origin}/widget/omnidesk.js';\n    s.async = true;\n    s.dataset.siteKey = '${activeSite.siteKey}';\n    s.dataset.apiBase = '${origin}/api/v1';\n    document.body.appendChild(s);\n    return () => {\n      window.OmniDesk?.destroy?.();\n      s.remove();\n    };\n  }, []);\n  return null;\n}`
        : snippetMode === 'vue'
          ? `<!-- Vue 3 App.vue 挂载示例 -->\n<script setup lang="ts">\nimport { onMounted, onUnmounted } from 'vue';\n\nlet scriptEl: HTMLScriptElement | null = null;\nonMounted(() => {\n  scriptEl = document.createElement('script');\n  scriptEl.src = '${origin}/widget/omnidesk.js';\n  scriptEl.async = true;\n  scriptEl.dataset.siteKey = '${activeSite.siteKey}';\n  scriptEl.dataset.apiBase = '${origin}/api/v1';\n  document.body.appendChild(scriptEl);\n});\nonUnmounted(() => {\n  (window as any).OmniDesk?.destroy?.();\n  scriptEl?.remove();\n});\n</script>`
          : `// 1) 业务服务端生成签名（严禁将 HMAC 密钥暴露到前端代码！）\n// Node.js 示例：\n// import crypto from 'node:crypto';\n// const timestamp = Math.floor(Date.now() / 1000);\n// const hmac = crypto\n//   .createHmac('sha256', process.env.OMNIDESK_HMAC_SECRET!)\n//   .update(\`\${currentUser.id}:\${timestamp}\`)\n//   .digest('hex');\n\n// 2) 前端页面注入登录态上下文（退出登录时请调用 window.OmniDesk?.shutdown() 清理会话）\n<script>\n  window.OmniDeskSettings = {\n    siteKey: "${activeSite.siteKey}",\n    apiBase: "${origin}/api/v1",\n    user: {\n      id: currentUser.id,\n      name: currentUser.name,\n      email: currentUser.email,\n      timestamp: serverTimestamp,\n      hmac: serverHmacSha256\n    }\n  };\n</script>\n<script async src="${origin}/widget/omnidesk.js"></script>`
    : '';

  const cspSnippet = `Content-Security-Policy:\n  script-src 'self' ${origin};\n  connect-src 'self' ${origin};\n  img-src 'self' data: https:;`;

  return (
    <Layout
      toolbarActions={
        <div style={{ display: 'flex', gap: 8 }}>
          {hasDemoSite ? (
            <button
              type="button"
              className="btn btn-danger"
              disabled={clearDemoMutation.isPending}
              onClick={() => {
                if (window.confirm('确认一键无损清除示例站点及其独占示例数据？\n（不会影响真实业务站点、AI 模型供应商及全局默认路由）')) {
                  clearDemoMutation.mutate();
                }
              }}
            >
              <Trash2 size={14} /> {clearDemoMutation.isPending ? '清理中…' : '清除示例站点'}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-soft"
              disabled={initDemoMutation.isPending}
              onClick={() => initDemoMutation.mutate()}
            >
              <Sparkles size={14} /> {initDemoMutation.isPending ? '初始化中…' : '加载示例站点'}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
            <Plus size={15} /> 新增接入站点
          </button>
        </div>
      }
    >
      {isError && sites.length > 0 && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 14px',
            borderRadius: 10,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: 12.5,
          }}
        >
          <span>站点数据刷新失败：{error?.message || '请检查后端服务状态'}</span>
          <button type="button" className="btn btn-sm" onClick={() => refreshSites()}>
            <RefreshCw size={12} /> 重试
          </button>
        </div>
      )}
      <div className="grid-sidebar-detail">
        <section className="panel">
          <div className="panel-head">
            <h3>已接入站点 ({sites.length})</h3>
            <button
              type="button"
              className="btn btn-sm"
              title="刷新站点列表与统计"
              disabled={isFetching}
              onClick={() => refreshSites()}
            >
              <RefreshCw size={12} />
            </button>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {sites.length > 3 && (
              <input
                className="input"
                placeholder="筛选站点名称、域名或 Key…"
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
              />
            )}
            {isLoading && sites.length === 0 && (
              <div style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--color-sub)', fontSize: 12 }}>
                正在加载接入站点与实时统计…
              </div>
            )}
            {!isLoading && isError && sites.length === 0 && (
              <div
                style={{
                  textAlign: 'center',
                  padding: '20px 12px',
                  color: '#991b1b',
                  background: '#fef2f2',
                  borderRadius: 10,
                  fontSize: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  alignItems: 'center',
                }}
              >
                <span>站点列表加载失败：{error?.message || '服务暂不可用'}</span>
                <button type="button" className="btn btn-sm" onClick={() => refreshSites()}>
                  <RefreshCw size={12} /> 重新加载
                </button>
              </div>
            )}
            {filteredSites.map((s) => {
              const instStatus = s.installation?.status || 'not_installed';
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`conv-item ${activeSite?.id === s.id ? 'active' : ''}`}
                  onClick={() => setActiveId(s.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                      <i className="dot" style={{ background: s.themeColor, marginRight: 2 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.name}
                      </span>
                    </strong>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      {s.isDemo && <span className="badge badge-amber">示例</span>}
                      <span className={`badge ${s.status === 'active' ? 'badge-green' : 'badge-gray'}`}>
                        {s.status === 'active' ? '在线' : '暂停'}
                      </span>
                    </div>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--color-sub)' }}>{s.domain || '未设主域名'}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 2 }}>
                    <code style={{ fontSize: 10.5, color: 'var(--color-faint)' }}>{s.siteKey}</code>
                    <span
                      style={{
                        fontSize: 10.5,
                        color:
                          instStatus === 'connected'
                            ? 'var(--status-green)'
                            : instStatus === 'preview_only'
                              ? 'var(--color-brand)'
                              : 'var(--color-faint)',
                      }}
                    >
                      {instStatus === 'connected'
                        ? '● 已接入'
                        : instStatus === 'preview_only'
                          ? '● 仅预览'
                          : '○ 待接入'}
                    </span>
                  </div>
                </button>
              );
            })}
            {!isLoading && !isError && sites.length === 0 && (
              <div style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--color-faint)', fontSize: 12 }}>
                暂无接入站点
              </div>
            )}
            {!isLoading && sites.length > 0 && filteredSites.length === 0 && (
              <div style={{ textAlign: 'center', padding: '16px 12px', color: 'var(--color-faint)', fontSize: 12 }}>
                无匹配站点
              </div>
            )}
          </div>
        </section>

        {isLoading && !activeSite && (
          <section className="panel">
            <div className="panel-body" style={{ textAlign: 'center', padding: '56px 24px', color: 'var(--color-sub)' }}>
              正在加载站点配置与资产统计…
            </div>
          </section>
        )}

        {!isLoading && isError && !activeSite && (
          <section className="panel">
            <div className="panel-body" style={{ textAlign: 'center', padding: '56px 24px', color: '#991b1b' }}>
              <div style={{ fontWeight: 600, fontSize: 14.5, marginBottom: 8 }}>
                无法连接到站点配置服务
              </div>
              <div style={{ fontSize: 12.5, marginBottom: 16, color: 'var(--color-sub)' }}>
                {error?.message || '接口请求异常（可能正在重启或网络波动），您的数据安全未受影响。'}
              </div>
              <button type="button" className="btn btn-primary" onClick={() => refreshSites()}>
                <RefreshCw size={14} /> 重新加载站点列表
              </button>
            </div>
          </section>
        )}

        {!isLoading && !isError && !activeSite && (
          <section className="panel">
            <div className="panel-body" style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--color-sub)' }}>
              <div style={{ fontWeight: 600, fontSize: 14.5, color: 'var(--color-ink)', marginBottom: 8 }}>
                添加您的第一个业务网站
              </div>
              <div style={{ fontSize: 12.5, marginBottom: 16 }}>
                创建站点后将自动生成专属 Site Key、HMAC-SHA256 验签密钥与 <code>/widget/omnidesk.js</code> 单行异步嵌入代码。
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
                  <Plus size={15} /> 新增接入站点
                </button>
                <button
                  type="button"
                  className="btn btn-soft"
                  disabled={initDemoMutation.isPending}
                  onClick={() => initDemoMutation.mutate()}
                >
                  <Sparkles size={14} /> {initDemoMutation.isPending ? '初始化中…' : '一键加载示例站点体验'}
                </button>
              </div>
            </div>
          </section>
        )}

        {activeSite && (
          <section className="panel">
            <div className="panel-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2>{activeSite.name}</h2>
                  {activeSite.isDemo && <span className="badge badge-amber">标准示例站点</span>}
                  <span className={`badge ${activeSite.status === 'active' ? 'badge-green' : 'badge-gray'}`}>
                    {activeSite.status === 'active' ? '接待中' : '已暂停'}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--color-sub)', marginTop: 2 }}>
                  Site Key: <code>{activeSite.siteKey}</code> · 接入探测：
                  {formatRelativeSeen(activeSite.installation?.lastSeenAt)}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={saveMutation.isPending}
                  title={
                    activeSite.status === 'active'
                      ? '暂停后，已嵌入该站点的悬浮气泡将自动隐藏且停止接收新对话'
                      : '恢复在线接待，已嵌入网站的客服挂件将立即重新显示'
                  }
                  onClick={() => {
                    if (activeSite.status === 'active') {
                      if (
                        !window.confirm(
                          `确认暂停「${activeSite.name}」的在线客服服务？\n暂停后，客户网站上的客服气泡将自动隐藏且接口暂停收单，您随时可以一键恢复。`,
                        )
                      ) {
                        return;
                      }
                      saveMutation.mutate({ status: 'paused' });
                    } else {
                      saveMutation.mutate({ status: 'active' });
                    }
                  }}
                >
                  {activeSite.status === 'active' ? (
                    <>
                      <Pause size={13} /> 暂停服务
                    </>
                  ) : (
                    <>
                      <Play size={13} /> 恢复上线
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${selectedSiteId === activeSite.id ? 'btn-primary' : 'btn-soft'}`}
                  onClick={() =>
                    setSelectedSiteId(selectedSiteId === activeSite.id ? 'all' : activeSite.id)
                  }
                >
                  <Compass size={13} />{' '}
                  {selectedSiteId === activeSite.id ? '已聚焦该站' : '切换该站视角'}
                </button>
                {activeSite.isDemo && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={initDemoMutation.isPending}
                    title="将示例站点与配套示例数据恢复为初始干净状态"
                    onClick={() => initDemoMutation.mutate()}
                  >
                    <RotateCcw size={13} /> 重置示例
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  title="安全删除该站点"
                  onClick={() => {
                    setKeepExclusiveGlobal(false);
                    setDeleteTarget(activeSite);
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Site Asset Hub — 5 clickable cards showing real per-site asset counts */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  <span className="field-label" style={{ marginBottom: 0 }}>
                    站点关联资产
                  </span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <a
                      href={`/widget/preview.html?siteKey=${encodeURIComponent(activeSite.siteKey)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-soft btn-sm"
                      style={{ textDecoration: 'none' }}
                    >
                      <ExternalLink size={12} /> 新窗口体验客户对话
                    </a>
                    <a
                      href={`/faq/site/${activeSite.siteKey}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm"
                      style={{ textDecoration: 'none' }}
                    >
                      <ExternalLink size={12} /> 站点公开帮助页
                    </a>
                  </div>
                </div>
                <div className="asset-hub-grid" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className="asset-hub-card"
                    onClick={() => navigateWithSite('/knowledge', activeSite.id)}
                  >
                    <span className="hub-label">
                      知识源 <BookOpen size={13} />
                    </span>
                    <span className="hub-val num">{activeSite.assetCounts?.knowledge ?? 0}</span>
                    <span className="hub-sub">
                      本站专属 {activeSite.assetCounts?.knowledgeExclusive ?? 0}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="asset-hub-card"
                    onClick={() => navigateWithSite('/faqs', activeSite.id)}
                  >
                    <span className="hub-label">
                      FAQ 文档 <FileText size={13} />
                    </span>
                    <span className="hub-val num">{activeSite.assetCounts?.faqs ?? 0}</span>
                    <span className="hub-sub">
                      已发布 {activeSite.assetCounts?.faqsPublished ?? 0} · 专属 {activeSite.assetCounts?.faqsExclusive ?? 0}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="asset-hub-card"
                    onClick={() => navigateWithSite('/keywords', activeSite.id)}
                  >
                    <span className="hub-label">
                      业务关键词 <Tags size={13} />
                    </span>
                    <span className="hub-val num">{activeSite.assetCounts?.keywords ?? 0}</span>
                    <span className="hub-sub">
                      本站专属 {activeSite.assetCounts?.keywordsExclusive ?? 0}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="asset-hub-card"
                    onClick={() => navigateWithSite('/inbox', activeSite.id)}
                  >
                    <span className="hub-label">
                      实时会话 <MessageSquare size={13} />
                    </span>
                    <span className="hub-val num">{activeSite.assetCounts?.conversations ?? 0}</span>
                    <span className="hub-sub">
                      今日 {activeSite.assetCounts?.conversationsToday ?? 0} · 线索 {activeSite.assetCounts?.leads ?? 0} ·{' '}
                      {(activeSite.assetCounts?.pendingHandoff ?? 0) > 0
                        ? `待管 ${activeSite.assetCounts?.pendingHandoff}`
                        : '无排队'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="asset-hub-card"
                    onClick={() => navigateWithSite('/ai', activeSite.id)}
                  >
                    <span className="hub-label">
                      生效流程 <Cpu size={13} />
                    </span>
                    <span className="hub-val num">{activeSite.assetCounts?.procedures ?? 0}</span>
                    <span className="hub-sub">
                      连接器 {activeSite.assetCounts?.connectors ?? 0} 个
                    </span>
                  </button>
                </div>
              </div>

              {/* Clean full-width Tab Switcher Bar */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, borderBottom: '1px solid var(--color-line)', paddingBottom: 12 }}>
                <div className="seg-tabs">
                  <button type="button" className={`seg-tab ${tab === 'embed' ? 'on' : ''}`} onClick={() => setTab('embed')}>
                    嵌入与安全
                  </button>
                  <button type="button" className={`seg-tab ${tab === 'chatpage' ? 'on' : ''}`} onClick={() => setTab('chatpage')}>
                    独立对话页
                  </button>
                  <button type="button" className={`seg-tab ${tab === 'strategy' ? 'on' : ''}`} onClick={() => setTab('strategy')}>
                    对话策略与留电
                  </button>
                  <button type="button" className={`seg-tab ${tab === 'theme' ? 'on' : ''}`} onClick={() => setTab('theme')}>
                    白标与域名
                  </button>
                  <button type="button" className={`seg-tab ${tab === 'triggers' ? 'on' : ''}`} onClick={() => setTab('triggers')}>
                    主动触发 ({activeSite.proactiveRules.length})
                  </button>
                  <button type="button" className={`seg-tab ${tab === 'faq' ? 'on' : ''}`} onClick={() => setTab('faq')}>
                    FAQ 前台与域名
                  </button>
                </div>
                <span style={{ fontSize: 12, color: 'var(--color-sub)' }}>
                  当前模式：
                  <strong style={{ color: 'var(--color-ink)' }}>
                    {chatMode === 'marketing'
                      ? '营销获客留电'
                      : chatMode === 'service'
                        ? '专业客服解答'
                        : '先答疑再留电（双效）'}
                  </strong>
                </span>
              </div>

              {tab === 'embed' && (
                <>
                  {/* Live Installation Telemetry & Pre-flight Readiness Diagnostics */}
                  <div
                    style={{
                      border: '1px solid var(--color-line)',
                      borderRadius: 12,
                      padding: 14,
                      background: '#FAFBFD',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <Activity size={15} color="var(--color-brand)" />
                        <strong style={{ fontSize: 13.5 }}>接入状态与上线前自检</strong>
                        {diagnostics && (
                          <span
                            className={`badge ${
                              diagnostics.readinessPct >= 80
                                ? 'badge-green'
                                : diagnostics.readinessPct >= 50
                                  ? 'badge-amber'
                                  : 'badge-gray'
                            } num`}
                          >
                            就绪度 {diagnostics.readinessPct}%
                          </span>
                        )}
                        <span
                          className={`badge ${
                            activeSite.installation?.status === 'connected'
                              ? 'badge-green'
                              : activeSite.installation?.status === 'preview_only'
                                ? 'badge-blue'
                                : 'badge-gray'
                          }`}
                        >
                          {activeSite.installation?.status === 'connected'
                            ? '官网已检测到脚本信号'
                            : activeSite.installation?.status === 'preview_only'
                              ? '仅在预览页验证加载'
                              : '尚未检测到页面加载'}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={liveProbe.running || isDiagFetching}
                        onClick={() => void runLiveSelfCheck()}
                      >
                        <RefreshCw size={12} />{' '}
                        {liveProbe.running || isDiagFetching ? '正在自检…' : '运行实时自检'}
                      </button>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                        gap: 8,
                        fontSize: 12,
                      }}
                    >
                      <div style={{ padding: '8px 10px', borderRadius: 8, background: '#fff', border: '1px solid var(--color-line)' }}>
                        <div style={{ color: 'var(--color-faint)', fontSize: 11 }}>最近一次加载心跳</div>
                        <div style={{ fontWeight: 600, marginTop: 2 }}>
                          {formatRelativeSeen(activeSite.installation?.lastSeenAt)}
                        </div>
                      </div>
                      <div style={{ padding: '8px 10px', borderRadius: 8, background: '#fff', border: '1px solid var(--color-line)' }}>
                        <div style={{ color: 'var(--color-faint)', fontSize: 11 }}>最近上报来源 Origin</div>
                        <div style={{ fontWeight: 600, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {activeSite.installation?.lastOrigin || '--'}
                        </div>
                      </div>
                      <div style={{ padding: '8px 10px', borderRadius: 8, background: '#fff', border: '1px solid var(--color-line)' }}>
                        <div style={{ color: 'var(--color-faint)', fontSize: 11 }}>挂件 SDK / 累计加载</div>
                        <div style={{ fontWeight: 600, marginTop: 2 }} className="num">
                          {activeSite.installation?.sdkVersion
                            ? `v${activeSite.installation.sdkVersion}`
                            : '未上报'}{' '}
                          · {activeSite.installation?.bootCount ?? 0} 次
                        </div>
                      </div>
                      <div style={{ padding: '8px 10px', borderRadius: 8, background: '#fff', border: '1px solid var(--color-line)' }}>
                        <div style={{ color: 'var(--color-faint)', fontSize: 11 }}>AI 独立解决率 / 访客数</div>
                        <div style={{ fontWeight: 600, marginTop: 2 }} className="num">
                          {activeSite.assetCounts?.aiRate != null ? `${activeSite.assetCounts.aiRate}%` : '--'} ·{' '}
                          {activeSite.assetCounts?.visitors ?? 0} 位访客
                        </div>
                      </div>
                    </div>

                    {liveProbe.detail && (
                      <div
                        style={{
                          padding: '8px 12px',
                          borderRadius: 8,
                          fontSize: 12,
                          background: liveProbe.ok ? '#ecfdf5' : '#fff7ed',
                          border: `1px solid ${liveProbe.ok ? '#a7f3d0' : '#fed7aa'}`,
                          color: liveProbe.ok ? '#065f46' : '#9a3412',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        {liveProbe.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                        <span>实时探测：{liveProbe.detail}</span>
                      </div>
                    )}

                    {isDiagError && !diagnostics && (
                      <div
                        style={{
                          padding: '8px 12px',
                          borderRadius: 8,
                          fontSize: 12,
                          background: '#fef2f2',
                          border: '1px solid #fecaca',
                          color: '#991b1b',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span>
                          6 项上线自检接口暂不可用（{diagError instanceof Error ? diagError.message : '请确认后端 API 已重启至最新版本'}）
                        </span>
                        <button type="button" className="btn btn-sm" onClick={() => void refetchDiagnostics()}>
                          重试
                        </button>
                      </div>
                    )}

                    {diagnostics && diagnostics.checks.length > 0 && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 }}>
                        {diagnostics.checks.map((ck) => (
                          <div
                            key={ck.key}
                            style={{
                              padding: '9px 11px',
                              borderRadius: 9,
                              background: '#fff',
                              border: '1px solid var(--color-line)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, fontSize: 12.5 }}>
                                {ck.status === 'pass' ? (
                                  <CheckCircle2 size={14} color="#0E9F6E" />
                                ) : ck.status === 'fail' ? (
                                  <XCircle size={14} color="#DC2626" />
                                ) : (
                                  <AlertTriangle size={14} color="#D97706" />
                                )}
                                {ck.label}
                              </span>
                              {ck.status !== 'pass' && (ck.actionTab || ck.actionPath) && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: '2px 7px', fontSize: 11 }}
                                  onClick={() => {
                                    if (ck.actionTab) setTab(ck.actionTab);
                                    else if (ck.actionPath) navigateWithSite(ck.actionPath, activeSite.id);
                                  }}
                                >
                                  {ck.actionLabel || '去处理'}
                                </button>
                              )}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--color-sub)', lineHeight: 1.45 }}>
                              {ck.detail}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Standalone Redirect Mode Status Tip */}
                  {activeSite.chatPageConfig?.enabled &&
                    activeSite.chatPageConfig.launchMode !== 'embedded' && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 10,
                          padding: '10px 14px',
                          borderRadius: 10,
                          border: '1px solid rgba(15, 98, 254, 0.25)',
                          background: 'rgba(15, 98, 254, 0.05)',
                          fontSize: 12.5,
                        }}
                      >
                        <div>
                          <strong style={{ color: 'var(--color-brand)' }}>
                            当前已开启「
                            {activeSite.chatPageConfig.launchMode === 'standalone_redirect'
                              ? '点击跳转独立对话页'
                              : 'PC/移动双端分流'}
                            」：
                          </strong>
                          访客点击官网客服按钮后将直接打开独立大窗对话页（{activeStandaloneUrl}）
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <a
                            className="btn btn-soft btn-sm"
                            href={activeStandaloneUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ textDecoration: 'none' }}
                          >
                            <ExternalLink size={13} /> 打开独立页
                          </a>
                          <button
                            type="button"
                            className="btn btn-soft btn-sm"
                            onClick={() => setTab('chatpage')}
                          >
                            调整设置
                          </button>
                        </div>
                      </div>
                    )}

                  {/* Multi-framework Embed Snippets */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div className="seg-tabs">
                      <button
                        type="button"
                        className={`seg-tab ${snippetMode === 'basic' ? 'on' : ''}`}
                        onClick={() => setSnippetMode('basic')}
                      >
                        单行异步 HTML
                      </button>
                      <button
                        type="button"
                        className={`seg-tab ${snippetMode === 'direct' ? 'on' : ''}`}
                        onClick={() => setSnippetMode('direct')}
                      >
                        独立页直链 / 按钮
                      </button>
                      <button
                        type="button"
                        className={`seg-tab ${snippetMode === 'react' ? 'on' : ''}`}
                        onClick={() => setSnippetMode('react')}
                      >
                        React / Next.js
                      </button>
                      <button
                        type="button"
                        className={`seg-tab ${snippetMode === 'vue' ? 'on' : ''}`}
                        onClick={() => setSnippetMode('vue')}
                      >
                        Vue 3
                      </button>
                      <button
                        type="button"
                        className={`seg-tab ${snippetMode === 'hmac' ? 'on' : ''}`}
                        onClick={() => setSnippetMode('hmac')}
                      >
                        登录态 HMAC-SHA256
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => copyToClipboard(embedCode, '嵌入代码已复制到剪贴板')}
                    >
                      <Copy size={14} /> 复制代码
                    </button>
                  </div>
                  <pre className="code-block">{embedCode}</pre>

                  {/* Masked HMAC Secret & Safe Rotation */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                      padding: 12,
                      borderRadius: 10,
                      background: 'var(--color-wash)',
                      border: '1px solid var(--color-line)',
                    }}
                  >
                    <div>
                      <div className="field-label" style={{ marginBottom: 3, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <ShieldCheck size={13} color="var(--color-brand)" />
                        HMAC 签名密钥
                      </div>
                      <code style={{ fontSize: 12.5 }}>
                        {showSecret ? activeSite.hmacSecret : maskSecret(activeSite.hmacSecret)}
                      </code>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setShowSecret((v) => !v)}
                      >
                        {showSecret ? <EyeOff size={13} /> : <Eye size={13} />}
                        {showSecret ? '隐藏' : '查看'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          copyToClipboard(activeSite.hmacSecret, 'HMAC 密钥已复制（请妥善保管）')
                        }
                      >
                        <Copy size={13} /> 复制密钥
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={rotateMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              `确认轮换「${activeSite.name}」的 HMAC 签名密钥？\n轮换后旧密钥将立即失效，已接入登录态验签的服务端需同步更新新密钥。`,
                            )
                          ) {
                            rotateMutation.mutate();
                          }
                        }}
                      >
                        <KeyRound size={13} /> 轮换密钥
                      </button>
                    </div>
                  </div>

                  {/* Collapsible CSP Security Header Guide */}
                  <div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setShowCspGuide((v) => !v)}
                    >
                      {showCspGuide ? '收起 CSP 安全头配置参考' : '查看站点 CSP（内容安全策略）放行配置参考'}
                    </button>
                    {showCspGuide && (
                      <div style={{ marginTop: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <span style={{ fontSize: 12, color: 'var(--color-sub)' }}>
                            若您的官网启用了严格 Content-Security-Policy，请放行以下来源以避免挂件脚本被浏览器拦截：
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => copyToClipboard(cspSnippet, 'CSP 配置参考已复制')}
                          >
                            <Copy size={12} /> 复制
                          </button>
                        </div>
                        <pre className="code-block" style={{ margin: 0 }}>{cspSnippet}</pre>
                      </div>
                    )}
                  </div>
                </>
              )}

              {tab === 'strategy' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* 1. Industry Presets */}
                  <div>
                    <div className="field-label">一键套用行业人设与话术模板</div>
                    <div className="sites-tpl-grid">
                      {INDUSTRY_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => applyIndustryTemplate(tpl)}
                          style={{
                            textAlign: 'left',
                            padding: '11px 12px',
                            borderRadius: 11,
                            border: '1px solid var(--color-line)',
                            background: '#FAFBFD',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                          }}
                        >
                          <strong style={{ fontSize: 12.5, color: 'var(--color-ink)' }}>{tpl.label}</strong>
                          <span style={{ fontSize: 11, color: 'var(--color-sub)', lineHeight: 1.45 }}>
                            {tpl.desc}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 2. Chat Mode Selector */}
                  <div>
                    <div className="field-label">AI 对话核心策略</div>
                    <div className="grid-3">
                      {[
                        {
                          key: 'hybrid' as ChatMode,
                          title: '先答疑再留电（推荐）',
                          desc: '先真诚解答客户问题，识别价格/方案等高意向或第 2 轮自然引导留电',
                        },
                        {
                          key: 'marketing' as ChatMode,
                          title: '营销获客留电模式',
                          desc: '核心目标为拿到手机号，首轮简洁回应后即提供免费诊断并邀请留电',
                        },
                        {
                          key: 'service' as ChatMode,
                          title: '专业客服解答模式',
                          desc: '专注基于知识库解决售后与咨询，不主动弹出留电卡片',
                        },
                      ].map((m) => (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => {
                            setChatMode(m.key);
                            setLeadFormEnabled(m.key !== 'service');
                          }}
                          style={{
                            textAlign: 'left',
                            padding: '12px 13px',
                            borderRadius: 11,
                            border:
                              chatMode === m.key
                                ? '1.5px solid var(--color-brand)'
                                : '1px solid var(--color-line)',
                            background: chatMode === m.key ? 'var(--color-brand-soft)' : '#fff',
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{m.title}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--color-sub)', lineHeight: 1.45 }}>
                            {m.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. AI Persona */}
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
                    <div className="field-label" style={{ marginBottom: 0 }}>
                      AI 对外角色与人设
                    </div>
                    <div className="grid-3">
                      <div>
                        <label className="field-label">对外称呼</label>
                        <input
                          className="input"
                          placeholder="如：王律师 / 林老师 / 陈顾问"
                          value={personaName}
                          onChange={(e) => setPersonaName(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="field-label">专业头衔</label>
                        <input
                          className="input"
                          placeholder="如：资深执业律师 / 升学规划师"
                          value={personaTitle}
                          onChange={(e) => setPersonaTitle(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="field-label">形象头像</label>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <select
                            className="select"
                            value={
                              ['consultant', 'lawyer', 'teacher', 'support'].includes(personaAvatar)
                                ? personaAvatar
                                : '__custom__'
                            }
                            onChange={(e) => {
                              if (e.target.value === '__custom__') {
                                if (!/^https?:\/\//i.test(personaAvatar)) {
                                  setPersonaAvatar('https://');
                                }
                              } else {
                                setPersonaAvatar(e.target.value);
                              }
                            }}
                          >
                            <option value="consultant">企业顾问头像</option>
                            <option value="lawyer">律师天平头像</option>
                            <option value="teacher">老师学士头像</option>
                            <option value="support">客服耳麦头像</option>
                            <option value="__custom__">自定义图片 URL…</option>
                          </select>
                          {!['consultant', 'lawyer', 'teacher', 'support'].includes(personaAvatar) && (
                            <input
                              className="input"
                              placeholder="https://cdn.example.com/avatar.png"
                              value={personaAvatar}
                              onChange={(e) => setPersonaAvatar(e.target.value)}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="grid-2">
                      <div>
                        <label className="field-label">说话风格与语气</label>
                        <input
                          className="input"
                          value={personaTone}
                          onChange={(e) => setPersonaTone(e.target.value)}
                          placeholder="专业亲切、自然像真人沟通"
                        />
                      </div>
                      <div>
                        <label className="field-label">首屏欢迎语</label>
                        <input
                          className="input"
                          value={welcome}
                          onChange={(e) => setWelcome(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  {/* 4. Marketing Hook & Lead Form */}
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
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="field-label" style={{ marginBottom: 0 }}>
                        营销留电钩子与内联留电卡片
                      </span>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={leadFormEnabled}
                          onChange={(e) => setLeadFormEnabled(e.target.checked)}
                        />
                        允许在聊天区展示内联留电卡片
                      </label>
                    </div>
                    <div className="grid-3">
                      <div>
                        <label className="field-label">核心利益钩子</label>
                        <input
                          className="input"
                          value={valueHook}
                          onChange={(e) => setValueHook(e.target.value)}
                          placeholder="免费 1 对 1 案件/方案诊断"
                        />
                      </div>
                      <div>
                        <label className="field-label">专家回电时效承诺</label>
                        <input
                          className="input"
                          value={slaText}
                          onChange={(e) => setSlaText(e.target.value)}
                          placeholder="10 分钟内专属专家回电"
                        />
                      </div>
                      <div>
                        <label className="field-label">留电卡片触发时机</label>
                        <select
                          className="select"
                          value={leadTriggerTiming}
                          onChange={(e) =>
                            setLeadTriggerTiming(
                              e.target.value as 'first_turn' | 'after_answer' | 'intent_or_turn2',
                            )
                          }
                        >
                          <option value="intent_or_turn2">识别高意向词或第 2 轮（推荐）</option>
                          <option value="after_answer">每轮回答后附带引导</option>
                          <option value="first_turn">首轮对话即积极引导留电</option>
                        </select>
                      </div>
                    </div>
                    <div className="grid-2">
                      <div>
                        <label className="field-label">留电卡片标题</label>
                        <input
                          className="input"
                          value={leadFormTitle}
                          onChange={(e) => setLeadFormTitle(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="field-label">留电按钮文案</label>
                        <input
                          className="input"
                          value={leadFormSubmitText}
                          onChange={(e) => setLeadFormSubmitText(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid-2">
                      <div>
                        <label className="field-label">高意向触发关键词（逗号分隔）</label>
                        <input
                          className="input"
                          value={highIntentText}
                          onChange={(e) => setHighIntentText(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="field-label">卡片副标题</label>
                        <input
                          className="input"
                          value={leadFormSubtitle}
                          onChange={(e) => setLeadFormSubtitle(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid-2">
                      <div>
                        <label className="field-label">手机号输入框提示</label>
                        <input
                          className="input"
                          value={leadFormPhonePlaceholder}
                          onChange={(e) => setLeadFormPhonePlaceholder(e.target.value)}
                          placeholder="请输入 11 位手机号"
                        />
                      </div>
                      <div>
                        <label className="field-label">底部隐私合规承诺文案</label>
                        <input
                          className="input"
                          value={leadFormPrivacyNote}
                          onChange={(e) => setLeadFormPrivacyNote(e.target.value)}
                          placeholder="严格隐私保护 · 仅用于本次咨询"
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12.5 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={leadAskName}
                          onChange={(e) => setLeadAskName(e.target.checked)}
                        />
                        选填称呼（张先生/李女士）
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={leadAskWechat}
                          onChange={(e) => setLeadAskWechat(e.target.checked)}
                        />
                        选填微信号
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={persistVisitorHistory}
                          onChange={(e) => setPersistVisitorHistory(e.target.checked)}
                        />
                        客户端刷新后保留聊天记录
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={showCitations}
                          onChange={(e) => setShowCitations(e.target.checked)}
                        />
                        聊天区展示参考来源标签
                      </label>
                    </div>
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: '#F7FAFF',
                        border: '1px solid var(--color-brand-line)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <span className="field-label" style={{ marginBottom: 0, color: 'var(--color-brand)' }}>
                          关联 Agent 提示词模板
                        </span>
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={() => navigateWithSite('/prompts', activeSite.id)}
                        >
                          <Sparkles size={12} /> 前往提示词管理精调与试跑
                        </button>
                      </div>
                      <select
                        className="select"
                        value={selectedPromptId}
                        onChange={(e) => setSelectedPromptId(e.target.value)}
                      >
                        <option value="">
                          继承全局默认提示词
                          {activeSite.effectivePromptName && !activeSite.promptId
                            ? `（当前生效：${activeSite.effectivePromptName}）`
                            : ''}
                        </option>
                        {availablePrompts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (v{p.version})
                            {p.isDefault ? ' [全局默认]' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="field-label">站点补充提示词</label>
                      <textarea
                        className="textarea"
                        rows={3}
                        placeholder="例如：遇到合同纠纷客户先询问标的额和是否已签书面协议，再邀请留下手机号安排主办律师免费诊断…"
                        value={customSystemPrompt}
                        onChange={(e) => setCustomSystemPrompt(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* 4.5 Custom Lead Collection & AI Extraction Fields */}
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--color-line)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div className="field-label" style={{ marginBottom: 0 }}>
                        自定义线索表单与 AI 清洗提取字段（最多 8 个）
                      </div>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={leadCustomFields.length >= 8}
                        onClick={() =>
                          setLeadCustomFields((prev) => {
                            let idx = prev.length + 1;
                            const used = new Set(prev.map((f) => f.key));
                            while (used.has(`field_${idx}`)) idx++;
                            return [
                              ...prev,
                              {
                                key: `field_${idx}`,
                                label: '新业务字段',
                                type: 'text',
                                placeholder: '',
                                options: [],
                                required: false,
                                extractionHint: '',
                              },
                            ];
                          })
                        }
                      >
                        <Plus size={13} /> 新增字段
                      </button>
                    </div>
                    {leadCustomFields.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--color-faint)', padding: '6px 2px' }}>
                        当前仅收集基础标准字段（手机号、微信、称呼、公司、城市、预算与 AI 需求摘要）。点击「新增字段」或套用上方行业模板即可扩展行业字段。
                      </div>
                    ) : (
                      leadCustomFields.map((cf, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: 10,
                            borderRadius: 10,
                            background: 'var(--color-wash)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div className="sites-cf-row">
                            <input
                              className="input"
                              placeholder="字段 Key（如 team_size）"
                              value={cf.key}
                              onChange={(e) =>
                                setLeadCustomFields((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, key: e.target.value } : item)),
                                )
                              }
                            />
                            <input
                              className="input"
                              placeholder="显示名称（如 团队规模）"
                              value={cf.label}
                              onChange={(e) =>
                                setLeadCustomFields((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                                )
                              }
                            />
                            <select
                              className="select"
                              value={cf.type}
                              onChange={(e) =>
                                setLeadCustomFields((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, type: e.target.value as LeadCustomField['type'] }
                                      : item,
                                  ),
                                )
                              }
                            >
                              <option value="text">单行文本</option>
                              <option value="select">下拉选项</option>
                              <option value="number">数字</option>
                              <option value="textarea">多行文本</option>
                            </select>
                            <input
                              className="input"
                              placeholder={
                                cf.type === 'select'
                                  ? '下拉选项（用逗号分隔，如：20人以下, 20-100人, 100人以上）'
                                  : 'AI 清洗提取提示（如：从对话中提取客户公司人数或预算规模）'
                              }
                              value={
                                cf.type === 'select'
                                  ? (cf.options || []).join(', ')
                                  : cf.extractionHint || ''
                              }
                              onChange={(e) =>
                                setLeadCustomFields((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? cf.type === 'select'
                                        ? {
                                            ...item,
                                            options: e.target.value
                                              .split(/[,，]/)
                                              .map((s) => s.trim())
                                              .filter(Boolean),
                                          }
                                        : { ...item, extractionHint: e.target.value }
                                      : item,
                                  ),
                                )
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() =>
                                setLeadCustomFields((prev) => prev.filter((_, i) => i !== idx))
                              }
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                          {cf.type === 'select' && (
                            <input
                              className="input"
                              placeholder="AI 清洗提取提示（选填，告诉 AI 如何从多轮对话判断该字段）"
                              value={cf.extractionHint || ''}
                              onChange={(e) =>
                                setLeadCustomFields((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, extractionHint: e.target.value } : item,
                                  ),
                                )
                              }
                            />
                          )}
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--color-sub)', cursor: 'pointer', alignSelf: 'flex-start' }}>
                            <input
                              type="checkbox"
                              checked={Boolean(cf.required)}
                              onChange={(e) =>
                                setLeadCustomFields((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, required: e.target.checked } : item,
                                  ),
                                )
                              }
                            />
                            设为留电卡片必填字段
                          </label>
                        </div>
                      ))
                    )}
                  </div>

                  {/* 5. Quick Action Buttons Editor */}
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--color-line)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div className="field-label" style={{ marginBottom: 0 }}>
                        聊天窗快捷按钮（最多 6 个）
                      </div>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={quickActions.length >= 6}
                        onClick={() =>
                          setQuickActions((prev) => [
                            ...prev,
                            {
                              id: `qa_${Date.now()}`,
                              label: '快捷按钮',
                              icon: 'spark',
                              actionType: 'send_question',
                              payload: '请问具体怎么收费？',
                              enabled: true,
                            },
                          ])
                        }
                      >
                        <Plus size={13} /> 添加按钮
                      </button>
                    </div>

                    {quickActions.map((qa, idx) => (
                      <div
                        key={qa.id}
                        style={{
                          padding: 11,
                          borderRadius: 10,
                          background: '#FAFBFD',
                          border: '1px solid var(--color-line)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div className="sites-qa-row">
                          <input
                            className="input"
                            value={qa.label}
                            placeholder="按钮文案"
                            onChange={(e) =>
                              setQuickActions((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                              )
                            }
                          />
                          <select
                            className="select"
                            value={qa.actionType}
                            onChange={(e) =>
                              setQuickActions((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        actionType: e.target.value as QuickActionButton['actionType'],
                                        icon:
                                          e.target.value === 'instant_reply'
                                            ? 'phone'
                                            : e.target.value === 'open_lead_card'
                                              ? 'spark'
                                              : e.target.value === 'open_link'
                                                ? 'link'
                                                : 'tag',
                                      }
                                    : item,
                                ),
                              )
                            }
                          >
                            <option value="instant_reply">秒回/热线卡</option>
                            <option value="open_lead_card">弹出留电卡</option>
                            <option value="send_question">发送提问</option>
                            <option value="open_link">打开链接</option>
                          </select>
                          {qa.actionType === 'instant_reply' ? (
                            <div className="grid-2" style={{ gap: 8 }}>
                              <input
                                className="input"
                                placeholder="咨询电话（如 400-800-8820）"
                                value={qa.phoneNumber || ''}
                                onChange={(e) =>
                                  setQuickActions((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, phoneNumber: e.target.value } : item,
                                    ),
                                  )
                                }
                              />
                              <input
                                className="input"
                                placeholder="服务时间（如 每日 09:00-21:00）"
                                value={qa.serviceHours || ''}
                                onChange={(e) =>
                                  setQuickActions((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, serviceHours: e.target.value } : item,
                                    ),
                                  )
                                }
                              />
                            </div>
                          ) : qa.actionType === 'open_lead_card' ? (
                            <div style={{ fontSize: 12, color: 'var(--color-sub)', paddingLeft: 6 }}>
                              点击后直接在聊天区展开内联留电卡片
                            </div>
                          ) : (
                            <input
                              className="input"
                              placeholder={
                                qa.actionType === 'open_link' ? 'https://...' : '点击后自动发出的提问文案'
                              }
                              value={qa.payload}
                              onChange={(e) =>
                                setQuickActions((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, payload: e.target.value } : item,
                                  ),
                                )
                              }
                            />
                          )}
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => setQuickActions((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        {qa.actionType === 'instant_reply' && (
                          <input
                            className="input"
                            placeholder="卡片补充说明或纯文本秒回文案…"
                            value={qa.payload}
                            onChange={(e) =>
                              setQuickActions((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, payload: e.target.value } : item)),
                              )
                            }
                          />
                        )}
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                    <a
                      href={`/widget/preview.html?siteKey=${encodeURIComponent(activeSite.siteKey)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn"
                      style={{ textDecoration: 'none' }}
                    >
                      <ExternalLink size={14} /> 预览真实客户弹窗
                    </a>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saveMutation.isPending}
                      onClick={() => {
                        const isPresetAvatar = ['consultant', 'lawyer', 'teacher', 'support'].includes(personaAvatar);
                        if (!isPresetAvatar && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(personaAvatar.trim())) {
                          showToast('请输入有效的自定义头像图片 URL（以 https:// 开头），或切换回预设头像');
                          return;
                        }
                        saveMutation.mutate({
                          chatMode,
                          promptId: selectedPromptId || null,
                          themeJson: { welcome },
                          marketingConfigJson: {
                            personaName: personaName.trim() || '专属顾问',
                            personaTitle: personaTitle.trim() || '在线顾问',
                            personaAvatar: personaAvatar.trim(),
                            personaTone: personaTone.trim(),
                            valueHook: valueHook.trim(),
                            slaText: slaText.trim(),
                            leadTriggerTiming,
                            highIntentKeywords: highIntentText
                              .split(/[,，]/)
                              .map((x) => x.trim())
                              .filter(Boolean),
                            customSystemPrompt,
                            leadFormConfig: {
                              enabled: leadFormEnabled,
                              title: leadFormTitle.trim() || '留下您的手机号，安排专家免费沟通',
                              subtitle: leadFormSubtitle.trim(),
                              phoneLabel: '手机号',
                              phonePlaceholder: leadFormPhonePlaceholder.trim() || '请输入 11 位手机号',
                              askName: leadAskName,
                              askWechat: leadAskWechat,
                              submitText: leadFormSubmitText.trim() || '立即预约回电',
                              privacyNote: leadFormPrivacyNote.trim() || '严格隐私保护 · 仅用于本次咨询',
                              customFields: leadCustomFields,
                            },
                            quickActions,
                            persistVisitorHistory,
                            showCitations,
                          },
                        });
                      }}
                    >
                      <Save size={15} /> {saveMutation.isPending ? '保存中…' : '保存对话策略'}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'theme' && (
                <>
                  <div className="grid-2">
                    <div>
                      <label className="field-label">站点名称</label>
                      <input
                        className="input"
                        value={siteName}
                        onChange={(e) => setSiteName(e.target.value)}
                        placeholder="如：猎看科技官网"
                      />
                    </div>
                    <div>
                      <label className="field-label">知识范围说明</label>
                      <input
                        className="input"
                        value={kbScope}
                        onChange={(e) => setKbScope(e.target.value)}
                        placeholder="如：公开产品与报价库"
                      />
                    </div>
                  </div>
                  <div className="grid-2">
                    <div>
                      <label className="field-label">挂件品牌标题</label>
                      <input className="input" value={brandTitle} onChange={(e) => setBrandTitle(e.target.value)} />
                    </div>
                    <div>
                      <label className="field-label">品牌主题色</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="color"
                          value={/^#[0-9a-fA-F]{6}$/.test(themeColor) ? themeColor : '#0F62FE'}
                          onChange={(e) => setThemeColor(e.target.value)}
                          style={{ width: 42, height: 38, border: '1px solid var(--color-control-line)', borderRadius: 8 }}
                        />
                        <input className="input" value={themeColor} onChange={(e) => setThemeColor(e.target.value)} />
                      </div>
                    </div>
                  </div>
                  <div className="grid-2">
                    <div>
                      <label className="field-label">气泡位置</label>
                      <select
                        className="select"
                        value={position}
                        onChange={(e) => setPosition(e.target.value as 'right' | 'left')}
                      >
                        <option value="right">右下角（推荐）</option>
                        <option value="left">左下角</option>
                      </select>
                    </div>
                    <div>
                      <label className="field-label">域名白名单</label>
                      <input
                        className="input"
                        value={domainsText}
                        onChange={(e) => setDomainsText(e.target.value)}
                        placeholder="www.example.com, *.example.com, 127.0.0.1:8788"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="field-label">首屏欢迎语</label>
                    <textarea className="textarea" rows={3} value={welcome} onChange={(e) => setWelcome(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">首屏推荐提问（最多 4 条）</label>
                    <textarea
                      className="textarea"
                      rows={3}
                      value={quickPromptsText}
                      onChange={(e) => setQuickPromptsText(e.target.value)}
                      placeholder={'产品有哪些版本和报价？\n如何用一行代码接入官网？\n申请企业私有化部署演示'}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input type="checkbox" checked={spaTracking} onChange={(e) => setSpaTracking(e.target.checked)} />
                      启用 SPA 路由自动监听
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input type="checkbox" checked={hmacEnabled} onChange={(e) => setHmacEnabled(e.target.checked)} />
                      敏感业务强制校验 HMAC-SHA256 身份签名
                    </label>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={saveMutation.isPending || !siteName.trim()}
                      onClick={() => {
                        const cleanColor = themeColor.trim();
                        if (!/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(cleanColor)) {
                          showToast('品牌主题色格式无效，请使用十六进制颜色值（如 #0F62FE）');
                          return;
                        }
                        const parsedDomains = parseDomainsInput(domainsText);
                        const parsedPrompts = quickPromptsText
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .slice(0, 4);
                        setDomainsText(parsedDomains.join(', '));
                        saveMutation.mutate({
                          name: siteName.trim(),
                          allowedDomains: parsedDomains,
                          themeJson: {
                            shortName: siteName.trim().slice(0, 4),
                            kbScope: kbScope.trim() || '公开产品与报价库',
                            brandTitle: brandTitle.trim() || `${siteName.trim()} AI 顾问`,
                            themeColor: cleanColor,
                            position,
                            welcome,
                            quickPrompts: parsedPrompts,
                            spaTracking,
                            hmacEnabled,
                          },
                        });
                      }}
                    >
                      <Save size={15} /> {saveMutation.isPending ? '保存中…' : '保存站点配置'}
                    </button>
                  </div>
                </>
              )}

              {tab === 'chatpage' && (
                <SiteChatPageTab
                  site={activeSite}
                  onToast={showToast}
                  onRefreshSites={refreshSites}
                />
              )}

              {tab === 'faq' && (
                <SiteFaqPortalTab
                  site={activeSite}
                  onToast={showToast}
                  onRefreshSites={refreshSites}
                />
              )}

              {tab === 'triggers' && (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {activeSite.proactiveRules.length === 0 && (
                      <div
                        style={{
                          padding: '18px 14px',
                          borderRadius: 10,
                          border: '1px dashed var(--color-line)',
                          color: 'var(--color-sub)',
                          fontSize: 12.5,
                          textAlign: 'center',
                        }}
                      >
                        暂未配置主动触发规则。当访客在报价页或文档页停留指定秒数时，可自动弹出温和的引导气泡提升开口率。
                      </div>
                    )}
                    {activeSite.proactiveRules.map((rule) => (
                      <div
                        key={rule.id}
                        style={{
                          border: '1px solid var(--color-line)',
                          borderRadius: 10,
                          padding: 12,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 12,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' }}>
                            <span className="badge badge-blue">{rule.path || rule.pathPattern || '/'}</span>
                            <span className="badge badge-gray num">
                              停留 {rule.dwellSec ?? rule.dwellSeconds ?? 20}s 触发
                            </span>
                          </div>
                          <div style={{ fontSize: 13 }}>{rule.message}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className={`btn btn-sm ${rule.enabled ? 'btn-soft' : ''}`}
                            disabled={saveMutation.isPending}
                            onClick={() => {
                              const next = activeSite.proactiveRules.map((r) =>
                                r.id === rule.id ? { ...r, enabled: !r.enabled } : r,
                              );
                              saveMutation.mutate({ proactiveRulesJson: next });
                            }}
                          >
                            {rule.enabled ? '已启用' : '已停用'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            title="删除该规则"
                            disabled={saveMutation.isPending}
                            onClick={() => {
                              const next = activeSite.proactiveRules.filter((r) => r.id !== rule.id);
                              saveMutation.mutate({ proactiveRulesJson: next });
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div
                    className="sites-rule-row"
                    style={{
                      borderTop: '1px solid var(--color-line)',
                      paddingTop: 14,
                      alignItems: 'end',
                    }}
                  >
                    <div>
                      <label className="field-label">URL 路径包含</label>
                      <input className="input" value={rulePath} onChange={(e) => setRulePath(e.target.value)} />
                    </div>
                    <div>
                      <label className="field-label">停留秒数（≥2）</label>
                      <input
                        className="input"
                        type="number"
                        min={2}
                        max={600}
                        value={ruleDwell}
                        onChange={(e) => setRuleDwell(Math.max(2, Number(e.target.value) || 2))}
                      />
                    </div>
                    <div>
                      <label className="field-label">主动问候文案</label>
                      <input
                        className="input"
                        placeholder="输入主动弹窗引导语…"
                        value={ruleMsg}
                        onChange={(e) => setRuleMsg(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!ruleMsg.trim() || saveMutation.isPending}
                      onClick={() => {
                        const next = [
                          ...activeSite.proactiveRules,
                          {
                            id: `pr_${Date.now()}`,
                            path: rulePath.trim() || '/',
                            dwellSec: Math.max(2, Number(ruleDwell) || 20),
                            message: ruleMsg.trim(),
                            enabled: true,
                          },
                        ];
                        saveMutation.mutate({ proactiveRulesJson: next });
                        setRuleMsg('');
                      }}
                    >
                      添加规则
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>
        )}
      </div>

      {showCreate && (
        <div className="modal-backdrop" onClick={() => setShowCreate(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>新增接入网页端</h3>
              <button type="button" className="btn btn-sm" onClick={() => setShowCreate(false)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label className="field-label">站点名称</label>
                <input
                  className="input"
                  placeholder="例如：海外英文官网"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">主域名</label>
                <input
                  className="input"
                  placeholder="例如：en.liekan.ai"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                />
              </div>
              <div className="grid-2">
                <div>
                  <label className="field-label">主题主色</label>
                  <select className="select" value={newColor} onChange={(e) => setNewColor(e.target.value)}>
                    <option value="#0F62FE">猎看蓝 (#0F62FE)</option>
                    <option value="#0E9F6E">翡翠绿 (#0E9F6E)</option>
                    <option value="#EA580C">活力橙 (#EA580C)</option>
                    <option value="#16181D">极简黑 (#16181D)</option>
                    <option value="#7C5CFC">科技紫 (#7C5CFC)</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">默认知识范围</label>
                  <input className="input" value={newKbScope} onChange={(e) => setNewKbScope(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn" onClick={() => setShowCreate(false)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!newName.trim() || !newDomain.trim() || createMutation.isPending}
                  onClick={() => createMutation.mutate()}
                >
                  创建并生成嵌入码
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="modal-backdrop" onClick={() => setDeleteTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <h3>确认删除站点：{deleteTarget.name}</h3>
              <button type="button" className="btn btn-sm" onClick={() => setDeleteTarget(null)}>
                关闭
              </button>
            </div>
            <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 12.5, color: 'var(--color-sub)', lineHeight: 1.6 }}>
                删除该站点将级联清理归属该站的访客、会话（<strong>{deleteTarget.assetCounts?.conversations ?? 0}</strong> 条）、
                专属 FAQ（<strong>{deleteTarget.assetCounts?.faqsExclusive ?? 0}</strong> 篇）与专属关键词（<strong>{deleteTarget.assetCounts?.keywordsExclusive ?? 0}</strong> 个）。
                <br />
                不会影响 AI 模型供应商、全局默认路由及其他业务站点。
              </div>
              {!deleteTarget.isDemo && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12.5,
                    background: 'var(--color-wash)',
                    padding: '10px 12px',
                    borderRadius: 8,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={keepExclusiveGlobal}
                    onChange={(e) => setKeepExclusiveGlobal(e.target.checked)}
                  />
                  <span>
                    保留仅绑定该站点的知识源（{deleteTarget.assetCounts?.knowledgeExclusive ?? 0}）、流程（
                    {deleteTarget.assetCounts?.proceduresExclusive ?? 0}）与连接器（
                    {deleteTarget.assetCounts?.connectorsExclusive ?? 0}）并转为「全局通用」（默认勾选关闭：随站同步清理，防跨站泄露）
                  </span>
                </label>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setDeleteTarget(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={deleteMutation.isPending}
                  onClick={() =>
                    deleteMutation.mutate({
                      id: deleteTarget.id,
                      exclusiveAssets: keepExclusiveGlobal && !deleteTarget.isDemo ? 'keep_global' : 'delete',
                    })
                  }
                >
                  {deleteMutation.isPending ? '删除中…' : '确认安全删除'}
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
