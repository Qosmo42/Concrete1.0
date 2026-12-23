import { defineConfig, loadEnv } from 'vite'
import { htmlPage, publishSettings, robots, sitemap } from './src/siteHtml.ts'
import { home, pageAtPath, pages } from './src/sitePages.ts'

// Every section gets real HTML for link previews, with a single shared
// app bundle. Vite's normal dev server serves the same metadata locally.
export default defineConfig(({mode,command})=>{
  const settings=publishSettings(loadEnv(mode,process.cwd(),['VITE_SITE_URL','VERCEL_ENV']))
  if(command==='serve')settings.preview=true
  return {
    plugins:[{
      name:'shrincs-pages',
      enforce:'post',
      transformIndexHtml(html,ctx) {
        if(!ctx.server)return
        const path=new URL(ctx.originalUrl??ctx.path,'http://localhost').pathname
        return htmlPage(html,pageAtPath(path)??home,settings)
      },
      generateBundle(_,bundle) {
        const entry=bundle['index.html']
        if(entry?.type!=='asset')throw new Error('Missing index.html')
        const template=String(entry.source)
        const emit=(fileName:string,source:string)=>this.emitFile({type:'asset',fileName,source})
        for(const page of pages) {
          const html=htmlPage(template,page,settings)
          if(page===home)entry.source=html
          else emit(page.path.slice(1)+'index.html',html)
        }
        emit('robots.txt',robots(settings))
        if(!settings.preview)emit('sitemap.xml',sitemap(settings.origin))
      }
    }]
  }
})
