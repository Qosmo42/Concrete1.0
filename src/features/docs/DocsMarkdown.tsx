import { Button, Link } from '@heroui/react'
import { isValidElement, useEffect, useState, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { SafeLink } from '@/components/SafeLink'
import { resolveDocLink, slugify, type DocPage } from './docs-index'

/*
 * Renders one docs page. react-markdown never renders raw HTML from the files and drops
 * unsafe URLs; external links still go through SafeLink.
 */

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <Button
      size="sm"
      variant="tertiary"
      className="absolute top-2 right-2 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
      onPress={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}
    >
      {copied ? 'Copied' : 'Copy'}
    </Button>
  )
}

function components(page: DocPage): Components {
  const heading =
    (Tag: 'h2' | 'h3' | 'h4') =>
    ({ children }: { children?: ReactNode }) => {
      const id = slugify(textOf(children))
      return (
        <Tag id={id} className="group scroll-mt-24">
          {children}
          <a
            href={`#${id}`}
            aria-label="Link to this section"
            className="ml-2 font-normal text-muted no-underline opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          >
            #
          </a>
        </Tag>
      )
    }

  return {
    h2: heading('h2'),
    h3: heading('h3'),
    h4: heading('h4'),
    a({ href, children }) {
      const link = resolveDocLink(href, page.file)
      switch (link.kind) {
        case 'doc':
          return <Link href={link.to}>{children}</Link>
        case 'anchor':
          return <a href={link.to}>{children}</a>
        case 'external':
          return <SafeLink href={link.to}>{children}</SafeLink>
        default:
          return <span>{children}</span>
      }
    },
    pre({ children }) {
      return (
        <div className="group relative">
          <pre>{children}</pre>
          <CopyButton text={textOf(children).replace(/\n$/, '')} />
        </div>
      )
    },
    blockquote({ children }) {
      return (
        <blockquote className="rounded-r-lg border-l-4 border-accent bg-accent-soft px-4 py-1 font-normal not-italic">
          {children}
        </blockquote>
      )
    },
    table({ children }) {
      return (
        <div className="my-6 overflow-x-auto rounded-lg border border-border">
          <table className="my-0!">{children}</table>
        </div>
      )
    },
  }
}

/** Removes the "# Title" line: the page header shows it. */
function withoutTitle(markdown: string): string {
  return markdown.replace(/^# .+$/m, '')
}

export function DocsMarkdown({ page }: { page: DocPage }) {
  return (
    <div className="docs-prose prose max-w-none prose-neutral">
      <Markdown remarkPlugins={[remarkGfm]} components={components(page)}>
        {withoutTitle(page.markdown)}
      </Markdown>
    </div>
  )
}
