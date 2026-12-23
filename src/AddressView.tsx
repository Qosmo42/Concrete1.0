import { useCalculationChoice } from './Calculation.tsx'
import { useCodeInput } from './CodeScope.tsx'
import { useId, useMemo } from 'react'
import { addressSegments, hex } from './wots.ts'
import './addressView.css'

const payloads = {
  WotsTwPrf: 'A WOTS-TW start needs the key and chain numbers. The last four bytes stay zero.',
  WotsTwHash: 'The last 12 bytes identify the WOTS-TW key, chain and input position, four bytes each.',
  WotsTwPk: 'All 35 tips belong to one WOTS-TW key. Only its number is needed after the type byte.',
  XmssTree: 'Four zeros replace the key number. Height and index locate the parent inside this XMSS tree.',
  ForsPrf: 'A secret needs a key number and a forest-wide index. The middle four bytes stay zero.',
  ForsTree: 'F and H share this type. Height 0 means a leaf, and higher nodes combine two children.',
  ForsRoots: 'All ten roots use one address. The key number identifies the WOTS-TW key that signs their hash.',
  WotsCPrf: 'Shape and depth distinguish trees that could otherwise give a chain start the same address.',
  WotsCHash: 'After the type come four zero bytes, the chain number and the input position.',
  WotsCPk: 'The height and index already identify the WOTS+C key. The last 12 bytes stay zero.',
  FxmssTree: 'Height and index locate this FXMSS parent. The last 12 bytes stay zero.',
  WotsCGrind: 'The counter follows the digest in the hash input. It has no field in the address.',
}
export type AddressKind = keyof typeof payloads
type Segment = ReturnType<typeof addressSegments>[number]
type Field = Segment['field']

// The same address prefix identifies an FXMSS node or a hypertree layer
// and tree. The optional node coordinates in the payload are separate.
export function fieldName(field:Field, kind:AddressKind) {
  const treeNode=kind==='XmssTree' || kind==='ForsTree' || kind==='ForsPrf'
  return {
    Layer:'height', Tree:'index', Type:'address_type', Key:'keypair_index',
    Height:treeNode?'tree_height':'height', Index:treeNode?'tree_index':'index',
    Chain:'chain_index', Step:'hash_index', Shape:'tree_shape', Depth:'tree_depth',
    Padding:undefined,
  }[field]
}

export function explain(field: Field, kind: AddressKind, value: string, height:number) {
  const fors = kind.startsWith('Fors')
  switch (field) {
    case 'Layer':
      if (fors) return 'FORS feeds the bottom layer of the hypertree. Its layer byte is always 0.'
      return 'The five layers count from 0 at the bottom to 4 at the top. Only layer 4 is needed to generate the public root.'
    case 'Tree':
      if (kind === 'ForsRoots') return 'This identifies the bottom XMSS tree. The ten FORS roots enter the hash in order.'
      if (fors) return 'This identifies the bottom XMSS tree. The FORS tree number is encoded in the forest-wide node index.'
      return 'This eight-byte number selects an XMSS tree within the current layer. Only the top layer has a single tree.'
    case 'Key':
      if (fors) return `This FORS public key is signed by WOTS-TW key ${value} in the bottom XMSS tree.`
      return `This selects WOTS-TW key ${value} of the 512 keys numbered 0 to 511. Its public key is the leaf at this index.`
    case 'Height': {
      if (kind === 'ForsTree') return Number(value) === 0 ? 'A leaf has height 0. Hash one secret value with F to get this leaf.'
        : `This node covers ${2 ** Number(value)} leaves. Each FORS root has height 13.`
      if (kind === 'XmssTree') return `Count up from the leaves at height 0. This node combines ${2 ** Number(value)} leaves. Height 9 is the root.`
      const levels = 255 - Number(value)
      return levels === 0 ? 'This is the root. FXMSS assigns it height 255 and subtracts one for each level down.'
        : `The root is at height 255. This ${kind === 'FxmssTree' ? 'node' : 'leaf'} is ${levels} ${levels === 1 ? 'level' : 'levels'} below it, so its height is 255 − ${levels} = ${value}.`
    }
    case 'Index':
      if (kind === 'ForsTree' || kind === 'ForsPrf') {
        const count = 8192 >> height
        return `At height ${height}, each tree has ${count} ${count===1 ? 'node' : 'nodes'}. Count across the whole forest. Tree ${Math.floor(Number(value)/count)} starts at ${Math.floor(Number(value)/count)*count}, and this node is at offset ${Number(value)%count}.`
      }
      if (kind === 'XmssTree') return 'Number the nodes from left to right at this height, starting at 0. The root has index 0.'
      return 'Count nodes from the left at this height, starting at 0. Write the index in eight bytes, most significant byte first.'
    case 'Type':
      return payloads[kind]
    case 'Shape':
      return value === '1'
        ? '1 means balanced. Every leaf sits the same number of steps below the root.'
        : '0 means unbalanced. Leaves can sit at different depths in the same tree.'
    case 'Depth':
      return `The longest path from the root to a leaf has ${value} edges. Every leaf in this tree uses that same depth in the PRF.`
    case 'Chain':
      if (kind === 'WotsTwPrf' || kind === 'WotsTwHash') return 'This selects one of the 35 chains. Signing uses chains 0–31 for the message and 32–34 for its checksum.'
      return kind === 'WotsCPrf'
        ? 'This selects one of 32 chains. Switch chains above to see the PRF produce a new start while both seeds stay fixed.'
        : 'This selects a chain from 0 to 31. Its number stays fixed as you advance through the steps in this row.'
    case 'Step':
      return `The address records the input position. Step ${value} takes the chain from ${value} to ${Number(value) + 1}.`
    case 'Padding':
      if (kind === 'WotsCGrind') return 'These twelve zeros complete the address. H_grind stops at byte 9, so they stay out of the hash.'
      return kind === 'WotsCPrf'
        ? 'Two zero bytes follow the depth and four follow the chain number. All six go into the hash.'
        : 'Zeros fill the unused bytes so the hash always receives a 22-byte address for this operation.'
  }
}

