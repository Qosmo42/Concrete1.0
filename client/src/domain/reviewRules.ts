export type ReviewRunStatus = 'queued' | 'running' | 'succeeded' | 'failed'

export interface RuleForm {
  title: string
  prompt: string
  windowMinutes: string
  graceSeconds: string
  thresholdPercent: string
}

export interface RulePayload {
  title: string
  prompt: string
  window_seconds: number
  grace_ms: number
  threshold: number
}

export interface ReviewOmission { rule_id: string; title: string; detail: string }
export interface ReviewSummary {
  meeting_id: string
  status: ReviewRunStatus
  total_rules: number
  completed_rules: number
  omissions: ReviewOmission[]
  error_code: string | null
  error_message: string | null
}

export const REVIEW_RUN_LABELS: Record<ReviewRunStatus, string> = {
  queued: '等待复盘', running: '复盘中', succeeded: '复盘完成', failed: '复盘失败',
}

const runStatuses = new Set<ReviewRunStatus>(['queued', 'running', 'succeeded', 'failed'])

function positiveNumber(value: string, label: string) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) throw new Error(`${label}必须大于 0`)
  return number
}

export function validateRuleForm(form: RuleForm): Record<keyof RuleForm, string | null> {
  const errors: Record<keyof RuleForm, string | null> = {
    title: null, prompt: null, windowMinutes: null, graceSeconds: null, thresholdPercent: null,
  }
  if (!form.title.trim()) errors.title = '规则名称必填'
  if (!form.prompt.trim()) errors.prompt = '规则内容必填'
  for (const [field, label] of [
    ['windowMinutes', '分钟'], ['graceSeconds', '秒'], ['thresholdPercent', '百分比'],
  ] as const) {
    try { positiveNumber(form[field], label) } catch (reason) { errors[field] = String(reason instanceof Error ? reason.message : reason) }
  }
  const percent = Number(form.thresholdPercent)
  if (Number.isFinite(percent) && percent > 100) errors.thresholdPercent = '百分比不能超过 100'
  return errors
}

export function ruleFormToPayload(form: RuleForm): RulePayload {
  const errors = validateRuleForm(form)
  const first = Object.values(errors).find(Boolean)
  if (first) throw new Error(first)
  return {
    title: form.title.trim(), prompt: form.prompt.trim(),
    window_seconds: positiveNumber(form.windowMinutes, '分钟') * 60,
    grace_ms: positiveNumber(form.graceSeconds, '秒') * 1000,
    threshold: positiveNumber(form.thresholdPercent, '百分比') / 100,
  }
}

export function selectRuleIds(available: string[], selected: string[]) {
  const allowed = new Set(available)
  return [...new Set(selected.filter((id) => allowed.has(id)))]
}

export function beginSave(active: Set<string>, ruleId: string) {
  if (active.has(ruleId)) return false
  active.add(ruleId)
  return true
}

export function finishSave(active: Set<string>, ruleId: string) { active.delete(ruleId) }

export function parseReviewSummary(value: unknown): ReviewSummary {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('复盘汇总为空')
  const data = value as Record<string, unknown>
  if (typeof data.status !== 'string' || !runStatuses.has(data.status as ReviewRunStatus)) throw new Error('复盘状态无效')
  if (!Array.isArray(data.omissions)) throw new Error('漏讲记录无效')
  const omissions = data.omissions.map((value) => {
    if (!value || typeof value !== 'object') throw new Error('漏讲记录无效')
    const item = value as Record<string, unknown>
    if (typeof item.rule_id !== 'string' || typeof item.title !== 'string' || typeof item.detail !== 'string') throw new Error('漏讲字段无效')
    return { rule_id: item.rule_id, title: item.title, detail: item.detail }
  })
  return {
    meeting_id: String(data.meeting_id ?? ''), status: data.status as ReviewRunStatus,
    total_rules: Number(data.total_rules ?? 0), completed_rules: Number(data.completed_rules ?? 0),
    omissions,
    error_code: typeof data.error_code === 'string' ? data.error_code : null,
    error_message: typeof data.error_message === 'string' ? data.error_message : null,
  }
}
