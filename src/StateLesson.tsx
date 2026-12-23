import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SigningCounter } from './SigningNavigation.ts'
import { Header } from './Lesson.tsx'
import { Icon } from './Icons.tsx'
import { BipCode } from './BipCode.tsx'
import { counterSteps, keySteps, step } from './bipSteps.ts'
import { ExampleShape } from './ExampleShape.tsx'
import { StateDiagram, type StateDetail } from './StateDiagram.tsx'
import { advanceDemo, exampleCounter, heldLeaf, interrupted, leafStatus, signingChoice, startDemo,
  type StateAction, type CounterDemo } from './signingState.ts'
import { byteSize, signingHref, type SigningExamples, type SigningSample, type StateCounter } from './signing.ts'
import { keyLayout } from './generationPlan.ts'
import type { FxTree } from './fxmss.ts'
import { LEAVES } from './merkle.ts'
import './signingFlow.css'
import './stateLesson.css'

type Props={tree:FxTree,examples:SigningExamples,start:StateCounter}
type Scene={tree:FxTree,run:CounterDemo,sample:SigningSample}

function outcomeText(run:CounterDemo,sample:SigningSample) {
  const {next,outcome,missing}=run
  const last=next===LEAVES
  if(outcome==='stateless')return ['Stateless signature issued',
    'The same public key verifies this '+sample.bytes.length.toLocaleString('en-US')+'-byte signature. No FXMSS leaf was used.']
  if(missing==='failed')return ['The save was never confirmed',
    'Signing stopped. With no reliable counter, the signer can still use the stateless path.']
  if(next===null) return missing==='restored'
    ? ['Key restored without a counter','The backup holds only the 82-byte key. Use the stateless path with the same public key.']
    : ['Which leaf is fresh?','The counter is missing. Guessing could reuse a key, so the signer switches to the stateless path.']
  if(outcome==='exhausted')return ['No unused leaves remain',
    'The saved counter is 8. The last leaf was 7, so the next signature uses the stateless path.']
  if(outcome==='saved')return ['Counter '+next+' saved',
    'Leaf '+(next-1)+' is reserved for this signature. '+(last?'The tree is now marked exhausted.':'A restart would skip straight to leaf '+next+'.')]
  if(outcome==='crashed')return ['Leaf '+(next-1)+' skipped',
    'No signature was issued. '+(last?'The saved counter is 8, so all eight leaves are retired.':'After restarting, the signer reads '+next+' and skips leaf '+(next-1)+' for good.')]
  if(outcome==='signed')return ['Signed with leaf '+(next-1),
    last?'The counter is now 8. The next signature must be stateless.':
      'The signer already saved '+next+'. Its next signature will use leaf '+next+'.']
  return ['Leaf '+next+' is next',
    'Save '+(next+1)+' before signing with leaf '+next+'. '+(next===7?'This is the last leaf.':'This prevents a restart from picking the same leaf twice.')]
}

// Storage belongs to the caller. The reference selects a leaf from the
// supplied counter and documents the caller's responsibility separately.
function stateSteps(counter:StateCounter,balanced:boolean) {
  const rule=step('stateRule','Caller’s role',undefined,counter===LEAVES?[1828,1830]:[1826,1827])
  return [...counterSteps(counter,balanced),step('slSelect','Choose path',undefined,1850),rule]
}

