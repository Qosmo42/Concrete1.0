/** 命名与路径工具（零依赖） */

/** kebab-case → camelCase：get-users-by-id → getUsersById */
export function kebabToCamel(s: string): string {
  return s.replace(/-([a-zA-Z0-9])/g, (_, c: string) => c.toUpperCase())
}

/** 任意字符串 → 合法的 TS 标识符：getCitadel-ByCitadelId → getCitadelByCitadelId */
export function toSafeIdentifier(s: string): string {
  const camel = s
    .replace(/[^a-zA-Z0-9_$]+([a-zA-Z0-9_$])/g, (_, c: string) => c.toUpperCase())
    .replace(/[^a-zA-Z0-9_$]/g, '')
  const withHead = /^[0-9]/.test(camel) ? `op${camel}` : camel
  return withHead || 'op'
}

/** 任意字符串 → PascalCase 标识符（用于 TS 类型名） */
export function toPascalCase(s: string): string {
  const cleaned = s.replace(/[^a-zA-Z0-9]+([a-zA-Z0-9])/g, (_, c: string) => c.toUpperCase())
  const head = cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
  const safe = /^[A-Za-z]/.test(head) ? head : `T${head}`
  return safe
}

/** 任意字符串 → kebab-case（用于文件名；保留 CJK 字符） */
export function toKebab(s: string): string {
  return (
    s
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'default'
  )
}

/** OpenAPI method+path → operationId 兜底派生：GET /users/{id} → getUsersById。
 *  直接分词拼驼峰，产物永远合法（历史上经连字符中间态会产生非法函数名）。 */
export function deriveOperationId(method: string, path: string): string {
  const words = path
    .replace(/\{([^}]+)\}/g, ' By $1 ')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
  const camel = words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join('')
  const body = camel.charAt(0).toUpperCase() + camel.slice(1)
  return `${method.toLowerCase()}${body}`
}

/** TS 保留字集合（类型名/属性名需要时加引号） */
const TS_KEYWORDS = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import',
  'in', 'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try',
  'typeof', 'var', 'void', 'while', 'with',
])

export function isTsIdentifier(s: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s) && !TS_KEYWORDS.has(s)
}

/** 生成 fapi 稳定 seed 字符串 */
export function mockSeed(projectId: string, operationId: string, version: number): string {
  return `${projectId}·${operationId}·v${version}`
}

export const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'] as const
