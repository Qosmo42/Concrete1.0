// Reveal the selected equation and, where there's room, its controls.
// Leave at least half a short screen for the diagram. An open reference
// can be much taller and must never pull the reader past the calculation.
export function revealCalculation(root:HTMLElement|null){
  const keyboard=document.activeElement?.matches('.kf-readout :focus-visible')
  requestAnimationFrame(()=>{
    const text=root?.querySelector<HTMLElement>('.kf-meaning')
    if(!text)return
    if(keyboard&&document.activeElement===document.body)text.focus({preventScroll:true})
    const {top,bottom}=text.getBoundingClientRect()
    const tools=root?.querySelector('.kf-more')?.getBoundingClientRect().bottom??bottom
    const end=Math.max(bottom,Math.min(tools,top+innerHeight/2))
    if(end>innerHeight){
      window.scrollBy({top:end+14-innerHeight,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    }
  })
}
