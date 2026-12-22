import React, { useEffect, useRef, useState } from 'react';
import { Mail, ShieldCheck, UserPlus, Users, X } from 'lucide-react';
import { api } from '../api';
import type { AppSettings, EmployeeProfile } from '../types';

interface GmailLoginModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSuccess: (employee: EmployeeProfile) => void;
  onToast: (msg: string) => void;
}

export const GmailLoginModal: React.FC<GmailLoginModalProps> = ({
  open,
  settings,
  onClose,
  onSuccess,
  onToast,
}) => {
  const [loginRole, setLoginRole] = useState<'employee' | 'admin'>('employee');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [existingTeam, setExistingTeam] = useState<EmployeeProfile[]>([]);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    api
      .getEmployees()
      .then((res) => setExistingTeam(res.employees))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open || !settings.googleClientId?.trim() || !googleBtnRef.current) {
      return;
    }
    const clientId = settings.googleClientId.trim();

    const initGoogle = () => {
      const gAccounts = (window as any).google?.accounts?.id;
      if (!gAccounts || !googleBtnRef.current) return;
      gAccounts.initialize({
        client_id: clientId,
        auto_select: true,
        callback: async (resp: { credential?: string }) => {
          if (!resp.credential) return;
          try {
            const res = await api.googleJoinEmployee({
              credential: resp.credential,
              role: loginRole,
              adminPin,
            });
            onSuccess(res.employee);
            onToast(
              `Signed in as ${res.employee.name} (${res.employee.role.toUpperCase()})`
            );
            onClose();
          } catch (err: any) {
            setErrorMsg(err?.message || 'Google login failed');
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      gAccounts.renderButton(googleBtnRef.current, {
        theme: 'filled_blue',
        size: 'large',
        width: 300,
        text: 'continue_with',
      });
    };

    if (document.getElementById('google-gsi-sdk')) {
      initGoogle();
      return;
    }
    const script = document.createElement('script');
    script.id = 'google-gsi-sdk';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGoogle;
    document.head.appendChild(script);
  }, [
    open,
    loginRole,
    adminPin,
    settings.googleClientId,
    onSuccess,
    onToast,
    onClose,
  ]);

  if (!open) return null;

  const handleManualGmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid Google Gmail address.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.googleJoinEmployee({
        name: name.trim(),
        email: cleanEmail,
        role: loginRole,
        adminPin: adminPin.trim(),
      });
      onSuccess(res.employee);
      onToast(
        `Signed in as ${res.employee.name} (${res.employee.role.toUpperCase()})`
      );
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gmail sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-[#0B2545] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <Mail className="h-5 w-5 text-sky-300" />
            <div>
              <h2 className="text-base font-bold">
                Google Sign-Up &amp; Login
              </h2>
              <p className="text-[11px] text-sky-200">
                Choose Employee Panel or Admin Panel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Role Selector Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-100 bg-slate-50 p-1.5">
          <button
            type="button"
            onClick={() => {
              setLoginRole('employee');
              setErrorMsg('');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
              loginRole === 'employee'
                ? 'bg-white text-[#0B2545] shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Users className="h-4 w-4 text-blue-600" />
            Employee Panel
          </button>
          <button
            type="button"
            onClick={() => {
              setLoginRole('admin');
              setErrorMsg('');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
              loginRole === 'admin'
                ? 'bg-[#0B2545] text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            Admin Panel
          </button>
        </div>

        <div className="p-5 space-y-4">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}

          {settings.googleClientId?.trim() && (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <div ref={googleBtnRef} />
            </div>
          )}

          <form onSubmit={handleManualGmail} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  loginRole === 'admin'
                    ? 'e.g. Big Boss Admin'
                    : 'e.g. Rahul Das'
                }
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Google Gmail Address *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  loginRole === 'admin'
                    ? 'bigbossdigitalbusiness@gmail.com'
                    : 'yourname@gmail.com'
                }
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
              />
            </div>

            {loginRole === 'admin' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Admin PIN (or use authorized Admin Gmail)
                </label>
                <input
                  type="password"
                  value={adminPin}
                  onChange={(e) => setAdminPin(e.target.value)}
                  placeholder="Enter Admin PIN (default: 1234)"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-blue-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B2545] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#133866] disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              {loading
                ? 'Signing In...'
                : loginRole === 'admin'
                  ? 'Login to Admin Panel'
                  : 'Sign Up / Login as Employee'}
            </button>
          </form>

          {existingTeam.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-[11px] font-bold uppercase text-slate-400">
                Quick Switch Account
              </p>
              <div className="flex flex-wrap gap-1.5">
                {existingTeam
                  .filter((e) => e.role === loginRole || loginRole === 'employee')
                  .map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => {
                        onSuccess(emp);
                        onToast(`Signed in as ${emp.name} (${emp.role})`);
                        onClose();
                      }}
                      className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-sky-50 hover:border-blue-300"
                    >
                      {emp.name}
                      {emp.role === 'admin' ? ' (Admin)' : ''}
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
