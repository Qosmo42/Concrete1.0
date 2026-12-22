import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ScoreDocument, newScoreXml, scoreKinds } from '@voxsplit/score-core'
import { labels } from './labels.js'
import './home.css'

function Home() {
  const [kind, pick] = useState('grand')
  const [preview, setPreview] = useState(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let stale = false
    let url
    setError(false)
    setPreview(null)
    async function load() {
      const [renderer] = await Promise.all([
        import('@voxsplit/score-studio/render'),
        import('@voxsplit/score-studio/style.css'),
      ])
      if (stale) return
      const doc = ScoreDocument.fromXML(newScoreXml(kind, 8))
      doc.setScoreInfo({ title: labels[scoreKinds.indexOf(kind)] }).execute()
      const { xml } = await renderer.renderScoreSvg(doc.toXML())
      if (stale) return
      url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
      setPreview(url)
    }
    load().catch(() => {
      if (!stale) setError(true)
    })
    return () => {
      stale = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [kind])
  return (
    <div className="vs-site">
      <header>
        <a href="?home">
          <i>≡</i> VoxSplit Score
        </a>
        <nav>
          <a href="?developers">开发文档</a>
          <a href="./">工作台 ↗</a>
        </nav>
      </header>
      <main>
        <div className="vs-intro">
          <small>声分宝 · 乐谱　 /　浏览器编辑器</small>
          <h1>
            用熟悉的谱式
            <br />
            记录音乐
          </h1>
          <p>从简谱、六线谱到钢琴大谱表。在浏览器中编辑、排版，导出 MusicXML 和 PDF。</p>
          <div className="vs-links">
            <a href={'?new=' + kind}>开始制谱 ↗</a>
            <a href="?developers#api">查阅 API</a>
          </div>
        </div>
        <div className="vs-show">
          <div>
            <strong>实时谱面</strong>
            <select aria-label="切换预览谱型" value={kind} onChange={(e) => pick(e.target.value)}>
              {scoreKinds.map((k, i) => (
                <option key={k} value={k}>
                  {labels[i]}
                </option>
              ))}
            </select>
          </div>
          <section>
            {preview ? (
              <img src={preview} alt={labels[scoreKinds.indexOf(kind)] + '空谱预览'} />
            ) : (
              <p role="status">{error ? '预览加载失败，请刷新后重试' : '正在排版…'}</p>
            )}
          </section>
          <div>
            <span>08 小节　·　空白模板</span>
            <a href={'?new=' + kind}>用此模板新建 →</a>
          </div>
        </div>
      </main>
      <aside>
        <h2>选择适合你的接入方式</h2>
        <a href="?developers">查看示例 →</a>
      </aside>
      <div className="vs-cards">
        <section>
          <small>01　/　Apache-2.0</small>
          <h3>Core</h3>保留自己的界面，接入乐谱模型、编辑命令与撤销历史。
        </section>
        <section>
          <small>02　/　Apache-2.0</small>
          <h3>React Lite</h3>在已有页面中加入轻量简谱编辑。<a href="?lite">体验轻量版 ↗</a>
        </section>
        <section>
          <small>03　/　社区及商业许可</small>
          <h3>Studio</h3>完整编辑器与独立 SVG 渲染。<a href="?developers#terms">查看千人免费额度 →</a>
        </section>
      </div>
      <footer>杨树云科技（深圳）有限责任公司　·　VoxSplit Score　·　本地试用版</footer>
    </div>
  )
}
createRoot(document.getElementById('root')).render(<Home />)
