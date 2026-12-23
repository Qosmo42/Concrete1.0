import { useCalculationChoice } from './Calculation.tsx'
import { useId, useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import './formula.css'

// A cut to 16 bytes has the same meaning in chain, tree and message results.
export function DigestSplit({kept,discarded}:{kept:string,discarded?:string|null}){
  return <dl className="digest-split">
    <dt>Keep</dt><dd><code>{kept}</code></dd>
    <dt>Discard</dt><dd>{discarded ? <s><code>{discarded}</code></s> : discarded===null ? 'Digest unavailable' : '…'}</dd>
  </dl>
}

// A single elbow connects the selected ingredient to the panel beneath it.
// Measure the actual token so this still lands correctly after wrapping,
// font loading, and changes in the selected function or chain position.
export function FormulaLink({target}:{target:number|undefined}){
  const link=useRef<SVGSVGElement>(null)
  useLayoutEffect(()=>{
    const svg=link.current
    if(!svg)return
    const host=svg.parentElement!
    const source=host.querySelector<HTMLElement>('[data-anchor=true]')
    if(!source)return
    function place(){
      const parent=host.getBoundingClientRect(), anchor=source!.getBoundingClientRect()
      const x=anchor.left+anchor.width/2-parent.left, top=anchor.bottom-parent.top+1
      const end=parent.height-3
      const left=16
      // Center the bend in the space above the detail. On wrapped equations
      // turn sooner so the wire runs outside the remaining lines of text.
      const space=parseFloat(getComputedStyle(host).paddingBottom)
      const y=end-top<=space+2?(top+end)/2:top+7
      const r=Math.max(0,Math.min(7,(x-left)/2,y-top-1,(end-y)/2))
      const path='M'+x+' '+top+' V'+(y-r)+' Q'+x+' '+y+' '+(x-r)+' '+y+' H'+(left+r)+' Q'+left+' '+y+' '+left+' '+(y+r)+' V'+end
      svg!.querySelector('path')!.setAttribute('d',path+' m-3.5 -4 l3.5 4 3.5 -4')
    }
    place()
    const observer=new ResizeObserver(place)
    observer.observe(host)
    observer.observe(source)
    return ()=>observer.disconnect()
  })
  if(target===undefined)return null
  return <svg ref={link} aria-hidden="true" className="ah-formula-link"><path/></svg>
}

// Keep inputs, results and keyboard navigation consistent across equations.
export type FormulaChoice={selected:number|null,select:(next:number|null)=>void}
export function useFormulaDisclosure(key:string, initial:number|null=null, shared?:FormulaChoice) {
  const id = useId()
  const [local, setLocal] = useCalculationChoice<number | null>(key, initial)
  const {selected,select}=shared??{selected:local,select:setLocal}
  function disclosure(index: number) {
    return {
      'aria-expanded': selected === index, 'aria-controls': id,
      'data-anchor': selected === index,
      onClick: () => {
        select(selected === index ? null : index)
        if (selected !== index) requestAnimationFrame(() => {
          const box = document.getElementById(id)
          if (!box || box.hidden) return
          const rect = box.getBoundingClientRect()
          const amount = rect.top + Math.min(rect.height, window.innerHeight * .5) + 18 - window.innerHeight
          if (amount > 0) window.scrollBy({top:amount,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant':'smooth'})
        })
      },
    }
  }
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== 'Escape' || selected === null || e.defaultPrevented) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.querySelector<HTMLButtonElement>('button[data-anchor=true]')?.focus({preventScroll:true})
    select(null)
  }
  return {id, selected, disclosure, onKeyDown}
}
