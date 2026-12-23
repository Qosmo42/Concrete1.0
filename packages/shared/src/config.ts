import { z } from 'zod'

const sourceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('url'), url: z.string().url(), headers: z.record(z.string()).optional() }),
  /** 相对 fapi.config.ts 所在目录 */
  z.object({ type: z.literal('file'), path: z.string() }),
])

const requestSchema = z.object({
  client: z.enum(['axios', 'fetch']).default('axios'),
  /** 允许引用 env，如 import.meta.env.VITE_USER_API */
  baseURL: z.string().default(''),
  timeout: z.number().int().positive().default(10_000),
  /** 统一响应壳中业务数据所在路径（http 适配器解包用） */
  responsePath: z.string().default('data'),
})

const mockSchema = z.object({
  /** stable: 同版本同端点返回相同数据；random: 每次随机 */
  seedStrategy: z.enum(['stable', 'random']).default('stable'),
  /** 默认响应延迟（毫秒） */
  delay: z.number().min(0).max(30_000).default(120),
  /** 生成数组时的默认元素个数 */
  maxArrayLength: z.number().int().min(1).max(50).default(3),
})

const projectSchema = z.object({
  /** 业务子目录名，也是版本命名空间 */
  name: z.string().regex(/^[a-z][a-z0-9-]*$/, '项目名须为小写字母开头的 kebab-case'),
  source: sourceSchema,
  output: z
    .object({
      service: z.string().default('src/api'),
      mock: z.string().default('mocks'),
    })
    .default({}),
  request: requestSchema.default({}),
  mock: mockSchema.default({}),
  /** tag 白/黑名单（黑名单优先） */
  include: z.array(z.string()).optional(),
  exclude: z.array(z.string()).optional(),
  /** 调试环境列表（UI 真实请求代理白名单） */
  environments: z
    .array(
      z.object({
        name: z.string(),
        baseURL: z.string().url(),
        headers: z.record(z.string()).optional(),
      }),
    )
    .default([]),
})

export const fApiConfigSchema = z.object({
  projects: z.array(projectSchema).min(1, '至少配置一个项目'),
  ui: z
    .object({
      port: z.number().int().min(1024).max(65535).default(7777),
      autoOpen: z.boolean().default(false),
    })
    .default({}),
  history: z
    .object({
      /** 每项目保留的版本数 */
      keep: z.number().int().min(1).default(10),
      /** .fapi/history 是否写入 .gitignore */
      gitignore: z.boolean().default(true),
    })
    .default({}),
})

export type FApiProjectConfig = z.infer<typeof projectSchema>
export type FApiConfig = z.infer<typeof fApiConfigSchema>
/** 用户书写配置时的输入类型（默认值字段可省略） */
export type FApiConfigInput = z.input<typeof fApiConfigSchema>
export type FApiEnvironment = FApiProjectConfig['environments'][number]

/** 项目解析后的最终类型（带全部默认值） */
export type ResolvedProject = FApiProjectConfig

/** 业务项目 fapi.config.ts 的类型化定义入口（恒等函数，仅提供类型提示） */
export const defineConfig = (c: FApiConfigInput): FApiConfigInput => c
