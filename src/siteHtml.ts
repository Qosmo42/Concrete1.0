import { home, pages, publicOrigin, type SitePage } from './sitePages.ts'

export type PublishSettings={origin:string, preview:boolean}

export function publishSettings(env:Record<string,string|undefined>):PublishSettings {
  const value=env.VITE_SITE_URL?.trim()||publicOrigin
  const preview=Boolean(env.VERCEL_ENV && env.VERCEL_ENV!=='production')
  const url=new URL(value.includes('://')?value:'https://'+value)
  if(url.protocol!=='https:'||url.pathname!=='/'||url.search||url.hash||url.username||url.password)
    throw new Error('Use the public HTTPS origin for VITE_SITE_URL, without a path, credentials, or query.')
  return {origin:url.origin,preview}
}

const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const alt='SHRINCS Explained. One public key, two ways to sign. A highlighted path connects a leaf to a tree root.'

// Only static section URLs belong in the index. Node selections, inputs,
// and other experiments never create new search results.
export function sitemap(origin:string) {
  const urls=pages.map(p=>'  <url><loc>'+escape(origin+p.path)+'</loc></url>')
  return ['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',...urls,'</urlset>',''].join('\n')
}

export function robots({origin,preview}:PublishSettings) {
  const lines=['User-agent: *','Allow: /']
  if(!preview)lines.push('Sitemap: '+origin+'/sitemap.xml')
  return lines.join('\n')+'\n'
}

export function htmlPage(template:string,page:SitePage,{origin,preview}:PublishSettings) {
  const title=escape(page.title), description=escape(page.description)
  const image=origin+'/shrincs-preview.png'
  const url=origin+page.path
  const schema={
    '@context':'https://schema.org',
    '@type':'WebSite',name:home.name,description:home.description,inLanguage:'en',
    url:origin+'/',image
  }
  const head=[
    '<meta name="description" content="'+description+'" />',
    '<meta name="robots" content="'+(preview?'noindex, nofollow':'index, follow, max-image-preview:large')+'" />',
    '<link rel="canonical" href="'+escape(url)+'" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="'+home.name+'" />',
    '<meta property="og:title" content="'+title+'" />',
    '<meta property="og:description" content="'+description+'" />',
    '<meta property="og:url" content="'+escape(url)+'" />',
    '<meta property="og:image" content="'+escape(image)+'" />',
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="'+escape(alt)+'" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<meta name="twitter:title" content="'+title+'" />',
    '<meta name="twitter:description" content="'+description+'" />',
    '<meta name="twitter:image" content="'+escape(image)+'" />',
    '<meta name="twitter:image:alt" content="'+escape(alt)+'" />',
    '<script type="application/ld+json">'+JSON.stringify(schema).replaceAll('<','\\u003c')+'</script>'
  ].filter(Boolean).join('\n    ')

  const links=pages.filter(p=>p!==page).map(p=>'<a href="'+p.path+'">'+escape(p.name)+'</a>').join('\n          ')
  // A usable introduction and real links remain if scripts are unavailable.
  const intro=`<main class="site-intro">
        <h1>${escape(page.name)}</h1>
        <p>${description}</p>
        <noscript>Enable JavaScript to try the interactive diagrams.</noscript>
        <nav aria-label="Explore SHRINCS">
          ${links}
        </nav>
      </main>`
  return template.replace(/<title>[^<]*<\/title>/,'<title>'+title+'</title>')
    .replace(/<meta name="description"[^>]*>/,head)
    .replace('<div id="root"></div>','<div id="root">'+intro+'</div>')
}
