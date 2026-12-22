import katex from 'katex'
import 'katex/dist/katex.min.css'
import { useMemo } from 'react'

export function Tex({ tex, block }: { tex: string; block?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { displayMode: !!block, throwOnError: false, output: 'html' })
    } catch {
      return tex
    }
  }, [tex, block])
  return <span className="max-w-full overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
}