function range({start, end}: Segment) {
  return end === start + 1 ? String(start) : start + '–' + (end - 1)
}

export function AddressView({ bytes, kind }: { bytes: Uint8Array, kind: AddressKind }) {
  const detailId = useId()
  const [choice, choose] = useCalculationChoice<Field | null>('field/'+kind,null)
  const segments = useMemo(() => addressSegments(bytes), [bytes])
  const fields = segments.filter(part => part.field !== 'Padding')
  const padding = segments.filter(part => part.field === 'Padding')
  const defaultField = fields.at(-1)!.field
  const active = choice && segments.some(s => s.field === choice) ? choice : defaultField
  const selected = segments.filter(s => s.field === active)
  useCodeInput(kind, selected.length === 1 ? selected[0] : undefined)
  const length = padding.reduce((sum, part) => sum + part.end - part.start, 0)
  const value = selected[0].value
  const single = selected.length === 1 && selected[0].end === selected[0].start + 1
  // The padding button selects both zero runs without moving either one
  // in the encoded string. Every other field has one contiguous range.
  if (padding.length) fields.push(padding[0])
  return <div className="address-view">
    <div className="address-fields" role="group" aria-label="Address fields">
      {fields.map(part => <button type="button" key={part.field}
        aria-label={[part.field,fieldName(part.field,kind),part.field==='Padding'?length+' B':part.value].filter(Boolean).join(', ')}
        aria-pressed={active === part.field} aria-controls={detailId} onClick={() => choose(part.field)}>
        <span>{part.field}</span>
        <b>{part.field === 'Padding' ? length + ' B' : part.value}</b>
      </button>)}
    </div>
    <div className="address-join">↓ {padding.length ? 'Fill unused bytes with 00' : 'Join the fields in order'} · hex</div>
    <code className="address-hex">{segments.map(part => part.field === active
      ? <mark key={part.start}>{part.hex}</mark>
      : <span key={part.start} className={part.field === 'Padding' ? 'zeros' : undefined}>{part.hex}</span>)}</code>
    <div className="field-explanation" id={detailId}>
      <div className="field-conversion">
        <strong>{active === 'Padding' ? length + ' zero bytes' :
          <><code>{fieldName(active,kind)}</code> = {value} → <code>0x{selected[0].hex}</code></>}</strong>
        <span>{single ? 'Byte' : 'Bytes'} {selected.map(range).join(' and ')}</span>
      </div>
      <p>{explain(active, kind, value, Number(segments.find(s=>s.field==='Height')?.value ?? 0))}</p>
      <a className="address-compare" href={'#adrs/'+hex(bytes)}>Compare addresses in the signing example →</a>
    </div>
  </div>
}
