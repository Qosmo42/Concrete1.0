import React, { useState } from 'react';
import { GraduationCap, Mail, Lock, KeyRound, ArrowLeft, Loader2 } from 'lucide-react';
import { api, StudentUser } from '../lib/api';

export function AuthScreen({ onLogin }: { onLogin: (token: string, user: StudentUser) => void }) {
  const [mode, setMode] = useState<'LOGIN' | 'FORGOT' | 'RESET'>('LOGIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/login', { email, password });
      onLogin(res.data.token, res.data.user);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      setInfo(res.data.resetCode ? `Reset code: ${res.data.resetCode}` : res.data.message);
      setMode('RESET');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Request failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { email, resetCode, newPassword });
      setInfo('Password reset! Please sign in.');
      setMode('LOGIN');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Reset failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-600 to-indigo-900 flex flex-col justify-center p-6 text-white">
      <div className="flex flex-col items-center mb-8">
        <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center mb-3 shadow-lg">
          <GraduationCap className="w-9 h-9 text-white" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Acadexa Student</h1>
        <p className="text-indigo-200 text-sm mt-1">Learn, Practice & Excel</p>
      </div>

      <div className="bg-white text-slate-900 rounded-3xl p-6 shadow-2xl">
        {mode !== 'LOGIN' && (
          <button onClick={() => setMode('LOGIN')} className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 mb-3">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Login
          </button>
        )}

        {error && <div className="mb-3 p-3 rounded-xl bg-red-50 text-red-700 text-xs">{error}</div>}
        {info && <div className="mb-3 p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs">{info}</div>}

        {mode === 'LOGIN' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <h2 className="text-lg font-bold">Student Sign In</h2>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Student Email" className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 text-sm" />
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 text-sm" />
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setMode('FORGOT')} className="text-xs font-medium text-indigo-600">
                Forgot Password?
              </button>
            </div>
            <button type="submit" disabled={loading} className="w-full py-3 rounded-2xl bg-indigo-600 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />} Sign In
            </button>
          </form>
        )}

        {mode === 'FORGOT' && (
          <form onSubmit={handleForgot} className="space-y-4">
            <h2 className="text-lg font-bold">Forgot Password</h2>
            <p className="text-xs text-slate-500">Enter your registered email to receive a reset code.</p>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Student Email" className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm" />
            <button type="submit" disabled={loading} className="w-full py-3 rounded-2xl bg-indigo-600 text-white font-semibold text-sm">
              Generate Reset Code
            </button>
          </form>
        )}

        {mode === 'RESET' && (
          <form onSubmit={handleReset} className="space-y-4">
            <h2 className="text-lg font-bold">Reset Password</h2>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input required value={resetCode} onChange={(e) => setResetCode(e.target.value)} placeholder="6-digit Reset Code" className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 text-sm" />
            </div>
            <input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New Password (min 6 chars)" className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm" />
            <button type="submit" disabled={loading} className="w-full py-3 rounded-2xl bg-indigo-600 text-white font-semibold text-sm">
              Reset Password
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
