export interface MarkArt {
  viewBox: string
  path: string
}
export const MARK_BEND: Record<string, { label: string; kind: 'up' | 'down' | 'vert' }> = Object.fromEntries(
  (['up', 'vert', 'down'] as const).flatMap((kind, i) =>
    ['full', '1/2'].map((label, j) => ['gt' + (11 + i * 2 + j), { kind, label }]),
  ),
)
