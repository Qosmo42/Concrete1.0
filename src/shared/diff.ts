export type DiffLineType = 'unchanged' | 'removed' | 'added';

export interface DiffLine {
  type: DiffLineType;
  oldLineNumber: number | null;
  newLineNumber: number | null;
  content: string;
}

/**
 * Computes a clean, deterministic line-by-line LCS diff between original and corrected code.
 */
export function computeLineDiff(originalCode: string, correctedCode: string): DiffLine[] {
  const oldLines = originalCode.replace(/\r\n/g, '\n').split('\n');
  const newLines = correctedCode.replace(/\r\n/g, '\n').split('\n');

  const m = oldLines.length;
  const n = newLines.length;

  // Guard against huge inputs in LCS matrix
  if (m * n > 250000) {
    const fallback: DiffLine[] = [];
    oldLines.forEach((line, idx) => {
      fallback.push({
        type: 'removed',
        oldLineNumber: idx + 1,
        newLineNumber: null,
        content: line,
      });
    });
    newLines.forEach((line, idx) => {
      fallback.push({
        type: 'added',
        oldLineNumber: null,
        newLineNumber: idx + 1,
        content: line,
      });
    });
    return fallback;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;

  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      result.push({
        type: 'unchanged',
        oldLineNumber: i + 1,
        newLineNumber: j + 1,
        content: oldLines[i],
      });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({
        type: 'removed',
        oldLineNumber: i + 1,
        newLineNumber: null,
        content: oldLines[i],
      });
      i++;
    } else {
      result.push({
        type: 'added',
        oldLineNumber: null,
        newLineNumber: j + 1,
        content: newLines[j],
      });
      j++;
    }
  }

  while (i < m) {
    result.push({
      type: 'removed',
      oldLineNumber: i + 1,
      newLineNumber: null,
      content: oldLines[i],
    });
    i++;
  }

  while (j < n) {
    result.push({
      type: 'added',
      oldLineNumber: null,
      newLineNumber: j + 1,
      content: newLines[j],
    });
    j++;
  }

  return result;
}

export function summarizeDiff(lines: DiffLine[]): {
  added: number;
  removed: number;
  unchanged: number;
} {
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (const line of lines) {
    if (line.type === 'added') added++;
    else if (line.type === 'removed') removed++;
    else unchanged++;
  }
  return { added, removed, unchanged };
}
