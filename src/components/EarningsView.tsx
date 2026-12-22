import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  LogOut,
  Plus,
  Store,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from '../api';
import type {
  AppSettings,
  EmployeeProfile,
  EmployeeSale,
  Lead,
} from '../types';

interface EarningsViewProps {
  leads: Lead[];
  settings: AppSettings;
  currentEmployee: EmployeeProfile | null;
  onEmployeeChange: (emp: EmployeeProfile | null) => void;
  onDataRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const EarningsView: React.FC<EarningsViewProps> = ({
  leads,
  settings,
  currentEmployee,
  onEmployeeChange,
  onDataRefresh,
  onToast,
}) => {
  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  const [sales, setSales] = useState<EmployeeSale[]>([]);
  const [loading, setLoading] = useState(true);

  // Google join form
  const [joinName, setJoinName] = useState('');
  const [joinEmail, setJoinEmail] = useState('');
  const [joining, setJoining] = useState(false);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  // Record Sale form (Website + GMB Profile ₹5000 -> ₹500 commission)
  const [saleLeadId, setSaleLeadId] = useState('');
  const [saleShopName, setSaleShopName] = useState('');
  const [salePackage, setSalePackage] = useState('Website + GMB Profile');
  const [saleAmount, setSaleAmount] = useState('5000');
  const [commissionAmount, setCommissionAmount] = useState('500');
  const [saleNotes, setSaleNotes] = useState('');
  const [savingSale, setSavingSale] = useState(false);

  const loadEarnings = useCallback(async () => {
    try {
      const res = await api.getEmployees();
      setEmployees(res.employees);
      setSales(res.sales);
      if (currentEmployee) {
        const fresh = res.employees.find((e) => e.id === currentEmployee.id);
        if (fresh) onEmployeeChange(fresh);
      }
    } catch (err) {
      console.error('Failed to load employee earnings:', err);
    } finally {
      setLoading(false);
    }
  }, [currentEmployee?.id]);

  useEffect(() => {
    loadEarnings();
  }, [loadEarnings]);

  // Optional Google Identity Services button when googleClientId is configured
  useEffect(() => {
    const clientId = settings.googleClientId?.trim();
    if (!clientId || currentEmployee || !googleBtnRef.current) return;

    const existing = document.getElementById('google-gsi-sdk');
    const initBtn = () => {
      const gAccounts = (window as any).google?.accounts?.id;
      if (!gAccounts || !googleBtnRef.current) return;
      gAccounts.initialize({
        client_id: clientId,
        callback: async (resp: { credential?: string }) => {
          if (!resp.credential) return;
          const res = await api.googleJoinEmployee({
            credential: resp.credential,
          });
          onEmployeeChange(res.employee);
          onToast(`Signed in as ${res.employee.name}`);
          await loadEarnings();
        },
      });
      googleBtnRef.current.innerHTML = '';
      gAccounts.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 280,
      });
    };

    if (existing) {
      initBtn();
      return;
    }
    const script = document.createElement('script');
    script.id = 'google-gsi-sdk';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initBtn;
    document.head.appendChild(script);
  }, [settings.googleClientId, currentEmployee, loadEarnings, onEmployeeChange, onToast]);

  const activeProfile = useMemo(() => {
    if (!currentEmployee) return null;
    return (
      employees.find((e) => e.id === currentEmployee.id) || currentEmployee
    );
  }, [employees, currentEmployee]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinEmail.trim() || !joinEmail.includes('@')) {
      onToast('Enter a valid Google Gmail address');
      return;
    }
    setJoining(true);
    try {
      const res = await api.googleJoinEmployee({
        name: joinName.trim(),
        email: joinEmail.trim(),
      });
      onEmployeeChange(res.employee);
      setJoinName('');
      setJoinEmail('');
      onToast(`Welcome ${res.employee.name}! Your earnings wallet is ready.`);
      await loadEarnings();
    } catch (err: any) {
      onToast(err?.message || 'Could not join with Google account');
    } finally {
      setJoining(false);
    }
  };

  const handleRecordSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile) {
      onToast('Please join / sign in with your Google account first');
      return;
    }
    const selectedLead = leads.find((l) => l.id === saleLeadId);
    const shop = saleShopName.trim() || selectedLead?.name || '';
    if (!shop) {
      onToast('Select a shop or enter client name');
      return;
    }
    setSavingSale(true);
    try {
      await api.recordSale({
        employeeId: activeProfile.id,
        employeeName: activeProfile.name,
        leadId: selectedLead?.id || '',
        shopName: shop,
        packageName: salePackage.trim() || 'Website + GMB Profile',
        saleAmount: Number(saleAmount) || 5000,
        commissionAmount: Number(commissionAmount) || 500,
        notes: saleNotes.trim(),
      });
      setSaleLeadId('');
      setSaleShopName('');
      setSaleNotes('');
      onToast(`Sale recorded! You earned ₹${commissionAmount} commission!`);
      await loadEarnings();
      await onDataRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to record sale');
    } finally {
      setSavingSale(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Commission Plan Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0B2545] via-[#133866] to-[#1E88E5] p-6 text-white shadow-md">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-extrabold">
              <Wallet className="h-6 w-6 text-sky-200" />
              Team Google Login &amp; Earnings
            </h1>
            <p className="mt-1 text-xs text-sky-100 sm:text-sm">
              Earn <strong>₹100</strong> on every Lead/Shop Visit • Sell{' '}
              <strong>Website + GMB Profile (₹5,000)</strong> &amp; earn{' '}
              <strong>₹500</strong> commission
            </p>
          </div>
          {activeProfile && (
            <div className="flex items-center gap-2.5 rounded-2xl bg-white/15 px-3.5 py-2 backdrop-blur-xs">
              {activeProfile.avatarUrl ? (
                <img
                  src={activeProfile.avatarUrl}
                  alt={activeProfile.name}
                  className="h-9 w-9 rounded-full border border-white/40 object-cover"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-xs font-extrabold text-[#0B2545]">
                  {activeProfile.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="text-left">
                <p className="text-xs font-bold">{activeProfile.name}</p>
                <p className="text-[10px] text-sky-100">{activeProfile.email}</p>
              </div>
              <button
                type="button"
                onClick={() => onEmployeeChange(null)}
                title="Switch Google Account"
                className="rounded-lg p-1.5 text-sky-100 hover:bg-white/20 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sign In / Join with Google Account */}
      {!activeProfile ? (
        <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-[#1E88E5]">
              <UserPlus className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Join with Your Google Account
              </h2>
              <p className="text-xs text-slate-500">
                Multiple employees can join with Gmail to track shop visits (₹100) &amp; sales (₹500)
              </p>
            </div>
          </div>

          {settings.googleClientId && (
            <div className="flex justify-center py-2">
              <div ref={googleBtnRef} />
            </div>
          )}

          <form onSubmit={handleJoinSubmit} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Your Full Name *
              </label>
              <input
                type="text"
                required
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                placeholder="e.g. Rahul Das"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Google Email (Gmail) *
              </label>
              <input
                type="email"
                required
                value={joinEmail}
                onChange={(e) => setJoinEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={joining}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B2545] px-4 py-3 text-xs font-bold text-white hover:bg-[#133866] disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              {joining ? 'Joining...' : 'Join & Start Earning'}
            </button>
          </form>

          {employees.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-[11px] font-bold uppercase text-slate-400">
                Or Quick Switch Existing Team Member
              </p>
              <div className="flex flex-wrap gap-2">
                {employees.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => onEmployeeChange(emp)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-sky-50 hover:border-blue-300"
                  >
                    {emp.name} ({emp.email})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Digital Balance Card + Breakdown */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B2545] via-[#133866] to-[#1E88E5] p-5 text-white shadow-lg">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-widest text-sky-200">
                  Digital Balance
                </span>
                <Wallet className="h-5 w-5 text-sky-200" />
              </div>
              <p className="mt-3 font-mono text-3xl font-extrabold tracking-tight">
                ₹{activeProfile.balanceDue.toLocaleString('en-IN')}
              </p>
              <div className="mt-4 flex items-center justify-between border-t border-white/15 pt-3 text-xs text-sky-100">
                <span>
                  Total Earned:{' '}
                  <strong className="text-white">
                    ₹{activeProfile.totalEarned.toLocaleString('en-IN')}
                  </strong>
                </span>
                <span>
                  Paid Out:{' '}
                  <strong className="text-white">
                    ₹{activeProfile.totalPaidOut.toLocaleString('en-IN')}
                  </strong>
                </span>
              </div>
            </div>

            <div className="lg:col-span-2 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-semibold text-slate-500">
                  Lead Visits (₹100 / visit)
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900">
                  {activeProfile.visitsCount}
                </p>
                <p className="mt-0.5 text-xs font-bold text-blue-600">
                  +₹{activeProfile.visitEarnings.toLocaleString('en-IN')}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-semibold text-slate-500">
                  Website+GMB Sales (₹500 / sale)
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900">
                  {activeProfile.salesCount}
                </p>
                <p className="mt-0.5 text-xs font-bold text-indigo-600">
                  +₹{activeProfile.salesEarnings.toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          </div>

          {/* Record Website + GMB Sale (₹5000 -> ₹500) */}
          <form
            onSubmit={handleRecordSale}
            className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#0B2545]">
                <Award className="h-4 w-4 text-indigo-600" />
                Record Website + GMB Profile Sale (₹5,000 → Earn ₹500)
              </h2>
              <span className="rounded-full bg-emerald-100 px-3 py-0.5 text-[11px] font-bold text-emerald-800">
                +₹500 Commission
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Select Shop / Lead
                </label>
                <select
                  value={saleLeadId}
                  onChange={(e) => {
                    setSaleLeadId(e.target.value);
                    const found = leads.find((l) => l.id === e.target.value);
                    if (found) setSaleShopName(found.name);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-blue-500"
                >
                  <option value="">-- Choose Shop or Type Below --</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      #{l.id} {l.name} ({l.city || l.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Client / Shop Name *
                </label>
                <input
                  type="text"
                  required
                  value={saleShopName}
                  onChange={(e) => setSaleShopName(e.target.value)}
                  placeholder="Shop Name"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Package
                </label>
                <input
                  type="text"
                  value={salePackage}
                  onChange={(e) => setSalePackage(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Sale Amount (₹)
                </label>
                <input
                  type="number"
                  value={saleAmount}
                  onChange={(e) => setSaleAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Your Commission (₹)
                </label>
                <input
                  type="number"
                  value={commissionAmount}
                  onChange={(e) => setCommissionAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-emerald-700 outline-none focus:border-blue-500"
                />
              </div>
              <div className="col-span-2 flex items-end gap-2">
                <input
                  type="text"
                  value={saleNotes}
                  onChange={(e) => setSaleNotes(e.target.value)}
                  placeholder="Sale notes / advance received..."
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={savingSale}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B2545] px-4 py-2 text-xs font-bold text-white hover:bg-[#133866] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {savingSale ? 'Saving...' : 'Save Sale'}
                </button>
              </div>
            </div>
          </form>
        </>
      )}

      {/* Team Leaderboard & Sales History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Users className="h-4 w-4 text-blue-600" />
            Team Members &amp; Earnings ({employees.length})
          </h3>
          {loading ? (
            <p className="text-xs text-slate-400">Loading team...</p>
          ) : employees.length === 0 ? (
            <p className="text-xs text-slate-400">
              No employees joined yet. Join with your Google email above!
            </p>
          ) : (
            <div className="space-y-2">
              {employees.map((emp) => (
                <div
                  key={emp.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">{emp.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {emp.email} • {emp.visitsCount} visits (₹
                      {emp.visitEarnings}) • {emp.salesCount} sales (₹
                      {emp.salesEarnings})
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-extrabold text-emerald-700 border border-emerald-200">
                    ₹{emp.totalEarned}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Store className="h-4 w-4 text-indigo-600" />
            Recent Website + GMB Sales ({sales.length})
          </h3>
          {sales.length === 0 ? (
            <p className="text-xs text-slate-400">
              No sales recorded yet. Close a ₹5,000 Website + GMB deal to earn ₹500!
            </p>
          ) : (
            <div className="space-y-2">
              {sales.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      {s.shopName}{' '}
                      <span className="font-normal text-slate-500">
                        • by {s.employeeName}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {s.packageName} (₹{s.saleAmount}) • {s.saleDate}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    +₹{s.commissionAmount}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
