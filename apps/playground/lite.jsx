import React, { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { ScoreEditor } from '@voxsplit/score-react'
import '@voxsplit/score-react/style.css'

function Playground() {
  useEffect(() => {
    document.querySelector('.sf')?.focus()
    function guard(e) {
      if (document.querySelector('[data-modified=true]')) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [])
  return <ScoreEditor />
}
createRoot(document.querySelector('#root')).render(<Playground />)
