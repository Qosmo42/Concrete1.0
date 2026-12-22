import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import './developers.css'
import { labels } from './labels.js'
import { scoreKinds } from '@voxsplit/score-core'
import reference from './reference.json'

const options = [
  [
    'Core',
    '把乐谱编辑接入自己的界面',
    '浏览器 DOM · 无运行时依赖',
    'Apache-2.0',
    `import { ScoreDocument, History, newScoreXml }
  from '@voxsplit/score-core'

const score = ScoreDocument.fromXML(newScoreXml('jianpu'))
const history = new History()
history.execute(score.setScoreInfo({ title: '练习页' }))
history.undo()
const xml = score.toXML()`,
  ],
  [
    'React Lite',
    '在页面内嵌入轻量简谱',
    'React 19 · 单声部简谱',
    'Apache-2.0',
    `import { ScoreEditor } from '@voxsplit/score-react'
import '@voxsplit/score-react/style.css'

export function Editor() {
  return <div style={{height: '100dvh'}}>
    <ScoreEditor />
  </div>
}`,
  ],
  [
    'Studio',
    '打开完整制谱工作台',
    'React 19 · 15 种谱型',
    'Studio 独立许可',
    `import Studio from '@voxsplit/score-studio'
import { newScoreXml } from '@voxsplit/score-core'
import '@voxsplit/score-studio/style.css'

export function Editor() {
  return <Studio initialXml={newScoreXml('grand')}
    onSave={xml => localStorage.setItem('draft', xml)}
    onClose={() => history.back()} />
}`,
  ],
]
function Directory() {
  const [kind, select] = useState(0)
  const [filter, setFilter] = useState('')
  const [api, setApi] = useState('')
  const [scope, setScope] = useState('')
  const matches = (row, q) => row.join(' ').toLowerCase().includes(q.trim().toLowerCase())
  const marks = reference.marks[kind].filter((row) => matches(row, filter))
  const methods = reference.rows.filter((row) => (!scope || row[0] === scope) && matches(row, api))
  return (
    <div className="directory">
      <section id="symbols">
        <small>01　/　使用手册</small>
        <h2>按谱型查找记号</h2>
        <div className="filters">
          <select
            aria-label="谱型"
            value={kind}
            onChange={(e) => {
              select(Number(e.target.value))
              setFilter('')
            }}
          >
            {labels.map((label, i) => (
              <option key={label} value={i}>
                {label}
              </option>
            ))}
          </select>
          <input
            aria-label="查找记号"
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="输入记号名、分类或标识"
          />
          <a href={'?new=' + scoreKinds[kind]}>新建{labels[kind]} ↗</a>
        </div>
        {kind === 2 ? (
          <p>点选拍格后在「和弦」选择根音和类型。通过「旋律」添加旋律层，通过「着色」标识段落。</p>
        ) : (
          <>
            <p>
              先选中音符，打开「记号」，再选择下方分类和记号。点击谱面上的记号可调整样式或删除。当前匹配{' '}
              {marks.length} 项。
            </p>
            <div className="results" tabIndex={0}>
              {marks.map(([group, id, label]) => (
                <div key={group + id}>
                  <span>{group}</span>
                  <b>{label}</b>
                  <code>{id}</code>
                </div>
              ))}
              {!marks.length && <p>此谱型下找不到该记号。试试其他谱型或简称。</p>}
            </div>
          </>
        )}
        <details>
          <summary>快捷键与多选</summary>
          <p>
            默认 A S D F G H J 对应 1 至 7 级。数字 1 至 5 选择全音符至十六分音符，0 是休止符。Shift
            加点选可多选。左右方向键移动选区，Tab 跳到下一小节。Ctrl 或 ⌘ 配合 S 保存，配合 Z 撤销。
          </p>
        </details>
        <details>
          <summary>歌词、排版与导出</summary>
          <p>
            从「文本」进入歌词编辑，在「设置」增减歌词行。在「排版」调整行距、字体、每行小节数和分页。用 MusicXML
            保留可编辑版本，用 PDF 检查页码和纸张。外部软件可能忽略扩展记号。
          </p>
        </details>
      </section>
      <section id="api">
        <small>02　/　开发参考</small>
        <h2>API 与类型索引</h2>
        <div className="filters">
          <select aria-label="选择包" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">全部包</option>
            <option value="core">Core</option>
            <option value="react">React Lite</option>
            <option value="studio">Studio</option>
          </select>
          <input
            aria-label="查找接口"
            type="search"
            placeholder="方法、参数或类型，如 onSave"
            value={api}
            onChange={(e) => setApi(e.target.value)}
          />
          <b>{methods.length} 项</b>
        </div>
        <p>
          由当前版本的 TypeScript 声明生成。返回 Command 的操作交给 History.execute 执行。渲染和挂载函数由 Studio
          的 /render 子入口导出。
        </p>
        <div className="results methods" tabIndex={0}>
          {methods.map(([pkg, key, signature]) => (
            <div key={pkg + key}>
              <span>{pkg}</span>
              <b>{key}</b>
              <code>{signature}</code>
            </div>
          ))}
          {!methods.length && <p>没有匹配的接口。</p>}
        </div>
      </section>
    </div>
  )
}
function Guide() {
  React.useEffect(() => {
    const section = document.getElementById(location.hash.slice(1))
    if (section instanceof HTMLDetailsElement) section.open = true
    section?.scrollIntoView()
  }, [])
  const [i, choose] = useState(2)
  const [hint, setHint] = useState('复制代码')
  const [name, title, info, license, code] = options[i]
  return (
    <main>
      <header>
        <b>
          <i>≡</i> VoxSplit Score
        </b>
        <a href="./">乐谱工作台 ↗</a>
      </header>
      <nav>
        <a href="#symbols">记号与快捷键</a>
        <a href="#api">API 索引</a>
        <a href="#terms">授权规则</a>
        <a href="https://www.voxsplit.com/zh-CN/developers/score">官网文档 ↗</a>
        <a href="https://www.voxsplit.com/developers/score">English ↗</a>
      </nav>
      <section>
        <small>声分宝·乐谱　/　开发者指南　·　LOCAL ALPHA</small>
        <h1>为你的产品加入乐谱编辑</h1>
        <p>选择接入方式，查看最小示例。当前版本使用本地安装包，曲谱由你的应用保存。</p>
      </section>
      <div className="options">
        {options.map(([key, label, sub], n) => (
          <button
            key={key}
            aria-pressed={i === n}
            onClick={() => {
              choose(n)
              setHint('复制代码')
            }}
          >
            <strong>{key}</strong>
            {label}
            <span>{sub}</span>
          </button>
        ))}
      </div>
      <article>
        <div>
          <b>
            {name}　/　{license}
          </b>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(code)
                setHint('已复制')
              } catch {
                setHint('请手动选择代码')
              }
            }}
          >
            {hint}
          </button>
        </div>
        <pre>
          <code>{code}</code>
        </pre>
      </article>
      <h2>{title}</h2>
      <p>
        在 SDK 根目录运行 <code>npm ci</code> 和 <code>npm test</code>，从 artifacts 目录安装{' '}
        {['Core 包', 'Core 和 React 两个包', 'Core、React 和 Studio 三个包'][i]}。将示例放在浏览器端运行。
        {i === 2 ? 'Studio 当前适合单实例全屏使用。保存失败时请抛出异常或拒绝 Promise。' : ''}
      </p>
      <Directory />
      <details id="terms">
        <summary>个人与企业怎样选择授权？</summary>
        <p>
          Core、React Lite 使用 Apache-2.0，无人数门槛。Studio 个人自用和开发测试免费。生产产品连续两个月超过 1,000
          月活用户后有 30 天办理年费授权。条款为发布前草案。
        </p>
      </details>
      <details>
        <summary>用户的曲谱和用量数据如何处理？</summary>
        <p>
          工作台使用本地存储，清理浏览器数据前请导出 MusicXML。SDK 默认不发送用量信息。Studio
          支持由集成方在服务端跨域去重并提供月度汇总。详见 docs/licensing.md。
        </p>
      </details>
      <footer>杨树云科技（深圳）有限责任公司　·　VoxSplit Score</footer>
    </main>
  )
}
createRoot(document.querySelector('#root')).render(<Guide />)
