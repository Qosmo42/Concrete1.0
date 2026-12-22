/**
 * Pure text utilities for the demo: chunking, FTS query construction and RRF.
 * Kept free of I/O so they can be unit tested without loading the embedding model.
 */

/** Split text into overlapping chunks, preferring paragraph/sentence boundaries. */
export function chunkText(text, { size = 420, overlap = 80 } = {}) {
  if (!(size > overlap && overlap >= 0)) throw new Error('size must be greater than overlap')
  const clean = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (!clean) return []

  const chunks = []
  let start = 0
  while (start < clean.length) {
    let end = Math.min(clean.length, start + size)
    if (end < clean.length) {
      // Don't cut in the middle of a paragraph if a boundary is close to the end.
      const boundary = clean.slice(Math.max(start + Math.floor(size * 0.55), start + 1), end)
      const candidates = ['\n\n', '\n#', '\n', '。', '！', '？', '；', '. ']
      let best = -1
      for (const sep of candidates) {
        const at = boundary.lastIndexOf(sep)
        if (at >= 0) best = Math.max(best, at + sep.length)
      }
      if (best > 0) end = Math.max(start + Math.floor(size * 0.55), start + best)
    }
    const piece = clean.slice(start, end).trim()
    if (piece) chunks.push(piece)
    if (end >= clean.length) break
    start = Math.max(start + 1, end - overlap)
  }
  return chunks
}

/**
 * FTS5 query over a trigram index. Chinese runs without spaces are turned into
 * overlapping three-character windows, then OR-ed together.
 */
export function ftsQuery(query) {
  const grams = new Set()
  for (const term of String(query ?? '').split(/[\s,，。；;、？?！!：:（）()"'“”‘’]+/).filter(Boolean)) {
    const chars = [...term]
    if (/[\u3400-\u9fff]/.test(term) && chars.length > 3) {
      for (let i = 0; i + 3 <= chars.length; i++) grams.add(chars.slice(i, i + 3).join(''))
    } else if (chars.length >= 3) {
      grams.add(term)
    }
  }
  const list = [...grams].slice(0, 32)
  return list.length ? list.map((t) => `"${t.replace(/"/g, '""')}"`).join(' OR ') : null
}

/** Reciprocal rank fusion. `lists` is an array of arrays of ids/keys, best first. */
export function rrf(lists, { k = 60 } = {}) {
  const scores = new Map()
  for (const list of lists) {
    list.forEach((id, rank) => {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + rank + 1))
    })
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1])
}

/**
 * Split a multi-part question ("企业版多少钱？支持私有化部署吗？") into sub-questions.
 * Each part is retrieved separately and the rankings are fused, so one clause about
 * deployment cannot drown out a clause about pricing.
 */
export function splitSubqueries(question) {
  const original = String(question ?? '').trim()
  const parts = original
    .split(/[？?；;]/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2)
  return parts.length > 1 ? parts.slice(0, 4) : [original]
}
