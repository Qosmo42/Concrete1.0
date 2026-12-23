import { useExample } from './ExampleContext.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DiagramControls, useDiagramPlayer } from './DiagramPlayer.tsx'
import { revealCalculation } from './revealCalculation.ts'
import { RootLesson } from './RootLesson.tsx'
import { Header } from './Lesson.tsx'
import type { FxTree, Shape } from './fxmss.ts'
import { keyLayout, keyStages, keyStep, type KeyFocus } from './generationPlan.ts'
import type { RootName } from './KeyBytes.tsx'
import { KeyFlow } from './KeyTrees.tsx'
import { KeyReadout } from './KeyReadout.tsx'
import { useBipNames } from './BipNames.tsx'
import './keyLesson.css'
import './keyFlow.css'

const stages = ['Inputs','Top XMSS','FXMSS','Secret key','Public key']
const duration = (i:number) => [3100,4100,4100,3800,3800][i]

type View = 'stateless'|'fxmss'|undefined
export function KeyLesson({examples,view,topLeaf}: {examples:Record<Shape,FxTree>, view:View, topLeaf?:number}) {
  const {toggle} = useBipNames()
  const {shape,setShape}=useExample()
  const [selected,select] = useState<KeyFocus>()
  const [tracing,trace] = useState(false)
  const [hover,preview] = useState<KeyFocus>()
  const last = useRef(view)
  const p = useDiagramPlayer(keyStages.length-1,duration)
  const focus=selected ?? keyStages[p.step]
  const tree = examples[shape]
  const layout = keyLayout(tree)
  const back = ()=>{location.hash='key-generation'}
  function jump(n:number) {
    trace(n>0)
    preview(undefined)
    select(undefined)
    p.jump(n)
  }
  function play() {
    trace(true)
    preview(undefined)
    select(undefined)
    p.play()
  }
  function pick(next:KeyFocus) {
    trace(true)
    preview(undefined)
    select(next)
    p.jump(keyStep(next))
  }
  function inspect(next:KeyFocus) {
    pick(next)
    revealCalculation(p.root.current)
  }
  function visit(name:RootName) {
    pick(name)
    location.hash = name==='sf_root' ? 'key-generation/fxmss' : 'key-generation/stateless'
  }
  function choose(next:Shape) {
    setShape(next)
    if(view)pick('sf_structure')
    else inspect('sf_structure')
  }
  function clear(){
    // Return to the overview without undoing the chosen tree shape.
    jump(0)
  }
  function reset() {
    setShape('balanced')
    jump(0)
  }
  useLayoutEffect(()=>{
    if (last.current===view) return
    p.pause()
    preview(undefined)
    const origin = last.current==='fxmss'?'sf_root':'sl_root'
    const target=document.querySelector<HTMLElement>(view?'.kp-back':`[data-root="${origin}"]`)
    target?.focus({preventScroll:true})
    if(view)window.scrollTo({top:0,behavior:'instant'})
    else target?.scrollIntoView({block:'nearest'})
    last.current=view
  },[view])
  useEffect(()=>{
    if (view) return
    function shortcut(e:KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
        e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement ||
        document.querySelector('dialog[open],.block-menu')) return
      if (e.key==='Escape' && !e.repeat) {
        clear()
      } else if (e.key==='ArrowLeft'||e.key==='ArrowRight') {
        e.preventDefault()
        jump(p.step+(e.key==='ArrowLeft'?-1:1))
      } else if (e.key===' ' && !e.repeat && e.target===document.body) {
        e.preventDefault()
        play()
      }
    }
    document.addEventListener('keydown',shortcut)
    return ()=>document.removeEventListener('keydown',shortcut)
  },[view,p])
  if (view) return <RootLesson key={view} tree={tree} topLeaf={topLeaf} back={back} choose={choose}
    assemble={()=>{pick(view==='stateless'?'sl_root':'sf_root');back()}}/>
  const events = {focus,layout,tree,pick:inspect,visit,preview}
  return <>
    <Header page="key-generation" pause={p.pause}/>
    <main className="kp-lesson">
      <div className="kp-heading">
        <h1>Key generation</h1>
        <p>Both signing paths share <strong>one public key</strong>.</p>
        {toggle}
      </div>
      <div ref={p.root} className="kf-lesson" data-playing={p.playing||p.progress.current<1}>
        {/* Crossing another field on the way to the equation should not
            switch the selected path. Formula terms can still preview inputs. */}
        <KeyFlow {...events} tracing={tracing} clear={clear} examples={examples} choose={choose}
          mark={p.playing?focus:hover??focus}/>
        <KeyReadout {...events} playing={p.playing} pause={p.pause}
          other={keyLayout(examples[shape==='balanced'?'unbalanced':'balanced'])}/>
        <DiagramControls player={{...p,jump,play}} labels={stages} label="Step through key generation" reset={reset}
          resetLabel="Reset key generation" slider="Key generation progress" buttonName={i=>stages[i]}/>
      </div>
    </main>
  </>
}
