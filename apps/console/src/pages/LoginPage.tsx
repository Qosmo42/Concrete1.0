import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bot, Lock } from 'lucide-react';
import { apiFetch, setStoredToken } from '../lib/api';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isLocalDev =
    typeof window !== 'undefined' &&
    (window.location.hostname === '127.0.0.1' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '[::1]');
  const [username, setUsername] = useState(isLocalDev ? 'admin' : '');
  const [password, setPassword] = useState(isLocalDev ? 'admin' : '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      setStoredToken(res.token);
      const next = searchParams.get('next');
      navigate(next && next.startsWith('/') ? next : '/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: 'var(--color-wash)',
        padding: 20,
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="panel"
        style={{ width: '100%', maxWidth: 400, padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="brand-icon">
            <Bot size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 18 }}>猎看Agent客服系统</h1>
            <div style={{ fontSize: 12, color: 'var(--color-faint)' }}>AIChat</div>
          </div>
        </div>

        <div>
          <label className="field-label">管理员用户名</label>
          <input
            className="input"
            type="text"
            autoComplete="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="admin"
          />
        </div>

        <div>
          <label className="field-label">登录密码</label>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="请输入登录密码"
          />
        </div>

        {error && (
          <div
            style={{
              background: '#FFF1F0',
              border: '1px solid #FFCCC7',
              color: '#CF1322',
              padding: '8px 10px',
              borderRadius: 8,
              fontSize: 12,
            }}
          >
            {error}
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={loading} style={{ justifyContent: 'center', height: 38 }}>
          <Lock size={14} /> {loading ? '正在登录...' : '登录管理后台'}
        </button>

        {isLocalDev && (
          <div style={{ fontSize: 11.5, color: 'var(--color-faint)', lineHeight: 1.5 }}>
            本地开发默认账号：<code>admin</code> / <code>admin</code>（生产环境请通过 <code>.env</code> 配置强口令）
          </div>
        )}
      </form>
    </div>
  );
}
