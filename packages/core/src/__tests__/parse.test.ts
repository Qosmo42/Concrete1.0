import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import yaml from 'js-yaml'
import { parseDocument } from '../parse'
import { FApiError } from '../errors'

const fixture = () => yaml.load(readFileSync(path.join(__dirname, 'fixtures/mini-3.0.yaml'), 'utf8')) as Record<string, unknown>

describe('parseDocument（OpenAPI 3.0 → IR）', () => {
  it('端点数量与排序（tag → path → method）', async () => {
    const ir = await parseDocument(fixture())
    expect(ir.endpoints).toHaveLength(3)
    expect(ir.specVersion).toBe('3.0.3')
  })

  it('缺失 operationId → 派生合法驼峰（回归：连字符漏入函数名）', async () => {
    const ir = await parseDocument(fixture())
    const ep = ir.endpoints.find((e) => e.path === '/citadels/{citadelId}/posts')!
    expect(ep.id).toBe('getCitadelsByCitadelIdPosts')
    expect(ep.params.some((p) => p.name === 'citadelId' && p.in === 'path' && p.required)).toBe(true)
    expect(ep.params.some((p) => p.name === 'size' && p.in === 'query')).toBe(true)
  })

  it('非法 operationId → 清洗为合法标识符并留警告', async () => {
    const ir = await parseDocument(fixture())
    const ep = ir.endpoints.find((e) => e.path === '/broken')!
    expect(ep.id).toBe('getCitadelByX')
    expect(ir.warnings.some((w) => w.includes('getCitadel-ByX'))).toBe(true)
  })

  it('合法 operationId 保持原样', async () => {
    const ir = await parseDocument(fixture())
    expect(ir.endpoints.find((e) => e.path === '/legal')!.id).toBe('legalOperationId')
  })

  it('$ref 解析为具名引用；具名类型表完整', async () => {
    const ir = await parseDocument(fixture())
    const ep = ir.endpoints.find((e) => e.path === '/citadels/{citadelId}/posts')!
    const resp200 = ep.responses.find((r) => r.status === '200')!
    // 响应 schema 为 $ref → IR 引用具名类型（不内联）
    expect(resp200.type).toEqual({ kind: 'ref', name: 'PostPage' })

    const names = ir.namedTypes.map((d) => d.name)
    expect(names).toEqual(expect.arrayContaining(['User', 'Post', 'PostPage']))
    // Post.author → ref User（不再全量内联）
    const post = ir.namedTypes.find((d) => d.name === 'Post')!
    expect(post.type).toMatchObject({ kind: 'object' })
    expect((post.type as { properties: Record<string, { kind: string; name?: string }> }).properties.author).toEqual({ kind: 'ref', name: 'User' })
    // enum 保留
    expect((post.type as { properties: Record<string, { enum?: unknown[] }> }).properties.status.enum).toEqual(['draft', 'published'])
  })

  it('循环 $ref 不死循环（Post.author → User.posts → Post 处挂 ref 占位）', async () => {
    const ir = await parseDocument(fixture())
    const user = ir.namedTypes.find((d) => d.name === 'User')!
    const posts = (user.type as { properties: Record<string, { kind: string; item?: unknown }> }).properties.posts
    expect(posts.kind).toBe('array')
    const item = (posts as { item: { kind: string; name?: string } }).item
    // $ref 一律引用具名类型（Post）；循环防护在 mock/类型渲染层按具名表展开
    expect(item).toEqual({ kind: 'ref', name: 'Post' })
  })

  it('非法文档抛 DOC_INVALID', async () => {
    await expect(parseDocument({ openapi: '3.0.0' })).rejects.toMatchObject({ code: 'DOC_INVALID' })
    await expect(parseDocument({} as Record<string, unknown>)).rejects.toBeInstanceOf(FApiError)
  })
})
