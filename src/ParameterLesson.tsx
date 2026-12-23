import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from './Icons.tsx'
import { Header } from './Lesson.tsx'
import { variableText } from './BipNames.tsx'
import type { HyperExample } from './hyperPath.ts'
import type { Chains } from './wots.ts'
import type { TwChains } from './wotsTw.ts'
import {
  parameters, constants, entries, formatNumber, parameterLink, isStateful, lookup, searchEntries, sections,
  type Entry,
} from './parameterGuide.ts'
import { ChainMeasure, HashOutput, FxDepth } from './ParameterChains.tsx'
import { ForestMeasure, LayerMeasure } from './ParameterTrees.tsx'
import { DigestMeasure, SignatureMeasure } from './ParameterBytes.tsx'
import './parameters.css'

type Props = { symbol:string, chains:Chains, tw:TwChains, sample:HyperExample }
const spec = 'https://github.com/SHRINCS/shrincs-bip/blob/main/SHRINCS.md#'

function Measurement({ entry, ...data }: Props & { entry:Entry }) {
  const {name,section} = entry
  if (name.includes('SIGNATURE_SIZE')) return <SignatureMeasure key={name} name={name} size={entry.value}/>
  switch (section) {
    case 'hash': return <HashOutput chains={data.chains}/>
    case 'c':
    case 'tw': {
      const chains = section === 'c' ? data.chains : data.tw
      return <ChainMeasure key={section} name={name} chains={chains}/>
    }
    case 'fx': return <FxDepth key={name} name={name}/>
    case 'ht': return <LayerMeasure name={name} sample={data.sample}/>
    case 'fors': return <ForestMeasure name={name} sample={data.sample}/>
    case 'digest': return <DigestMeasure key={name} name={name} sample={data.sample}/>
  }
}

function Formula({ entry }: {entry:Entry}) {
  const [open,explain]=useState('')
  const operations: Record<string,string> = {
    ceildiv: entry.name==='FORS_DIGEST_SIZE' ? 'Divide and round up. 130 ÷ 8 gives 16.25, so the field needs 17 whole bytes.' :
      'Divide the first number by the second. The ceiling brackets ⌈ ⌉ round any fraction up to the next whole number.',
    bit_length: 'Count the digits in binary. The checksum 480 is 111100000 in binary, so it needs 9 bits.',
  }
  return <div className="param-math">
    {entry.formula && <div className="param-expression">
      {entry.formula.split(/([A-Z][A-Z_0-9]+|ceildiv|bit_length|\b16\b)/).map((s,i)=>{
        if (operations[s]) return <button key={i} aria-expanded={open===s}
          onClick={()=>explain(open===s?'':s)}>{s}</button>
        const operand = entries.find(e=>e.name === (s==='16'?'n':s))
        return operand ? <a key={i} href={parameterLink(operand.name)}
          title={s==='16'?'Hash output · n = 16 bytes':s+' = '+formatNumber(operand.value)}>{variableText(s)}</a> : s
      })}
    </div>}
    <div className="param-numbers">{entry.equation}</div>
    {open&&<p className="param-operation" role="status">{operations[open]}</p>}
  </div>
}

