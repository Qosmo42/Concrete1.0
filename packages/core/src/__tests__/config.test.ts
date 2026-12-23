import { describe, expect, it } from 'vitest'
import { fApiConfigSchema } from '@fapi/shared'

describe('fapi 配置 schema', () => {
  it('缺省字段全部填充默认值', () => {
    const cfg = fApiConfigSchema.parse({
      projects: [{ name: 'user-center', source: { type: 'file', path: './docs/api.yaml' } }],
    })
    const p = cfg.projects[0]
    expect(p.output.service).toBe('src/api')
    expect(p.output.mock).toBe('mocks')
    expect(p.request.client).toBe('axios')
    expect(p.request.timeout).toBe(10_000)
    expect(p.request.responsePath).toBe('data')
    expect(p.mock.seedStrategy).toBe('stable')
    expect(p.mock.delay).toBe(120)
    expect(p.mock.maxArrayLength).toBe(3)
    expect(p.environments).toEqual([])
    expect(cfg.ui.port).toBe(7777)
    expect(cfg.ui.autoOpen).toBe(false)
    expect(cfg.history.keep).toBe(10)
    expect(cfg.history.gitignore).toBe(true)
  })

  it('多项目配置保留顺序与内容', () => {
    const cfg = fApiConfigSchema.parse({
      projects: [
        { name: 'a', source: { type: 'file', path: './a.yaml' } },
        { name: 'b', source: { type: 'url', url: 'https://example.com/x.json' } },
      ],
    })
    expect(cfg.projects.map((p) => p.name)).toEqual(['a', 'b'])
    expect(cfg.projects[1].source).toEqual({ type: 'url', url: 'https://example.com/x.json' })
  })

  it('非法项目名 / 空项目列表被拒绝', () => {
    expect(() => fApiConfigSchema.parse({ projects: [{ name: 'Bad_Name', source: { type: 'file', path: 'x' } }] })).toThrow()
    expect(() => fApiConfigSchema.parse({ projects: [] })).toThrow()
    expect(() => fApiConfigSchema.parse({ projects: [{ name: 'ok', source: { type: 'file', path: 'x' }, mock: { delay: 99999 } }] })).toThrow()
  })
})
