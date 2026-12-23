import { startAnalytics } from './analytics.ts'
import { publicOrigin, type SitePage } from './sitePages.ts'

const canonical=document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
const origin=canonical ? new URL(canonical.href).origin : undefined
const websiteId=import.meta.env.VITE_UMAMI_WEBSITE_ID ?? (origin===publicOrigin
  ? '390513f9-b89f-4171-822c-531f40861374' : undefined)
const preview=document.querySelector('meta[name="robots"][content*="noindex"]')
const track=startAnalytics({
  id:import.meta.env.PROD&&!preview ? websiteId : undefined,
  script:import.meta.env.VITE_UMAMI_SCRIPT_URL,
  origin
})

function meta(selector:string,content:string) {
  const node=document.querySelector<HTMLMetaElement>('meta['+selector+']')
  if(node)node.content=content
}

export function showPage(page:SitePage) {
  if(canonical) {
    canonical.href=new URL(page.path,canonical.href).href
    meta('property="og:url"',canonical.href)
  }
  meta('name="description"',page.description)
  for(const field of ['title','description'] as const){
    meta('property="og:'+field+'"',page[field])
    meta('name="twitter:'+field+'"',page[field])
  }
  track(page)
}
