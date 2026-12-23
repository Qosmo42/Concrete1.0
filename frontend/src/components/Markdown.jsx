// react-markdown renders to React elements (no innerHTML), so model output cannot inject HTML.
// Math: $…$ / $$…$$ (and the \( … \) / \[ … \] forms some models emit) render with KaTeX.
// KaTeX builds its own markup from the TeX string and never runs scripts; `trust` stays off
// so \href, \url and \htmlClass are refused.
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import { slugify } from '../lib/slug'

const text = (children) => (Array.isArray(children) ? children.map(text).join('') : typeof children === 'string' ? children : children?.props ? text(children.props.children) : '')

// Normalise \[ … \] and \( … \) to the dollar forms remark-math understands. Code spans and
// fenced blocks are left untouched.
export function normaliseMath(src) {
  if (typeof src !== 'string' || !/\\[[(]/.test(src)) return src
  return src.split(/(```[\s\S]*?```|`[^`\n]*`)/g).map((part, i) => (i % 2
    ? part
    // a replacer *function* returns literal text, so "$$" here really is two dollars
    : part.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => '\n$$\n' + m.trim() + '\n$$\n')
      .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => '$' + m.trim() + '$'))).join('')
}

const KATEX = [rehypeKatex, { throwOnError: false, strict: 'ignore', trust: false, output: 'htmlAndMathml' }]

// `anchors`: headings get an id (used by the lesson table of contents).
export default function Markdown({ children, className = '', anchors = false }) {
  const heading = (Tag) => function H({ children: c, ...p }) { return <Tag id={anchors ? `s-${slugify(text(c))}` : undefined} {...p}>{c}</Tag> }
  return (
    <div className={`prose ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[KATEX]} components={{
        a: (p) => <a {...p} target="_blank" rel="noreferrer noopener" />,
        ...(anchors && { h2: heading('h2'), h3: heading('h3') }),
      }}>
        {normaliseMath(children)}
      </ReactMarkdown>
    </div>
  )
}