// Inspecting a different leaf never changes which one can sign.
function StateExplanation({tree,run,sample,detail,close,fail}:Scene & {detail:StateDetail,close:()=>void,fail?:()=>void}) {
  const known=run.next!==null
  const balanced=tree.shape==='balanced'
  const counter=heldLeaf(run)??run.next
  const layout=keyLayout(tree)
  const sf=sample.path==='stateful'
  function content(){
    if(detail==='secret'||detail==='public'){
      const secret=detail==='secret'
      const key=layout[detail]
      return {
        title:secret?'What a backup restores':'One public key, two roots',
        note:secret?'The key contains the seeds, roots and tree settings. The signer keeps the counter separately and never restores it from a backup.':
          'The verifier uses the root for the chosen path. Spending a one-time key leaves both public roots unchanged.',
        expression:<>{key.parts.map((field,i)=><span key={field.name}>{i>0?' ‖ ':''}{field.name}</span>)} = {byteSize(key.bytes)}</>,
        steps:keySteps(detail,secret?'sf_structure':'sl_root'),link:'#key-generation',label:'Key generation',
      }
    }
    if(detail==='signature'){
      const stopped=interrupted(run)
      return {
        title:stopped?'Why no signature?':(sf?'Stateful':'Stateless')+' signature size',
        note:stopped?run.missing==='failed'?'The signer could not confirm the counter write. It stopped before computing the stateful signature.':
          'The write finished before the crash. No signature was issued, but the saved counter still moved forward.':
          sf?'The header contains the height, the randomizer and the leaf index. Each sibling contributes another 16 bytes.':
          'The tag and randomizer precede the FORS proof and five hypertree layers.',
        expression:stopped?'Signatures issued by this attempt = 0':
          sample.fields.map(f=>f.end-f.start).join(' + ')+' = '+byteSize(sample.bytes.length),
        steps:stopped?undefined:sf?[step('sfSign','Stateful')]:[step('slSelect','Tag'),step('slSign','Body')],
        link:stopped?undefined:signingHref(exampleCounter(run)),label:'Trace signing',
      }
    }
    if(detail==='stateless')return {
      title:'Signing without a fresh leaf',
      note:'FORS and the hypertree use the same key pair. The stateless path leaves the FXMSS counter untouched.',
      expression:(run.next!==null && run.next<LEAVES?'If the counter is lost · ':'')+'shrincs_sf_leaf_select(sf_structure, '+(run.next===LEAVES?LEAVES:'None')+') → None',
      steps:stateSteps(run.next===LEAVES?LEAVES:null,balanced),
      link:signingHref(run.next===LEAVES?LEAVES:null),label:'Stateless signing',
    }
    if(typeof detail==='number'){
      const state=leafStatus(run,detail)
      const {leaf}=tree.proofs[detail]
      const explanation={
        unknown:'The key is present, but there is no trusted record of whether this leaf was used.',
        skipped:'A crash interrupted the signature after the save. This leaf stays retired.',
        spent:'This key already signed a message. It is still part of the public tree.',
        next:heldLeaf(run)===undefined?'This is the next key to reserve. Save the following counter first.':
          'The saved counter points here. Finish the current attempt before starting another.',
        unused:'This key is still available. The signer must reach it in counter order.',
        reserved:'Only the current attempt may use this leaf. The signer already saved its successor.',
      }
      return {
        title:'Leaf '+detail+' · '+state, note:explanation[state],
        expression:'Index '+leaf.index+'   ·   Height 255 − '+leaf.depth+' = '+(255-leaf.depth),
        steps:known?counterSteps(detail,balanced):counterSteps(null,balanced),
        link:'#fxmss/'+detail,label:'Explore FXMSS',
      }
    }
    const treeView=detail==='tree'
    const selected=signingChoice(run)
    const leaf=selected!==null?tree.proofs[selected].leaf:undefined
    return {
      title:treeView?'Which leaf can sign?':'Why save first?',
      note:treeView?'The tree assigns each counter one address. A missing counter or one past the last leaf selects the stateless path.':
        'Only one signer can use this counter at a time. It saves the next value before computing a signature. If the write fails, it must stop or sign statelessly.',
      expression:heldLeaf(run)!==undefined?'This attempt uses '+counter+'   ·   Saved for the next call = '+run.next:
        'shrincs_sf_leaf_select(sf_structure, '+(counter??'None')+') → '+(leaf?'('+leaf.index+', '+(255-leaf.depth)+')':'None'),
      steps:stateSteps(counter,balanced),
    }
  }
  const info=content()
  return <section id="state-detail" className="sm-detail" aria-labelledby="state-detail-title">
    <div className="sm-detail-head">
      <strong id="state-detail-title">{info.title}</strong>
      <button type="button" onClick={close} aria-label="Close explanation"><Icon name="close" size={16}/></button>
    </div>
    <p>{info.note}</p>
    <div className="sm-detail-line">
      <code>{info.expression}</code>
      {info.link&&<a className="lesson-link" href={info.link}>{info.label} <Icon name="right" size={14}/></a>}
      {detail==='counter'&&fail&&<button type="button" className="sm-fail" onClick={fail}>Simulate failed save</button>}
      {info.steps&&<BipCode steps={info.steps}/>}
    </div>
  </section>
}

// Preserve this illustration on Back from an individual proof. History
// contains only the public lesson's choices. There is no signing storage.
type DemoEvent=StateAction|'restart'
function replay(start:StateCounter,events:DemoEvent[]) {
  return events.reduce((run,event)=>event==='restart'?startDemo(0):advanceDemo(run,event),startDemo(start))
}

