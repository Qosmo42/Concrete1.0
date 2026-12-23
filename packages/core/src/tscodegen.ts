import type { TypeIR } from '@fapi/shared'

/** TypeIR → TS 类型文本（缩进感知的漂亮输出） */

function lit(v: string | number): string {
  return typeof v === 'string' ? `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` : String(v)
}

/** 联合/交叉作为数组元素时需要括号 */
function parenthesizeForArray(text: string): string {
  return /[|&]/.test(text) ? `(${text})` : text
}

export function typeIRToTS(t: TypeIR, indent = 0): string {
  switch (t.kind) {
    case 'primitive': {
      if (t.enum && t.enum.length) return t.enum.map(lit).join(' | ')
      return t.name
    }
    case 'ref':
      return t.name
    case 'unknown':
      return 'unknown'
    case 'union':
      return t.options.map((o) => typeIRToTS(o, indent)).join(' | ')
    case 'intersection':
      return t.parts.map((o) => typeIRToTS(o, indent)).join(' & ')
    case 'array':
      return `${parenthesizeForArray(typeIRToTS(t.item, indent))}[]`
    case 'record':
      return `Record<string, ${typeIRToTS(t.value, indent)}>`
    case 'object': {
      const pad = '  '.repeat(indent + 1)
      const closePad = '  '.repeat(indent)
      const entries = Object.entries(t.properties).map(([k, v]) => {
        const req = t.required.includes(k) ? '' : '?'
        const key = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k)
        return `${pad}${key}${req}: ${typeIRToTS(v, indent + 1)}`
      })
      if (!entries.length) return 'Record<string, unknown>'
      return `{\n${entries.join('\n')}\n${closePad}}`
    }
  }
}

/** 供请求体使用：具名引用 + readOnly 剔除 → Omit<T, 'a' | 'b'> */
export function typeIRToTSWithReadonlyOmit(
  t: TypeIR,
  readonlyProps: string[] | undefined,
  indent = 0,
): string {
  const base = typeIRToTS(t, indent)
  if (t.kind === 'ref' && readonlyProps && readonlyProps.length) {
    return `Omit<${t.name}, ${readonlyProps.map((p) => `'${p}'`).join(' | ')}>`
  }
  return base
}
