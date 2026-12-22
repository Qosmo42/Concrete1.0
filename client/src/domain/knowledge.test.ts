import { describe, expect, it } from 'vitest'
import {
  KNOWLEDGE_INDEX_LABELS, canPublishCandidate, canRetryKnowledgeIndex,
  groupKnowledgeObjects, knowledgeCollectionDisplay, mergeKnowledgeObjects, parseKnowledgeObject,
  parseKnowledgeSearch, parseSourceLocator,
} from './knowledge'

const object = {
  id: 'object-1', vault_id: 'vault-1', meeting_id: 'meeting-1', analysis_id: 'analysis-1',
  source_candidate_id: 'candidate-1', object_type: 'decision', project_id: 'project-1',
  classification: 'L2', title: 'Reviewed decision', content: 'Ship the reviewed design.',
  owner: null, due_at: null, source_segment_ids: ['segment-2', 'segment-1'],
  source_candidate_version: 3, version: 1, index_status: 'queued', index_task_id: 'task-1',
  embedding_model: null, index_error_code: null, indexed_at: null, is_active: true,
  source_locator: { meeting_id: 'meeting-1', candidate_id: 'candidate-1', segment_id: 'segment-1' },
  created_at: '2026-08-04T00:00:00Z', updated_at: '2026-08-04T00:00:00Z',
}

describe('formal knowledge object client contract', () => {
  it('exposes all five Chinese index states', () => {
    expect(Object.keys(KNOWLEDGE_INDEX_LABELS)).toEqual(['pending', 'queued', 'indexing', 'indexed', 'failed'])
    expect(Object.values(KNOWLEDGE_INDEX_LABELS)).toEqual(['未入库', '等待索引', '索引中', '索引成功', '索引失败'])
  })

  it('only publishes approved unpublished candidates', () => {
    expect(canPublishCandidate('confirmed', false)).toBe(true)
    expect(canPublishCandidate('pending', false)).toBe(false)
    expect(canPublishCandidate('confirmed', true)).toBe(false)
  })

  it('parses the D6 object, index state, and strict source locator', () => {
    const parsed = parseKnowledgeObject(object)
    expect(parsed.object_type).toBe('decision')
    expect(parsed.index_status).toBe('queued')
    expect(parsed.is_active).toBe(true)
    expect(parsed.source_segment_ids).toEqual(['segment-2', 'segment-1'])
    expect(parsed.source_locator.segment_id).toBe('segment-1')
    expect(parsed.idempotent_replay).toBe(false)
  })

  it('rejects unknown source fields instead of silently ignoring them', () => {
    expect(() => parseSourceLocator({
      meeting_id: 'meeting-1', candidate_id: 'candidate-1', segment_id: 'segment-1',
      transcript_text: 'must never be accepted',
    })).toThrow('未知字段')
  })

  it('requires a real default source segment', () => {
    expect(() => parseKnowledgeObject({
      ...object,
      source_locator: { meeting_id: 'meeting-1', candidate_id: 'candidate-1' },
    })).toThrow('segment_id')
  })

  it('parses real retrieval hits with their formal object', () => {
    const hits = parseKnowledgeSearch({ hits: [{ score: 0.91, knowledge_object: object }] })
    expect(hits[0].knowledge_object.source_locator.segment_id).toBe('segment-1')
  })

  it('deduplicates idempotent publication and groups all formal object types', () => {
    const decision = parseKnowledgeObject(object)
    const updated = { ...decision, title: '服务端最新标题' }
    expect(mergeKnowledgeObjects([decision], [updated])).toEqual([updated])
    expect(groupKnowledgeObjects([decision]).decision).toEqual([decision])
  })

  it('only exposes index retry for failed objects', () => {
    const item = parseKnowledgeObject(object)
    expect(canRetryKnowledgeIndex({ ...item, index_status: 'failed' })).toBe(true)
    expect(canRetryKnowledgeIndex({ ...item, index_status: 'indexed' })).toBe(false)
  })

  it('shows the formal-knowledge count whenever objects are available', () => {
    const item = parseKnowledgeObject(object)
    expect(knowledgeCollectionDisplay('ready', [item, { ...item, id: 'object-2' }])).toEqual({
      count: 2,
      summary: '已有 2 条正式知识',
      showEmptyState: false,
    })
    expect(knowledgeCollectionDisplay('error', [item]).showEmptyState).toBe(false)
  })

  it('only shows an empty state after an empty list is confirmed by the server', () => {
    expect(knowledgeCollectionDisplay('loading', [])).toEqual({
      count: 0,
      summary: '正在读取正式知识…',
      showEmptyState: false,
    })
    expect(knowledgeCollectionDisplay('error', []).showEmptyState).toBe(false)
    expect(knowledgeCollectionDisplay('ready', [])).toEqual({
      count: 0,
      summary: '当前还没有正式知识',
      showEmptyState: true,
    })
  })
})
