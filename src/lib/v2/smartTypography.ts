export const SCENE_DIVIDERS = [
  { id: 'stars', label: 'Classic', symbol: '* * *' },
  { id: 'fleuron', label: 'Ornamental', symbol: '❖' },
  { id: 'seal', label: 'Cinnabar Seal', symbol: '— ◈ —' },
  { id: 'ink', label: 'Ink Brush', symbol: '— ✦ —' },
]

export function applySmartTypography(input: string): string {
  return input
    .replace(/--/g, '—')
    .replace(/\.\.\./g, '…')
    .replace(/(^|[\s(\[{—])"/g, '$1“')
    .replace(/"/g, '”')
    .replace(/(^|[\s(\[{—])'/g, '$1‘')
    .replace(/'/g, '’')
}
