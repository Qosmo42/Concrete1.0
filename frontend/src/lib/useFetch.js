import { useCallback, useEffect, useState } from 'react'
import { api } from './api'

/** Minimal data hook with explicit loading / error / reload states. */
export function useFetch(url) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const load = useCallback(() => {
    if (!url) return
    setState((s) => ({ ...s, loading: true, error: null }))
    api
      .get(url)
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((error) => setState({ data: null, error, loading: false }))
  }, [url])
  useEffect(load, [load])
  return { ...state, reload: load }
}