export function StateLesson({tree,examples,start}:Props) {
  const [events,change]=useState<DemoEvent[]>(()=>history.state?.demoChoices??[])
  const [detail,show]=useState<StateDetail>()
  const main=useRef<HTMLElement>(null)
  const trigger=useRef<HTMLElement|null>(null)
  const focusAction=useRef(false)
  const run=replay(start,events)
  const {outcome,next}=run
  const saved=outcome==='saved'
  const issued=outcome==='signed'||outcome==='stateless'
  const choice=signingChoice(run)
  const example=exampleCounter(run)
  const display=example===LEAVES?null:example
  const sample=display===null?examples.stateless:examples.stateful[display]
  const [title,description]=outcomeText(run,sample)
  const fallback=choice===null
  const fromFx=history.state?.fromFx===true
  const action=saved?'sign':fallback?'stateless':'save'
  const label=saved?'Sign with leaf '+choice:fallback?'Sign statelessly':'Save '+(choice!+1)+' first'
  const verification='#verification'+(display===null?'/stateless':display?'/'+display:'')

  function act(...steps:StateAction[]) {
    focusAction.current=!!document.activeElement?.matches(':focus-visible')
    show(undefined)
    change(old=>[...old,...steps])
  }
  function reset(){
    focusAction.current=!!document.activeElement?.matches(':focus-visible')
    show(undefined)
    change(start===null||start===LEAVES?['restart']:[])
  }
  function inspect(id:StateDetail){
    trigger.current=document.activeElement as HTMLElement
    show(open=>open===id?undefined:id)
  }
  function close(){
    show(undefined)
    trigger.current?.focus({preventScroll:true})
  }
  useLayoutEffect(()=>{
    history.replaceState({...history.state,demoChoices:events},'')
    if (focusAction.current) {
      focusAction.current=false
      main.current?.querySelector<HTMLElement>('.sm-buttons a, .sm-buttons .sm-primary')?.focus()
    }
  },[events])
  useEffect(()=>{
    if (detail===undefined) return
    const target=main.current?.querySelector<HTMLElement>('.sm-detail')
    if(trigger.current?.matches(':focus-visible'))target?.querySelector('button')?.focus({preventScroll:true})
    if(target&&target.getBoundingClientRect().bottom>innerHeight)target.scrollIntoView({block:'nearest'})
  },[detail])

  return <>
    <SigningCounter.Provider value={example}>
      <Header page="signing" path={sample.path} leaf={display??undefined} specSection="on-managing-state"/>
    </SigningCounter.Provider>
    <main ref={main} className="state-lesson" onKeyDown={e=>{
      if(e.key==='Escape' && !e.defaultPrevented && detail!==undefined)close()
    }}>
      <div className="sm-heading">
        <h1>State management</h1>
        <ExampleShape/>
        {fromFx?<button className="sm-back" type="button" onClick={()=>history.back()}><Icon name="left" size={15}/> FXMSS</button>
          :<a href={signingHref(example)} className="sm-back"><Icon name="left" size={15}/> Signing</a>}
      </div>
      <p className="sm-intro">The counter points to the next one-time key.</p>
      <StateDiagram {...{tree,run,sample,detail,inspect}}/>
      {detail!==undefined&&<StateExplanation {...{tree,run,sample,detail,close}}
        fail={saved||fallback?undefined:()=>act('fail')}/>}
      <div className="sm-action">
        <div className="sm-event" role="status" aria-atomic="true">
          <h2>{title}</h2><p>{description}</p>
        </div>
        <div className="sm-buttons">
          {saved&&<button type="button" className="sm-interrupt" onClick={()=>act('crash')}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11.5 1 4 11h5l-.5 8L16 8h-5z"/></svg> Crash now
          </button>}
          {issued&&<a className={outcome==='stateless'?'sm-primary':'sm-verify'} href={verification}>
            Verify signature <Icon name="right" size={14}/>
          </a>}
          {outcome!=='stateless'&&<button className="sm-primary" onClick={()=>act(action)}>
            {label} <span aria-hidden="true">→</span>
          </button>}
        </div>
      </div>
      <div className="sm-options">
        {saved||fallback?<div className="sm-rule">
          <code>{saved?'state_ctr = '+choice+'   ·   saved = '+next:
            (outcome==='signed'?'Next call · ':'')+'state_ctr = '+(next??'None')+'  →  stateless'}</code>
          {detail===undefined&&<BipCode steps={stateSteps(saved?choice:next,tree.shape==='balanced')}/>}
        </div>:<div className="sm-trials" role="group" aria-label="Simulate a signing scenario">
          <span>Try</span>
          <button onClick={()=>act('save','crash')}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11.5 1 4 11h5l-.5 8L16 8h-5z"/></svg>
            Crash after save
          </button>
          <button onClick={()=>act('lose')}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7a6 6 0 0 1 9-4M16 6a6 6 0 0 1-5 9v3M5 15a6 6 0 0 1-1-3M2 2l16 16"/></svg>
            Lose counter
          </button>
          <button onClick={()=>act('restore')}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8a7.5 7.5 0 1 1 1 7M3 3v5h5M10 6v4l3 2"/></svg>
            Restore backup
          </button>
          <button onClick={()=>act('exhaust')}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m2 4 7 6-7 6zM9 4l7 6-7 6zM18 4v12"/></svg>
            Exhaust tree
          </button>
        </div>}
        <button className="sm-reset" title="Replay this teaching example. Never reset a live counter." onClick={reset}>
          <Icon name="replay" size={15}/>{(start===null||start===LEAVES)&&events[0]!=='restart'?'Try a fresh example':'Reset example'}
        </button>
      </div>
    </main>
  </>
}
