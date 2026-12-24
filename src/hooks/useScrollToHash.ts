import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** On every navigation: scroll to the `#hash` target if there is one, otherwise to the top. */
export function useScrollToHash() {
  const { hash, key } = useLocation()

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(decodeURIComponent(hash.slice(1)))
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' })
        return
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [hash, key])
}
