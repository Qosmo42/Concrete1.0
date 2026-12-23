import { type ExampleProps, type ReviewState, challenge, firstReview } from './course.ts'
import { Actions, Arrow, Check, KeyIcon, Person, SignaturePrint } from './Illustrations.tsx'
import { Icon } from '../Icons.tsx'

type Props=ExampleProps&{review:ReviewState,update:(s:ReviewState)=>void}
export function Review({data,review,update}:Props){
  const {stage,missing,changed,choice,prediction}=review
  const {path,trace,opposite,failure}=challenge(data,review)
  const signed=stage!=='keys'&&stage!=='sign'
  const original=data.original[path].message
  const answered=stage==='result'
  const right=prediction?prediction===failure:choice===trace.valid
  const {proof}=trace
  const sf=proof.kind==='stateful'
  return <div className="lr-wrapup">
    <div className="lr-review-diagram" data-ready={stage!=='keys'}>
      <div className="lr-owner">
        <Person/>
        <strong>Alice</strong>
        {stage!=='keys'&&<span><KeyIcon/>Secret key</span>}
      </div>
      <div className="lr-between">
        {signed?<><span>Bob receives</span>
          <strong>{trace.message}</strong>
          <SignaturePrint signature={trace.sig}/>
        </>:stage==='keys'?<>
          <div className="lr-keypair"><KeyIcon/><KeyIcon publicKey/></div>
          <strong>One key pair</strong>
          <span>Shared by both paths</span>
        </>:<>
          <span>Alice wants to sign</span>
          <strong>“{original}”</strong>
          <span>{missing?'Counter lost':'Key 0 available'}</span>
        </>}
      </div>
      <div className="lr-owner">
        <Person bob/>
        <strong>Bob</strong>
        {stage!=='keys'&&<span><KeyIcon publicKey/>Alice’s public key</span>}
      </div>
    </div>
    <div className="lr-response" role="status" aria-atomic="true">
      {stage==='keys'?<>
        <strong>Which key should Alice give Bob?</strong>
        <p>{choice===false?'Anyone with the secret key could sign as Alice. Bob only needs to check her signatures. Try the other key.':
          'Alice has made a pair of keys. Give Bob the one that lets him check messages on both paths.'}</p>
      </>:stage==='sign'?<>
        <strong>{missing?'Which path can Alice still use?':'Which path gives Alice the smaller signature?'}</strong>
        <p>{choice===false?(missing?'Stateful signing needs a reliable counter. Try the other path.':
          'Stateless would work, but its signature takes more space. Try again.'):
          missing?'Alice still has her secret key. She can’t tell which one-time keys she has spent.':'Alice has a fresh tree and an accurate counter.'}</p>
      </>:stage==='predict'?<>
        <strong>Where will Bob catch the change?</strong>
        <p>Alice used the {path} path to sign “{original}”. Predict how far Bob gets with “{trace.message}”.</p>
      </>:!answered?<>
        <strong>Should Bob accept the message?</strong>
        <p>Alice signed “{original}” using the {path} path. Bob received the original signature with the message above.</p>
      </>:<>
        <strong className="lr-verdict" data-ok={trace.valid}><Check ok={trace.valid}/>
          {trace.valid?'Signature matches':'Signature rejected'}</strong>
        <div className="lr-result-path" data-ok={trace.valid}>
          <span>Digest</span><Arrow/><span>{sf?'WOTS+C':'FORS'}</span><Arrow/>
          {sf&&failure==='sum'?<b>Sum {proof.sum} ≠ 240</b>:<>
            <span>{sf?'FXMSS':'Hypertree'}</span><Arrow/>
            <b>{trace.valid?'Matches':'Differs from'} {path} root</b>
          </>}
        </div>
        <p>{right?'You got it. ':prediction?'Right verdict, different reason. ':choice?'Bob has to reject this one. ':'Bob can accept this one. '}
          {trace.valid?'Bob rebuilt the '+path+' root in Alice’s public key. The message matches what she signed.':
            failure==='sum'?'The trial number stayed the same, but the new positions fail the sum check. Bob stops before building a leaf.':
            'The new digest takes Bob through the forest and five layers to a different stateless root.'}</p>
      </>}
    </div>
    <Actions>
      {stage==='keys'?<>
        <button className="lr-button" onClick={()=>update({...review,choice:false})}><KeyIcon/>Secret key</button>
        <button className="lr-button" onClick={()=>update({...review,stage:'sign',choice:undefined})}><KeyIcon publicKey/>Public key</button>
      </>:
      stage==='sign'?(['stateful','stateless'] as const).map(id=>
        <button key={id} className="lr-button" onClick={()=>update(id===path?
          {...review,stage:'check',choice:undefined}:{...review,choice:false})}>{id==='stateful'?'Stateful':'Stateless'}</button>):
      stage==='predict'?(['sum','root'] as const).map(guess=>
        <button key={guess} className="lr-button" onClick={()=>update({...review,stage:'result',prediction:guess})}>
          {guess==='sum'?'At the sum check':'At the root comparison'}
        </button>):
      !answered?<>{[true,false].map(accept=><button className="lr-button" key={String(accept)}
        onClick={()=>update({...review,stage:!accept&&changed?'predict':'result',choice:accept})}>{accept?'Accept':'Reject'}</button>)}</>:<>
        <button className="lr-button" onClick={()=>update({stage:'check',missing,changed:!changed})}>
          {changed?'Restore the message':'Change the amount'}
        </button>
        <button className="lr-text" onClick={()=>update({stage:'sign',missing:!missing,changed})}>
          <Icon name="replay" size={15}/>Try {opposite} signing
        </button>
        <button className="lr-text" onClick={()=>update(firstReview)}>Start over</button>
      </>}
    </Actions>
  </div>
}
