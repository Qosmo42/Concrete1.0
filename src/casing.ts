// Unicode 16.0 case mapping, as ECMA-427 5.5 requires, independent of the JavaScript engine.
import { CASE_IGNORABLE, CASED, LOWER, UNICODE_VERSION, UPPER } from './casing-data.js'

export { UNICODE_VERSION }

const lowerMap = new Map(LOWER)
const upperMap = new Map(UPPER)
const CAPITAL_SIGMA = 0x03a3

function inRanges (ranges: ReadonlyArray<readonly [number, number]>, cp: number): boolean {
  let low = 0
  let high = ranges.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const [first, last] = ranges[mid] as readonly [number, number]
    if (cp < first) high = mid - 1
    else if (cp > last) low = mid + 1
    else return true
  }
  return false
}

const isCased = (cp: number): boolean => inRanges(CASED, cp)
const isCaseIgnorable = (cp: number): boolean => inRanges(CASE_IGNORABLE, cp)

/** The Final_Sigma condition of Unicode 3.13 (Table 3-17), as CPython implements it. */
function finalSigma (cps: number[], index: number): boolean {
  let j = index - 1
  while (j >= 0 && isCaseIgnorable(cps[j] as number)) j--
  if (j < 0 || !isCased(cps[j] as number)) return false
  j = index + 1
  while (j < cps.length && isCaseIgnorable(cps[j] as number)) j++
  return j === cps.length || !isCased(cps[j] as number)
}

/** Full default lowercase mapping of Unicode 16.0 (culture-invariant), with Final_Sigma. */
export function lower (text: string): string {
  const cps = Array.from(text, (c) => c.codePointAt(0) as number)
  let out = ''
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i] as number
    if (cp === CAPITAL_SIGMA) out += finalSigma(cps, i) ? 'ς' : 'σ'
    else out += lowerMap.get(cp) ?? String.fromCodePoint(cp)
  }
  return out
}

/** Full default uppercase mapping of Unicode 16.0 (culture-invariant). */
export function upper (text: string): string {
  let out = ''
  for (const char of text) out += upperMap.get(char.codePointAt(0) as number) ?? char
  return out
}
