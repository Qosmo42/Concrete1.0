import { useEffect } from 'react'

/** 表示領域がこれより大きく縮んだら、キーボードが出たとみなす */
const KEYBOARD_MIN = 150
/** 入力欄と画面の端の間 */
const GAP = 16

/**
 * スマホのキーボードが出たら入力中の欄をその上に見せ、閉じたら元の位置に戻す。
 * iOSのSafariは、キーボードが出ても画面の高さを変えず、自動で入力欄を見せないことがある。
 * 表示中は<html>にdata-keyboardを付ける
 */
export function useKeyboardAvoidance() {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const root = document.documentElement
    let open = false
    let restingY = 0
    let lastInput: HTMLInputElement | null = null

    const reveal = (input: HTMLInputElement) => {
      const { top, bottom } = input.getBoundingClientRect()
      const visibleTop = viewport.offsetTop + GAP
      const visibleBottom = viewport.offsetTop + viewport.height - GAP
      if (bottom > visibleBottom) window.scrollBy(0, bottom - visibleBottom)
      else if (top < visibleTop) window.scrollBy(0, top - visibleTop)
    }

    const onFocusIn = (e: FocusEvent) => {
      if (!(e.target instanceof HTMLInputElement)) return
      lastInput = e.target
      if (open) reveal(e.target)
      else restingY = window.scrollY
    }

    const onResize = () => {
      const keyboard = root.clientHeight - viewport.height * viewport.scale
      const wasOpen = open
      open = keyboard > KEYBOARD_MIN
      root.toggleAttribute('data-keyboard', open)
      if (open) {
        // 一番下の欄もキーボードの上まで持ち上げられるよう、下に余白を足す
        root.style.setProperty('--keyboard', `${keyboard}px`)
        if (lastInput && lastInput === document.activeElement) reveal(lastInput)
      } else if (wasOpen) {
        root.style.removeProperty('--keyboard')
        // 持ち上げたぶんを戻す。ただし編集した欄は下の操作パネルに隠さない
        if (window.scrollY > restingY) {
          window.scrollTo({ top: restingY })
          lastInput?.scrollIntoView({ block: 'nearest' })
        }
      }
    }

    document.addEventListener('focusin', onFocusIn)
    viewport.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      viewport.removeEventListener('resize', onResize)
      root.removeAttribute('data-keyboard')
      root.style.removeProperty('--keyboard')
    }
  }, [])
}
