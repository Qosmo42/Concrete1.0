import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Icons.tsx'
import { siteLink } from '../siteLink.ts'
import { shareUrl } from '../sitePages.ts'
import { ThemeToggle } from '../ThemeToggle.tsx'
import { firstCell, openingChain, lessons, firstReview, lessonHref, type LearnLocation, type Examples, type Place } from './course.ts'
import { Arrow } from './Illustrations.tsx'
import { Signatures, Hashes } from './Foundations.tsx'
import './learn.css'
import './foundations.css'
import { Chains, OneTime } from './Chains.tsx'
import './chains.css'
import { Counter, LeafProof, Trees } from './Trees.tsx'
import './trees.css'
import { Stateless, TwoPaths } from './Paths.tsx'
import type { KeyFocus } from '../generationPlan.ts'
import { startDemo } from '../signingState.ts'
import { practiceHref, signingField } from './practice.ts'
import './paths.css'

import { Review } from './Review.tsx'
import { ChapterContext, useChapter, useDemo, useScenario } from './useDemo.ts'
import { CheckUnderstanding } from './CheckUnderstanding.tsx'
import './review.css'
import { Addresses, Checksum, Forest } from './Concepts.tsx'
import './concepts.css'
import { Flow, KeyGeneration } from './SchemeLessons.tsx'

const number=(i:number)=>String(i+1).padStart(2,'0')

function Contents({index}:{index:number}){
  const [open,toggle]=useState(false)
  const button=useRef<HTMLButtonElement>(null)
  const panel=useRef<HTMLElement>(null)
  useEffect(()=>{
    if(!open)return
    function outside(e:Event){
      if(!panel.current?.contains(e.target as Node))toggle(false)
    }
    function escape(e:KeyboardEvent){
      if(e.key==='Escape'){toggle(false);button.current?.focus()}
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    document.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
      document.removeEventListener('keydown',escape)
    }
  },[open])
  return <nav className="lr-contents" ref={panel} aria-label="Learn SHRINCS">
    <button ref={button} aria-expanded={open} aria-controls="lr-list" onClick={()=>toggle(!open)}
      aria-label={'Lessons, '+(index+1)+' of '+lessons.length+', '+lessons[index].name}>
      <span>{number(index)} <i>/ {number(lessons.length-1)}</i></span>
      {lessons[index].name}<Icon name="down" size={16}/>
    </button>
    <div className="lr-list" id="lr-list" hidden={!open}>
      {lessons.map((step,i)=><a key={step.id} href={lessonHref(i)} aria-current={i===index?'step':undefined}
        onClick={()=>{toggle(false);if(i===index)button.current?.focus()}}>
        <span>{number(i)}</span>{step.name}
      </a>)}
    </div>
  </nav>
}

function GuideHeader({index,chapter}:LearnLocation){
  return <header className="lr-header">
    <div className="masthead">
      <a className="brand" {...siteLink('#overview')} aria-label="SHRINCS Explained home">
        <span className="brand-mark" aria-hidden="true"/><span>SHRINCS <span>Explained</span></span>
      </a>
      <Contents key={index} index={index}/>
      <div className="header-tools"><ThemeToggle/>{'parent' in chapter&&
        <a href={lessonHref(index)} aria-label="Back to lessons"><Arrow back/><span>Back<span className="lr-back-label"> to lessons</span></span></a>}
      </div>
    </div>
    <div className="lr-progress" aria-hidden="true">
      {lessons.map(({id},i)=><i key={id} data-lit={i<=index}/>)}
    </div>
  </header>
}

// The numerical examples in this course all use the same balanced tree.
// Following a detail link opens that example, even after exploring a spine.
function explorerUrl(hash:string) {
  const url=new URL(location.href)
  url.searchParams.delete('tree')
  url.searchParams.delete('leaf')
  url.hash=hash
  return shareUrl(url).href
}

type LessonProps=LearnLocation&{data:Examples,openPractice:import('./practice.ts').StartPractice}

export function Learn(props:LessonProps){
  const {index,chapter}=props
  const visit=useChapter(chapter.id)
  const main=useRef<HTMLElement>(null)
  useEffect(()=>{
    main.current?.querySelector('h1')?.focus({preventScroll:true})
    function navigate(e:KeyboardEvent){
      if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return
      if((e.target as Element)?.closest?.('button,a,input,select,textarea,summary,[role="group"],[contenteditable]'))return
      const next=index+(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0)
      if(next!==index&&lessons[next]&&!('parent' in chapter)){e.preventDefault();location.hash=lessonHref(next)}
    }
    document.addEventListener('keydown',navigate)
    return ()=>document.removeEventListener('keydown',navigate)
  },[index,chapter])
  return <ChapterContext.Provider value={visit}>
    <GuideHeader index={index} chapter={chapter}/>
    <main ref={main} className="lr-page">
      <Lesson key={chapter.id} {...props}/>
    </main>
  </ChapterContext.Provider>
}

