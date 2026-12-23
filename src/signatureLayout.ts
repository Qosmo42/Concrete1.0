import { MESSAGE_DIGITS, type ChainSet } from './wotsTw.ts'

type Part = 'counter' | 'message' | 'checksum' | 'sibling'
type Field = { part:Part, label:string, value:string, start:number, end:number }
type Group = { part:Part, label:string, first:number, bytes:number }

// Byte offsets are local to the chosen building block. The counter has
// two bytes. The other fields each have 16. End offsets are exclusive.
export function signatureLayout(chains: ChainSet, siblings: string[] = []) {
  const tw = chains.scheme === 'WOTS-TW'
  if (tw && siblings.length) throw new Error('FXMSS uses WOTS+C')
  const fields: Field[] = []
  const groups: Group[] = []
  let total = 0
  function append(part: Part, label: string, values: {label:string, value:string}[]) {
    const first = fields.length
    const start = total
    for (const item of values) {
      const end = total + item.value.length / 2
      fields.push({ ...item, part, start:total, end })
      total = end
    }
    groups.push({ part, label, first, bytes:total-start })
  }
  if (chains.scheme === 'WOTS+C') append('counter','Counter',[
    {label:'Counter ' + chains.counter, value:chains.counter.toString(16).padStart(4,'0')},
  ])
  const rows = chains.rows.map(row => ({
    label:`Chain ${row.index} · position ${row.start}`, value:row.values[0],
  }))
  append('message',tw ? '32 message values' : '32 chain values',rows.slice(0,MESSAGE_DIGITS))
  if (tw) append('checksum','3 checksum values',rows.slice(MESSAGE_DIGITS))
  if (siblings.length) {
    const count = siblings.length
    append('sibling', count + (count === 1 ? ' sibling hash' : ' sibling hashes'),
      siblings.map((value,i) => ({label:'Sibling ' + (i+1),value})))
  }
  return { groups, fields, total }
}
