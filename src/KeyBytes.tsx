import { DetailName } from './BipNames.tsx'
import { useState } from 'react'
import { BipCode } from './BipCode.tsx'
import { keySteps } from './bipSteps.ts'
import { Icon } from './Icons.tsx'
import { Calculation as Detail } from './Calculation.tsx'
import type { KeyField, KeyLayout, KeyRow, FieldName } from './generationPlan.ts'

export type RootName = 'sl_root' | 'sf_root'
export type Inspection = { row: KeyRow, name?: FieldName }
export const rowNames = { seed:'Demo seed', secret:'Secret key', public:'Public key' }
export const rowSymbols = {seed:'seed',secret:'shrincs_seckey',public:'shrincs_pubkey'}

const intro = {
  seed:'Split one random seed into three equal parts. This lesson uses fixed, public example bytes.',
  secret:'The signer stores the original seed, both roots and the FXMSS settings. The signing counter lives separately.',
  public:'Copy the public seed and both roots from the secret key in this order. Anyone can use these bytes to verify a signature.',
}

export function describeField(field: KeyField) {
  if (field.name==='sl_root') return 'Hash 512 WOTS-TW public keys in pairs over nine levels. Only the top XMSS tree is needed here. FORS and the lower layers come into play during signing.'
  if (field.name==='sf_root') return 'FXMSS hashes eight WOTS+C public keys in pairs. Their addresses depend on the shape and depth you chose.'
  if (field.name==='pk_seed') return 'This seed goes into both trees’ hash functions. A verifier needs the same bytes, so they also go into the public key.'
  return field.text
}

const equations = {
  sk_seed:'sk_seed = seed[0:16]',
  sk_prf:'sk_prf = seed[16:32]',
  pk_seed:'pk_seed = seed[32:48]',
  sl_root:'sl_root = xmss_node(sk_seed, 0, 9, pk_seed, 4, 0)',
  sf_root:'sf_root = fxmss_node(sk_seed, 0, 255, pk_seed, tree_shape, tree_depth)',
  sf_structure:'sf_structure = tree_shape ∥ tree_depth',
}

export function KeyBytes({ layout, initial, close, visit, publicOnly, select }: {
  select?:(item:Inspection)=>void
  publicOnly?:boolean
  layout:KeyLayout, initial:Inspection, close:()=>void, visit:(name:RootName)=>void
}) {
  const [local,show] = useState(initial)
  const item = select ? initial : local
  const row=item.row, name=item.name ?? layout[row].parts[0].name
  const choose=select??show
  const fields = layout[row].parts
  const field = fields.find(f=>f.name===name)!
  const root = name==='sl_root' || name==='sf_root'
  const shape = name==='sf_structure'
  return <Detail title={<DetailName label={rowNames[row]} symbol={rowSymbols[row]} meta={layout[row].bytes+' bytes'}/>} close={close}>
    <div className="kb-detail">
      <p>{publicOnly?'The verifier reads three 16-byte fields. Both roots enter the digest, and the signature must reconstruct the selected root.':intro[row]}</p>
      <div className="kb-lines" role="group" aria-label={rowNames[row]+' fields in byte order'}>
        {fields.map(f=><button key={f.name} aria-pressed={name===f.name} onClick={()=>choose({row,name:f.name})}
          aria-label={f.label+', '+f.name+', bytes '+f.start+' to '+(f.end-1)}>
          <DetailName label={f.label} symbol={f.name}/>
          <small>{f.start}–{f.end-1}</small>
          <code>{f.value.match(/.{1,8}/g)?.join(' ')}</code>
        </button>)}
      </div>
      <div className="kb-field" aria-live="polite" aria-atomic="true">
        <code>{publicOnly?name+' = shrincs_pubkey['+field.start+':'+field.end+']':equations[name]}</code>
        {shape && <div className="kb-structure">
          <span><code>tree_shape</code> {field.value.slice(0,2)} · {field.value[1]==='1'?'Balanced':'Unbalanced'}</span>
          <span><code>tree_depth</code> {field.value.slice(2)} · Depth {parseInt(field.value.slice(2),16)}</span>
        </div>}
        <p>{publicOnly && root?name===initial.name
          ? 'Compare the reconstructed root with these 16 bytes. Every byte must match.'
          : 'Bind this root to the message before hashing. The other signature path checks it directly.'
          : describeField(field)}</p>
        {root && <button className="kb-open" onClick={()=>visit(name)}>
          {publicOnly?name==='sl_root'?'Trace the stateless proof':'Trace the stateful proof':name==='sl_root'?'Open top XMSS tree':'Open FXMSS tree'} <Icon name="right" size={15}/>
        </button>}
      </div>
      {!publicOnly && !shape && <div className="kb-places" role="group" aria-label={'Where '+field.label.toLowerCase()+' appears'}>
        {(['seed','secret','public'] as const).map(r=>{
          const item = layout[r].parts.find(f=>f.name===field.name)
          return item && <button key={r} aria-pressed={row===r} onClick={()=>choose({row:r,name})}>
            <DetailName label={rowNames[r]} symbol={rowSymbols[r]}/><code>{item.start}–{item.end-1}</code>
          </button>
        })}
      </div>}
      <div className="kb-note">
        <span>Byte positions start at 0.</span>
        <BipCode steps={keySteps(row,name,publicOnly)}/>
      </div>
    </div>
  </Detail>
}
