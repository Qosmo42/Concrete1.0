import type { SitePage } from './sitePages.ts'

type Umami={track:(view:(defaults:Record<string,unknown>)=>Record<string,unknown>)=>unknown}
type Options={id?:string,script?:string,origin?:string}
type Send=(page:SitePage)=>void

// Track one visit per section, even while the underlying diagram navigates
// through many hashes. Only fixed page names and paths enter the payload.
export function sectionViews(send:Send) {
  let previous:string|undefined
  return (page:SitePage)=>{
    if(page.path===previous)return
    previous=page.path
    send(page)
  }
}

export function startAnalytics({id,script,origin}:Options):Send {
  const skip=()=>{}
  if(!id||!origin||origin!==location.origin||navigator.doNotTrack==='1'||
    ('globalPrivacyControl' in navigator&&navigator.globalPrivacyControl))return skip

  const tag=document.createElement('script')
  tag.async=true
  tag.src=script||'https://cloud.umami.is/script.js'
  tag.dataset.websiteId=id
  tag.dataset.autoTrack='false'
  tag.dataset.doNotTrack='true'
  tag.dataset.excludeSearch='true'
  tag.dataset.excludeHash='true'
  tag.dataset.domains=location.hostname
  tag.referrerPolicy='no-referrer'
  const ready=new Promise<Umami|undefined>(resolve=>{
    tag.onload=()=>resolve((window as Window & {umami?:Umami}).umami)
    tag.onerror=()=>resolve(undefined)
  })
  document.head.append(tag)
  return sectionViews(page=>{
    void ready.then(umami=>umami?.track(({website,hostname,language,screen})=>({
      website,hostname,language,screen,url:page.path,title:page.title,referrer:''
    }))).catch(()=>{ /* A blocked tracker must never interrupt a lesson. */ })
  })
}
