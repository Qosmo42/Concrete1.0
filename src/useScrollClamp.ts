import { useEffect } from 'react'

/** スクロールやタッチが止まってから、これだけ待って直す */
const SETTLE_MS = 150

/**
 * スクロール位置が、ページの下端を越えたまま残らないようにする。
 * iOSのブラウザは、ページが短くなったりアドレスバーが出入りしたりしても、スクロール位置を戻さないことがある
 */
export function useScrollClamp() {
  useEffect(() => {
    const root = document.documentElement
    const viewport = window.visualViewport
    let pending = false
    let touching = false
    let timer = 0

    const clamp = () => {
      pending = false
      // キーボードの表示中は、下に足した余白ごとuseKeyboardAvoidanceに任せる
      if (root.hasAttribute('data-keyboard')) return
      const top = viewport ? viewport.pageTop : window.scrollY
      const height = viewport ? viewport.height : window.innerHeight
      const excess = top + height - root.scrollHeight
      if (excess > 1) {
        window.scrollTo({ top: Math.max(0, window.scrollY - excess) })
      }
    }

    const settle = () => {
      clearTimeout(timer)
      if (!pending || touching) return
      timer = window.setTimeout(clamp, SETTLE_MS)
    }

    const request = () => {
      pending = true
      settle()
    }

    const onTouchStart = () => {
      touching = true
      clearTimeout(timer)
    }

    const onTouchEnd = (e: TouchEvent) => {
      touching = e.touches.length > 0
      settle()
    }

    const observer = new ResizeObserver(request)
    observer.observe(document.body)
    window.addEventListener('resize', request)
    window.addEventListener('pageshow', request)
    viewport?.addEventListener('resize', request)
    window.addEventListener('scroll', settle, { passive: true })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      window.removeEventListener('resize', request)
      window.removeEventListener('pageshow', request)
      viewport?.removeEventListener('resize', request)
      window.removeEventListener('scroll', settle)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [])
}
