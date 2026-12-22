import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ErrorNotice } from '../components/PageFeedback'
import { mayAccessDevLogin } from '../domain/runtime'
import type { RuntimeMode } from '../domain/runtime'

type DevSession = {
  user_id: string
  username: string
  role: string
  expires_at: string
}

function errorMessage(reason: unknown) {
  const message = String(reason)
  if (message.includes('LOCKED') || message.includes('423')) return '账号暂时锁定，请稍后重试。'
  if (message.includes('401') || message.includes('DEV_AUTH_FAILED')) return '用户名或密码无效。'
  return '登录服务暂不可用，请稍后重试。'
}

export function DevLoginPage({ mode }: { mode: RuntimeMode }) {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [session, setSession] = useState<DevSession | null>(null)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const restore = useCallback(async () => {
    try {
      const next = await invoke<DevSession>('dev_local_session')
      setSession(next)
      setError('')
    } catch {
      setSession(null)
    }
  }, [])

  useEffect(() => {
    if (mode === 'dev_local') void restore()
  }, [mode, restore])

  if (!mayAccessDevLogin(mode)) return <Navigate to="/diagnostics" replace />

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!username.trim() || !password || submitting) return
    setSubmitting(true)
    setError('')
    try {
      const authenticated = await invoke<DevSession>('dev_local_login', {
        username: username.trim(),
        password,
      })
      setPassword('')
      setSession(authenticated)
      navigate('/dashboard', { replace: true })
    } catch (reason) {
      setPassword('')
      setError(errorMessage(reason))
    } finally {
      setSubmitting(false)
    }
  }

  async function logout() {
    try {
      await invoke('dev_local_logout')
    } finally {
      setPassword('')
      setSession(null)
    }
  }

  return (
    <section className="page dev-login-page">
      <h1>本地开发登录</h1>
      <p>仅在 dev_local 模式下可用。密码和会话令牌不会写入前端日志或本地持久化。</p>

      {error && <ErrorNotice message={error} onRetry={() => void restore()} />}

      {session ? (
        <div className="empty-state">
          <p>已登录：{session.username}</p>
          <p className="hint-text">会话到期：{session.expires_at}</p>
          <button type="button" onClick={() => void logout()}>退出登录</button>
        </div>
      ) : (
        <form className="candidate-editor" onSubmit={login}>
          <label>
            用户名
            <input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
          </label>
          <label>
            密码
            <input autoComplete="current-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <button type="submit" disabled={submitting || !username.trim() || !password}>
            {submitting ? '登录中…' : '登录'}
          </button>
        </form>
      )}
    </section>
  )
}
