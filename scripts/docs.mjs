import { handbook } from './handbook.mjs'
import { catalog } from '../docs/site/catalog.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import assert from 'node:assert/strict'
import { groups, terms } from '../docs/site/marks.mjs'
import { labels } from '../apps/playground/labels.js'
const read = (file) => readFileSync(file, 'utf8')
const { version } = JSON.parse(read('packages/studio/package.json'))
const dir = 'apps/playground/public'
const base = 'https://www.voxsplit.com'
const en = '/developers/score',
  cn = '/zh-CN/developers/score'
const reference = JSON.parse(read('apps/playground/reference.json'))
const english = [
  'Numbered notation',
  'Functional notation',
  'Chord sheet',
  'Fingerstyle guitar',
  'Guitar and voice',
  'Electric guitar',
  'Ukulele',
  'Bass',
  'Single staff',
  'Piano grand staff',
  'Drum kit',
  'Chinese percussion',
  'Percussion ensemble',
  'Djembe',
  'Handpan',
]
const esc = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const js = read('docs/site/guide.js')
const css = read('docs/site/guide.css')
const snippets = (name) =>
  [...read('packages/' + name + '/README.md').matchAll(/```tsx?\n([\s\S]*?)```/g)].map((m) => m[1].trim())
for (const zh of [false, true]) {
  const t = (a, b) => (zh ? b : a)
  const lang = t('en', 'zh-CN')
  const path = zh ? cn : en
  const marks = reference.marks.map((list) =>
    list.map(([group, id, label]) => {
      assert(groups[group] && terms[id], id)
      return zh ? [group, id, label] : [groups[group], id, terms[id]]
    }),
  )
  const rows = reference.rows.map(([pkg, key, sig]) => [pkg, key, sig.replace(/\/\*[^]*?\*\//g, '')])
  const json = JSON.stringify({ marks }).replaceAll('<', '\\u003c')
  const title = t('VoxSplit Score SDK · Developer documentation', 'VoxSplit Score SDK · 乐谱编辑器开发文档')
  const desc = t(
    'Integrate a browser score editor, work with MusicXML, export SVG and search notation symbols and TypeScript APIs.',
    '接入浏览器乐谱编辑器，读写 MusicXML，导出 SVG，查询 15 种谱型的记号和 TypeScript 接口。',
  )
  const names = {
    start: t('Quickstart', '快速开始'),
    core: 'Core',
    lite: 'React Lite',
    studio: 'Studio',
    render: t('SVG and embedding', 'SVG 与嵌入'),
    saving: t('Saving and import', '保存与导入'),
    api: t('API reference', '接口索引'),
    symbols: t('Notation symbols', '乐谱记号'),
    license: t('Licensing', '使用许可'),
  }
  const code = (label, text) =>
    `<div class="example"><div class="codehead">${label}<button type="button">${t('Copy', '复制')}</button></div><pre tabindex="0"><code>${esc(text)}</code></pre></div>`
  const card = (id, summary, license) =>
    `<a href="#${id}"><b>${names[id]}</b><p>${summary}</p><small>${license}</small></a>`
  const section = (id, content) => `<section id="${id}"><h2>${names[id]}</h2>${content}</section>`
  function search(id, options, label, hint) {
    return `<div class="filters"><select id="${id === 'api' ? 'package' : 'kind'}" aria-label="${label}">${options.map(([v, name]) => `<option value="${v}">${name}</option>`).join('')}</select><input type="search" id="${id}-search" aria-label="${hint}" placeholder="${hint}"><output id="${id}-count"></output></div><div class="results" id="${id}-rows" tabindex="0"></div><noscript>${t('Enable JavaScript to search the index.', '开启 JavaScript 后可使用检索。')}</noscript>`
  }
  const topics = catalog(rows, zh)
  const link = (id, title, count = '') => `<a href="#${id}">${title}${count ? `<small>${count}</small>` : ''}</a>`
  const group = (title, links) => `<details open><summary>${title}</summary>${links}</details>`
  const pages = (ids) => ids.map((id) => link(id, names[id])).join('')
  const guideTitle = t('Editor guide', '编辑器使用指南')
  const {chapterNav,manual} = handbook({zh,t,esc,link,group,dir,base,path})
  const nav =
    group(t('Get started', '开发接入'), pages(['start', 'core', 'lite', 'studio', 'render', 'saving'])) +
    group(
      t('API reference', '接口查询'),
      link('api', t('All APIs', '全部接口'), rows.length) +
        topics.map((g) => link(g.id, g.title, g.items.length)).join(''),
    ) +
    group(t('Resources', '更多参考'), pages(['symbols', 'license'])) + chapterNav
  const ref = topics
    .map(
      (
        g,
      ) => `<section id="${g.id}" class="topic"><a href="#api">${names.api}</a> / ${g.items.length} ${t('APIs','项接口')} <h2>${g.title}</h2>
  ${g.items.map(([pkg, key, sig, label]) => `<article id="api-${key}" data-pkg="${pkg}"><h3><a href="#api-${key}">${key}</a></h3><div class="label"><small>${pkg}</small>${label}</div>${code('TypeScript', sig)}</article>`).join('')}</section>`,
    )
    .join('')
  const index = topics
    .map(
      (g) =>
        `<div class="group"><h3>${link(g.id, g.title)}</h3><div>${g.items.map(([, key, , label]) => `<a href="#api-${key}"><b>${key.replace('ScoreDocument.', '')}</b>${zh ? `<span>${label}</span>` : ''}</a>`).join('')}</div></div>`,
    )
    .join('')
  const install = ['core', 'react', 'studio']
    .map((n) => './voxsplit-score-' + n + '-' + version + '.tgz')
    .join(' ')
  const source = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${desc}">
<link rel="canonical" href="${base + path}">
<link rel="alternate" hreflang="en" href="${base + en}">
<link rel="alternate" hreflang="zh-CN" href="${base + cn}">
<link rel="alternate" hreflang="x-default" href="${base + en}">
<style>${css}</style></head><body>
<header><div><button id="menu" aria-controls="tree" aria-expanded="false" aria-label="${t('Menu', '目录')}">☰</button><a class="brand" href="#start">VoxSplit <span>Score SDK</span></a>
<button id="find" aria-label="${t('Search APIs', '搜索接口')}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><span>${t('Search APIs', '搜索接口')}</span><kbd>Ctrl K</kbd></button>
<nav><a href="/music">${t('Audio tools', '音频工具')} ↗</a><a id="language" lang="${zh ? 'en' : 'zh-CN'}" href="${zh ? en : cn}">${t('简体中文', 'English')}</a></nav></div></header>
<div class="layout"><aside id="tree">${nav}</aside><main>
<section id="start">
<div class="badges"><small class="eyebrow">${t('Developer guide', '开发指南')}</small><span>v${version}</span></div>
<h1>VoxSplit Score SDK</h1><p class="lead">${desc}</p>
<a href="#editor" class="manual-entry">${guideTitle} · ${t("Write your first two bars", "从第一首简谱开始")} →</a>
<div class="cards">
${card('core', t('Build your own UI on a MusicXML editing model.', '使用 MusicXML 编辑模型，自行设计界面。'), 'Apache-2.0')}
${card('lite', t('Embed a lightweight numbered notation editor.', '在现有页面中嵌入轻量简谱编辑器。'), 'Apache-2.0')}
${card('studio', t('Edit and preview 15 score types with a full toolbar.', '使用完整工具栏，编辑和预览 15 种谱型。'), t('Separate license', '独立授权'))}
</div>
<h2>${names.start}</h2><p>${t('This is a preview release. The packages are not on the public npm registry. The examples below require the SDK source or local installation archives.', '当前为预览版，尚未在 npm 公开发布。下列示例需要 SDK 源码或本地安装包。')}</p>
<h3>${t('1. Build the archives', '1. 生成安装包')}</h3><p>${t('From the SDK repository root, use Node 24, npm 11 and Chrome on macOS or Playwright Chromium on Linux. The tests create package archives in', '在 SDK 仓库根目录使用 Node 24 和 npm 11，macOS 需安装 Chrome，Linux 需安装 Playwright Chromium。测试脚本会将安装包写入')} <code>artifacts/</code>。</p>${code('Terminal', 'npm ci\nnpm test')}
<h3>${t('2. Install in your project', '2. 在你的项目中安装')}</h3><p>${t('Copy the three .tgz files to the app root. For Core alone install only the first archive. Lite needs the first two archives and React 19. Studio requires all three plus React and React DOM 19.', '将三个 .tgz 文件复制到应用根目录。仅接入 Core 时安装第一个包即可。Lite 需要前两个包和 React 19。Studio 需要三个包及 React 和 React DOM 19。')}</p>
${code('Terminal · Studio', 'npm install react@19 react-dom@19\nnpm install ' + install)}
<p>${t('Keep package versions aligned. Run the editor in a browser. For server-rendered apps, load the editor only on the client.', '三个包保持同一版本。编辑器依赖浏览器环境，服务端渲染框架请在客户端加载。')}</p></section>
${section('core', `<p>${t('Core has no runtime dependencies. Create an empty document, change its title and reopen it. Execute commands through a separate History for each open document.', 'Core 没有运行时依赖。下面演示新建空谱、修改标题和重新读取。每个文档使用独立的 History 执行命令。')}</p>${code('TypeScript', snippets('core')[0].replaceAll('练习页', t('Practice', '练习页')))}<p>${t('After parsing XML again, reacquire note and measure IDs. Use history.subscribe to observe execution, undo and redo.', '重新解析 XML 后请重新取得音符和小节 ID。可用 history.subscribe 监听执行、撤销和重做。')}</p>`)}
${section('lite', `<p>${t('Use Lite for single-part numbered notation in C. Import its CSS and give the container a height. Use Studio for staff notation, tablature or percussion.', 'Lite 适合 C 调单声部简谱。需导入样式并设置容器高度。五线谱、六线谱和打击乐请使用 Studio。')}</p>${code('React · TSX', snippets('react')[0])}`)}
${section('studio', `<p>${t('This example opens an empty piano grand staff. Replace the local save handler with your own persistence layer. Set a new React key when changing documents.', '以下示例打开空白钢琴大谱表。实际项目可将本机保存替换为自己的存储服务。切换文档时请设置新的 React key。')}</p>${code('React · TSX', snippets('studio')[0])}`)}
${section('render', `<p>${t('The optional /render entry uses the Studio renderer. Pass trusted MusicXML to renderScoreSvg to get SVG text, width and height. Use an image URL to display it. Do not inject untrusted XML into HTML.', '可选的 /render 入口复用 Studio 渲染器。向 renderScoreSvg 传入可信 MusicXML，取得 SVG 文本、宽度和高度。建议通过图片 URL 展示，切勿将不可信 XML 插入 HTML。')}</p>${code('TypeScript', snippets('studio')[1])}<p>${t('Mount into a connected, empty element. Call snapshot() for the current view and dispose() from this example before removing the host. The adapter still requires React 19 and React DOM 19.', '挂载容器需为空且已加入页面。用 snapshot() 获取当前视图，移除容器前调用示例中的 dispose()。该适配器仍需 React 19 和 React DOM 19。')}</p>`)}
${section('saving', `<ul><li><code>onChange</code> ${t('receives the current XML. Avoid a network round trip for every edit.', '接收当前 XML。避免每次修改都触发网络保存。')}</li><li><code>onSave</code> ${t('may return a Promise. Throw or reject on failure to keep the document open. Protect unsaved changes on page reload in the host.', '支持 Promise。失败时抛出异常或拒绝 Promise，编辑器将保留当前文档。宿主应自行处理刷新时的未保存提醒。')}</li><li><code>onImport / onNew</code> ${t('let the host assign a new document ID after saving the current file.', '用于保存原稿后由宿主为导入或新建的乐谱分配新 ID。')}</li><li>${t('Studio accepts files up to 8 MB. Keep originals. Other applications may drop custom MusicXML fields. Use trusted files and restrict external image sources.', 'Studio 导入上限为 8 MB。其他软件可能忽略 MusicXML 扩展字段，请保留原稿。仅接受可信文件，并限制外部图片来源。')}</li></ul>`)}
${section(
  'api',
  `<p>${t('Browse by category or search by name and type signature. Methods that return Command must be executed before the document changes.', '按分类浏览，或搜索用途、名称和类型签名。返回 Command 的方法需执行命令后才会改变文档。')}</p>${search(
    'api',
    [
      ['', t('All packages', '全部包')],
      ['core', 'Core'],
      ['react', 'React Lite'],
      ['studio', 'Studio'],
    ],
    t('Package', '选择包'),
    t('Search methods or properties, e.g. onSave', '搜索用途、方法或签名，例如「保存」'),
  )}<div id="directory">${index}</div>`,
)}
${ref}
${section(
  'symbols',
  `<p>${t('Choose a template to see the available groups and identifiers. Select a note in Studio, then open Marks and choose a group. Availability depends on the active instrument.', '按模板查询可用分类和标识。请先选中音符，再打开「记号」选择分类。可用记号会随当前乐器变化。')}</p>${search(
    'symbols',
    (zh ? labels : english).map((n, i) => [i, n]),
    t('Score type', '谱型'),
    t('Search a symbol or ID', '查找记号或标识'),
  )}`,
)}
${section('license', `<p>${t('Core and React Lite use Apache-2.0. Studio, including /render, has separate source-available terms. Under the draft, personal use and development are free. Production use exceeding 1,000 unique monthly active users per product for two consecutive calendar months triggers a 30-day grace period to obtain an annual license. Refer to each package’s LICENSE and your agreement.', 'Core 和 React Lite 使用 Apache-2.0。Studio 及其 /render 入口采用独立源码许可。按当前草案，个人自用与开发测试免费。同一产品连续两个自然月的去重月活人数都超过 1,000 时，有 30 天宽限期办理年度授权。请以各包的 LICENSE 和双方协议为准。')}</p><p>${t('The SDK does not automatically upload usage. With productId and onUsage configured, the host receives product, hostname and month. Deduplicate users on your server and report monthly totals only. Never put reporting secrets in browser code.', 'SDK 默认不上传用量。配置 productId 和 onUsage 后，宿主收到产品、主机名和月份。请在自己的服务端去重，仅提供月度汇总，勿将上报密钥放入浏览器。')}</p>`)}
${manual}
<nav id="pager"></nav><footer>VoxSplit Score · v${version} · <a href="mailto:contact@voxsplit.com">contact@voxsplit.com</a></footer></main><nav class="right"><strong>${t('On this page', '本页内容')}</strong><div id="toc"></div></nav></div>
<script type="application/json" id="reference">${json}</script><script>${js}</script></body></html>`.replace(
    'artifacts/</code>。',
    zh ? 'artifacts/</code>。' : 'artifacts/</code>.',
  )
  if (!zh)
    assert(!/[\u4e00-\u9fff]/.test(source.replace(js, '').replace('简体中文', '')), 'Untranslated English text')
  const dest = join(dir, path + '.html')
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, source + '\n')
}
