import { HEIGHT, LEAVES, type Position } from './merkle.ts'

export const prefix = (digest: string) => digest.slice(0, 4)

export function spanOf({ level, index }: Position) {
  const size = 2 ** level
  return level === 0 ? String(index) : `${index * size}–${(index + 1) * size - 1}`
}

export function describe(node: Position) {
  if (node.level === HEIGHT) return 'Merkle root'
  return node.level === 0 ? `Leaf ${node.index}` : `Leaves ${spanOf(node)}`
}

export function neighbor({ level, index }: Position, key: string): Position | undefined {
  const last = (LEAVES >> level) - 1
  switch (key) {
    case 'ArrowLeft': return { level, index: Math.max(0, index - 1) }
    case 'ArrowRight': return { level, index: Math.min(last, index + 1) }
    case 'Home': return { level, index: 0 }
    case 'End': return { level, index: last }
    case 'ArrowUp': return level < HEIGHT ? { level: level + 1, index: index >> 1 } : { level, index }
    case 'ArrowDown': return level > 0 ? { level: level - 1, index: index * 2 } : { level, index }
  }
}
