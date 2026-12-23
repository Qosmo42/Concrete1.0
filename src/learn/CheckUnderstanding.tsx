import type { Chapter } from './course.ts'
import { questions } from './questions.ts'
import { revealPanel, useDemo } from './useDemo.ts'

export function CheckUnderstanding({chapter}:{chapter:Exclude<Chapter['id'],'complete'>}){
  const {ask,options,answer,why}=questions[chapter]
  const [choice,pick]=useDemo<number|null>('check-'+chapter,null)
  const correct=answer===choice
  return <section id="lr-check" className="lr-self-check" aria-labelledby="lr-check-title">
    <h2 id="lr-check-title">Quick check</h2>
    <p id="lr-ask">{ask}</p>
    <div role="group" aria-labelledby="lr-ask">
      {options.map((label,i)=><button key={i} aria-pressed={choice===i} data-ok={answer===i}
        onClick={()=>{
          pick(i===choice?null:i)
          if(i!==choice)revealPanel('lr-check')
        }}>{label}</button>)}
    </div>
    <p role="status" aria-atomic="true">{choice!==null&&<>
      <strong data-ok={correct}>{correct?'Correct.':'Not quite.'}</strong> {why}
    </>}</p>
  </section>
}
