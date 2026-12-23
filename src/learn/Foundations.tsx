import { amountIndex, editedMessage, sampleMessage } from '../demoSignatures.ts'
import { useDemo } from './useDemo.ts'
import { Arrow, Check, KeyIcon, Person, Print, SignaturePrint } from './Illustrations.tsx'
import { difference, type ExampleProps } from './course.ts'

const explanations={
  secret:'Alice keeps this key private. Anyone who gets it could sign as Alice.',
  public:'Alice can share this key. Bob uses it to check her signatures, while only Alice has the secret key needed to sign.',
  signature:'The pattern is Alice’s signature for “'+sampleMessage+'”. Change the amount and the pattern stays the same.'
}
type Detail=keyof typeof explanations
function Participant({bob=false,selected,onClick}:{bob?:boolean,selected:boolean,onClick:()=>void}){
  const label=<><KeyIcon publicKey={bob}/><span>{bob?'Alice’s public key':'Secret key'}</span></>
  return <div className="lr-participant">
    <Person bob={bob}/>
    <strong>{bob?'Bob':'Alice'}</strong>
    <button className="lr-term" aria-pressed={selected} aria-controls="lr-meaning" onClick={onClick}>{label}</button>
  </div>
}

function Wire({checking=false}:{checking?:boolean}){
  return <div className="lr-wire" aria-hidden="true">
    <span>{checking?'Checks':'Signs'}</span>
    <svg viewBox="0 0 100 14" preserveAspectRatio="none">
      <path d="M0 7H98" pathLength={1}/>
    </svg>
    <Arrow/>
  </div>
}

function AmountMessage({message}:{message:string}){
  return <strong>{message.slice(0,amountIndex)}<em key={message}>{message[amountIndex]}</em>{message.slice(amountIndex+1)}</strong>
}

export function Signatures({data,changed,change}:ExampleProps&{changed:boolean,change:(on:boolean)=>void}){
  const [detail,select]=useDemo<Detail|null>('detail',null)
  const inspect=(key:Detail)=>()=>select(detail===key?null:key)
  const trace=(changed?data.edited:data.original).stateful
  return <div className="lr-first" data-edited={changed}>
    <div className="lr-delivery">
      <Participant selected={detail==='secret'} onClick={inspect('secret')}/>
      <Wire/>
      <div className="lr-letter">
        <span>Message Bob receives</span>
        <button className="lr-change" onClick={()=>{select(null);change(!changed)}}
          aria-label={changed?'Restore the signed message, '+sampleMessage:'Change the received message to '+editedMessage}>
          <AmountMessage message={trace.message}/>
          <span>
            <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 17l1-5L14 2l4 4L8 16zM12 4l4 4"/>
            </svg>
            {changed?'Restore original':'Change the amount'}
          </span>
        </button>
        <button className="lr-term" aria-pressed={detail==='signature'} aria-controls="lr-meaning" onClick={inspect('signature')}>
          <SignaturePrint signature={trace.sig}/>
        </button>
      </div>
      <Wire checking/>
      <Participant bob selected={detail==='public'} onClick={inspect('public')}/>
    </div>
    <div className="lr-response" role="status" aria-atomic="true">
      <strong className="lr-verdict" key={trace.message} data-ok={trace.valid}><Check ok={trace.valid}/>{trace.valid?'Signature matches':'Signature rejected'}</strong>
      <p id="lr-meaning">{detail?explanations[detail]:trace.valid?'A sat is a unit of bitcoin. Try changing the amount while keeping Alice’s signature.':'Alice signed a message for 5\u00a0sats. Bob’s copy says 4\u00a0sats.'}</p>
    </div>
  </div>
}

export function Hashes({data,changed,change}:ExampleProps&{changed:boolean,change:(on:boolean)=>void}){
  const [show,mark]=useDemo('differences',false)
  const first=data.inputs[0]
  const second=data.inputs[changed?1:0]
  const delta=difference(first.digest,second.digest)
  return <div className="lr-hashes">
    <div className="lr-hash-pair" data-edited={changed}>
      {[first,second].map((sample,i)=><div key={i} className="lr-hash-row">
        <div className="lr-input"><span>{i?'Bob received':'Alice signed'}</span>
          <AmountMessage message={sample.message}/></div>
        <div className="lr-bits"><span>Bits for “{sample.message[amountIndex]}”</span>
          <code>{sample.amountBits.split('').map((bit,j)=><i key={j} data-diff={i===1&&first.amountBits[j]!==bit}>{bit}</i>)}</code></div>
        <div className="lr-operation">SHA-256<Arrow/></div>
        <div className="lr-digest"><span>256 bits</span>
          <Print value={sample.digest} against={i&&show?first.digest:undefined}/></div>
      </div>)}
    </div>
    <div className="lr-actions">
      <button className="lr-button" onClick={()=>change(!changed)}>{changed?'Undo bit flip':'Flip one bit'}</button>
      {changed&&<button className="lr-text" aria-pressed={show} onClick={()=>mark(!show)}>{show?'Show all bits':'Highlight changes'}</button>}
    </div>
    <div className="lr-response" role="status">
      <strong>{delta?delta+' of 256 output bits changed':'Same message, same fingerprint'}</strong>
      <p>{delta?'This hash helps spot changes. Anyone can compute it, so a hash alone can’t prove Alice sent the message.':'Flip the last bit of “5” and compare the two fingerprints.'}</p>
    </div>
  </div>
}
