import { useEffect, useRef, useState } from 'react'

/**
 * Scales fixed-size content (designed at `baseWidth` px) to the width of its container.
 * Returns a ref for the container and the scale factor to apply.
 */
export function useScaleToFit<T extends HTMLElement>(baseWidth: number) {
  const ref = useRef<T>(null)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / baseWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [baseWidth])

  return { ref, scale }
}
