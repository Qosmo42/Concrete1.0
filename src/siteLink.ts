import type { MouseEvent } from 'react'
import { routeUrl, shareUrl } from './sitePages.ts'

// Offer a crawlable link and a useful address for “open in new tab”.
// An ordinary click stays in the existing diagram navigation flow.
export function siteLink(hash:string) {
  const target=new URL(location.href)
  target.hash=hash
  const url=shareUrl(target)
  return {
    href:url.pathname+url.search+url.hash,
    onClick(e:MouseEvent<HTMLAnchorElement>){
      if(e.defaultPrevented||e.button!==0||e.altKey||e.shiftKey||e.ctrlKey||e.metaKey)return
      e.preventDefault()
      if(routeUrl(new URL(location.href)).hash!==hash)location.hash=hash
    }
  }
}
