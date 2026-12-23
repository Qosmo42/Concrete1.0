import { createContext, useContext } from 'react'
import { signingHref, signingPath, type StateCounter } from './signing.ts'

// Reused figures can also appear on the standalone building-block pages.
// Preserve the selected leaf or the reason for fallback across nested links.
export const SigningCounter = createContext<StateCounter | undefined>(undefined)

// This entry owns the proof's position. A bookmark opens a fresh example.
export function openFxChains(step:number, visit:()=>void) {
  history.replaceState({...history.state,fxProofStep:step},'')
  visit()
}

export function focusDetail(view:string) {
  const resume=view==='fxmss' && history.state?.fxProofStep!==undefined
  const target=document.querySelector<HTMLElement>(resume?'.fx-chain-preview':'.sg-back')
  target?.focus({preventScroll:true})
  if (resume) target?.scrollIntoView({block:'nearest'})
}

export function useSigningNavigation() {
  const counter = useContext(SigningCounter)
  if (counter===undefined) return
  const home=signingHref(counter)
  return {
    home,
    back:()=>{location.hash=home},
    fors:home+'/fors',
    hypertree:home+'/hypertree',
    verification:'#verification'+(signingPath(counter)==='stateless'?'/stateless':counter?'/'+counter:''),
  }
}
