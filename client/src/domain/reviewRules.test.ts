import { describe, expect, it } from 'vitest'
import {
  REVIEW_RUN_LABELS, beginSave, finishSave, parseReviewSummary,
  ruleFormToPayload, selectRuleIds, validateRuleForm,
} from './reviewRules'

const valid = { title: '检查待办', prompt: '确认是否说明负责人', windowMinutes: '2', graceSeconds: '15', thresholdPercent: '80' }

describe('review rule client domain', () => {
  it('validates every required rule field', () => {
    const errors = validateRuleForm({ title: '', prompt: '', windowMinutes: '', graceSeconds: '', thresholdPercent: '' })
    expect(Object.values(errors).every(Boolean)).toBe(true)
  })

  it('converts minutes, seconds and percentage into API units', () => {
    expect(ruleFormToPayload(valid)).toEqual({
      title: '检查待办', prompt: '确认是否说明负责人', window_seconds: 120, grace_ms: 15000, threshold: 0.8,
    })
  })

  it('prevents repeated saves until the first request finishes', () => {
    const active = new Set<string>()
    expect(beginSave(active, 'rule-1')).toBe(true)
    expect(beginSave(active, 'rule-1')).toBe(false)
    finishSave(active, 'rule-1')
    expect(beginSave(active, 'rule-1')).toBe(true)
  })

  it('deduplicates multiple rule selection and preserves display order', () => {
    expect(selectRuleIds(['rule-1', 'rule-2'], ['rule-2', 'rule-1', 'rule-2'])).toEqual(['rule-2', 'rule-1'])
  })

  it('maps every execution status and parses review summary omissions', () => {
    expect(REVIEW_RUN_LABELS).toEqual({ queued: '等待复盘', running: '复盘中', succeeded: '复盘完成', failed: '复盘失败' })
    const summary = parseReviewSummary({ meeting_id: 'meeting-1', status: 'succeeded', total_rules: 3, completed_rules: 3, omissions: [{ rule_id: 'rule-1', title: '遗漏负责人', detail: '待办未说明负责人' }] })
    expect(summary.completed_rules).toBe(3)
    expect(summary.omissions[0].detail).toBe('待办未说明负责人')
  })

  it('retains safe analysis failure information', () => {
    const result = parseReviewSummary({ meeting_id: 'meeting-1', status: 'failed', total_rules: 2, completed_rules: 1, omissions: [], error_code: 'REVIEW_FAILED', error_message: '复盘服务暂时不可用' })
    expect(result.status).toBe('failed')
    expect(result.error_code).toBe('REVIEW_FAILED')
  })
})
