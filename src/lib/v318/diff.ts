export interface DiffLine {
  kind: 'same' | 'add' | 'del'
  text: string
  oldLine?: number
  newLine?: number
}

/**
 * Pure TypeScript LCS line diff helper for external-edit conflict resolution
 * and visual Git commit diffs. Zero external dependencies.
 */
export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText.split(/\r?\n/)
  const b = newText.split(/\r?\n/)
  const m = a.length
  const n = b.length

  // Guard huge files with simple positional diff to prevent O(n^2) memory spikes
  if (m * n > 250000) {
    const out: DiffLine[] = []
    const max = Math.max(m, n)
    for (let i = 0; i < max; i++) {
      if (i < m && i < n && a[i] === b[i]) {
        out.push({ kind: 'same', text: a[i], oldLine: i + 1, newLine: i + 1 })
      } else {
        if (i < m) out.push({ kind: 'del', text: a[i], oldLine: i + 1 })
        if (i < n) out.push({ kind: 'add', text: b[i], newLine: i + 1 })
      }
    }
    return out
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i], oldLine: i + 1, newLine: j + 1 })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: 'del', text: a[i], oldLine: i + 1 })
      i++
    } else {
      out.push({ kind: 'add', text: b[j], newLine: j + 1 })
      j++
    }
  }
  while (i < m) {
    out.push({ kind: 'del', text: a[i], oldLine: i + 1 })
    i++
  }
  while (j < n) {
    out.push({ kind: 'add', text: b[j], newLine: j + 1 })
    j++
  }
  return out
}
