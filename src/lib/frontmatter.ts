const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/

function parseScalar(raw: string): unknown {
  const s = raw.trim()
  if (s === '' || s === 'null' || s === '~') return ''
  if (s === 'true') return true
  if (s === 'false') return false
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    try {
      return s.startsWith('"') ? JSON.parse(s) : s.slice(1, -1)
    } catch {
      return s.slice(1, -1)
    }
  }
  if ((s.startsWith('[') && s.endsWith(']')) || (s.startsWith('{') && s.endsWith('}'))) {
    try {
      return JSON.parse(s)
    } catch {
      if (s.startsWith('[') && s.endsWith(']')) {
        return s
          .slice(1, -1)
          .split(',')
          .map((v) => v.trim().replace(/^['"]|['"]$/g, ''))
          .filter(Boolean)
      }
      return s
    }
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s)
  return s
}

/**
 * Parse YAML frontmatter cleanly with support for scalars, arrays, nested objects,
 * and JSON-encoded complex values (such as Campfire modular `panels`).
 */
export function parseFrontmatter(raw: string): {
  frontmatter: Record<string, unknown>
  body: string
} {
  const normalized = raw.replace(/^\uFEFF/, '')
  const match = normalized.match(FRONTMATTER_RE)
  if (!match) return { frontmatter: {}, body: normalized }

  const lines = match[1].split(/\r?\n/)
  const result: Record<string, unknown> = {}
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      i++
      continue
    }
    const colonIdx = line.indexOf(':')
    if (colonIdx === -1) {
      i++
      continue
    }
    const key = line.slice(0, colonIdx).trim()
    const rest = line.slice(colonIdx + 1).trim()

    if (rest !== '') {
      result[key] = parseScalar(rest)
      i++
      continue
    }

    // Collect indented child lines (list or key-value map)
    const childLines: string[] = []
    i++
    while (i < lines.length && (lines[i].startsWith('  ') || lines[i].startsWith('\t') || lines[i].trim() === '')) {
      if (lines[i].trim() !== '') childLines.push(lines[i].trim())
      i++
    }

    if (childLines.length === 0) {
      result[key] = ''
    } else if (childLines.every((l) => l.startsWith('- '))) {
      result[key] = childLines.map((l) => parseScalar(l.slice(2)))
    } else {
      const obj: Record<string, unknown> = {}
      for (const cl of childLines) {
        const ci = cl.indexOf(':')
        if (ci !== -1) {
          const ck = cl.slice(0, ci).trim()
          const cv = cl.slice(ci + 1).trim()
          obj[ck] = parseScalar(cv)
        }
      }
      result[key] = obj
    }
  }

  return { frontmatter: result, body: match[2] }
}

function serializeValue(key: string, value: unknown): string {
  if (value === undefined || value === null) return `${key}: ""`
  if (typeof value === 'boolean' || typeof value === 'number') return `${key}: ${value}`
  if (typeof value === 'string') {
    if (value === '' || /[:#\[\]{},\n"']|^\s|\s$/.test(value)) {
      return `${key}: ${JSON.stringify(value)}`
    }
    return `${key}: ${value}`
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return `${key}: []`
    // Complex objects in array -> JSON single line for lossless round-trip
    if (value.some((v) => typeof v === 'object' && v !== null)) {
      return `${key}: ${JSON.stringify(value)}`
    }
    return `${key}: ${JSON.stringify(value)}`
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    if (entries.length === 0) return `${key}: {}`
    const lines = entries.map(([k, v]) => `  ${k}: ${typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v)}`)
    return `${key}:\n${lines.join('\n')}`
  }
  return `${key}: ${JSON.stringify(String(value))}`
}

export function stringifyFrontmatter(
  frontmatter: Record<string, unknown>,
  body: string,
): string {
  const fmLines = Object.entries(frontmatter)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => serializeValue(k, v))
  const cleanBody = body.replace(/^\r?\n/, '')
  return `---\n${fmLines.join('\n')}\n---\n${cleanBody}`
}
