import type { KeyboardEvent } from 'react'

export function blurOnEnter(e: KeyboardEvent<HTMLInputElement>) {
  // 日本語入力の変換を確定するEnterは無視する
  if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
}
