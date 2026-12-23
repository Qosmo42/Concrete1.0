import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import './blockFocus.css'

// The lesson owns the selection. This flag only changes its visual emphasis,
// so clearing it never changes a hash, a playback step or an edited bit.
const Focus = createContext<{tracing:boolean,trace:(active:boolean)=>void} | null>(null)
export const useBlockTracing = () => useContext(Focus)?.tracing ?? false
export const useTraceSelection = () => useContext(Focus)?.trace

const controls = 'button,input,select,label,[role=button],[role=gridcell],[data-pick]'
const separate = 'dialog,.block-menu,a,summary,.bc-panel,.bc-trigger,.walk-close,.play-speed'
const navigation = /^(Arrow(Left|Right|Up|Down)|Home|End)$/
const localEscape = 'input:not([type=range],[type=checkbox]),select,textarea,[contenteditable],.calculation,.trace-controls,.gd,.ah-calculation'

export function BlockFocus({children}:{children:ReactNode}) {
  const [tracing,trace] = useState(false)
  const cellGesture = useRef(false)

  useEffect(()=>{
    function shortcut(e:KeyboardEvent) {
      if(e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
      if(e.key==='Escape' && tracing && !e.repeat) {
        // Let open calculations and local editors handle their own Escape.
        if(document.querySelector('dialog[open],.block-menu,.calc-collapse') ||
          e.target instanceof Element && (e.target.closest(separate) || e.target.closest(localEscape))) return
        e.preventDefault()
        trace(false)
      }
    }
    // The individual lessons decide which keys move the diagram. Observe
    // handled shortcuts after their document listeners, ignoring page scroll.
    function follow(e:KeyboardEvent) {
      if(!e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
      const target=e.target
      if(target===document.body && (navigation.test(e.key) || e.key===' ')) trace(true)
      else if(navigation.test(e.key) && target instanceof Element &&
        target.closest('[data-diagram]') && !target.closest(separate)) trace(true)
    }
    document.addEventListener('keydown',shortcut,true)
    window.addEventListener('keydown',follow)
    return ()=>{
      document.removeEventListener('keydown',shortcut,true)
      window.removeEventListener('keydown',follow)
    }
  },[tracing])

  return <Focus.Provider value={{tracing,trace}}>
    <div className="block-lesson" data-tracing={tracing}
      onPointerDownCapture={e=>{
        // The grid captures the pointer, so its click can land on the SVG.
        // Wait for a successful tap or scrub before emphasizing the row.
        if(e.isPrimary) cellGesture.current=!!(e.target as Element).closest('[role=gridcell][aria-disabled=false]')
      }}
      onClickCapture={e=>{
        const target=e.target as Element
        if(target.closest(separate) || e.detail && cellGesture.current && target.closest('[role=grid]')) return
        if(target.closest('[data-clear-trace]')) { trace(false); return }
        if(target.closest('[data-diagram]')) trace(!!target.closest(controls))
      }}
      onChangeCapture={e=>{
        const target=e.target as Element
        if(target.closest('[data-diagram]') && !target.closest(separate)) trace(true)
      }}
      onKeyDownCapture={e=>{
        // These controls consume their keys before they reach the window.
        if(e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || !navigation.test(e.key)) return
        const target=e.target as Element
        if(target.closest('[data-diagram]') && !target.closest(separate) &&
          target.closest('input[type=range],[data-pos],.calc-steps,.tl-map,.lab-digits')) trace(true)
      }}>
      {children}
    </div>
  </Focus.Provider>
}
