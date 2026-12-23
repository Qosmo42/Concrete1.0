import { describe, expect, it } from 'vitest'
import { renderMock } from '../mockrender'
import type { MockModule } from '@fapi/shared'

const mod = (body: unknown, seed = 'p·op·v1'): MockModule => ({ status: 200, delay: 10, seed, body })

describe('renderMock（确定性 mock 渲染）', () => {
  it('同 seed 两次渲染结果全等（跨天稳定）', () => {
    const a = renderMock(mod({ id: '{{number.int}}', name: '{{person.fullName}}', at: '{{date.iso}}' }))
    const b = renderMock(mod({ id: '{{number.int}}', name: '{{person.fullName}}', at: '{{date.iso}}' }))
    expect(a.body).toEqual(b.body)
  })

  it('数字占位符渲染为 number 原始类型（回归：曾渲染为字符串）', () => {
    const { body } = renderMock(mod({ id: '{{number.int}}', score: '{{number.float}}' }))
    expect(typeof (body as { id: number }).id).toBe('number')
    expect(typeof (body as { score: number }).score).toBe('number')
    expect(Number.isFinite((body as { id: number }).id)).toBe(true)
  })

  it('boolean 占位符渲染为 boolean', () => {
    const { body } = renderMock(mod({ ok: '{{boolean}}' }))
    expect(typeof (body as { ok: boolean }).ok).toBe('boolean')
  })

  it('不同 JSON 路径的同名占位符得到不同值', () => {
    const { body } = renderMock(mod({ a: '{{number.int}}', b: { c: '{{number.int}}' } }))
    expect((body as { a: number }).a).not.toBe((body as { b: { c: number } }).b.c)
  })

  it('不同 seed 产生不同输出', () => {
    const a = renderMock(mod({ v: '{{number.int}}' }, 'p·op·v1'))
    const b = renderMock(mod({ v: '{{number.int}}' }, 'p·op·v2'))
    expect((a.body as { v: number }).v).not.toBe((b.body as { v: number }).v)
  })

  it('random 策略不保证稳定（两次大概率不同）', () => {
    const a = renderMock(mod({ v: '{{number.int}}' }), { random: true })
    const b = renderMock(mod({ v: '{{number.int}}' }), { random: true })
    expect((a.body as { v: number }).v).not.toBe((b.body as { v: number }).v)
  })

  it('date.iso 输出合法 ISO 且同 seed 恒定', () => {
    const { body } = renderMock(mod({ at: '{{date.iso}}' }))
    const iso = (body as { at: string }).at
    expect(Number.isNaN(new Date(iso).getTime())).toBe(false)
    const again = renderMock(mod({ at: '{{date.iso}}' }))
    expect((again.body as { at: string }).at).toBe(iso)
  })

  it('未知占位符原样保留（可被用户感知）', () => {
    const { body } = renderMock(mod({ x: '{{not.a.generator}}' }))
    expect((body as { x: string }).x).toBe('{{not.a.generator}}')
  })

  it('非占位符字符串原样保留；嵌套数组/对象完整遍历', () => {
    const { body } = renderMock(mod({ text: 'plain', list: [{ v: '{{number.int}}' }, { v: '{{number.int}}' }] }))
    expect((body as { text: string }).text).toBe('plain')
    const list = (body as { list: { v: number }[] }).list
    expect(list[0].v).not.toBe(list[1].v)
  })
})
