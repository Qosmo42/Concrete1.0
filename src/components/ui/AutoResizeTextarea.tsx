import React, { useLayoutEffect, useRef } from 'react'

interface AutoResizeTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  minRows?: number
}

export const AutoResizeTextarea: React.FC<AutoResizeTextareaProps> = ({
  minRows = 2,
  value,
  style,
  className = 'cinnabar-textarea',
  ...props
}) => {
  const ref = useRef<HTMLTextAreaElement | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(minRows * 22, el.scrollHeight)}px`
  }, [value, minRows])

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      className={className}
      style={{
        width: '100%',
        resize: 'none',
        overflow: 'hidden',
        lineHeight: 1.5,
        ...style,
      }}
      {...props}
    />
  )
}
