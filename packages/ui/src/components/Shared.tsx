import { useMemo, useState, type ReactNode } from 'react'
import type { EndpointIR, NamedTypeDef, TypeIR } from '@fapi/shared'
import { Chip, EmptyState } from './ui'

/** 端点树（搜索 + 方法过滤 + tag 分组折叠） */

export function EndpointTree({
  endpoints,
  selectedId,
  onSelect,
}: {
  endpoints: EndpointIR[]
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [methods, setMethods] = useState<Set<string>>(new Set())

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const tags = new Map<string, EndpointIR[]>()
    for (const e of endpoints) {
      if (methods.size && !methods.has(e.method)) continue
      if (q && !(e.path.toLowerCase().includes(q) || (e.summary ?? '').toLowerCase().includes(q) || e.tag.toLowerCase().includes(q))) continue
      const list = tags.get(e.tag) ?? []
      list.push(e)
      tags.set(e.tag, list)
    }
    return [...tags.entries()]
  }, [endpoints, query, methods])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-3 pb-2 pt-3">
        <div className="relative">
          <svg className="pointer-events-none absolute left-2.5 top-2 text-fg3" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.8-3.8" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索接口"
            aria-label="搜索接口"
            className="h-8 w-full rounded-lg border border-bd bg-surface2 pl-8 pr-9 text-[12.5px] placeholder:text-fg3 focus:border-bd2 focus:outline-none"
          />
          <span className="pointer-events-none absolute right-2 top-1.5 rounded border border-bd2 bg-surface2 px-1.5 py-0.5 font-mono text-[11px] text-fg3">⌘K</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {(['get', 'post', 'put', 'patch', 'delete'] as const).map((m) => (
            <Chip
              key={m}
              active={methods.has(m)}
              onClick={() => {
                const next = new Set(methods)
                if (next.has(m)) next.delete(m)
                else next.add(m)
                setMethods(next)
              }}
            >
              {m.toUpperCase()}
            </Chip>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 pb-4">
        {groups.length === 0 ? (
          <EmptyState
            title="没有匹配的接口"
            desc={
              <>
                「<span className="text-fg">{query}</span>」在当前项目中无结果
              </>
            }
            action={
              <button className="rounded-lg border border-bd bg-surface2 px-3 py-1.5 text-[12.5px] text-fg2 hover:text-fg" onClick={() => setQuery('')}>
                清空搜索
              </button>
            }
          />
        ) : (
          groups.map(([tag, eps]) => (
            <TagGroup key={tag} tag={tag} eps={eps} selectedId={selectedId} onSelect={onSelect} />
          ))
        )}
      </div>
    </div>
  )
}

function TagGroup({ tag, eps, selectedId, onSelect }: { tag: string; eps: EndpointIR[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(true)
  return (
    <div className="mt-1.5">
      <button
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1.5 text-[12px] font-semibold tracking-[.05em] text-fg2 hover:text-fg"
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className={`transition-transform ${open ? '' : '-rotate-90'}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
        {tag}
        <span className="ml-auto font-mono text-[11px] font-medium text-fg3">{eps.length}</span>
      </button>
      {open && (
        <div>
          {eps.map((e) => (
            <button
              key={e.id}
              onClick={() => onSelect(e.id)}
              aria-selected={e.id === selectedId}
              title={`${e.method.toUpperCase()} ${e.path}${e.summary ? ` · ${e.summary}` : ''}`}
              className={`flex w-full items-center gap-2 rounded-[7px] py-1.5 pl-2.5 pr-2 text-left transition ${
                e.id === selectedId ? 'bg-surface3' : 'hover:bg-surface2'
              }`}
            >
              <MethodBadge method={e.method} />
              <span className={`min-w-0 flex-1 truncate font-mono text-[12px] leading-[1.3] ${e.id === selectedId ? 'text-fg' : 'text-fg2'}`}>{e.path}</span>
              {e.deprecated ? <span className="flex-none rounded border border-put/40 px-1 py-px text-[11px] text-put">废弃</span> : null}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function MethodBadge({ method }: { method: string }) {
  const colors: Record<string, string> = {
    get: 'text-get bg-get/10 shadow-[inset_0_0_0_1px_rgba(90,169,255,.25)]',
    post: 'text-post bg-post/10 shadow-[inset_0_0_0_1px_rgba(70,212,126,.25)]',
    put: 'text-put bg-put/10 shadow-[inset_0_0_0_1px_rgba(255,180,84,.25)]',
    patch: 'text-patch bg-patch/10 shadow-[inset_0_0_0_1px_rgba(181,140,255,.25)]',
    delete: 'text-delete bg-delete/10 shadow-[inset_0_0_0_1px_rgba(255,111,111,.25)]',
  }
  return (
    <span className={`inline-block min-w-[38px] rounded px-1.5 py-[3px] text-center font-mono text-[11px] font-semibold tracking-[.07em] ${colors[method] ?? 'text-fg3 bg-surface3'}`}>
      {method.toUpperCase()}
    </span>
  )
}

/** JSON 高亮渲染（单趟替换，避免相互破坏） */
export function JsonView({ data, className = '' }: { data: unknown; className?: string }) {
  const raw = JSON.stringify(data, null, 2)
  const html = escapeHtml(raw).replace(
    /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|([{}[\],])/g,
    (m, str: string | undefined, colon: string | undefined, _boo: string | undefined, punc: string | undefined) => {
      if (str) return colon ? `<span class="text-fg2">${str}</span>${escapeHtml(colon)}` : `<span class="text-code-str">${str}</span>`
      if (m === 'true' || m === 'false' || m === 'null') return `<span class="text-put">${m}</span>`
      if (punc) return `<span class="text-fg3">${punc}</span>`
      return `<span class="text-code-num">${m}</span>`
    },
  )
  return <pre className={`overflow-auto whitespace-pre rounded-[10px] border border-bd bg-surface p-3.5 font-mono text-[12px] leading-[1.65] ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** schema 类型树（可折叠） */
export function SchemaTree({
  type,
  named,
  depth = 0,
  refStack = [],
}: {
  type: TypeIR
  /** 具名类型表：$ref 节点据此展开下钻 */
  named?: Map<string, NamedTypeDef>
  depth?: number
  /** 已展开的 ref 名字栈（循环引用防护） */
  refStack?: string[]
}) {
  if (type.kind === 'object') {
    const entries = Object.entries(type.properties)
    if (!entries.length) return <span className="font-mono text-[12px] text-fg3">Record&lt;string, unknown&gt;</span>
    return (
      <div className="font-mono text-[12px]">
        {entries.map(([k, v]) => (
          <TreeRow key={k} name={k} child={v} required={type.required.includes(k)} depth={depth} named={named} refStack={refStack} />
        ))}
      </div>
    )
  }
  return <TypeTag type={type} />
}

/** 解析 ref 指向的具名类型；缺失/循环返回 null */
function resolveRef(child: TypeIR, named: Map<string, NamedTypeDef> | undefined, refStack: string[]): { resolved: TypeIR | null; cyclic: boolean } {
  if (child.kind !== 'ref') return { resolved: null, cyclic: false }
  if (refStack.includes(child.name)) return { resolved: null, cyclic: true }
  const def = named?.get(child.name)
  return { resolved: def?.type ?? null, cyclic: false }
}

function TreeRow({
  name,
  child,
  required,
  depth,
  named,
  refStack,
}: {
  name: string
  child: TypeIR
  required: boolean
  depth: number
  named?: Map<string, NamedTypeDef>
  refStack?: string[]
}) {
  const isRef = child.kind === 'ref'
  const { resolved, cyclic } = resolveRef(child, named, refStack ?? [])
  // 直接对象；ref 展开对象；数组元素为 ref 时也支持下钻
  let inner: Extract<TypeIR, { kind: 'object' }> | null = child.kind === 'object' ? child : resolved && resolved.kind === 'object' ? resolved : null
  let arrayRefName: string | null = null
  if (!inner && child.kind === 'array' && child.item.kind === 'ref') {
    const def = named?.get(child.item.name)
    if (def?.type.kind === 'object') {
      inner = def.type
      arrayRefName = child.item.name
    }
  }
  const hasKids = !!inner && Object.keys(inner.properties).length > 0
  const [open, setOpen] = useState(depth < 2 && !isRef)
  const nextStack = isRef && !cyclic ? [...(refStack ?? []), child.name] : arrayRefName ? [...(refStack ?? []), arrayRefName] : (refStack ?? [])
  return (
    <div>
      <div
        role={hasKids ? 'button' : undefined}
        tabIndex={hasKids ? 0 : undefined}
        onClick={() => hasKids && setOpen(!open)}
        onKeyDown={(e) => {
          if (hasKids && e.key === 'Enter') setOpen(!open)
        }}
        className={`flex items-baseline gap-2 rounded px-2 py-1 hover:bg-surface2 ${hasKids ? 'cursor-pointer' : ''}`}
        style={{ paddingLeft: 8 + depth * 16 }}
      >
        {hasKids ? (
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className={`shrink-0 self-center text-fg3 transition-transform ${open ? '' : '-rotate-90'}`}>
            <path d="m6 9 6 6 6-6" />
          </svg>
        ) : (
          <span className="w-2.5 shrink-0" />
        )}
        <span className="text-fg">{name}</span>
        {isRef && cyclic ? (
          <span className="font-mono text-[12px] text-fg3" title="循环引用，不再展开">
            {name} ↻
          </span>
        ) : (
          <TypeTag type={child} />
        )}
        {hasKids ? <span className="text-[11px] text-fg3">{open ? '收起' : '展开'}</span> : null}
        {required ? <span className="text-[11px] tracking-wide text-put">必填</span> : null}
      </div>
      {hasKids && open ? <SchemaTree type={inner!} named={named} depth={depth + 1} refStack={nextStack} /> : null}
    </div>
  )
}

function TypeTag({ type }: { type: TypeIR }) {
  const text = describe(type)
  return <span className="font-mono text-[12px] text-get">{text}</span>
}

function describe(t: TypeIR): string {
  switch (t.kind) {
    case 'primitive':
      if (t.enum?.length) return t.enum.map((v) => (typeof v === 'string' ? `'${v}'` : v)).join(' | ')
      return t.format ? `${t.name}·${t.format}` : t.name
    case 'ref':
      return t.name
    case 'unknown':
      return 'unknown'
    case 'union':
      return t.options.map(describe).join(' | ')
    case 'intersection':
      return t.parts.map(describe).join(' & ')
    case 'array':
      return `${describe(t.item)}[]`
    case 'record':
      return `Record<string, ${describe(t.value)}>`
    case 'object':
      return `{…${Object.keys(t.properties).length}}`
  }
}

export function KVEditor({ rows, onChange, keyPlaceholder = '键', valuePlaceholder = '值' }: { rows: [string, string][]; onChange: (rows: [string, string][]) => void; keyPlaceholder?: string; valuePlaceholder?: string }) {
  return (
    <div className="overflow-hidden rounded-[10px] border border-bd">
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[1fr_1.4fr_32px] border-b border-bd last:border-b-0">
          <input
            value={r[0]}
            aria-label="键"
            onChange={(e) => onChange(rows.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))}
            placeholder={keyPlaceholder}
            spellCheck={false}
            className="border-r border-bd bg-transparent px-3 py-2 font-mono text-[12px] placeholder:text-fg3 focus:bg-surface2 focus:outline-none"
          />
          <input
            value={r[1]}
            aria-label="值"
            onChange={(e) => onChange(rows.map((x, j) => (j === i ? [x[0], e.target.value] : x)))}
            placeholder={valuePlaceholder}
            spellCheck={false}
            className="bg-transparent px-3 py-2 font-mono text-[12px] placeholder:text-fg3 focus:bg-surface2 focus:outline-none"
          />
          <button aria-label="删除此行" className="grid place-items-center text-fg3 hover:text-delete" onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a1.8 1.8 0 0 0 1.8 1.6h6.4A1.8 1.8 0 0 0 17 20l1-13M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
            </svg>
          </button>
        </div>
      ))}
      <button className="flex w-full items-center gap-1.5 px-3 py-2 text-[12px] text-fg3 hover:bg-surface2 hover:text-fg2" onClick={() => onChange([...rows, ['', '']])}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
        添加一行
      </button>
    </div>
  )
}

export function SyncLine({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex items-center gap-2 text-[12px] text-fg3">{children}</div>
}
