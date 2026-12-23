import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { siteLink } from './siteLink.ts'
import { blocks, BlockMark } from './Blocks.tsx'
import { Icon } from './Icons.tsx'
import { useWalkthrough } from './WalkthroughControls.tsx'

type Block = typeof blocks[number]
type Props = { page:string, leaf?:number, pause?:()=>void }

// Tab visits each link in reading order. Up and Down offer a shortcut.
export function BlockMenu({page,leaf,pause}:Props) {
  const id=useId()
  const host=useRef<HTMLDivElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const enter=useRef<'first'|'last'|null>(null)
  const [open,setOpen]=useState(false)
  const current=blocks.find(b=>b.id===page)
  const {nestedPause}=useWalkthrough()

  function show(){
    const stop=pause??nestedPause.current
    stop?.()
    setOpen(true)
  }

  useLayoutEffect(()=>{
    if(!open||!enter.current)return
    const list=host.current!.querySelectorAll<HTMLAnchorElement>('.block-choice')
    list[enter.current==='last'?list.length-1:0].focus()
    enter.current=null
  },[open])

  useEffect(()=>{
    if(!open)return
    function outside(e:Event){
      if(!host.current?.contains(e.target as Node))setOpen(false)
    }
    function leave(){ setOpen(false) }
    // Close the disclosure when its button scrolls out of view.
    const visibility=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)leave()
    })
    visibility.observe(host.current!)
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    window.addEventListener('hashchange',leave)
    return ()=>{
      visibility.disconnect()
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
      window.removeEventListener('hashchange',leave)
    }
  },[open])

  function key(e:KeyboardEvent<HTMLDivElement>){
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
    if(!open){
      if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return
      e.preventDefault()
      enter.current=e.key==='ArrowDown'?'first':'last'
      show()
      return
    }
    if(e.key==='Escape'){
      e.preventDefault()
      trigger.current?.focus()
      setOpen(false)
      return
    }
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
    e.preventDefault()
    const links=Array.from(e.currentTarget.querySelectorAll<HTMLAnchorElement>('.block-choice'))
    const index=links.indexOf(e.target as HTMLAnchorElement)
    const last=links.length-1
    const next=e.key==='Home'?0:e.key==='End'?last:
      e.key==='ArrowDown'?(index===last?0:index+1):(index<=0?last:index-1)
    links[next].focus()
  }

  function choice({id,href,title,description}:Block){
    // In both shapes the leaf number denotes its turn in signing order.
    const linked=id==='wots'||id==='fxmss'
    const target=linked && page===id ? location.hash || href :
      linked && leaf!==undefined ? href+'/'+leaf : href
    const link=siteLink(target)
    return <li key={id}>
      <a className="block-choice" href={link.href} aria-current={page===id?'page':undefined}
        aria-description={description} onClick={e=>{
          if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
          if(page===id)trigger.current?.focus()
          link.onClick(e)
          setOpen(false)
        }}>
        <BlockMark id={id}/>
        {title}
        {page===id&&<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none"
          stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="m2.5 8.2 3.6 3.5 7.4-7.5"/>
        </svg>}
      </a>
    </li>
  }

  return <div className="block-links" ref={host} onKeyDown={key}>
    <button type="button" ref={trigger} className={'block-trigger'+(current?' current':'')}
      aria-expanded={open} aria-controls={open?id:undefined}
      aria-label={current ? current.title+', Building blocks' : 'Building blocks'}
      title={current && !open ? 'Switch building blocks' : undefined}
      onClick={e=>{
        e.currentTarget.focus({preventScroll:true})
        if(open)setOpen(false)
        else show()
      }}>
      {current ? <>
        <BlockMark id={current.id}/>
        {current.id==='adrs' ? <>
          <span className="block-full">{current.title}</span><span className="block-short">ADRS</span>
        </> : current.title}
      </> : 'Building blocks'}
      <Icon name="down" size={14}/>
    </button>
    {open&&<ul className="block-menu" id={id} aria-label="Building blocks">
      {blocks.map(choice)}
    </ul>}
  </div>
}
