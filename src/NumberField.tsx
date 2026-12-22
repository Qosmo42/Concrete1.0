import { useLayoutEffect, useRef, useState } from 'react'
import { blurOnEnter } from './blurOnEnter.ts'
import { formatNumber } from './format.ts'

type Props = {
  id?: string
  className: string
  label: string
  value: number
  /** 9を並べた値（999など）。この桁数まで入力できる */
  max: number
  placeholder?: string
  autoFocus?: boolean
  selectOnTap?: boolean
  onChange: (value: number) => void
}

const digitsOf = (text: string) => text.normalize('NFKC').replace(/\D/g, '')

function caretPosition(text: string, digitsAfter: number) {
  let caret = text.length
  for (let rest = digitsAfter; caret > 0 && rest > 0;) {
    caret -= 1
    if (text[caret] !== ',') rest -= 1
  }
  // カンマの直後に置くと、次のBackspaceがカンマにしか効かない
  return text[caret - 1] === ',' ? caret - 1 : caret
}

export function NumberField({
  id,
  className,
  label,
  value,
  max,
  placeholder,
  autoFocus,
  selectOnTap,
  onChange,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const justFocused = useRef(false)
  const [draft, setDraft] = useState<string | null>(null)
  const [edit, setEdit] = useState<{ digitsAfterCaret: number } | null>(null)

  const text = draft ?? (value === 0 && placeholder ? '' : formatNumber(value))

  useLayoutEffect(() => {
    const input = inputRef.current
    if (!input || !edit) return
    const caret = caretPosition(input.value, edit.digitsAfterCaret)
    input.setSelectionRange(caret, caret)
  }, [edit])

  const commit = (input: HTMLInputElement) => {
    const digits = digitsOf(input.value).slice(0, String(max).length)
    const afterCaret = input.value.slice(input.selectionStart ?? undefined)
    setDraft(digits === '' ? '' : null)
    setEdit({ digitsAfterCaret: digitsOf(afterCaret).length })
    onChange(Number(digits))
  }

  return (
    <span className={`field ${className}`} data-value={text || placeholder}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="done"
        size={1}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        autoFocus={autoFocus}
        onFocus={() => {
          justFocused.current = true
        }}
        onClick={(e) => {
          // onFocusで選択すると、Safariではタップの完了時に解除される
          if (selectOnTap && justFocused.current) e.currentTarget.select()
          justFocused.current = false
        }}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          // 日本語入力の変換中に値を書き換えると、文字が二重に入る
          if ((e.nativeEvent as InputEvent).isComposing) {
            setDraft(e.currentTarget.value)
          } else {
            commit(e.currentTarget)
          }
        }}
        onCompositionEnd={(e) => commit(e.currentTarget)}
        onKeyDown={(e) => {
          // キーボードで操作した後のクリックは、カーソル位置の指定とみなす
          justFocused.current = false
          blurOnEnter(e)
        }}
      />
    </span>
  )
}
