import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { compare } from '../tests/studio/baseline.mjs'
const root = 'artifacts/studio/'
const read = (file) => JSON.parse(readFileSync(root + file + '.json'))
const availability = read('visibility/availability')
const score = read('score/results')
const tools = read('tools/tool-results')
const marks = read('marks/marks')
for (const [name, rows] of Object.entries({ score, tools, marks })) compare(name, rows)
const layout = read('layout/layout')
const preview = read('preview/layout')
const exportsByKind = read('font-export/font-export')
const labels =
  '简谱 功能简谱 和弦谱 吉他指弹谱 吉他弹唱谱 电吉他谱 尤克里里谱 贝斯谱 单行五线谱 钢琴大谱表 架子鼓谱 锣鼓谱 锣鼓合奏 非洲鼓谱 手碟谱'.split(
    ' ',
  )
const views = {
  'workspace/': '工作台',
  'score/': '连音点选',
  'layout/': '多行歌词',
  'preview/390-': '390 px',
  'preview/1024-': '1024 px',
  'preview/1680-': '1680 px',
}
const entries = exportsByKind.map(({ kind, ok }, i) => {
  const groups = marks.filter((m) => m.kind === kind)
  const shots = Object.keys(views).map((prefix) => prefix + kind + '.png')
  assert.ok(shots.every((s) => existsSync(root + s)))
  const counts = [
    Object.keys(score).filter((k) => k.startsWith(kind + ':')).length,
    tools.filter((t) => t.i === i).length / 2,
    availability.find(row => row.kind === kind).groups.join('、') || '专用和弦页',
    groups.length || '—',
    layout.filter((x) => x.kind === kind).length,
    preview.filter((x) => x.kind === kind).length,
    ok ? '通过' : '异常',
  ]
  return (
    '<tr><th>' +
    labels[i] +
    '</th>' +
    counts.map((x) => '<td>' + x + '</td>').join('') +
    '<td>' +
    shots.map((s, j) => '<a href="' + s + '" data-shot>' + Object.values(views)[j] + '</a>').join(' ') +
    '</td></tr>'
  )
})
const states = {}
for (const t of tools) states[t.state] = (states[t.state] || 0) + 1
const statuses = Object.entries(states)
  .map(([s, n]) => s + ' ' + n)
  .join(' · ')
const panels = {
  numbered: '简谱编辑', grand: '大谱表编辑', typing: '电脑键盘', chords: '和弦',
  marks: '民乐记号', type: '分类字体', files: '文件菜单', settings: '曲谱设置', layout: '排版',
  'mobile-tuplet': '手机多连音', 'mobile-fit': '适应宽度',
}
const controls = Object.entries(panels)
  .filter(([key]) => existsSync(root + 'controls/' + key + '.png'))
  .map(([key, label]) => '<a href="controls/' + key + '.png" data-shot>' + label + '</a>')
  .join(' ')
const html = `<!doctype html><html lang="zh"><meta charset=utf-8><meta name="viewport" content="width=device-width"><title>VoxSplit Score · Studio 验收</title>
<style>
body{max-width:1280px;margin:auto;padding:32px 4%;color:#173b37;background:#f2f6f4;font:15px/1.6 system-ui}h1{margin-bottom:4px}b,a{color:#006a5b}a{display:inline-block;margin-right:10px;text-decoration:underline;text-underline-offset:3px}section{overflow:auto;background:white;border:1px solid #dee8e4;border-radius:12px}table{font-size:14px;border-collapse:collapse;white-space:nowrap;width:100%}td,th{padding:9px;text-align:left;border-bottom:1px solid #e7efec}thead{background:#173e38;color:white}tbody tr:hover{background:#e6f2ec}dialog{border:0;border-radius:8px;padding:16px;max-width:94vw}dialog::backdrop{background:#0e3337b0}img{display:block;max-width:88vw;max-height:80vh;margin-top:8px}button{float:right}
</style>
<b>VOXSPLIT SCORE / STUDIO</b><h1>独立编辑器验收记录</h1>
<p>保留入口的历史校验通过 · ${Object.keys(score).length} 组编辑 · ${tools.length} 次工具栏探测 · ${marks.length} 次记号操作。点击截图查看细节。</p>
<p>${controls}</p>
<section><table><thead><tr><th>谱种</th><th>编辑</th><th>历史工具探测项</th><th>可见分类</th><th>记号入口</th><th>排版</th><th>预览</th><th>导出</th><th>截图</th></tr></thead><tbody>${entries.join('')}</tbody></table></section>
<p>节奏音符改由谱种专项用例检查。其余历史工具分别以选区与空谱探测。观测状态为 ${statuses}。和弦谱单独验收。跨谱种的记号会重复计数，合计 ${new Set(marks.flatMap((m) => m.ids)).size} 个标识。导出检查包含 PNG、PDF 和模拟打印。</p>
<p>结构化比较覆盖校验摘要中的字段。视觉检查覆盖文字、间距和包围框，仍需人工评估字体替代、专用记号和各设备的实际效果。</p>
<a href="results.json">全套测试状态</a><a href="tools/tool-results.json">工具栏记录</a><a href="marks/marks.json">记号记录</a><a href="score/results.json">编辑记录</a>
${existsSync(root + 'symbols/catalog.png') ? '<a href="symbols/catalog.png">记号总览</a>' : ''}
<dialog><button>关闭</button><strong></strong><img alt="曲谱验收截图"></dialog>
<script>const d=document.querySelector('dialog');d.querySelector('button').onclick=()=>d.close();document.querySelectorAll('[data-shot]').forEach(a=>a.onclick=e=>{e.preventDefault();d.querySelector('strong').textContent=(a.closest('tr')?.querySelector('th')?.textContent||'工作台')+' · '+a.textContent;d.querySelector('img').src=a.href;d.showModal()})</script></html>`
writeFileSync(root + 'index.html', html)
console.log(statuses)
