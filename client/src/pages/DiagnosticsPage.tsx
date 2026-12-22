import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

type Diagnostics = {
  runtime_mode: string
  authorization: string
  business_allowed: boolean
  client_version: string
  service: string
  worker: string
  database: string
  pgvector: string
  data_directory: string
  asr: string
  model: string
}

type DiagnosticsField = {
  label: string
  key: keyof Diagnostics
}

const fields: DiagnosticsField[] = [
  { label: '运行模式', key: 'runtime_mode' },
  { label: '授权状态', key: 'authorization' },
  { label: '客户端版本', key: 'client_version' },
  { label: '服务端', key: 'service' },
  { label: 'Worker', key: 'worker' },
  { label: '数据库', key: 'database' },
  { label: 'pgvector', key: 'pgvector' },
  { label: '数据目录', key: 'data_directory' },
  { label: 'ASR', key: 'asr' },
  { label: '模型', key: 'model' },
]

export function DiagnosticsPage() {
  const [data, setData] = useState<Diagnostics | null>(null)
  const [error, setError] = useState('')
  const [copyMessage, setCopyMessage] = useState('')

  const load = useCallback(async () => {
    try {
      const next = await invoke<Diagnostics>('get_diagnostics')
      setData(next)
      setError('')
    } catch {
      setError('无法读取诊断信息。')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function copy() {
    if (!data || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2))
      setCopyMessage('脱敏诊断结果已复制。')
    } catch {
      setCopyMessage('复制失败，请检查系统剪贴板权限。')
    }
  }

  return (
    <section className="page diagnostics-page">
      <div className="page-heading-actions">
        <div>
          <h1>本地诊断</h1>
          <p>仅展示脱敏状态；不包含密钥、Token、完整硬件标识或业务正文。</p>
        </div>
        <Link className="return-to-app-link" to="/">
          返回应用
        </Link>
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
          <button type="button" onClick={() => void load()}>
            重试
          </button>
        </div>
      )}

      {data && (
        <>
          <dl className="detail-grid">
            {fields.map((field) => (
              <div key={field.key}>
                <dt>{field.label}</dt>
                <dd>{String(data[field.key])}</dd>
              </div>
            ))}
          </dl>
          <button type="button" onClick={() => void copy()}>
            复制脱敏诊断结果
          </button>
          {copyMessage && <p className="hint-text">{copyMessage}</p>}
        </>
      )}
    </section>
  )
}
