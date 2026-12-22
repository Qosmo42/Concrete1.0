import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Building2,
  Check,
  Clock,
  CreditCard,
  ExternalLink,
  LifeBuoy,
  LogOut,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type {
  Cafe,
  CustomerProfile,
  LoyaltyCard,
  NotificationRecord,
  Order,
  SubscriptionRecord,
  SupportTicket,
  UserRecord,
} from '../types/models';
import {
  generateId,
  getFirebaseAuthStatus,
  patchDocument,
  saveDocument,
  setCafeAccessDuration,
  subscribeCollection,
  type DurationUnit,
} from '../services/database';
import { isPlatformAdminUser, PLATFORM_ADMIN_EMAIL } from '../lib/constants';
import { initSoundUnlockListeners, playNotificationSound } from '../lib/sound';
import { useAuth } from '../context/AuthContext';
import { formatDateOnly, formatDateTime, formatMoney } from '../lib/formatters';
import { Toast, type ToastMessage } from '../components/common/Toast';
import { BrandLogo } from '../components/common/BrandLogo';
import {
  AccessCountdownTimer,
  computeRemainingTime,
  formatCountdownCompact,
} from '../components/owner/AccessCountdownTimer';

type AdminTab = 'analytics' | 'cafes' | 'customers' | 'subscriptions' | 'support';

