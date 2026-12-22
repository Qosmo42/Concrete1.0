import { groups, reference, pictures, headings } from '../docs/site/handbook.mjs'
import { lessons } from '../docs/site/manual.mjs'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

export function handbook({zh, t, esc, link, group, dir, base, path}) {
  const i = zh ? 0 : 1
  const guide = t('Editor guide','使用指南')
  const folder = 'developers/score-images'
  mkdirSync(dir + '/' + folder,{recursive:true})
  const menu = groups.map(([cn,en,ids]) => ({
    name: t(en,cn),
    pages: ids.split(' ').map(id => {
      const [, ...pairs] = lessons.find(row => row[0] === id)
      const [title,...steps] = pairs.filter((_,n) => n%2 === i)
      return {id,title,steps}
    })
  }))
  const nav = items => items.map(({id,title}) => link(id,title)).join('')
  const chapterNav = menu.map(({name,pages}) => group(name,nav(pages))).join('')
  const index = menu.map(({name,pages}) => `<div><strong>${name}</strong>${nav(pages)}</div>`).join('')
  const md = ['# VoxSplit Score · ' + guide, menu.map(({name,pages}) =>
    '**' + name + '** · ' + pages.map(({id,title}) => '[' + title + '](#' + id + ')').join(' · ')).join('\n\n')]
  const example = `<figure class="exercise"><figcaption>${t('Two bars in C · 4/4', '两小节练习 · 1=C　4/4')}</figcaption>
    <div>${[...'12345321'].map((n,j) => `<span><b>${n}</b><kbd>${'ASDFGDSA'[j]}</kbd></span>`).join('')}</div>
    <small>${t('Press 3 first. Read the notes above each key.', '先按 3 选择四分音符。上排是谱面，下排是对应按键。')}</small></figure>`
  const lookup = `<div class="lesson-search"><input id="lesson-query" type="search" aria-label="${guide}" placeholder="${t('Search all lessons…', '搜索操作、按钮或快捷键…')}"><div id="lesson-results" aria-live="polite"></div></div>`
  let count = 0
  const html = menu.map(({name,pages}) => pages.map(({id,title,steps}) => {
    const lead = ['shortcuts','formats','trouble','playback'].includes(id)
    const [heading, first, second, ...cells] = reference[id][i].split('|')
    const subtitles = headings[id][i].split('|')
    assert.equal(cells.length%2,0)
    assert.equal(subtitles.length, steps.length)
    const rows = cells.flatMap((s,j) => j%2 ? [] : [[s,cells[j+1]]])
    md.push(`<a id="${id}"></a>\n\n## ${title}\n\n[${name} ↗](${base}${path}#${id})`)
    const table = () => {
      md.push('### '+heading+'\n\n| '+first+' | '+second+' |\n|---|---|\n'+rows.map(row=>'| '+row.join(' | ')+' |').join('\n'))
      return `<h2>${heading}</h2><div class="table-frame"><table><thead><tr><th>${first}</th><th>${second}</th></tr></thead>
      <tbody>${rows.map(([k,v]) => `<tr><th scope="row">${id === 'shortcuts' ? k.split(' ').map(key=>key.length===1 && '/+和或'.includes(key) ? key : '<kbd>'+esc(key)+'</kbd>').join(' ') : esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>`
    }
    const figures = pos => pictures[id].filter(pic => pic[1] === pos).map(([file,,cn,en]) => {
      const caption=t(en,cn)
      const data=readFileSync('docs/guide-images/'+file+'.png')
      const width=data.readUInt32BE(16), height=data.readUInt32BE(20)
      writeFileSync(dir+'/'+folder+'/'+file+'.png',data)
      md.push(`![${caption}](guide-images/${file}.png)\n\n${caption}`)
      return `<figure class="screen"><button type="button" aria-label="${t('Enlarge','放大')} · ${caption}"><img loading="lazy" width="${width}" height="${height}" src="/${folder}/${file}.png" alt="${caption}"></button><figcaption>${caption} <small>${t('Click to enlarge','点击放大')}</small></figcaption></figure>`
    }).join('')
    const intro = id === 'editor' ? lookup + `<div class="fast-links">${nav(menu.flatMap(m=>m.pages).filter(c=>['formats','lyrics','layout','shortcuts'].includes(c.id)))}</div>` : ''
    const section = `<section id="${id}" class="lesson">
      <div class="badges"><a href="#editor">${guide}</a> / ${name} <span>${++count} / ${lessons.length}</span></div>
      <h1>${title}</h1>${intro}${lead ? table() : ''}${figures(0)}
      ${steps.map((step,j) => {
        md.push('### '+(j+1)+'. '+subtitles[j]+'\n\n'+step)
        return `<div class="step"><h2><b>${j+1}</b> ${subtitles[j]}</h2><p>${esc(step)}</p></div>${id === 'editor' && j === 1 ? example : ''}${figures(j+1)}`
      }).join('')}
      ${lead ? '' : table()}
      ${id==='editor' ? `<h2>${t('Browse by task','按任务查找')}</h2><div class="manual-index">${index}</div>` : ''}
      <div class="lesson-links"><a href="#editor">${t('First score','第一首简谱')}</a><a href="#symbols">${t('Symbols','记号查询')}</a><a href="#start">${t('SDK integration','SDK 接入')}</a></div>
    </section>`
    return section
  }).join('')).join('')
  assert.equal(count,lessons.length)
  writeFileSync(zh?'docs/editor.zh-CN.md':'docs/editor.md',md.join('\n\n')+'\n')
  const manual = html + `<dialog id="zoom"><form method="dialog"><button>${t('Close','关闭')} ×</button></form><img alt=""><p></p></dialog>`
  return {manual,chapterNav}
}
