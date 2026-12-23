import { TIP } from './proofSteps.ts'
import { MESSAGE_DIGITS } from './wotsTw.ts'

// Navigation in the equation and in the graph must skip exactly the same
// unavailable cells. The signature is the start for verification and the
// last reachable position for signing.
export function moveChainCell(key: string, cell: {chain:number, position:number},
  rows: readonly {start:number}[], generating: boolean, signing = false) {
  let { chain, position } = cell
  switch (key) {
    case 'ArrowLeft': position--; break
    case 'ArrowRight': position++; break
    case 'ArrowUp': chain = Math.max(0, chain - 1); break
    case 'ArrowDown': chain = Math.min(rows.length - 1, chain + 1); break
    case 'Home': position = 0; break
    case 'End': position = TIP; break
    default: return
  }
  const first = generating ? 0 : rows[chain].start
  const last = signing ? rows[chain].start : TIP
  return {chain, position: Math.max(first, Math.min(last, position))}
}

export function positionAtX(x: number, left: number, tipX: number, first: number) {
  return Math.min(TIP, Math.max(first, Math.round((x-left) * TIP / (tipX-left))))
}

// The matrix and FXMSS tree always meet above the same hash button.
export const tipRail = (width: number) => width - (width < 385 ? 36 : width < 720 ? 44 : 58)

// Both fans share the row coordinates of the matrix. Keep the output rail
// fixed so it continues to meet the FXMSS tree when the input opens.
export function chainColumns(width: number, generating: boolean) {
  const compact = width < 650
  const narrow = width < 385
  const prf = compact ? 33 : 100
  const left = generating
    ? compact ? Math.min(177, width * .34) : Math.min(274, Math.max(252, width * .28))
    : compact ? Math.min(69, Math.max(55, width * .125)) : width < 720 ? 70 : 84
  const numberX = left - (compact ? Math.min(24, Math.max(15, width * .045)) : width < 720 ? 23 : 29)
  const right = generating && compact
    ? Math.max(82, Math.min(124, width * .24))
    : Math.min(242, Math.max(narrow ? 86 : 100, width * .28))
  return { compact, prf, left, numberX, tipX: width - right }
}

// Connect the hash output to the selected FXMSS leaf.
export function joinTips(bus: number, x: number, y: number, bottom: number) {
  const bend = Math.min(Math.abs(x - bus) / 2, 9)
  const dx = Math.sign(x - bus) * bend
  const rail = bottom - 10
  return 'M' + bus + ' ' + bottom + ' V' + (rail + bend) +
    ' Q' + bus + ' ' + rail + ' ' + (bus + dx) + ' ' + rail +
    ' H' + (x - dx) + ' Q' + x + ' ' + rail + ' ' + x + ' ' + (rail - bend) + ' V' + y
}

// Both fans and the matrix keep the same positions while inspecting a hash.
export function chainRows(height: number, count: number) {
  const top = 24
  const gap = count > MESSAGE_DIGITS ? 21 : 0
  const dy = (height - top - 4 - gap) / count
  return {
    dy, center:(height + top - 4) / 2,
    divider:top + MESSAGE_DIGITS * dy + gap / 2,
    y:(i: number) => top + (i + .5) * dy + (i >= MESSAGE_DIGITS ? gap : 0),
  }
}