function Lesson({index,chapter,data,openPractice}:LessonProps){
  const [keyFocus,pickKey]=useDemo<KeyFocus>('keyFocus','seed')
  const [where,setStep]=useDemo(chapter.id==='verification'?'verifyStep':'signStep',{stage:0,detail:0})
  const {walk,updateWalk,counter,changeScenario}=useScenario()
  const [cell,chooseCell]=useDemo('cell',firstCell)
  const [changed,change]=useDemo('edited',false)
  const [slot,pick]=useDemo('slot',5)
  const [at,go]=useDemo<Place>('place',{tree:0,layer:null})
  const [run,setRun]=useDemo('run',startDemo(0))
  const [review,update]=useDemo('review',firstReview)
  const [which,choose]=useDemo('chain',openingChain)
  const destination=chapter.id==='one-time'?chapter.href:
    practiceHref(chapter,data,{review,walk,cell,at,which,slot,changed,counter,next:run.next})
  const detail=chapter.id==='complete'&&review.stage==='keys'?'Key generation':
    chapter.id==='complete'&&review.stage==='sign'?'Signing':chapter.explore
  const previous=lessons[index-1],next=lessons[index+1]
  return <>
    <div className="lr-question">
      <h1 tabIndex={-1}>{chapter.title}<em>{chapter.em}</em></h1>
      <p>{chapter.intro}</p>
    </div>
    <section key={chapter.id} className="lr-stage" data-chapter={chapter.id} aria-label={chapter.name}>
      {chapter.id==='signatures'&&<Signatures {...{data,changed,change}}/>}
      {chapter.id==='hashes'&&<Hashes {...{data,changed,change}}/>}
      {chapter.id==='chains'&&<Chains data={data}/>}
      {chapter.id==='addresses'&&<Addresses data={data} cell={cell} choose={chooseCell}/>}
      {chapter.id==='one-time'&&<OneTime data={data} which={which} pick={choose}/>}
      {chapter.id==='trees'&&<Trees data={data}/>}
      {chapter.id==='fxmss'&&<LeafProof {...{data,slot,pick}}/>}
      {chapter.id==='state'&&<Counter run={run} update={demo=>{
        setRun(demo)
        changeScenario(demo.next)
      }}/>}
      {chapter.id==='fors'&&<Forest data={data} tree={at.tree} pick={tree=>go({tree,layer:null})}/>}
      {chapter.id==='wots-tw'&&<Checksum data={data}/>}
      {chapter.id==='stateless'&&<Stateless {...{data,at,go}}/>}
      {chapter.id==='shrincs'&&<TwoPaths {...{data,counter}} setCounter={changeScenario}/>}
      {chapter.id==='key-generation'&&<KeyGeneration data={data} selected={keyFocus} pick={pickKey}/>}
      {chapter.id==='signing'&&<Flow verify={false} {...{data,walk,where}} set={setStep} update={updateWalk}/>}
      {chapter.id==='verification'&&<Flow verify {...{data,walk,where}} set={setStep} update={updateWalk}/>}
      {chapter.id==='complete'&&<Review {...{data,review,update}}/>}
    </section>
    {chapter.id!=='complete'&&<CheckUnderstanding chapter={chapter.id}/>}
    {'parent' in chapter?<nav className="lr-turn lr-supplement" aria-label="More on this lesson">
      <a className="lr-prev" href={lessonHref(index)} aria-label={'Back to '+lessons[index].name}>
        <Arrow back/><span>{lessons[index].name}</span>
      </a>
      <a className="lr-deep" href={explorerUrl(destination)} aria-label={'Practice in '+detail}
        onClick={e=>{
          if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
          e.preventDefault()
          const focus=chapter.id==='key-generation'?{keyFocus}:
            chapter.id==='signing'?{where,field:signingField(data,walk,where)}:
            chapter.id==='verification'?{where}:{}
          openPractice(e.currentTarget.href,{chapter:chapter.id,target:destination,...focus})
        }}>
        <span><span className="lr-long">Practice in </span>{detail}</span><Icon name="external" size={14}/>
      </a>
    </nav>:<nav className="lr-turn" aria-label="Lesson navigation">
      {previous?<a className="lr-prev" href={lessonHref(index-1)} rel="prev" aria-label={'Previous lesson, '+previous.name}>
        <Arrow back/><span>{previous.name}</span>
      </a>:<span/>}
      <a className="lr-deep" href={explorerUrl(destination)} aria-label={'Explore '+detail}>
        <span>{detail}</span><Icon name="external" size={14}/>
      </a>
      <a className="lr-next" {...siteLink(next?lessonHref(index+1):'#overview')} rel="next"
        aria-label={next?'Next lesson, '+next.name:'Finish lessons'}>
        {next?next.name:'Finish'}<Arrow/>
      </a>
    </nav>}
  </>
}
