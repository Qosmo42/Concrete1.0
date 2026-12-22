import { useState } from 'react'

interface SharePanelProps {
  title: string
  xml: string
  onClose: () => void
}

const STORAGE_KEY = 'scorefold-shared-scores'

interface SharedScore {
  id: string
  title: string
  xml: string
  createdAt: number
  updatedAt: number
}

export default function SharePanel({ title, xml, onClose }: SharePanelProps) {
  const [shareId, setShareId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [status, setStatus] = useState('')

  const list = (): SharedScore[] => {
    try {
      const rows = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
      return Array.isArray(rows) ? rows : []
    } catch {
      return []
    }
  }
  const store = (rows: SharedScore[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rows))
      setStatus('')
      return true
    } catch {
      setStatus('无法写入浏览器存储，请检查剩余空间与站点权限。')
      return false
    }
  }

  const enableShare = () => {
    const id = shareId || `s${Date.now().toString(36)}`
    const all = list()
    const existing = all.find((s) => s.id === id)
    const next: SharedScore = {
      id,
      title,
      xml,
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now(),
    }
    if (!store(existing ? all.map((s) => (s.id === id ? next : s)) : [...all, next])) return
    setShareId(id)
  }

  const updateShare = () => {
    if (!shareId) return
    const all = list()
    if (!store(all.map((s) => (s.id === shareId ? { ...s, xml, title, updatedAt: Date.now() } : s)))) return
    setStatus('分享内容已更新')
  }

  const disableShare = () => {
    if (!shareId) return
    if (!store(list().filter((s) => s.id !== shareId))) return
    setShareId(null)
    setStatus('已关闭分享')
  }

  const url = shareId ? `${window.location.origin}${window.location.pathname}#share=${shareId}` : ''
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setStatus('请选中链接并手动复制')
    }
  }

  return (
    <div className="share-panel">
      <div className="share-head">
        <strong>分享曲谱</strong>
        <button onClick={onClose}>关闭</button>
      </div>
      {!shareId ? (
        <button onClick={enableShare}>生成分享链接</button>
      ) : (
        <>
          <p>分享链接（仅当前浏览器有效）：</p>
          <div className="share-url">
            <input readOnly value={url} onClick={(e) => e.currentTarget.select()} />
            <button onClick={copy}>{copied ? '已复制' : '复制'}</button>
          </div>
          <div className="share-actions">
            <button onClick={updateShare}>更新分享内容</button>
            <button onClick={disableShare}>撤销分享</button>
          </div>
        </>
      )}
      {status && <p className="share-status">{status}</p>}
      <p className="share-note">链接仅适用于当前浏览器的本地存储。跨设备请导出 MusicXML。</p>
    </div>
  )
}
