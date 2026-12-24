import { describe, expect, it } from 'vitest'
import {
  buildIndex,
  fileToSlug,
  headingsOf,
  readingOrder,
  resolveDocLink,
  searchPages,
  slugify,
  summaryOf,
} from './docs-index'

describe('docs index', () => {
  it('maps files to URL slugs', () => {
    expect(fileToSlug('/docs/README.md')).toBe('')
    expect(fileToSlug('/docs/how-to/go-live.md')).toBe('how-to/go-live')
    expect(fileToSlug('/docs/adr/README.md')).toBe('adr')
  })

  it('reads titles and sections, and skips the ADR template', () => {
    const pages = buildIndex({
      '/docs/README.md': '# Documentation',
      '/docs/how-to/go-live.md': 'intro\n# Go live\n',
      '/docs/adr/README.md': '# Decisions',
      '/docs/adr/template.md': '# NNNN',
    })
    expect(pages.map((p) => [p.slug, p.title, p.section])).toEqual([
      ['', 'Documentation', ''],
      ['adr', 'Decisions', 'adr'],
      ['how-to/go-live', 'Go live', 'how-to'],
    ])
  })
})

describe('resolveDocLink', () => {
  const here = '/docs/how-to/go-live.md'

  it('turns relative .md links into app routes', () => {
    expect(resolveDocLink('manage-admins.md#first-admin', here)).toEqual({
      kind: 'doc',
      to: '/docs/how-to/manage-admins#first-admin',
    })
    expect(resolveDocLink('../explanation/security-model.md', here)).toEqual({
      kind: 'doc',
      to: '/docs/explanation/security-model',
    })
    expect(resolveDocLink('tutorials/', '/docs/README.md')).toEqual({
      kind: 'doc',
      to: '/docs/tutorials',
    })
  })

  it('keeps anchors and external links, drops files outside docs/', () => {
    expect(resolveDocLink('#top', here)).toEqual({ kind: 'anchor', to: '#top' })
    expect(resolveDocLink('https://supabase.com', here)).toEqual({
      kind: 'external',
      to: 'https://supabase.com',
    })
    expect(resolveDocLink('../../SECURITY.md', here)).toEqual({ kind: 'none' })
    expect(resolveDocLink(undefined, here)).toEqual({ kind: 'none' })
  })

  it('passes javascript: URLs on as external so SafeLink can refuse them', () => {
    expect(resolveDocLink('javascript:alert(1)', here).kind).toBe('external')
  })
})

describe('slugify', () => {
  it('matches GitHub heading anchors', () => {
    expect(slugify('First admin on a hosted project')).toBe('first-admin-on-a-hosted-project')
    expect(slugify('3. Point the app at it')).toBe('3-point-the-app-at-it')
    expect(slugify('Why not GraphQL (Hasura) or a custom API?')).toBe(
      'why-not-graphql-hasura-or-a-custom-api',
    )
  })
})

describe('summaryOf', () => {
  it('returns the first paragraph as plain text', () => {
    const md = '# Title\n\n> note\n\nRun **this** with [the CLI](x.md)\nand `npm`.\n\nSecond.'
    expect(summaryOf(md)).toBe('Run this with the CLI and npm.')
  })
})

describe('headingsOf', () => {
  it('lists h2 and h3 headings, ignoring code blocks', () => {
    const md = '# T\n## One `a`\n```sh\n## not a heading\n```\n### Two [link](x)\n#### Deep'
    expect(headingsOf(md)).toEqual([
      { id: 'one-a', text: 'One a', level: 2 },
      { id: 'two-link', text: 'Two link', level: 3 },
    ])
  })
})

describe('readingOrder and searchPages', () => {
  const pages = buildIndex({
    '/docs/README.md': '# Docs',
    '/docs/reference/commands.md': '# Commands\nnpm run dev',
    '/docs/tutorials/getting-started.md': '# Getting started\nInstall Docker.',
  })

  it('follows the sidebar order', () => {
    expect(readingOrder(pages).map((p) => p.slug)).toEqual([
      '',
      'tutorials/getting-started',
      'reference/commands',
    ])
  })

  it('matches titles first, then text, with every word required', () => {
    expect(searchPages(pages, 'docker').map((p) => p.slug)).toEqual(['tutorials/getting-started'])
    expect(searchPages(pages, 'commands').map((p) => p.slug)).toEqual(['reference/commands'])
    expect(searchPages(pages, 'npm docker')).toEqual([])
    expect(searchPages(pages, '  ')).toHaveLength(3)
  })
})
