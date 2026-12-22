import React, { useEffect, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { newScoreXml, ScoreDocument, scoreKinds } from '@voxsplit/score-core'
import './workspace.css'

const Studio = lazy(async () => {
  const [module] = await Promise.all([
    import('@voxsplit/score-studio'),
    import('@voxsplit/score-studio/style.css'),
  ])
  return module
})
import { labels } from './labels.js'
const glyphs = ['1', 'Ⅰ', 'C', '6', '6+', '⚡', '4', 'B', '𝄞', '𝄢', '×', '锣', '合', 'R', '◎']
const storage = 'scorefold.library.v1'
function load(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
function Workspace() {
  const [files, setFiles] = useState(() => load(storage))
  const [entry, setEntry] = useState(null)
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)
  function open(xml, id = crypto.randomUUID(), readonly = false) {
    try {
      const d = ScoreDocument.fromXML(xml)
      const notation = d.partsList()[0].notation
      setEntry({ id, xml, notation, readonly })
      setTitle('')
      setDirty(false)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }
  useEffect(() => {
    const kind = new URLSearchParams(location.search).get('new')
    if (!location.hash && scoreKinds.includes(kind)) {
      open(newScoreXml(kind))
      history.replaceState(null, '', location.pathname)
      return
    }
    const id = location.hash.match(/^#share=(.+)$/)?.[1]
    if (id) {
      const item = load('scorefold-shared-scores').find((x) => x.id === id)
      if (item) open(item.xml, item.id, true)
      else setError('此链接只在生成它的浏览器内有效，或已被撤销。')
    }
  }, [])
  useEffect(() => {
    if (!dirty) return
    function warn(e) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  function persist(next) {
    try {
      localStorage.setItem(storage, JSON.stringify(next))
      setFiles(next)
      setDirty(false)
    } catch {
      throw Error('本地存储空间不足，请先导出 MusicXML')
    }
  }
  function save(xml) {
    const score = ScoreDocument.fromXML(xml).score
    const row = { id: entry.id, xml, title: score.title, kind: score.scoreType, when: Date.now() }
    persist([row, ...load(storage).filter((f) => f.id !== row.id)])
  }
  function close() {
    if (location.hash) history.replaceState(null, '', location.pathname)
    setEntry(null)
    setDirty(false)
  }
  if (entry)
    return (
      <Suspense fallback={<p className="sf-wait">正在加载乐谱编辑器…</p>}>
        <Studio
          key={entry.id}
          initialXml={entry.xml}
          initialNotation={entry.notation}
          onClose={close}
          onSave={entry.readonly ? undefined : save}
          onChange={dirty ? undefined : () => setDirty(true)}
          onNew={close}
          onImport={(xml) => open(xml)}
          readOnly={entry.readonly}
        />
      </Suspense>
    )
  return (
    <div className="sf-library">
      <header>
        <a href="?home" aria-label="VoxSplit Score 产品首页">
          <b>
            <i>≡</i> VoxSplit Score
          </b>
        </a>
        <nav>
          <a href="https://www.voxsplit.com/zh-CN/developers/score#editor" target="_blank" rel="noopener">使用指南</a>　<a href="?developers">开发者</a>　<a href="?lite">轻量简谱 ↗</a>
        </nav>
      </header>
      <main>
        <section className="sf-intro">
          <div>
            <small>乐谱工作台</small>
            <h1>新建曲谱</h1>
          </div>
          <label>
            打开本地文件
            <input
              hidden
              type="file"
              accept=".xml,.musicxml"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                try {
                  if (f.size > 8000000) throw Error('文件上限 8 MB')
                  open(await f.text())
                } catch (err) {
                  setError(err.message)
                }
              }}
            />
          </label>
        </section>
        {error && <p role="alert">{error}</p>}
        <input
          className="sf-name"
          aria-label="曲谱名称"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={100}
          placeholder="输入曲谱名称，或直接选择下方谱种"
        />
        <div className="sf-cards">
          {scoreKinds.map((kind, i) => (
            <button
              key={kind}
              data-kind={kind}
              onClick={() => {
                const doc = ScoreDocument.fromXML(newScoreXml(kind))
                if (title.trim()) doc.setScoreInfo({ title: title.trim() }).execute()
                open(doc.toXML())
              }}
            >
              <span>{glyphs[i]}</span>
              {labels[i]}
            </button>
          ))}
        </div>
        <h2>
          本机曲谱 <small>{files.length}</small>
        </h2>
        {!files.length && <p>保存的曲谱会留在当前浏览器中。重要作品请另行导出备份。</p>}
        {files.map((f) => (
          <div key={f.id} className="sf-file">
            <button onClick={() => open(f.xml, f.id)}>{f.title}</button>
            <small>
              {labels[scoreKinds.indexOf(f.kind)]} · {new Date(f.when).toLocaleString()}
            </small>
            <button
              onClick={() => {
                if (confirm('从本机删除《' + f.title + '》？')) {
                  try {
                    persist(load(storage).filter((x) => x.id !== f.id))
                  } catch (e) {
                    setError(e.message)
                  }
                }
              }}
            >
              删除
            </button>
          </div>
        ))}
      </main>
    </div>
  )
}
createRoot(document.querySelector('#root')).render(<Workspace />)
