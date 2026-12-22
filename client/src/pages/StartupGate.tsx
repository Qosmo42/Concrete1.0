import { invoke } from '@tauri-apps/api/core'
import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { blockedMessage } from '../domain/runtime'
import type { StartupStatus } from '../domain/runtime'

const unavailableStatus: StartupStatus = {
  mode: 'invalid',
  authorization: 'integrity_failed',
  business_allowed: false,
  message: '无法完成客户端启动校验。',
}

type StartupGateProps = {
  children: ReactNode
}

export function StartupGate({ children }: StartupGateProps) {
  const [status, setStatus] = useState<StartupStatus | null>(null)

  const refreshStatus = useCallback(async () => {
    try {
      const next = await invoke<StartupStatus>('get_startup_status')
      setStatus(next)
    } catch {
      setStatus(unavailableStatus)
    }
  }, [])

  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

  useEffect(() => {
    if (status?.mode !== 'usb_license') return undefined
    const timer = window.setInterval(() => void refreshStatus(), 2_000)
    return () => window.clearInterval(timer)
  }, [refreshStatus, status?.mode])

  useEffect(() => {
    const handleFocus = () => void refreshStatus()
    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [refreshStatus])

  if (!status) {
    return (
      <section className="page">
        <div className="placeholder">正在校验客户端授权…</div>
      </section>
    )
  }

  if (status.mode === 'dev_local') return <>{children}</>

  if (!status.business_allowed) {
    return (
      <section className="page startup-blocked-page">
        <h1>客户端已阻断</h1>
        <p>{blockedMessage(status)}</p>
        <p className="hint-text">将仅在重新检测到原授权 U 盘并完成校验后恢复业务。</p>
        <div className="action-links">
          <button type="button" onClick={() => void refreshStatus()}>重新校验</button>
          <Link to="/diagnostics">打开本地诊断</Link>
        </div>
      </section>
    )
  }

  return <>{children}</>
}
