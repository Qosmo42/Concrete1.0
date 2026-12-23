import { existsSync } from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
import { fApiConfigSchema, type FApiConfig } from '@fapi/shared'
import { FApiError } from './errors.js'

/** 加载业务项目的 fapi.config.{ts,mts,js,mjs,json}，校验并填充默认值 */

const CANDIDATES = ['fapi.config.ts', 'fapi.config.mts', 'fapi.config.js', 'fapi.config.mjs', 'fapi.config.json']

export function findConfigFile(root: string): string | undefined {
  for (const name of CANDIDATES) {
    const abs = path.join(root, name)
    if (existsSync(abs)) return abs
  }
  return undefined
}

export async function loadConfig(root: string): Promise<{ config: FApiConfig; configPath: string }> {
  const found = findConfigFile(root)
  if (!found) {
    throw new FApiError(
      'CONFIG_INVALID',
      `未在 ${root} 找到 fapi.config.ts`,
      '先在项目根执行 fapi init 生成配置',
    )
  }
  const configPath = path.resolve(found)
  const jiti = createJiti(configPath)
  const raw = await jiti.import(configPath, { default: true })
  const parsed = fApiConfigSchema.safeParse(raw)
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 5)
      .map((i) => `  · ${i.path.join('.') || '(根)'}：${i.message}`)
      .join('\n')
    throw new FApiError('CONFIG_INVALID', `配置校验失败：\n${detail}`, '请修正 fapi.config.ts 中的对应字段')
  }
  return { config: parsed.data, configPath }
}
