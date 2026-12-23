import { createContext, useContext } from 'react'
import type { SigningPath } from './demoSignatures.ts'
import type { Shape } from './fxmss.ts'
import type { Edit } from './walkthrough.ts'
import type { SigningView } from './signing.ts'
import { signingLocation, signingHref } from './signing.ts'

// Keep the edited input in the URL. Returning from an expanded diagram
// must never silently replace a rejected example with its valid original.
export type VerificationRoute = {
  path:SigningPath, slot:number, edit:Edit, view?:SigningView, value?:number
}

export function verificationHref({path,slot,edit,view,value}:VerificationRoute) {
  const base=signingHref(path==='stateful'?slot:null).replace('#signing','#verification')
  return base+(edit==='none'?'':'/'+edit)+(view?'/'+view:'')+(value===undefined?'':'/value/'+value)
}

export function verificationLocation(hash:string,shape:Shape='balanced') {
  const match=/^#verification(\/(?:stateless|[0-7]))?(?:\/(message|signature))?(\/.*)?$/.exec(hash)
  if (!match) return
  const route=signingLocation('#signing'+(match[1]??'')+(match[3]??''),shape)
  if (!route || route.counter===8 || (!match[1] && match[3] && !route.view)) return
  const {counter,view,value}=route
  const parsed:VerificationRoute={path:counter===null?'stateless':'stateful',slot:counter??0,
    edit:(match[2]??'none') as Edit,view,value}
  if (verificationHref(parsed)!==hash.replace(/^#verification\/0(?=\/|$)/,'#verification')) return
  return parsed
}

export const VerificationLinks = createContext<{home:string,fors:string,hypertree:string,back:()=>void,finish:()=>void}|null>(null)
export const useVerification = ()=>useContext(VerificationLinks)
