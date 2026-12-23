import { describe, expect, it } from 'vitest'
import { diffIR } from '../diff'
import type { EndpointIR } from '@fapi/shared'

const ep = (over: Partial<EndpointIR>): EndpointIR => ({
  id: 'getUsersById',
  method: 'get',
  path: '/users/{id}',
  tag: 'user',
  params: [],
  responses: [],
  ...over,
})

describe('diffIR（端点级结构化 diff）', () => {
  it('新增 / 移除按 id 识别', () => {
    const prev = [ep({})]
    const next = [ep({}), ep({ id: 'createUser', method: 'post', path: '/users' })]
    const d = diffIR(prev, next)
    expect(d.added.map((e) => e.id)).toEqual(['createUser'])
    expect(d.removed).toEqual([])
  })

  it('移除端点', () => {
    const d = diffIR([ep({}), ep({ id: 'oldOne', path: '/old' })], [ep({})])
    expect(d.removed.map((e) => e.id)).toEqual(['oldOne'])
  })

  it('deprecated 变化计入字段级 diff', () => {
    const d = diffIR([ep({})], [ep({ deprecated: true })])
    expect(d.changed).toHaveLength(1)
    expect(d.changed[0].fields).toContainEqual({ path: 'deprecated', from: 'false', to: 'true' })
  })

  it('新增参数 / 移除参数产生字段级 diff', () => {
    const prev = [ep({})]
    const next = [ep({ params: [{ name: 'withRoles', in: 'query', required: false, type: { kind: 'primitive', name: 'boolean' } }] })]
    const d = diffIR(prev, next)
    expect(d.changed[0].fields.some((f) => f.path === 'params.query·withRoles' && f.from === '（无）')).toBe(true)

    const d2 = diffIR(next, prev)
    expect(d2.changed[0].fields.some((f) => f.path === 'params.query·withRoles' && f.to === '（无）')).toBe(true)
  })

  it('响应顶层新增字段被识别', () => {
    const prev = [ep({ responses: [{ status: '200', type: { kind: 'object', properties: { id: { kind: 'primitive', name: 'number' } }, required: [] } }] })]
    const next = [ep({ responses: [{ status: '200', type: { kind: 'object', properties: { id: { kind: 'primitive', name: 'number' }, email: { kind: 'primitive', name: 'string' } }, required: [] } }] })]
    const d = diffIR(prev, next)
    expect(d.changed[0].fields).toContainEqual(expect.objectContaining({ path: 'responses.200.email' }))
  })
})