function Topics({items,active,expanded,onPick}:{items:Entry[],active:Entry,expanded:boolean,onPick:()=>void}) {
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = panel.current
    const selected = box?.querySelector<HTMLAnchorElement>('a[aria-current]')
    if (!box?.clientHeight) return
    if (!selected) { box.scrollTop = 0; return }
    const top = selected.offsetTop
    if (top < box.scrollTop || top + selected.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = top - box.clientHeight/2
    }
  }, [active,items,expanded])
  function move(event:KeyboardEvent<HTMLElement>) {
    const links = Array.from(panel.current!.querySelectorAll('a'))
    const i = links.indexOf(event.target as HTMLAnchorElement)
    if (i === -1 || !['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return
    event.preventDefault()
    const to = event.key==='Home' ? 0 : event.key==='End' ? links.length-1 :
      (i+(event.key==='ArrowUp'?-1:1)+links.length)%links.length
    links[to].focus()
    if (!window.matchMedia('(max-width: 760px)').matches) links[to].click()
  }
  return <div className="param-topics" ref={panel} onKeyDown={move} id="param-topics">
    {[true,false].map(sf=>{
      const group = items.filter(e=>isStateful(e)===sf)
      return group.length>0 && <section key={String(sf)}>
        <h2>{sf?'Stateful':'Stateless'}</h2>
        {group.map(e=><a key={e.name} aria-current={e===active?'true':undefined}
          href={parameterLink(e.name)} onClick={onPick}>
          <code>{variableText(e.name)}</code>
          {e.name===e.fips && <small>{e.name==='n'?'Hash size':'Total height'} · FIPS</small>}
          <b>{formatNumber(e.value)}</b>
        </a>)}
      </section>
    })}
    {!items.length && <p role="status">No matching names. Try “FORS” or “height”.</p>}
  </div>
}

export function ParameterLesson(data:Props) {
  const entry = lookup(data.symbol) ?? parameters[0]
  const [query,search] = useState('')
  const [expanded,showList] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLButtonElement>(null)
  const [recent,remember] = useState([parameters[0],constants[0]])
  const derived = !!entry.formula
  const scoped = derived ? constants : parameters
  const filtering = !!query.trim()
  const items = filtering ? searchEntries(query) : scoped
  const position = scoped.indexOf(entry)
  const first = (offset:number) => parameterLink(scoped[(position+offset+scoped.length)%scoped.length].name)
  const [title,lesson] = sections[entry.section]
  // A parameter can illustrate a protocol limit. Return to the selected
  // example when the reader opens the corresponding lesson.
  const stateful=isStateful(entry)
  const destination='#'+lesson+(stateful&&data.chains.leaf?'/'+data.chains.leaf:'')
  const label=entry.section==='digest'?'Digest bits':entry.section==='hash'?'ADRS & hashes':title
  const sectionId = (stateful?'stateful':'stateless')+(derived?'-constants':'-parameters')
  const close = () => { showList(false); search('') }
  function pick() {
    if (expanded) picker.current?.focus({preventScroll:true})
    close()
  }
  useEffect(()=>{
    remember(([base,constant])=>derived?[base,entry]:[entry,constant])
    document.title=entry.name+' · Parameters · SHRINCS Explained'
    search('')
  }, [entry,derived])
  return <>
  <Header page="parameters" path={stateful||entry.section==='hash'?'stateful':'stateless'}/>
  <main className="params" onKeyDown={e=>{
    if (e.key==='Escape' && (expanded||filtering)) {
      if (expanded) picker.current?.focus({preventScroll:true})
      close()
    }
  }}>
    <div className="param-heading">
      <h1>Parameters</h1>
      <div className="param-sets" role="group" aria-label="Specification tables">
        {([parameters,constants] as const).map((set,i)=>
          <a key={i} href={parameterLink(scoped===set?entry.name:recent[i].name)} onClick={()=>search('')}
            aria-current={scoped===set&&!filtering?'true':undefined}>
            {i?'Derived':'Base'} <span>{set.length}</span>
          </a>)}
      </div>
      <button className="param-browse" ref={picker} aria-label={expanded?'Close parameter list':'Browse parameters'}
        aria-controls="param-topics" aria-expanded={expanded} onClick={()=>{showList(!expanded);search('')}}>
        {expanded?'Close':'Browse'} <Icon name={expanded?'close':'down'} size={15}/>
      </button>
      <div className="param-search" data-expanded={expanded}>
        <Icon name="inspect" size={17}/>
        <input type="text" placeholder="Find a name or FIPS symbol" aria-label="Find a parameter or constant"
          value={query} ref={searchInput} onChange={e=>search(e.target.value)}
          autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
          onKeyDown={e=>{
            if (e.key==='Enter' && items[0]) { location.hash=parameterLink(items[0].name); pick() }
            if (e.key==='ArrowDown') { e.preventDefault();document.querySelector<HTMLAnchorElement>('#param-topics a')?.focus() }
          }}/>
        {query && <button aria-label="Clear search" onClick={()=>{search('');searchInput.current?.focus()}}><Icon name="close" size={15}/></button>}
      </div>
    </div>
    <div className="param-body" data-expanded={expanded}>
      <Topics items={items} active={entry} expanded={expanded} onPick={pick}/>
      <article className="param-inspector" aria-labelledby="param-symbol">
        <div className="param-meta">
          <span>{stateful?'Stateful':'Stateless'}</span><span>/</span>
          <a href={destination}><span>Open </span>{label} →</a>
          <div>
            <a href={first(-1)} aria-label="Previous parameter" onClick={close}><Icon name="left" size={17}/></a>
            <a href={first(1)} aria-label="Next parameter" onClick={close}><Icon name="right" size={17}/></a>
          </div>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <h2 id="param-symbol"><code>{variableText(entry.name)}</code> <strong>= {formatNumber(entry.value)} {entry.unit}</strong></h2>
          <p className="param-meaning">{entry.meaning}</p>
        </div>
        <div className="param-visual"><Measurement {...data} entry={entry}/></div>
        <div className="param-result">
          <Formula key={entry.name} entry={entry}/>
          <div className="param-ref">
            {entry.fips && <span>FIPS 205 · <code>{entry.fips}</code></span>}
            <a href={spec+sectionId} target="_blank" rel="noreferrer">BIP 363 <Icon name="external" size={14}/></a>
          </div>
        </div>
      </article>
    </div>
  </main>
  </>
}
