import { signingSecret, statelessRoot } from './demoMessage.ts'
import type { FxNode, FxTree } from './fxmss.ts'
import { TIP, type Timeline } from './proofSteps.ts'
import { hashInput, hex } from './wots.ts'

// A tree opened from the key pair starts at the same operation. The
// builders have different final frames because their depths differ.
export type BuildStage = 'seeds' | 'leaves' | 'root'
export function buildFrame(steps:Timeline, at:BuildStage = 'seeds') {
  return at==='root' ? steps.end : at==='leaves' ? steps.leaf : 0
}

// Leaf generation is independent across keys. An internal node can be
// computed as soon as both children exist, starting at the deepest pair.
export function generationPlan(tree: FxTree) {
  const first = 1
  const tips = first + TIP
  const leaf = tips + 1
  const end = leaf + tree.rows.length - 1
  const steps: Timeline = { mode:'tree', first, maxRounds: TIP, tips, leaf, end }
  const readyAt = (node: FxNode) => node.slot !== undefined ? leaf : end - node.depth
  const parents = tree.rows.flat().filter(node => node.slot === undefined).map(node => {
    const children = tree.rows[node.depth + 1]
    return { node, left: children[2 * node.index], right: children[2 * node.index + 1], frame: readyAt(node) }
  })
  return { steps, readyAt, parents }
}

export function publicKeyFields(tree: FxTree) {
  const [seed] = hashInput.prf(tree.proofs[0].chains, 0)
  return [
    { label:'Public seed', name:'pk_seed', value:hex(seed.subarray(0, 16)),
      text:'The signer and verifier both use these bytes in the hash functions. Changing the FXMSS shape leaves them unchanged.' },
    { label:'Stateless root', name:'sl_root', value:statelessRoot,
      text:'The top XMSS tree has 512 WOTS-TW leaves. Nine rounds of hashing pairs produce this root. It stays the same for both FXMSS shapes.' },
    { label:'Stateful root', name:'sf_root', value:tree.root.digest,
      text:'This final hash commits to all eight WOTS+C public keys. Switching tree shape changes this field. Spending keys leaves it unchanged.' },
  ] as const
}

// These are public teaching values, shared with the signing examples.
// Keep the two bytes of tree configuration separate from the 48-byte seed.
export function keyLayout(tree: FxTree) {
  const [pk,sl,sf] = publicKeyFields(tree)
  const [,,seed] = hashInput.prf(tree.proofs[0].chains,0)
  const depth = tree.rows.length-1
  const structure = Uint8Array.of(tree.shape === 'balanced' ? 1 : 0,depth)
  const sk = { name:'sk_seed', label:'Secret seed', value:hex(seed),
    text:'Both trees use this seed to derive private chain starts. Each chain has a different address.' } as const
  const prf = { name:'sk_prf', label:'Signing secret', value:signingSecret,
    text:'The signer saves this part to randomize signatures later. Both trees can be built without it.' } as const
  const shape = { name:'sf_structure', label:'Tree shape', value:hex(structure),
    text:tree.shape==='balanced'
      ? 'Each level doubles the number of leaves. At depth 3 there are 2³ = 8 one-time keys.'
      : 'Each level adds one leaf beside the longer branch. The final pair brings the total to 7 + 1 = 8 keys.' } as const
  const input = [sk,prf,pk] as const
  const secret = [...input,sl,shape,sf] as const
  const shared = [pk,sl,sf] as const
  function pack(fields: readonly (typeof secret[number])[]) {
    let offset = 0
    const parts = fields.map(field => {
      const start = offset
      offset += field.value.length/2
      return { ...field, start, end:offset }
    })
    return { parts, bytes:offset, hex:parts.map(p=>p.value).join('') }
  }
  return { seed:pack(input), secret:pack(secret), public:pack(shared) }
}

export type KeyLayout = ReturnType<typeof keyLayout>
export type KeyRow = keyof KeyLayout
export type KeyField = KeyLayout[KeyRow]['parts'][number]
export type FieldName = KeyField['name']

// The five walkthrough stops share the selection used by the diagram.
// A field has a single identity even when its byte offset differs across keys.
export const keyStages = ['seed','sl_root','sf_root','secret','public'] as const
export type KeyFocus = KeyRow | FieldName

export function keyStep(focus:KeyFocus) {
  switch (focus) {
    case 'sl_root': return 1
    case 'sf_root': return 2
    case 'secret': return 3
    case 'public': return 4
    default: return 0
  }
}

export function keyTrace(layout:KeyLayout, focus:KeyFocus) {
  const whole = focus==='seed' || focus==='secret' || focus==='public'
  const fields = whole ? layout[focus].parts.map(p=>p.name) : [focus]
  const fromSeed = focus==='sk_seed' || focus==='pk_seed'
  const root = focus==='sl_root' || focus==='sf_root'
  return {
    top:fromSeed || focus==='sl_root',
    fx:fromSeed || focus==='sf_root' || focus==='sf_structure',
    // In a root trace, follow both seed inputs. When changing shape,
    // emphasize only the settings and the root that actually change.
    input:(name:FieldName)=>fields.includes(name) ||
      root && (name==='sk_seed'||name==='pk_seed') || focus==='sf_root' && name==='sf_structure',
    copy:(name:FieldName)=>fields.includes(name) || focus==='sf_structure' && name==='sf_root',
  }
}
