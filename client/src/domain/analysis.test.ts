import { describe, expect, it } from 'vitest'
import {
  candidateMutation,
  canCreateAnalysis,
  isCandidateEditable,
  parseAnalysisJob,
  parseMeetingAnalysis,
  restoreAnalysisJob,
  saveAnalysisJob,
} from './analysis'

describe('meeting analysis client contract', () => {
  it('only allows analysis after a non-empty successful transcript', () => {
    expect(canCreateAnalysis('running', '有效逐字稿')).toBe(false)
    expect(canCreateAnalysis('succeeded', '   ')).toBe(false)
    expect(canCreateAnalysis('succeeded', '有效逐字稿')).toBe(true)
  })

  it('parses independent analysis job statuses', () => {
    for (const status of ['queued', 'running', 'retrying', 'succeeded', 'failed']) {
      expect(parseAnalysisJob({ job_id: 'job-1', meeting_id: 'meeting-1', status }).status).toBe(status)
    }
  })

  it('keeps summaries decisions and action items in separate collections', () => {
    const result = parseMeetingAnalysis({
      meeting_id: 'meeting-1',
      job_id: 'job-1',
      title: '项目会议',
      overall_summary: '整体摘要',
      key_points: [{ id: 'p1', text: '关键要点', source_segment_ids: ['s1'] }],
      decision_candidates: [{ id: 'd1', text: '确定上线', owner: null, due_at: null, sources: [{ segment_id: 's2' }] }],
      action_item_candidates: [{ id: 'a1', text: '完成测试', assignee: '郭小菲', due_date: '2026-08-02', confidence: 0.9, source_segment_ids: ['s3', 's3'] }],
    })
    expect(result.key_points.map((item) => item.content)).toEqual(['关键要点'])
    expect(result.decisions.map((item) => item.content)).toEqual(['确定上线'])
    expect(result.action_items.map((item) => item.content)).toEqual(['完成测试'])
    expect(result.decisions[0].owner).toBeNull()
    expect(result.decisions[0].due_at).toBeNull()
    expect(result.decisions[0].source_segment_ids).toEqual(['s2'])
    expect(result.action_items[0].source_segment_ids).toEqual(['s3'])
  })

  it('only sends editable fields and the current version', () => {
    const item = parseMeetingAnalysis({ overall_summary: '摘要', decisions: [{
      id: 'd1', title: '标题', content: '内容', confidence: 0.8,
      source_segment_ids: ['s1'], version: 7,
    }] }).decisions[0]
    expect(candidateMutation(item, { title: '新标题', content: '新内容', owner: null, due_at: null })).toEqual({
      version: 7, title: '新标题', content: '新内容', owner: null, due_at: null,
    })
    expect(candidateMutation(item, { title: '新标题', content: '新内容', owner: null, due_at: null })).not.toHaveProperty('confidence')
    expect(candidateMutation(item, { title: '新标题', content: '新内容', owner: null, due_at: null })).not.toHaveProperty('source_segment_ids')
  })

  it('hides editing and review operations for terminal review states', () => {
    const result = parseMeetingAnalysis({ overall_summary: '摘要', decisions: [
      { id: 'pending', text: '待审核', status: 'pending' },
      { id: 'confirmed', text: '已确认', status: 'confirmed', reviewed_at: '2026-08-03T10:00:00Z' },
      { id: 'rejected', text: '已拒绝', status: 'rejected' },
    ] })
    expect(isCandidateEditable(result.decisions[0])).toBe(true)
    expect(isCandidateEditable(result.decisions[1])).toBe(false)
    expect(isCandidateEditable(result.decisions[2])).toBe(false)
    expect(result.decisions[1].reviewed_at).toBe('2026-08-03T10:00:00Z')
  })

  it('rejects malformed tasks and results without crashing the page parser', () => {
    expect(() => parseAnalysisJob({ status: 'unknown' })).toThrow('未知状态')
    expect(() => parseMeetingAnalysis({ title: '缺少摘要' })).toThrow('缺少整体摘要')
  })

  it('restores the same analysis job after a client restart', () => {
    const values = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } })
    const job = parseAnalysisJob({ job_id: 'job-restore', meeting_id: 'meeting-restore', status: 'running' })
    saveAnalysisJob(job)
    expect(restoreAnalysisJob('meeting-restore')).toEqual(job)
  })
})