export const SuperAdminPage: React.FC = () => {
  const { staffUser, authReady, signOutStaff } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Platform Collections
  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loyaltyCards, setLoyaltyCards] = useState<LoyaltyCard[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [adminNotifs, setAdminNotifs] = useState<NotificationRecord[]>([]);
  const knownPendingIdsRef = useRef<Set<string> | null>(null);

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [durationTarget, setDurationTarget] = useState<Cafe | null>(null);
  const [durationAmount, setDurationAmount] = useState('1');
  const [durationUnit, setDurationUnit] = useState<DurationUnit>('months');
  const [durationExactDate, setDurationExactDate] = useState('');
  const [durationBusy, setDurationBusy] = useState(false);

  const dismissToast = useCallback(() => setToast(null), []);

  const showToast = useCallback(
    (text: string, type: 'success' | 'error' = 'success', silent = false) => {
      setToast({ id: `${Date.now()}_${Math.random()}`, text, type, silent });
    },
    []
  );

  const isAdmin = isPlatformAdminUser(staffUser);

  useEffect(() => {
    initSoundUnlockListeners();
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    knownPendingIdsRef.current = null;
    const unsubs = [
      subscribeCollection('cafes', (rows) => {
        setCafes(rows);
        const pending = rows.filter((c) => c.approvalStatus === 'pending');
        if (knownPendingIdsRef.current === null) {
          knownPendingIdsRef.current = new Set(pending.map((c) => c.id));
          return;
        }
        const fresh = pending.filter((c) => {
          if (knownPendingIdsRef.current!.has(c.id)) return false;
          const ts = new Date(c.createdAt).getTime();
          return Number.isFinite(ts) && Date.now() - ts < 5 * 60 * 1000;
        });
        pending.forEach((c) => knownPendingIdsRef.current!.add(c.id));
        if (fresh.length > 0) {
          playNotificationSound('order');
          showToast(`New cafe approval request: ${fresh[0].name}`, 'success', true);
        }
      }),
      subscribeCollection('users', setUsers),
      subscribeCollection('customers', setCustomers),
      subscribeCollection('orders', setOrders),
      subscribeCollection('loyaltyCards', setLoyaltyCards),
      subscribeCollection('subscriptions', setSubscriptions),
      subscribeCollection('supportTickets', setTickets),
      subscribeCollection('notifications', (rows) =>
        setAdminNotifs(rows.filter((n) => n.recipientRole === 'super_admin'))
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [isAdmin, showToast]);

  const metrics = useMemo(() => {
    const activeCafes = cafes.filter((c) => c.active && c.approvalStatus === 'approved').length;
    const pendingCafes = cafes.filter((c) => c.approvalStatus === 'pending').length;
    const totalGmv = orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((s, o) => s + o.total, 0);
    const mrr = subscriptions
      .filter((s) => s.status === 'active' && s.paymentStatus === 'paid')
      .reduce((s, sub) => s + sub.priceMonthly, 0);
    const activeTrials = subscriptions.filter(
      (s) => s.planId === 'trial' && (s.status === 'trial' || s.status === 'expiring_soon')
    ).length;

    const cafeSalesChart = cafes.map((c) => {
      const cafeOrders = orders.filter((o) => o.cafeId === c.id && o.status !== 'Cancelled');
      return {
        name: c.name.slice(0, 18),
        gmv: Number(cafeOrders.reduce((s, o) => s + o.total, 0).toFixed(2)),
        orders: cafeOrders.length,
      };
    });

    return { activeCafes, pendingCafes, totalGmv, mrr, activeTrials, cafeSalesChart };
  }, [cafes, orders, subscriptions]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex flex-col items-center justify-center gap-4 text-sm text-[#6B472E] p-6">
        <BrandLogo variant="header" />
        <p>Loading workspace...</p>
      </div>
    );
  }

  if (!isAdmin) {
    return <Navigate to="/owner/login" replace />;
  }

  const pendingCafeList = cafes.filter((c) => c.approvalStatus === 'pending');

  const handleCafeApproval = async (cafe: Cafe, approvalStatus: Cafe['approvalStatus']) => {
    try {
      const approved = approvalStatus === 'approved';
      await patchDocument('cafes', cafe.id, {
        approvalStatus,
        active: approved,
      });
      const linkedUsers = users.filter((u) => u.id === cafe.ownerId || u.cafeId === cafe.id);
      await Promise.all(
        linkedUsers.map((u) => patchDocument('users', u.id, { active: approved }))
      );
      const relatedNotifs = adminNotifs.filter(
        (n) => n.cafeId === cafe.id && n.type === 'approval' && !n.read
      );
      await Promise.all(
        relatedNotifs.map((n) => patchDocument('notifications', n.id, { read: true }))
      );
      showToast(
        approved
          ? `${cafe.name} approved! Owner can now sign in and stay logged in.`
          : `${cafe.name} marked ${approvalStatus}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update cafe approval', 'error');
    }
  };

  const handleToggleCafeActive = async (cafe: Cafe) => {
    try {
      const next = !cafe.active;
      await patchDocument('cafes', cafe.id, { active: next });
      const linkedUsers = users.filter((u) => u.id === cafe.ownerId || u.cafeId === cafe.id);
      await Promise.all(
        linkedUsers.map((u) => patchDocument('users', u.id, { active: next }))
      );
      showToast(`${cafe.name} account ${next ? 'activated' : 'deactivated'}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update account status', 'error');
    }
  };

  const getSubForCafe = (cafeId: string): SubscriptionRecord | null =>
    subscriptions.find((s) => s.cafeId === cafeId) || null;

  const openDurationModal = (cafe: Cafe) => {
    const existing = getSubForCafe(cafe.id);
    setDurationTarget(cafe);
    setDurationAmount('1');
    setDurationUnit('months');
    if (existing && !existing.isUnlimited && existing.expiryDate) {
      const dt = new Date(existing.expiryDate);
      if (!Number.isNaN(dt.getTime())) {
        const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
        setDurationExactDate(localIso);
      } else {
        setDurationExactDate('');
      }
    } else {
      setDurationExactDate('');
    }
  };

  const applyDurationChange = async (options: {
    cafe: Cafe;
    mode: 'set' | 'extend' | 'unlimited' | 'expire';
    amount?: number;
    unit?: DurationUnit;
    exactExpiryIso?: string;
  }) => {
    setDurationBusy(true);
    try {
      const updated = await setCafeAccessDuration({
        cafe: options.cafe,
        existingSub: getSubForCafe(options.cafe.id),
        mode: options.mode,
        amount: options.amount,
        unit: options.unit,
        exactExpiryIso: options.exactExpiryIso,
      });
      setSubscriptions((prev) => {
        const idx = prev.findIndex((s) => s.cafeId === options.cafe.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = updated;
          return copy;
        }
        return [...prev, updated];
      });
      showToast(
        options.mode === 'expire'
          ? `Expired access for ${options.cafe.name}.`
          : options.mode === 'unlimited'
          ? `Granted unlimited access to ${options.cafe.name}.`
          : `Updated ${options.cafe.name} duration (${updated.durationLabel}).`
      );
      setDurationTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update duration', 'error');
    } finally {
      setDurationBusy(false);
    }
  };

  const handleSendExpiryReminder = async (sub: SubscriptionRecord) => {
    const notif: NotificationRecord = {
      id: generateId('notif'),
      cafeId: sub.cafeId,
      recipientRole: 'cafe_owner',
      title: 'Access Duration Reminder',
      message: sub.isUnlimited
        ? 'Your cafe currently has unlimited access.'
        : `Your cafe access expires on ${formatDateOnly(sub.expiryDate)}. Contact Admin anytime to extend.`,
      type: 'subscription',
      read: false,
      createdAt: new Date().toISOString(),
    };
    await saveDocument('notifications', notif.id, notif);
    showToast(`Expiry notification sent to ${sub.cafeName}.`);
  };

  const handleReplyTicket = async (ticket: SupportTicket) => {
    const reply = (replyDrafts[ticket.id] || '').trim();
    if (!reply) return;
    await patchDocument('supportTickets', ticket.id, {
      adminReply: reply,
      status: 'resolved',
    });
    setReplyDrafts((prev) => ({ ...prev, [ticket.id]: '' }));
    showToast(`Replied and resolved ticket "${ticket.subject}".`);
  };

  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'analytics', label: 'Platform Analytics', icon: BarChart3 },
    {
      id: 'cafes',
      label: pendingCafeList.length > 0
        ? `Approvals (${pendingCafeList.length} Pending)`
        : `Cafes & Approvals (${cafes.length})`,
      icon: Building2,
    },
    { id: 'subscriptions', label: 'Duration & Access', icon: CreditCard },
    { id: 'customers', label: `Customers (${customers.length})`, icon: Users },
    {
      id: 'support',
      label: `Support (${tickets.filter((t) => t.status !== 'resolved').length})`,
      icon: LifeBuoy,
    },
  ];

  return (
    <div className="min-h-screen bg-[#FAF6F0] flex">
      {/* Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#2C1E16] text-[#FAF6F0] sticky top-0 h-screen">
        <div className="p-4 border-b border-[#3E291C] space-y-2.5">
          <BrandLogo variant="sidebar" className="border-[#5A3D2B]" />
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9CE3BC]">
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span>Admin Console</span>
          </div>
          <p className="text-[11px] text-[#C7B39F] truncate">{staffUser?.email}</p>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2E6F4E] text-white'
                    : 'text-[#DECBB9] hover:bg-[#3E291C] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-[#3E291C] space-y-1.5">
          <button
            type="button"
            onClick={signOutStaff}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#3E291C] text-xs font-semibold text-[#FAF6F0] hover:bg-[#4A2E1B] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white border-b border-[#E8DFD3] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden">
              <BrandLogo variant="pill" />
            </div>
            <h1 className="font-display text-lg sm:text-xl font-semibold text-[#2C1E16] truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-4 text-xs font-medium text-[#6B472E]">
            <Link to="/cafe/roast-and-bloom" className="hover:text-[#2C1E16] whitespace-nowrap">
              Customer Menu
            </Link>
            <button
              type="button"
              onClick={signOutStaff}
              className="lg:hidden text-[#9B3426] font-semibold"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Mobile Tab Bar */}
        <div className="lg:hidden bg-white border-b border-[#E8DFD3] px-4 py-2 flex gap-2 overflow-x-auto no-scrollbar">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                activeTab === item.id
                  ? 'bg-[#2C1E16] text-[#FAF6F0]'
                  : 'bg-[#FAF6F0] text-[#6B472E]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {(() => {
            const fbStatus = getFirebaseAuthStatus();
            if (!fbStatus.ready || fbStatus.email === PLATFORM_ADMIN_EMAIL) return null;
            return (
              <div className="bg-[#FFF5F5] border-2 border-[#E7B8B2] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#9B3426]">
                <p className="leading-relaxed">
                  <strong>One-time Firebase reconnect required:</strong> Your browser is not signed into Firebase Auth as{' '}
                  <span className="font-mono">{PLATFORM_ADMIN_EMAIL}</span> yet. Click <strong>Reconnect Admin</strong> and sign back in once to save approvals &amp; duration changes to Firestore.
                </p>
                <button
                  type="button"
                  onClick={signOutStaff}
                  className="px-3.5 py-2 rounded-xl bg-[#9B3426] text-white font-semibold hover:bg-[#7A271C] whitespace-nowrap cursor-pointer"
                >
                  Reconnect Admin
                </button>
              </div>
            );
          })()}

          {/* Always-visible Pending Cafe Approval Requests Banner */}
          {pendingCafeList.length > 0 && (
            <div className="bg-[#FFF9F2] border-2 border-[#D97706] rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-full bg-[#D97706] text-white flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="font-display text-base sm:text-lg font-semibold text-[#78350F]">
                      {pendingCafeList.length} New Cafe Approval Request
                      {pendingCafeList.length === 1 ? '' : 's'}
                    </h2>
                    <p className="text-xs text-[#92400E]">
                      New cafes stay locked out until you approve them here.
                    </p>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingCafeList.map((cafe) => (
                  <div
                    key={cafe.id}
                    className="bg-white border border-[#FCD34D] rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-sm text-[#2C1E16]">{cafe.name}</p>
                      <p className="text-xs text-[#6B472E] mt-0.5">
                        Owner: <strong>{cafe.ownerName}</strong> · {cafe.email}
                      </p>
                      <p className="text-xs text-[#8B654B] mt-0.5">
                        {cafe.businessCategory} · {cafe.phone} · {cafe.address}
                      </p>
                      <p className="text-[11px] font-mono text-[#8B654B] mt-1">
                        Requested: {formatDateTime(cafe.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-[#F2EAE0]">
                      <button
                        type="button"
                        onClick={() => handleCafeApproval(cafe, 'approved')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve Cafe
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCafeApproval(cafe, 'rejected')}
                        className="inline-flex items-center justify-center gap-1 py-2 px-3 rounded-lg border border-[#E7B8B2] text-[#9B3426] text-xs font-semibold hover:bg-[#FFF5F5] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'analytics' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Registered Cafes', value: String(cafes.length) },
                  { label: 'Active Approved Cafes', value: String(metrics.activeCafes) },
                  { label: 'Pending Approval', value: String(metrics.pendingCafes) },
                  { label: 'Monthly Sub MRR', value: formatMoney(metrics.mrr, '₹') },
                  { label: 'Platform Order GMV', value: formatMoney(metrics.totalGmv, '₹') },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white border border-[#E8DFD3] rounded-xl p-4">
                    <p className="text-xs text-[#8B654B]">{kpi.label}</p>
                    <p className="font-mono text-xl font-semibold text-[#2C1E16] mt-1.5 tabular-nums">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="bg-white border border-[#E8DFD3] rounded-xl p-5">
                <h2 className="font-display text-lg font-semibold text-[#2C1E16]">
                  Revenue Report by Cafe
                </h2>
                <p className="text-xs text-[#8B654B] mb-4">
                  Gross order volume generated across every cafe on CremaStamp
                </p>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={metrics.cafeSalesChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F2EAE0" />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6B472E' }} />
                      <YAxis tick={{ fontSize: 12, fill: '#6B472E' }} />
                      <Tooltip />
                      <Bar dataKey="gmv" name="Order GMV (₹)" fill="#2E6F4E" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}

          {activeTab === 'cafes' && (
            <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                      <th className="py-3 px-4 font-semibold">Cafe & Direct URL</th>
                      <th className="py-3 px-4 font-semibold">Owner</th>
                      <th className="py-3 px-4 font-semibold">Approval</th>
                      <th className="py-3 px-4 font-semibold">Remaining Time</th>
                      <th className="py-3 px-4 font-semibold">Account</th>
                      <th className="py-3 px-4 font-semibold text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2EAE0]">
                    {cafes.map((cafe) => {
                      const sub = getSubForCafe(cafe.id);
                      const rem = computeRemainingTime(sub);
                      return (
                        <tr key={cafe.id} className="hover:bg-[#FDFBF7]">
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-[#2C1E16]">{cafe.name}</p>
                            <p className="text-xs font-mono text-[#8B654B]">
                              /cafe/{cafe.id} · {cafe.businessCategory}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#6B472E]">
                            <p className="font-medium text-[#2C1E16]">{cafe.ownerName}</p>
                            <p>{cafe.email}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs font-semibold capitalize">
                            <span
                              className={
                                cafe.approvalStatus === 'approved'
                                  ? 'text-[#2E6F4E]'
                                  : cafe.approvalStatus === 'rejected'
                                  ? 'text-[#9B3426]'
                                  : 'text-[#B45309]'
                              }
                            >
                              {cafe.approvalStatus}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                rem.urgency === 'expired'
                                  ? 'text-[#9B3426]'
                                  : rem.urgency === 'soon'
                                  ? 'text-[#B45309]'
                                  : 'text-[#2E6F4E]'
                              }`}
                            >
                              {sub ? formatCountdownCompact(rem) : 'Unlimited'}
                            </span>
                            {sub && !sub.isUnlimited && (
                              <p className="text-[11px] text-[#8B654B]">
                                {formatDateOnly(sub.expiryDate)}
                              </p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs font-semibold">
                            <span className={cafe.active ? 'text-[#2E6F4E]' : 'text-[#9B3426]'}>
                              {cafe.active ? 'Active' : 'Deactivated'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDurationModal(cafe)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F3F9F5] border border-[#CFE4D7] text-xs font-semibold text-[#23593D] cursor-pointer"
                              >
                                <Clock className="w-3 h-3" />
                                Duration
                              </button>
                              <Link
                                to={`/cafe/${cafe.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0]"
                              >
                                Menu
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                              {cafe.approvalStatus !== 'approved' && (
                                <button
                                  type="button"
                                  onClick={() => handleCafeApproval(cafe, 'approved')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  Approve
                                </button>
                              )}
                              {cafe.approvalStatus !== 'rejected' && (
                                <button
                                  type="button"
                                  onClick={() => handleCafeApproval(cafe, 'rejected')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E7B8B2] text-[#9B3426] text-xs font-semibold cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                  Reject
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleToggleCafeActive(cafe)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#FAF6F0] border border-[#E8DFD3] text-xs font-semibold text-[#4A2E1B] cursor-pointer"
                              >
                                {cafe.active ? 'Deactivate' : 'Activate'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'subscriptions' && (
            <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E8DFD3]">
                <p className="text-xs text-[#6B472E]">
                  Set or extend any cafe&apos;s access duration by days, weeks, months, years, exact date, or unlimited. Cafe owners see a live ticking countdown timer. Expiring access never deletes any cafe data.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                      <th className="py-3 px-4 font-semibold">Cafe</th>
                      <th className="py-3 px-4 font-semibold">Live Remaining Timer</th>
                      <th className="py-3 px-4 font-semibold">Expiry Date</th>
                      <th className="py-3 px-4 font-semibold text-right">Quick Extend &amp; Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2EAE0]">
                    {cafes.map((cafe) => {
                      const sub = getSubForCafe(cafe.id);
                      return (
                        <tr key={cafe.id} className="hover:bg-[#FDFBF7]">
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-[#2C1E16]">{cafe.name}</p>
                            <p className="text-xs text-[#8B654B]">{cafe.email}</p>
                          </td>
                          <td className="py-3.5 px-4">
                            {sub ? (
                              <AccessCountdownTimer subscription={sub} variant="header" />
                            ) : (
                              <span className="text-xs font-semibold text-[#2E6F4E]">Unlimited</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#6B472E] tabular-nums">
                            {sub && !sub.isUnlimited
                              ? formatDateTime(sub.expiryDate)
                              : 'No expiry'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex flex-wrap gap-1.5 justify-end">
                              <button
                                type="button"
                                disabled={durationBusy}
                                onClick={() =>
                                  applyDurationChange({ cafe, mode: 'extend', amount: 1, unit: 'days' })
                                }
                                className="px-2 py-1.5 rounded-lg bg-[#FAF6F0] border border-[#E8DFD3] text-[11px] font-semibold text-[#4A2E1B] cursor-pointer"
                              >
                                +1 Day
                              </button>
                              <button
                                type="button"
                                disabled={durationBusy}
                                onClick={() =>
                                  applyDurationChange({ cafe, mode: 'extend', amount: 1, unit: 'weeks' })
                                }
                                className="px-2 py-1.5 rounded-lg bg-[#FAF6F0] border border-[#E8DFD3] text-[11px] font-semibold text-[#4A2E1B] cursor-pointer"
                              >
                                +1 Week
                              </button>
                              <button
                                type="button"
                                disabled={durationBusy}
                                onClick={() =>
                                  applyDurationChange({ cafe, mode: 'extend', amount: 1, unit: 'months' })
                                }
                                className="px-2 py-1.5 rounded-lg bg-[#F3F9F5] border border-[#CFE4D7] text-[11px] font-semibold text-[#23593D] cursor-pointer"
                              >
                                +1 Month
                              </button>
                              <button
                                type="button"
                                disabled={durationBusy}
                                onClick={() =>
                                  applyDurationChange({ cafe, mode: 'extend', amount: 1, unit: 'years' })
                                }
                                className="px-2 py-1.5 rounded-lg bg-[#F3F9F5] border border-[#CFE4D7] text-[11px] font-semibold text-[#23593D] cursor-pointer"
                              >
                                +1 Year
                              </button>
                              <button
                                type="button"
                                onClick={() => openDurationModal(cafe)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-[11px] font-semibold cursor-pointer"
                              >
                                Custom Duration
                              </button>
                              {sub && (
                                <button
                                  type="button"
                                  onClick={() => handleSendExpiryReminder(sub)}
                                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#E8DFD3] text-[#4A2E1B] text-[11px] font-semibold cursor-pointer"
                                >
                                  <Bell className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'customers' && (
            <div className="bg-white border border-[#E8DFD3] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E8DFD3] bg-[#FAF6F0] text-xs text-[#6B472E]">
                      <th className="py-3 px-4 font-semibold">Customer</th>
                      <th className="py-3 px-4 font-semibold">Mobile</th>
                      <th className="py-3 px-4 font-semibold text-right">Orders</th>
                      <th className="py-3 px-4 font-semibold text-right">Loyalty Cards</th>
                      <th className="py-3 px-4 font-semibold text-right">Saved Cafes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F2EAE0]">
                    {customers.map((cust) => {
                      const custOrders = orders.filter(
                        (o) =>
                          o.customerId === cust.id ||
                          o.customerMobile.replace(/\D/g, '').slice(-10) ===
                            cust.mobile.replace(/\D/g, '').slice(-10)
                      );
                      const custCards = loyaltyCards.filter((c) => c.customerId === cust.id);
                      return (
                        <tr key={cust.id} className="hover:bg-[#FDFBF7]">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#2C1E16]">{cust.name}</p>
                            <p className="text-xs text-[#8B654B]">{cust.email || 'Mobile account'}</p>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[#6B472E]">
                            {cust.mobile}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {custOrders.length}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {custCards.length}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {cust.savedCafeIds?.length || 0}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'support' && (
            <div className="space-y-4">
              {tickets.length === 0 ? (
                <div className="bg-white border border-[#E8DFD3] rounded-xl p-8 text-center text-sm text-[#8B654B]">
                  No support tickets submitted yet.
                </div>
              ) : (
                tickets
                  .slice()
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .map((tkt) => (
                    <div
                      key={tkt.id}
                      className="bg-white border border-[#E8DFD3] rounded-xl p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-sm text-[#2C1E16]">{tkt.subject}</h3>
                          <p className="text-xs text-[#8B654B]">
                            {tkt.cafeName} ({tkt.ownerEmail}) · {formatDateTime(tkt.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold capitalize ${
                            tkt.status === 'resolved' ? 'text-[#2E6F4E]' : 'text-[#B45309]'
                          }`}
                        >
                          {tkt.status}
                        </span>
                      </div>
                      <p className="text-sm text-[#6B472E]">{tkt.message}</p>
                      {tkt.adminReply ? (
                        <div className="bg-[#F3F9F5] border border-[#CFE4D7] rounded-lg p-3 text-xs text-[#23593D]">
                          <strong>Admin Reply:</strong> {tkt.adminReply}
                        </div>
                      ) : (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            value={replyDrafts[tkt.id] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [tkt.id]: e.target.value }))
                            }
                            placeholder="Write reply and mark resolved..."
                            className="flex-1 rounded-lg border border-[#E8DFD3] px-3 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleReplyTicket(tkt)}
                            className="px-4 py-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold cursor-pointer"
                          >
                            Reply & Resolve
                          </button>
                        </div>
                      )}
                    </div>
                  ))
              )}
            </div>
          )}
        </main>
      </div>

      {/* Custom Cafe Access Duration Modal */}
      {durationTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F140E]/55 p-3 sm:p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-[#E8DFD3] rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#2C1E16]">
                  Change Cafe Duration
                </h2>
                <p className="text-xs text-[#6B472E] mt-0.5">
                  {durationTarget.name} · {durationTarget.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDurationTarget(null)}
                className="p-1.5 rounded-lg text-[#6B472E] hover:bg-[#FAF6F0] cursor-pointer"
                aria-label="Close duration modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <AccessCountdownTimer subscription={getSubForCafe(durationTarget.id)} variant="banner" />

            {/* Quick Presets */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#6B472E]">Quick Set From Now</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { label: '1 Day', amount: 1, unit: 'days' },
                    { label: '1 Week', amount: 1, unit: 'weeks' },
                    { label: '1 Month', amount: 1, unit: 'months' },
                    { label: '3 Months', amount: 3, unit: 'months' },
                    { label: '6 Months', amount: 6, unit: 'months' },
                    { label: '1 Year', amount: 1, unit: 'years' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={durationBusy}
                    onClick={() =>
                      applyDurationChange({
                        cafe: durationTarget,
                        mode: 'set',
                        amount: preset.amount,
                        unit: preset.unit,
                      })
                    }
                    className="py-2 px-3 rounded-xl bg-[#FAF6F0] border border-[#E8DFD3] text-xs font-semibold text-[#2C1E16] hover:bg-[#F3F9F5] hover:border-[#2E6F4E] cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Amount & Unit */}
            <div className="space-y-2 pt-3 border-t border-[#F2EAE0]">
              <p className="text-xs font-semibold text-[#6B472E]">Custom Duration</p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={durationAmount}
                  onChange={(e) => setDurationAmount(e.target.value)}
                  className="w-24 rounded-xl border border-[#E8DFD3] px-3 py-2 text-sm font-mono font-semibold"
                />
                <select
                  value={durationUnit}
                  onChange={(e) => setDurationUnit(e.target.value as DurationUnit)}
                  className="flex-1 rounded-xl border border-[#E8DFD3] bg-white px-3 py-2 text-sm font-medium"
                >
                  <option value="days">Day(s)</option>
                  <option value="weeks">Week(s)</option>
                  <option value="months">Month(s)</option>
                  <option value="years">Year(s)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={durationBusy}
                  onClick={() =>
                    applyDurationChange({
                      cafe: durationTarget,
                      mode: 'set',
                      amount: Number(durationAmount) || 1,
                      unit: durationUnit,
                    })
                  }
                  className="py-2.5 px-3 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] cursor-pointer"
                >
                  Set From Now
                </button>
                <button
                  type="button"
                  disabled={durationBusy}
                  onClick={() =>
                    applyDurationChange({
                      cafe: durationTarget,
                      mode: 'extend',
                      amount: Number(durationAmount) || 1,
                      unit: durationUnit,
                    })
                  }
                  className="py-2.5 px-3 rounded-xl bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
                >
                  Add to Remaining
                </button>
              </div>
            </div>

            {/* Exact Date Override */}
            <div className="space-y-2 pt-3 border-t border-[#F2EAE0]">
              <p className="text-xs font-semibold text-[#6B472E]">Exact Expiry Date &amp; Time</p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="datetime-local"
                  value={durationExactDate}
                  onChange={(e) => setDurationExactDate(e.target.value)}
                  className="flex-1 min-w-[180px] rounded-xl border border-[#E8DFD3] px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={durationBusy || !durationExactDate}
                  onClick={() =>
                    applyDurationChange({
                      cafe: durationTarget,
                      mode: 'set',
                      exactExpiryIso: new Date(durationExactDate).toISOString(),
                    })
                  }
                  className="px-3.5 py-2 rounded-xl border border-[#E8DFD3] bg-[#FAF6F0] text-xs font-semibold text-[#2C1E16] disabled:opacity-50 cursor-pointer"
                >
                  Save Date
                </button>
              </div>
            </div>

            {/* Unlimited / Expire Actions */}
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#F2EAE0]">
              <button
                type="button"
                disabled={durationBusy}
                onClick={() => applyDurationChange({ cafe: durationTarget, mode: 'unlimited' })}
                className="px-3.5 py-2 rounded-xl bg-[#F3F9F5] border border-[#CFE4D7] text-xs font-semibold text-[#23593D] cursor-pointer"
              >
                Set Unlimited
              </button>
              <button
                type="button"
                disabled={durationBusy}
                onClick={() => applyDurationChange({ cafe: durationTarget, mode: 'expire' })}
                className="px-3.5 py-2 rounded-xl border border-[#E7B8B2] text-xs font-semibold text-[#9B3426] hover:bg-[#FFF5F5] cursor-pointer"
              >
                Expire Now
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
};
