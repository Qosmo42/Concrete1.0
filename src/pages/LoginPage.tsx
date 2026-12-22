import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Shield,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { PublicUser, RoleKey } from '../types/sentrix';

interface AuthStatusResponse {
  adminSetupRequired: boolean;
  envPasscodeConfigured: boolean;
  agencies: Array<{ id: string; name: string; code: string }>;
  roles: Array<{ key: RoleKey; label: string; agencyId: string }>;
}

type InfoModalKey = 'forgot' | 'help' | 'privacy' | 'support' | null;

const REMEMBER_KEY = 'sentrix_remember_identifier';

export function LoginPage({ onAuthenticated }: { onAuthenticated: (user: PublicUser) => void }) {
  const [panelMode, setPanelMode] = useState<'signin' | 'sso' | 'setup'>('signin');
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [identifier, setIdentifier] = useState(() => {
    try {
      return window.localStorage.getItem(REMEMBER_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(window.localStorage.getItem(REMEMBER_KEY));
    } catch {
      return false;
    }
  });
  const [fullName, setFullName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState<string>('investigator');
  const [selectedAgency, setSelectedAgency] = useState<string>('agency-ncfu');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoModal, setInfoModal] = useState<InfoModalKey>(null);

  useEffect(() => {
    apiRequest<AuthStatusResponse>('/api/v1/auth/status')
      .then(setAuthStatus)
      .catch(() => {});
  }, []);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const normalizedEmail = identifier.trim();
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: normalizedEmail, password }),
      });
      try {
        if (rememberMe && normalizedEmail) {
          window.localStorage.setItem(REMEMBER_KEY, normalizedEmail);
        } else {
          window.localStorage.removeItem(REMEMBER_KEY);
        }
      } catch {
        // Ignore storage errors
      }
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email address or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleSsoEnter = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/v1/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ role: selectedRole, agencyId: selectedAgency }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demonstration SSO session.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/v1/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({ fullName, email: setupEmail, password: setupPassword }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Administrator setup failed.');
    } finally {
      setLoading(false);
    }
  };

  const modalContent: Record<Exclude<InfoModalKey, null>, { title: string; body: string }> = {
    forgot: {
      title: 'Password Recovery',
      body: 'Account password resets are managed by your agency administrator. To explore the platform using the pre-seeded demonstration workspace, close this notice and select "Sign in with Government SSO".',
    },
    help: {
      title: 'Platform Help',
      body: 'SENTRIX AI provides an isolated cybercrime investigation workspace with evidence SHA-256 verification, timeline reconstruction, cross-case correlation, and versioned report exports. Select "Sign in with Government SSO" to enter with a role-scoped demo account.',
    },
    privacy: {
      title: 'Privacy & Data Handling',
      body: 'This environment contains synthetic demonstration data only. Authentication sessions remain in memory and expire automatically after inactivity. No live government, banking, or external threat-feed connections are active.',
    },
    support: {
      title: 'Contact Support',
      body: 'For agency provisioning, role permission updates, or audit inquiries, contact your unit supervisor or designated platform administrator.',
    },
  };

  return (
    <div className="min-h-screen w-full flex flex-col bg-gradient-to-br from-[#F7FAFE] via-[#EFF5FD] to-[#E5EEFA] text-[#0D223D]">
      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row relative overflow-hidden">
        {/* Desktop Left Diagonal Institutional Hero (exact visual match) */}
        <aside
          className="hidden lg:block relative shrink-0 min-h-[calc(100vh-46px)]"
          style={{
            width: 'min(58.5vw, calc((100vh - 46px) * 1.0584))',
            clipPath: 'polygon(0 0, 100% 0, 84.2% 100%, 0 100%)',
            background: 'linear-gradient(180deg, #062345 0%, #051A33 52%, #061E3C 100%)',
          }}
        >
          <img
            src="/assets/sentrix-hero-left.png"
            alt="SENTRIX AI — Intelligence Behind Every Investigation. Advanced Cybercrime Investigation Platform."
            className="absolute inset-0 w-full h-full object-cover object-left select-none"
            draggable={false}
          />
        </aside>

        {/* Mobile / Tablet Compact Hero Header */}
        <div
          className="lg:hidden px-6 py-7 text-white"
          style={{
            background: 'linear-gradient(135deg, #062345 0%, #051A33 58%, #092E58 100%)',
          }}
        >
          <div className="flex items-center gap-3.5 max-w-md mx-auto">
            <img
              src="/assets/sentrix-shield.png"
              alt="SENTRIX AI Shield"
              className="w-12 h-14 object-contain shrink-0"
              draggable={false}
            />
            <div>
              <div className="text-[24px] font-bold tracking-tight leading-none">SENTRIX AI</div>
              <div className="mt-1 text-[12px] italic text-[#C6DAF2]">
                Intelligence Behind Every Investigation.
              </div>
            </div>
          </div>
          <p className="mt-4 text-[13px] font-medium text-[#E5EFFA] text-center">
            Advanced Cybercrime Investigation Platform
          </p>
        </div>

        {/* Right Sign-In Column */}
        <main className="flex-1 flex items-center justify-center px-5 py-10 sm:px-8 lg:px-10">
          <div className="w-full max-w-[468px] bg-white rounded-[14px] border border-[#E3EBF5] shadow-[0_14px_42px_rgba(12,41,82,0.08)] px-7 py-8 sm:px-10 sm:py-10">
            <div className="text-center mb-7">
              <h1 className="text-[26px] sm:text-[29px] font-bold tracking-tight text-[#0A1F3C] leading-tight">
                Welcome to <span className="text-[#0E4F94]">SENTRIX AI</span>
              </h1>
              <p className="mt-2 text-[14.5px] text-[#2F435B]">
                {panelMode === 'sso'
                  ? 'Select an authorized role and unit context'
                  : panelMode === 'setup'
                    ? 'Configure initial agency administrator credentials'
                    : 'Sign in to access the investigation platform'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-[8px] border border-[#EBCACA] bg-[#FDF4F4] px-3.5 py-2.5 text-[12.5px] text-[#7D2E2E] flex items-center justify-between gap-2"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError('')}
                  className="text-[#9E5252] hover:text-[#7D2E2E] cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {panelMode === 'signin' && (
              <form onSubmit={handleLogin} className="space-y-4">
                {/* Username or Email */}
                <div className="relative">
                  <User
                    className="w-[18px] h-[18px] text-[#0D2442] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-identifier"
                    type="email"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Username or Email Address"
                    className="w-full h-[48px] bg-white border border-[#C8D3E1] rounded-[8px] pl-11 pr-4 text-[14px] text-[#172B43] placeholder:text-[#64748B] focus:outline-none focus:border-[#0B63B8] focus:ring-2 focus:ring-[#0B63B8]/15 transition-colors"
                  />
                </div>

                {/* Password */}
                <div className="relative">
                  <Lock
                    className="w-[18px] h-[18px] text-[#0D2442] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full h-[48px] bg-white border border-[#C8D3E1] rounded-[8px] pl-11 pr-11 text-[14px] text-[#172B43] placeholder:text-[#64748B] focus:outline-none focus:border-[#0B63B8] focus:ring-2 focus:ring-[#0B63B8]/15 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#0D2442] hover:text-[#0B63B8] cursor-pointer"
                  >
                    {showPassword ? <Eye className="w-[18px] h-[18px]" /> : <EyeOff className="w-[18px] h-[18px]" />}
                  </button>
                </div>

                {/* Remember Me / Forgot Password */}
                <div className="flex items-center justify-between pt-0.5 text-[13px]">
                  <label className="inline-flex items-center gap-2 text-[#172B43] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded-[3px] border border-[#0D2442] accent-[#0B63B8] cursor-pointer"
                    />
                    <span>Remember Me</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setInfoModal('forgot')}
                    className="text-[#0B5BB2] hover:text-[#084487] hover:underline font-medium cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>

                {/* Primary Sign In Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[48px] mt-1 inline-flex items-center justify-center gap-2 rounded-[8px] text-[15px] font-semibold text-white bg-gradient-to-r from-[#06529E] via-[#0B63B8] to-[#0858A8] hover:from-[#054586] hover:via-[#0855A0] hover:to-[#074A8F] shadow-[0_4px_14px_rgba(8,88,168,0.22)] transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span>{loading ? 'Signing In...' : 'Sign In'}</span>
                  <LogIn className="w-[18px] h-[18px]" />
                </button>

                {/* Divider */}
                <div className="flex items-center gap-3 py-1">
                  <div className="flex-1 h-px bg-[#D7E1EE]" />
                  <span className="text-[12.5px] text-[#2F435B]">or</span>
                  <div className="flex-1 h-px bg-[#D7E1EE]" />
                </div>

                {/* Government SSO Button */}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setPanelMode('sso');
                  }}
                  className="w-full h-[46px] inline-flex items-center justify-center gap-2.5 rounded-[8px] bg-[#ECF3FC] hover:bg-[#DFEBF9] border border-[#C6D8EE] text-[13.5px] font-medium text-[#172B43] transition-colors cursor-pointer"
                >
                  <span className="relative inline-flex items-center justify-center">
                    <Shield className="w-[18px] h-[18px] text-[#0B284C] fill-[#0B284C]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-white absolute top-[5px]" aria-hidden="true" />
                  </span>
                  <span>Sign in with Government SSO</span>
                </button>
              </form>
            )}

            {panelMode === 'sso' && (
              <form onSubmit={handleSsoEnter} className="space-y-4">
                <div className="rounded-[8px] border border-[#D4E2F0] bg-[#F2F7FD] px-3.5 py-2.5 text-[12px] text-[#2F4B6B] leading-relaxed">
                  Synthetic demonstration SSO gateway. Choose a role and agency partition to enter the platform with real API permissions enforced.
                </div>

                <div>
                  <label htmlFor="sso-role" className="block text-[12px] font-medium text-[#172B43] mb-1.5">
                    Authorized Role
                  </label>
                  <select
                    id="sso-role"
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value)}
                    className="w-full h-[44px] bg-white border border-[#C8D3E1] rounded-[8px] px-3 text-[13px] text-[#172B43] focus:outline-none focus:border-[#0B63B8]"
                  >
                    <option value="investigator">Cybercrime Investigator — Arjun Nair</option>
                    <option value="supervisor">Investigation Supervisor — Meera Kulkarni</option>
                    <option value="forensic_analyst">Digital Forensic Analyst — Rohan Deshmukh</option>
                    <option value="auditor">Authorized Auditor — Kavita Rao</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="sso-agency" className="block text-[12px] font-medium text-[#172B43] mb-1.5">
                    Agency / Unit Context
                  </label>
                  <select
                    id="sso-agency"
                    value={selectedAgency}
                    onChange={(e) => setSelectedAgency(e.target.value)}
                    className="w-full h-[44px] bg-white border border-[#C8D3E1] rounded-[8px] px-3 text-[13px] text-[#172B43] focus:outline-none focus:border-[#0B63B8]"
                  >
                    <option value="agency-ncfu">National Cyber Forensics Demo Unit (10 cases)</option>
                    <option value="agency-sfcc">State Financial Crime Cell — Isolated (1 case)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-[46px] inline-flex items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold text-white bg-gradient-to-r from-[#06529E] via-[#0B63B8] to-[#0858A8] hover:from-[#054586] hover:to-[#074A8F] shadow-[0_4px_14px_rgba(8,88,168,0.22)] transition-all disabled:opacity-60 cursor-pointer"
                >
                  <span>{loading ? 'Authenticating...' : 'Continue with Demo SSO'}</span>
                  <LogIn className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-between pt-1 text-[12.5px]">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setPanelMode('signin');
                    }}
                    className="inline-flex items-center gap-1 text-[#2F435B] hover:text-[#0A1F3C] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                  {authStatus?.adminSetupRequired && (
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setPanelMode('setup');
                      }}
                      className="text-[#0B5BB2] hover:underline font-medium cursor-pointer"
                    >
                      Initial Admin Setup
                    </button>
                  )}
                </div>
              </form>
            )}

            {panelMode === 'setup' && (
              <form onSubmit={handleSetupAdmin} className="space-y-3.5">
                <div className="flex items-start gap-2 rounded-[8px] border border-[#D4E2F0] bg-[#F2F7FD] px-3.5 py-2.5 text-[12px] text-[#2F4B6B] leading-relaxed">
                  <KeyRound className="w-4 h-4 text-[#0B5BB2] shrink-0 mt-0.5" />
                  <span>One-time agency administrator claim. Credentials are stored using salted scrypt hashing.</span>
                </div>

                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Administrator Full Name"
                  className="w-full h-[44px] bg-white border border-[#C8D3E1] rounded-[8px] px-3.5 text-[13.5px] text-[#172B43] focus:outline-none focus:border-[#0B63B8]"
                />
                <input
                  type="email"
                  required
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  placeholder="Administrator Email"
                  className="w-full h-[44px] bg-white border border-[#C8D3E1] rounded-[8px] px-3.5 text-[13.5px] text-[#172B43] focus:outline-none focus:border-[#0B63B8]"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Password (8+ characters)"
                  className="w-full h-[44px] bg-white border border-[#C8D3E1] rounded-[8px] px-3.5 text-[13.5px] text-[#172B43] focus:outline-none focus:border-[#0B63B8]"
                />

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setPanelMode('signin');
                    }}
                    className="h-[44px] px-4 rounded-[8px] border border-[#C8D3E1] bg-white text-[13px] font-medium text-[#172B43] hover:bg-[#F5F8FC] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 h-[44px] rounded-[8px] text-[13.5px] font-semibold text-white bg-gradient-to-r from-[#06529E] to-[#0858A8] hover:from-[#054586] hover:to-[#074A8F] disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? 'Creating...' : 'Create Admin Account'}
                  </button>
                </div>
              </form>
            )}

            {/* Security Notice Footer inside Card */}
            <div className="mt-7 flex items-center justify-center gap-2 text-[12px] text-[#1F344D]">
              <ShieldCheck className="w-[17px] h-[17px] text-[#1A9356] fill-[#1A9356] stroke-white shrink-0" />
              <span>Secure Access</span>
              <span className="text-[#9AAEC6]" aria-hidden="true">
                |
              </span>
              <span>Authorized Users Only</span>
            </div>
          </div>
        </main>
      </div>

      {/* Bottom Institutional Footer Bar */}
      <footer className="min-h-[46px] bg-[#E3EAF9] border-t border-[#D3DEF0] px-6 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-[12px]">
        <div className="flex items-center gap-3 text-[#1E324B]">
          <span>Version 1.0.0</span>
          <span className="text-[#8DA2BE]" aria-hidden="true">
            |
          </span>
          <span>Developed for Government Use</span>
        </div>
        <nav className="flex items-center gap-3 text-[#0B51A3] font-medium">
          <button type="button" onClick={() => setInfoModal('help')} className="hover:underline cursor-pointer">
            Help
          </button>
          <span className="text-[#8DA2BE]" aria-hidden="true">
            |
          </span>
          <button type="button" onClick={() => setInfoModal('privacy')} className="hover:underline cursor-pointer">
            Privacy Policy
          </button>
          <span className="text-[#8DA2BE]" aria-hidden="true">
            |
          </span>
          <button type="button" onClick={() => setInfoModal('support')} className="hover:underline cursor-pointer">
            Contact Support
          </button>
        </nav>
      </footer>

      {/* Restrained Information Modal */}
      {infoModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0A1F3C]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="login-info-title"
          onClick={() => setInfoModal(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-[10px] border border-[#D8E2EE] shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="login-info-title" className="text-[16px] font-semibold text-[#0A1F3C]">
                {modalContent[infoModal].title}
              </h2>
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="text-[#64748B] hover:text-[#172B43] cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-[#334155] leading-relaxed">{modalContent[infoModal].body}</p>
            <div className="flex items-center justify-between pt-2">
              {infoModal === 'forgot' && authStatus?.adminSetupRequired ? (
                <button
                  type="button"
                  onClick={() => {
                    setInfoModal(null);
                    setPanelMode('setup');
                  }}
                  className="text-[12.5px] font-medium text-[#0B5BB2] hover:underline cursor-pointer"
                >
                  First run? Configure admin
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="px-4 py-1.5 rounded-[6px] bg-[#0B63B8] hover:bg-[#085199] text-white text-[13px] font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
