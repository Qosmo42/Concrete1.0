export type ChatMode = 'service' | 'marketing' | 'hybrid';

export interface QuickActionButton {
  id: string;
  label: string;
  icon: string;
  actionType: 'instant_reply' | 'send_question' | 'open_lead_card' | 'open_link';
  payload: string;
  phoneNumber?: string;
  serviceHours?: string;
  enabled: boolean;
}

export interface LeadCustomField {
  key: string;
  label: string;
  type: 'text' | 'select' | 'number' | 'textarea';
  placeholder?: string;
  options?: string[];
  required?: boolean;
  extractionHint?: string;
}

export interface LeadFormConfig {
  enabled: boolean;
  title: string;
  subtitle: string;
  phoneLabel: string;
  phonePlaceholder: string;
  askName: boolean;
  askWechat: boolean;
  submitText: string;
  privacyNote: string;
  customFields: LeadCustomField[];
}

export interface MarketingConfig {
  personaName: string;
  personaTitle: string;
  personaAvatar: string;
  personaTone: string;
  valueHook: string;
  slaText: string;
  leadTriggerTiming: 'first_turn' | 'after_answer' | 'intent_or_turn2';
  highIntentKeywords: string[];
  customSystemPrompt: string;
  leadFormConfig: LeadFormConfig;
  quickActions: QuickActionButton[];
  persistVisitorHistory: boolean;
  showCitations: boolean;
}

export const DEFAULT_HIGH_INTENT_KEYWORDS = [
  '价格',
  '报价',
  '费用',
  '怎么收费',
  '多少钱',
  '方案',
  '私有化',
  '定制',
  '演示',
  '合作',
  '咨询',
  '律师',
  '老师',
  '诊断',
  '预约',
  '评估',
  '电话',
  '联系',
];

export function buildDefaultMarketingConfig(
  siteName: string,
  chatMode: ChatMode = 'hybrid',
): MarketingConfig {
  return {
    personaName: `${siteName.replace(/^示例站点\s*[·•\-]\s*/, '').slice(0, 6) || '猎看'}顾问`,
    personaTitle: '专属方案顾问',
    personaAvatar: 'consultant',
    personaTone: '专业亲切、自然像真人沟通，简洁明了不啰嗦',
    valueHook: '免费 1 对 1 专属诊断与方案评估',
    slaText: '10 分钟内专属专家回电',
    leadTriggerTiming: 'intent_or_turn2',
    highIntentKeywords: [...DEFAULT_HIGH_INTENT_KEYWORDS],
    customSystemPrompt: '',
    leadFormConfig: {
      enabled: chatMode !== 'service',
      title: '留下您的手机号，安排专家免费沟通',
      subtitle: '仅用于本次咨询回访，信息严格保密',
      phoneLabel: '手机号',
      phonePlaceholder: '请输入 11 位手机号',
      askName: true,
      askWechat: false,
      submitText: '立即预约回电',
      privacyNote: '隐私保护 · 不会向第三方泄露您的联系方式',
      customFields: [],
    },
    quickActions: [
      {
        id: 'qa_phone',
        label: '咨询电话',
        icon: 'phone',
        actionType: 'instant_reply',
        payload: '您可以随时拨打我们的官方咨询热线，工作日与周末均有专属顾问接听。',
        phoneNumber: '400-800-8820',
        serviceHours: '每日 09:00 - 21:00',
        enabled: true,
      },
      {
        id: 'qa_lead',
        label: '预约免费诊断',
        icon: 'spark',
        actionType: 'open_lead_card',
        payload: '',
        enabled: true,
      },
      {
        id: 'qa_pricing',
        label: '版本与报价',
        icon: 'tag',
        actionType: 'send_question',
        payload: '请问有哪些版本和收费方案？',
        enabled: true,
      },
    ],
    persistVisitorHistory: false,
    showCitations: chatMode !== 'marketing',
  };
}

function normalizeAvatarValue(raw: unknown, fallback: string): string {
  const s = String(raw || '').trim();
  if (['consultant', 'lawyer', 'teacher', 'support'].includes(s)) return s;
  if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s)) return s.slice(0, 500);
  return fallback;
}

