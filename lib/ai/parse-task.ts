import { taskOutputSchema } from '@/lib/schemas/task'
import { AiError } from '@/lib/ai/errors'

/** Returns every top-level `{...}` block, ignoring braces inside JSON strings. */
function findObjects(text: string) {
  const objects: string[] = []
  let start = -1
  let depth = 0
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (inString) {
      if (char === '\\') i++
      else if (char === '"') inString = false
    } else if (char === '"' && depth > 0) inString = true
    else if (char === '{') {
      if (depth === 0) start = i
      depth++
    } else if (char === '}' && depth > 0) {
      depth--
      if (depth === 0) objects.push(text.slice(start, i + 1))
    }
  }
  return objects
}

/** JSON candidates in order of preference: the whole text, fenced blocks, then loose objects. */
function jsonCandidates(text: string) {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  const fenced = [...clean.matchAll(/```[a-z]*\s*([\s\S]*?)```/gi)].map((match) => match[1].trim())
  return [...new Set([clean, ...fenced, ...findObjects(clean)])].filter(Boolean)
}

/** Extracts and validates the task. Content that fails the Zod schema is never accepted. */
export function parseTaskResponse(text: string) {
  let issues: string[] | undefined
  for (const candidate of jsonCandidates(text)) {
    let value: unknown
    try { value = JSON.parse(candidate) } catch { continue }
    const result = taskOutputSchema.safeParse(value)
    if (result.success) return result.data
    issues ??= result.error.issues.map((issue) => `${issue.path.join('.') || '(raiz)'}: ${issue.message}`)
  }
  if (issues) throw new AiError('INVALID_RESPONSE', 'A resposta não corresponde ao schema.', { issues })
  throw new AiError('INVALID_RESPONSE', 'A resposta não contém JSON válido.', {
    issues: [text.trim() ? 'A resposta não contém um objeto JSON completo e válido.' : 'A resposta veio vazia.'],
  })
}
