import { createContext, Fragment, useContext, useState, type ReactNode } from 'react'
import './bipNames.css'

// A fresh page starts in draft notation. Changes last across lesson links
// without writing a preference to the browser.
const Names=createContext<{bip:boolean,toggle:ReactNode}|null>(null)
export function BipNamesProvider({children}:{children:ReactNode}) {
  const [bip,setBip]=useState(true)
  const change=()=>setBip(on=>!on)
  const toggle = <button type="button" className="bip-toggle" aria-label={bip?'Use plain names':'Use BIP names'}
    onClick={change} title={bip?'Use descriptive labels across lessons':'Use variables from the SHRINCS draft across lessons'}>
    <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.45"
      aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 5.5h13.5l-3-3m3.5 10H2.5l3 3"/>
    </svg>
    {bip?'Plain names':'BIP names'}
  </button>
  return <Names.Provider value={{bip,toggle}}>{children}</Names.Provider>
}

export function useBipNames() {
  const names=useContext(Names)
  if (!names) throw new Error('Missing BIP names provider')
  return names
}

export function variableText(symbol:string) {
  return symbol.split('_').map((part,i)=><Fragment key={i}>{i>0 && <>_<wbr/></>}{part}</Fragment>)
}

export function Name({label,symbol,bip,short}: {label:string,symbol:string,bip:boolean,short?:string}) {
  const alias = label===symbol ? undefined : bip ? label : symbol
  if (bip) return <span className="bip-symbol" data-alias={alias}>
    {variableText(symbol)}
  </span>
  if (short) return <>
    <span className="kp-long" data-alias={alias}>{label}</span>
    <span className="kp-short" data-alias={alias}>{short}</span>
  </>
  return <span data-alias={alias}>{label}</span>
}

// Touch users see both names when inspecting a calculation.
// Keep both forms visible, with the reader's preferred one first.
export function DetailName({label,symbol,meta}: {label:string,symbol:string,meta?:string}) {
  const {bip}=useBipNames()
  const plain=<span>{label}</span>
  const variable=<code>{variableText(symbol)}</code>
  return <span className="detail-name">
    {bip ? variable : plain}
    {bip ? plain : variable}
    {meta && <span>{meta}</span>}
  </span>
}