export function normalizeMarketingConfig(
  raw: unknown,
  siteName: string,
  chatMode: ChatMode = 'hybrid',
): MarketingConfig {
  const def = buildDefaultMarketingConfig(siteName, chatMode);
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const lf =
    src.leadFormConfig && typeof src.leadFormConfig === 'object'
      ? (src.leadFormConfig as Record<string, unknown>)
      : {};

  const timing = String(src.leadTriggerTiming || def.leadTriggerTiming);
  const leadTriggerTiming: MarketingConfig['leadTriggerTiming'] =
    timing === 'first_turn' || timing === 'after_answer' || timing === 'intent_or_turn2'
      ? timing
      : def.leadTriggerTiming;

  const rawActions = Array.isArray(src.quickActions) ? src.quickActions : null;
  const quickActions: QuickActionButton[] = rawActions
    ? rawActions
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 6)
        .map((item, idx) => {
          const at = String(item.actionType || 'send_question');
          const actionType: QuickActionButton['actionType'] =
            at === 'instant_reply' ||
            at === 'send_question' ||
            at === 'open_lead_card' ||
            at === 'open_link'
              ? at
              : 'send_question';
          return {
            id: String(item.id || `qa_${idx + 1}`),
            label: String(item.label || '快捷咨询').slice(0, 16),
            icon: String(item.icon || 'spark'),
            actionType,
            payload: String(item.payload || ''),
            phoneNumber: item.phoneNumber ? String(item.phoneNumber) : undefined,
            serviceHours: item.serviceHours ? String(item.serviceHours) : undefined,
            enabled: item.enabled !== false,
          };
        })
    : def.quickActions;

  return {
    personaName: String(src.personaName || def.personaName).trim() || def.personaName,
    personaTitle: String(src.personaTitle || def.personaTitle).trim() || def.personaTitle,
    personaAvatar: normalizeAvatarValue(src.personaAvatar, def.personaAvatar),
    personaTone: String(src.personaTone || def.personaTone).trim() || def.personaTone,
    valueHook: String(src.valueHook || def.valueHook).trim() || def.valueHook,
    slaText: String(src.slaText || def.slaText).trim() || def.slaText,
    leadTriggerTiming,
    highIntentKeywords: Array.isArray(src.highIntentKeywords)
      ? src.highIntentKeywords.map((k) => String(k).trim()).filter(Boolean)
      : def.highIntentKeywords,
    customSystemPrompt: String(src.customSystemPrompt || ''),
    leadFormConfig: {
      enabled: typeof lf.enabled === 'boolean' ? lf.enabled : def.leadFormConfig.enabled,
      title: String(lf.title || def.leadFormConfig.title),
      subtitle: String(lf.subtitle || def.leadFormConfig.subtitle),
      phoneLabel: String(lf.phoneLabel || def.leadFormConfig.phoneLabel),
      phonePlaceholder: String(lf.phonePlaceholder || def.leadFormConfig.phonePlaceholder),
      askName: typeof lf.askName === 'boolean' ? lf.askName : def.leadFormConfig.askName,
      askWechat: typeof lf.askWechat === 'boolean' ? lf.askWechat : def.leadFormConfig.askWechat,
      submitText: String(lf.submitText || def.leadFormConfig.submitText),
      privacyNote: String(lf.privacyNote || def.leadFormConfig.privacyNote),
      customFields: Array.isArray(lf.customFields)
        ? (lf.customFields as unknown[])
            .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
            .slice(0, 8)
            .map((f, idx) => {
              const rawType = String(f.type || 'text');
              const type: LeadCustomField['type'] =
                rawType === 'select' || rawType === 'number' || rawType === 'textarea'
                  ? rawType
                  : 'text';
              const rawKey = String(f.key || `field_${idx + 1}`)
                .trim()
                .replace(/[^a-zA-Z0-9_\u4e00-\u9fa5]/g, '_')
                .slice(0, 40);
              const options = Array.isArray(f.options)
                ? f.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 12)
                : undefined;
              return {
                key: rawKey || `field_${idx + 1}`,
                label: String(f.label || rawKey || `自定义字段 ${idx + 1}`).trim().slice(0, 32),
                type,
                placeholder: f.placeholder ? String(f.placeholder).trim().slice(0, 60) : undefined,
                options,
                required: Boolean(f.required),
                extractionHint: f.extractionHint
                  ? String(f.extractionHint).trim().slice(0, 120)
                  : undefined,
              };
            })
        : def.leadFormConfig.customFields,
    },
    quickActions,
    persistVisitorHistory: Boolean(src.persistVisitorHistory ?? false),
    showCitations:
      typeof src.showCitations === 'boolean' ? src.showCitations : chatMode !== 'marketing',
  };
}

export function normalizeChatMode(raw: unknown): ChatMode {
  return raw === 'service' || raw === 'marketing' || raw === 'hybrid' ? raw : 'hybrid';
}
