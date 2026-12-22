import React, { useState } from 'react';
import { ShieldCheck, Lock, Video, PenTool, FileLock2, ArrowRight, Sparkles } from 'lucide-react';
import { HuddleUpLogo } from './Logo.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

const DEMO_USERS = [
  { name: 'Maya Lin', handle: '@maya', email: 'maya@huddleup.app', role: 'Creative Director', color: '#8B5CF6' },
  { name: 'Floyd Vance', handle: '@floyd', email: 'floyd@huddleup.app', role: 'Product Designer', color: '#EC4899' },
  { name: 'Cara Carr', handle: '@cara', email: 'cara@huddleup.app', role: 'Brand Strategist', color: '#14B8A6' },
  { name: 'Martina Solis', handle: '@martina', email: 'martina@huddleup.app', role: 'Security Architect', color: '#059669' },
];

export function AuthView() {
  const { login, register } = useAuth();
  const { addToast } = useToast();
  const [mode, setMode] = useState('login');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    email: 'maya@huddleup.app',
    handle: '',
    title: 'Product Collaborator',
    password: 'HuddleUp@2026',
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const user = await login({ email: form.email, password: form.password });
        addToast(`Welcome back, ${user.name}`, 'success');
      } else {
        const user = await register(form);
        addToast(`Account created with ECDH identity for ${user.name}`, 'security');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const quickDemoLogin = async (demoEmail, demoName) => {
    setError('');
    setSubmitting(true);
    try {
      await login({ email: demoEmail, password: 'HuddleUp@2026' });
      addToast(`Signed in as ${demoName} (E2EE identity ready)`, 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen huddleup-studio-bg flex items-center justify-center p-4 md:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Brand & Feature Showcase */}
        <div className="lg:col-span-6 bg-[#111118]/95 border border-white/10 rounded-[32px] p-8 flex flex-col justify-between">
          <div>
            <HuddleUpLogo />
            <div className="mt-8 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#21212E] border border-white/10 text-xs font-medium text-[#F4F4F5]">
              <span className="w-2 h-2 rounded-full bg-[#A3E635]" />
              MERN · WebRTC Mesh · Socket.io · AES-256-GCM
            </div>
            <h1 className="mt-5 text-3xl sm:text-4xl tracking-tight text-[#F4F4F5] leading-tight">
              <span className="font-bold">Encrypted studio</span>{' '}
              <span className="font-light text-[#A1A1AA]">for teams that ship together.</span>
            </h1>
            <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">
              Multi-user WebRTC video calls, instant screen sharing, real-time collaborative
              whiteboarding, and client-side Web Crypto file &amp; message encryption.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3">
            {[
              { icon: Video, label: 'Multi-User WebRTC', sub: 'HD video & screen share', accent: 'from-[#6D28D9]/45 to-[#8B5CF6]/20' },
              { icon: PenTool, label: 'Live Whiteboard', sub: 'Drawing, shapes & text', accent: 'from-[#BE185D]/40 to-[#F472B6]/20' },
              { icon: FileLock2, label: 'AES-GCM Files', sub: 'Encrypted before upload', accent: 'from-[#0F766E]/45 to-[#14B8A6]/20' },
              { icon: ShieldCheck, label: 'ECDH + JWT Auth', sub: 'httpOnly & key fingerprints', accent: 'from-[#8B5CF6]/35 to-[#2A2A3B]' },
            ].map((item) => (
              <div
                key={item.label}
                className={`rounded-2xl bg-gradient-to-br ${item.accent} bg-[#21212E] border border-white/10 p-3.5`}
              >
                <item.icon className="w-4 h-4 text-[#A3E635]" />
                <div className="mt-2 text-xs font-semibold text-[#F4F4F5]">{item.label}</div>
                <div className="text-[11px] text-[#A1A1AA]">{item.sub}</div>
              </div>
            ))}
          </div>

          <div className="mt-6 pt-5 border-t border-white/10">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA] mb-2.5 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#8B5CF6]" />
              Quick Demo Sign-In (Test multi-user WebRTC across tabs)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_USERS.map((u) => (
                <button
                  key={u.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => quickDemoLogin(u.email, u.name)}
                  className="flex items-center gap-2.5 bg-[#21212E] hover:bg-[#8B5CF6] text-[#F4F4F5] text-left px-3 py-2 rounded-2xl border border-white/10 transition-all group cursor-pointer"
                >
                  <span
                    className="w-7 h-7 rounded-full text-white text-[11px] font-semibold flex items-center justify-center shrink-0"
                    style={{ backgroundColor: u.color }}
                  >
                    {u.name.split(' ').map((n) => n[0]).join('')}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{u.name}</div>
                    <div className="text-[10px] text-[#A1A1AA] group-hover:text-white/85 truncate">
                      {u.handle} · {u.role}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Form Card */}
        <div className="lg:col-span-6 bg-[#21212E] rounded-[32px] p-8 shadow-xl border border-white/10 flex flex-col justify-center">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-[#F4F4F5]">
                {mode === 'login' ? 'Sign in to workspace' : 'Create encrypted account'}
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-1">
                Generates a browser ECDH P-256 keypair automatically upon login.
              </p>
            </div>
            <div className="p-2.5 rounded-2xl bg-[#2A2A3B] text-[#8B5CF6] border border-white/10">
              <Lock className="w-5 h-5" />
            </div>
          </div>

          <div className="mt-6 bg-[#2A2A3B] p-1 rounded-full grid grid-cols-2 border border-white/5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                mode === 'login' ? 'bg-[#8B5CF6] text-white shadow-xs' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setForm((f) => ({ ...f, email: '', password: '' }));
              }}
              className={`py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                mode === 'register' ? 'bg-[#8B5CF6] text-white shadow-xs' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mt-4 px-4 py-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#A1A1AA] mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Alex Rivera"
                    className="w-full px-4 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/10 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#A1A1AA] mb-1.5">
                    Handle
                  </label>
                  <input
                    type="text"
                    value={form.handle}
                    onChange={(e) => setForm({ ...form, handle: e.target.value })}
                    placeholder="alex.r"
                    className="w-full px-4 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/10 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#A1A1AA] mb-1.5">
                Work Email
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="you@huddleup.app"
                className="w-full px-4 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/10 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-[#A1A1AA] mb-1.5">
                  Role / Title
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Software Engineer"
                  className="w-full px-4 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/10 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#A1A1AA] mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••••••"
                className="w-full px-4 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/10 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 py-3 px-5 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer"
            >
              {submitting
                ? 'Authenticating & deriving keys...'
                : mode === 'login'
                  ? 'Enter HuddleUp Studio'
                  : 'Create Account & Keypair'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="mt-5 text-[11px] text-[#A1A1AA] text-center">
            Passwords hashed with bcrypt (cost 12) · Sessions secured via httpOnly JWT cookie
          </p>
        </div>
      </div>
    </div>
  );
}
