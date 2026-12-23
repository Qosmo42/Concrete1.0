import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import './walkthroughControls.css'

// Only explicit playback shows the controls. Keep them within the current
// lesson, including when the reader goes inside a tree or a chain.
type Mode={
  guided:boolean
  setGuided:(value:boolean)=>void
  nestedPause:RefObject<(()=>void)|null>
}
const ModeContext=createContext<Mode | null>(null)
export function WalkthroughProvider({section,children}:{section:string,children:ReactNode}) {
  const [guided,setGuided]=useState(false)
  const nestedPause=useRef<(()=>void)|null>(null)
  useLayoutEffect(()=>setGuided(false),[section])
  return <ModeContext.Provider value={{guided,setGuided,nestedPause}}>{children}</ModeContext.Provider>
}

export function useWalkthrough() {
  const mode=useContext(ModeContext)
  if (!mode) throw new Error('Missing walkthrough provider')
  return mode
}

// In FXMSS and the message lesson the active player is below the header.
// Pause it when browsing lessons without hiding the controls or resetting it.
export function usePauseOnBrowse(playing:boolean,pause:()=>void) {
  const {nestedPause}=useWalkthrough()
  useLayoutEffect(()=>{
    if(!playing)return
    nestedPause.current=pause
    return ()=>{ if(nestedPause.current===pause)nestedPause.current=null }
  },[playing,pause,nestedPause])
}
