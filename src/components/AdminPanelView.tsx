import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  Film,
  FolderPlus,
  Globe,
  IndianRupee,
  Lock,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Users,
  Video,
} from 'lucide-react';
import { api } from '../api';
import {
  COURSE_CATEGORIES,
  buildTelUrl,
  buildWhatsAppUrl,
  type AppSettings,
  type AttendanceRecord,
  type ClientPayment,
  type Course,
  type DashboardStats,
  type EmployeeProfile,
  type PaidClient,
  type PaidClientsSummary,
} from '../types';
import { SettingsView } from './SettingsView';

interface AdminPanelViewProps {
  settings: AppSettings;
  stats: DashboardStats | null;
  onSettingsUpdated: (s: AppSettings) => void;
  onDataRefresh: () => Promise<void>;
  onAddLead: () => void;
  onNavigateTab: (tab: 'leads' | 'map' | 'attendance' | 'courses') => void;
  onToast: (msg: string) => void;
}

type AdminSection =
  | 'overview'
  | 'payments'
  | 'courses'
  | 'attendance'
  | 'settings';

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  settings,
  stats,
  onSettingsUpdated,
  onDataRefresh,
  onAddLead,
  onNavigateTab,
  onToast,
}) => {
  const expectedPin = (settings.adminPin || '1234').trim();
  const [unlocked, setUnlocked] = useState(
    () => sessionStorage.getItem('bb_admin_unlocked') === '1'
  );
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [section, setSection] = useState<AdminSection>('overview');
  const [firebaseStatus, setFirebaseStatus] = useState<{
    configured: boolean;
    connected: boolean;
    databaseExists: boolean;
    projectId: string;
    projectNumber: string;
    storageBucket: string;
    authMode: 'service_account' | 'api_key';
    lastCheckedAt: string | null;
    lastSyncedAt: string | null;
    lastError: string | null;
    syncedCounts: Record<string, number>;
  } | null>(null);
  const [syncingFirebase, setSyncingFirebase] = useState(false);
  const [courses, setCourses] = useState<Course[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [teamMembers, setTeamMembers] = useState<EmployeeProfile[]>([]);
  const [paidClients, setPaidClients] = useState<PaidClient[]>([]);
  const [payments, setPayments] = useState<ClientPayment[]>([]);
  const [paymentSummary, setPaymentSummary] =
    useState<PaidClientsSummary | null>(null);

  // Payment entry form state
  const [payClientId, setPayClientId] = useState('');
  const [payAmount, setPayAmount] = useState('2500');
  const [payMonth, setPayMonth] = useState(
    new Date().toISOString().slice(0, 7)
  );
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payMode, setPayMode] = useState('UPI');
  const [payNotes, setPayNotes] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Add Paid Client form
  const [newPaidBiz, setNewPaidBiz] = useState('');
  const [newPaidPhone, setNewPaidPhone] = useState('');
  const [newPaidWebsite, setNewPaidWebsite] = useState('');
  const [newPaidFee, setNewPaidFee] = useState('2500');

  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [syncing, setSyncing] = useState(false);

  // New Course form
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseCategory, setNewCourseCategory] =
    useState<string>('Web Design');
  const [newCourseDesc, setNewCourseDesc] = useState('');

  // New Module form
  const [newModuleTitle, setNewModuleTitle] = useState('');

  // New Lesson / Video Upload form
  const [targetModuleId, setTargetModuleId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonDuration, setLessonDuration] = useState('15:00');
  const [lessonDesc, setLessonDesc] = useState('');
  const [lessonVideoUrl, setLessonVideoUrl] = useState('');
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [savingLesson, setSavingLesson] = useState(false);

  // Admin PIN change
  const [newAdminPin, setNewAdminPin] = useState(expectedPin);

  const loadAdminData = useCallback(async () => {
    try {
      const [coursesRes, attRes, paidRes, empRes, fbRes] = await Promise.all([
        api.getCourses(),
        api.getAttendance(),
        api.getPaidClients(payMonth),
        api.getEmployees(),
        api.getFirebaseStatus().catch(() => null),
      ]);
      if (fbRes) setFirebaseStatus(fbRes);
      setCourses(coursesRes.courses);
      setAttendance(attRes.records);
      setPaidClients(paidRes.clients);
      setTeamMembers(empRes.employees);
      setPayments(paidRes.payments);
      setPaymentSummary(paidRes.summary);
      if (
        paidRes.clients.length > 0 &&
        (!payClientId || !paidRes.clients.some((c) => c.id === payClientId))
      ) {
        setPayClientId(paidRes.clients[0].id);
      }
      if (
        coursesRes.courses.length > 0 &&
        (!selectedCourseId ||
          !coursesRes.courses.some((c) => c.id === selectedCourseId))
      ) {
        setSelectedCourseId(coursesRes.courses[0].id);
      }
    } catch (err) {
      console.error('Failed to load admin data:', err);
    }
  }, [selectedCourseId, payMonth, payClientId]);

  useEffect(() => {
    if (unlocked) {
      loadAdminData();
    }
  }, [unlocked, loadAdminData]);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expectedPin || pinInput.trim() === expectedPin) {
      sessionStorage.setItem('bb_admin_unlocked', '1');
      setUnlocked(true);
      setPinError('');
    } else {
      setPinError('Incorrect Admin PIN. Try again.');
    }
  };

  const handleLock = () => {
    sessionStorage.removeItem('bb_admin_unlocked');
    setUnlocked(false);
    setPinInput('');
  };

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) || null;

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseTitle.trim()) return;
    const res = await api.createCourse({
      title: newCourseTitle.trim(),
      category: newCourseCategory,
      description: newCourseDesc.trim(),
    });
    setNewCourseTitle('');
    setNewCourseDesc('');
    setSelectedCourseId(res.course.id);
    onToast(`Course "${res.course.title}" created`);
    await loadAdminData();
  };

  const handleCreateModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !newModuleTitle.trim()) return;
    const res = await api.createModule(selectedCourse.id, newModuleTitle.trim());
    setNewModuleTitle('');
    setTargetModuleId(res.module.id);
    onToast(`Module added to ${selectedCourse.title}`);
    await loadAdminData();
  };

  const handleVideoFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVideo(true);
    try {
      const { videoUrl } = await api.uploadCourseVideo(file);
      setLessonVideoUrl(videoUrl);
      if (!lessonTitle.trim()) {
        setLessonTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      onToast('Video uploaded! Click "Add Class Video" to save to module.');
    } catch (err: any) {
      onToast(err?.message || 'Video upload failed');
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    const modId =
      targetModuleId || selectedCourse?.modules[0]?.id || '';
    if (!modId || !lessonTitle.trim()) {
      onToast('Select a module and enter a class title');
      return;
    }
    setSavingLesson(true);
    try {
      await api.createLesson(modId, {
        title: lessonTitle.trim(),
        description: lessonDesc.trim(),
        videoUrl: lessonVideoUrl.trim(),
        duration: lessonDuration.trim() || '15:00',
      });
      setLessonTitle('');
      setLessonDesc('');
      setLessonVideoUrl('');
      onToast('Class video added to module!');
      await loadAdminData();
    } finally {
      setSavingLesson(false);
    }
  };

  const handleSyncSheet = async () => {
    setSyncing(true);
    try {
      const res = await api.syncGoogleSheet();
      onToast(
        res.ok
          ? `Google Sheet synced! (${res.pushed} pushed, ${res.pulled} pulled)`
          : res.error || 'Sync failed'
      );
      await onDataRefresh();
    } finally {
      setSyncing(false);
    }
  };

  if (!unlocked) {
    return (
      <div className="mx-auto mt-8 max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-md">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B2545] text-white">
            <Lock className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-[#0B2545]">
              Admin Control Panel
            </h1>
            <p className="text-xs text-slate-500">
              Enter Admin PIN to manage courses, videos, leads & settings
            </p>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="mt-5 space-y-3">
          <input
            type="password"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="Enter Admin PIN (default: 1234)"
            autoFocus
            className="w-full rounded-xl border border-slate-200 px-4 py-3 text-center font-mono text-base tracking-widest outline-none focus:border-blue-500"
          />
          {pinError && (
            <p className="text-xs font-semibold text-rose-600">{pinError}</p>
          )}
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B2545] px-4 py-3 text-xs font-bold text-white hover:bg-[#133866]"
          >
            <Unlock className="h-4 w-4" />
            Unlock Admin Panel
          </button>
        </form>
      </div>
    );
  }

  const totalLessons = courses.reduce(
    (sum, c) =>
      sum + c.modules.reduce((mSum, m) => mSum + m.lessons.length, 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Admin Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-gradient-to-r from-[#0B2545] to-[#1E88E5] p-5 text-white shadow-md">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-7 w-7 text-sky-200" />
          <div>
            <h1 className="text-lg font-extrabold">
              Big Boss Admin Control Panel
            </h1>
            <p className="text-xs text-sky-100">
              Control Courses, Video Classes, Leads, Attendance & App Settings
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLock}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25"
        >
          <Lock className="h-3.5 w-3.5" />
          Lock Admin
        </button>
      </div>

      {/* Admin Sub-Navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'payments', label: 'Paid Clients & Payments', icon: IndianRupee },
          { id: 'overview', label: 'App Overview', icon: ShieldCheck },
          { id: 'courses', label: 'Courses & Video Upload', icon: Video },
          { id: 'attendance', label: 'Attendance Records', icon: CalendarCheck },
          { id: 'settings', label: 'Branding, Map & Sheet', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id as AdminSection)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                active
                  ? 'bg-[#0B2545] text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* SECTION 0: PAID CLIENTS & MONTHLY PAYMENTS */}
      {section === 'payments' && (
        <div className="space-y-5">
          {/* Revenue Summary */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
              <p className="text-xs font-semibold text-emerald-800">
                Collected ({payMonth})
              </p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-900">
                ₹
                {(paymentSummary?.collectedThisMonth ?? 0).toLocaleString(
                  'en-IN'
                )}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                Total All-Time
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                ₹
                {(paymentSummary?.totalCollectedAllTime ?? 0).toLocaleString(
                  'en-IN'
                )}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                Active Paid Clients
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {paymentSummary?.activeClients ?? paidClients.length}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
              <p className="text-xs font-semibold text-amber-800">
                Pending ({payMonth})
              </p>
              <p className="mt-1 text-2xl font-extrabold text-amber-900">
                {paymentSummary?.pendingThisMonthCount ?? 0}
              </p>
            </div>
          </div>

          {/* Enter Payment Amount Form */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!payClientId) return;
              const amt = Number(payAmount);
              if (!Number.isFinite(amt) || amt <= 0) {
                onToast('Enter a valid amount');
                return;
              }
              setSavingPayment(true);
              try {
                await api.recordClientPayment(payClientId, {
                  amount: amt,
                  paymentDate: payDate,
                  paymentMonth: payMonth,
                  paymentMode: payMode,
                  notes: payNotes.trim(),
                });
                setPayNotes('');
                onToast(`Payment ₹${amt} recorded & syncing to Google Sheet!`);
                await loadAdminData();
              } finally {
                setSavingPayment(false);
              }
            }}
            className="rounded-2xl border border-blue-200 bg-sky-50/40 p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#0B2545]">
                <IndianRupee className="h-4 w-4 text-emerald-600" />
                Enter Monthly Payment Received
              </h2>
              <div className="flex gap-1.5">
                {['2000', '2500', '3000'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setPayAmount(amt)}
                    className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                      payAmount === amt
                        ? 'bg-[#0B2545] text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Paid Client *
                </label>
                <select
                  value={payClientId}
                  onChange={(e) => setPayClientId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-blue-500"
                >
                  {paidClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.id} {c.businessName} (Fee: ₹{c.monthlyFee})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Billing Month
                </label>
                <input
                  type="month"
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Mode
                </label>
                <select
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-blue-500"
                >
                  <option value="UPI">UPI</option>
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Card">Card</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Payment remarks / UPI ref (optional)..."
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={savingPayment}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {savingPayment ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </form>

          {/* Paid Clients Cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {paidClients.map((client) => {
              const isPaidMonth = client.paidThisMonth >= client.monthlyFee;
              return (
                <div
                  key={client.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900">
                        <span className="mr-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                          #{client.id}
                        </span>
                        {client.businessName}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {client.phone}
                        {client.contactName ? ` • ${client.contactName}` : ''}
                        {client.sourceRow ? ` • Row ${client.sourceRow}` : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        isPaidMonth
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      {isPaidMonth
                        ? `Paid ₹${client.paidThisMonth}`
                        : `Due ₹${Math.max(
                            0,
                            client.monthlyFee - client.paidThisMonth
                          )}`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span>
                      Monthly Fee: <strong>₹{client.monthlyFee}</strong> • Total
                      Paid: <strong>₹{client.totalPaid}</strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={buildTelUrl(client.phone)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        <Phone className="h-3 w-3" />
                        Call
                      </a>
                      <a
                        href={buildWhatsAppUrl(
                          {
                            id: client.id,
                            name: client.businessName,
                            company: client.businessName,
                            phone: client.phone,
                            whatsapp: client.whatsapp,
                            serviceInterest: 'Monthly Website & Maintenance',
                          } as any,
                          `Hi {{name}}, reminder for your monthly plan of ₹${client.monthlyFee}. Thank you!`,
                          settings.defaultCountryCode
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        <MessageCircle className="h-3 w-3" />
                        WA
                      </a>
                      {client.websiteUrl && (
                        <a
                          href={client.websiteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700"
                        >
                          <Globe className="h-3 w-3" />
                          Site
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Paid Client */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newPaidBiz.trim() || !newPaidPhone.trim()) return;
              await api.createPaidClient({
                businessName: newPaidBiz.trim(),
                phone: newPaidPhone.trim(),
                websiteUrl: newPaidWebsite.trim(),
                monthlyFee: Number(newPaidFee) || 2500,
              });
              setNewPaidBiz('');
              setNewPaidPhone('');
              setNewPaidWebsite('');
              onToast('New paid client added!');
              await loadAdminData();
            }}
            className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Add Another Monthly Paid Client
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
              <input
                type="text"
                required
                value={newPaidBiz}
                onChange={(e) => setNewPaidBiz(e.target.value)}
                placeholder="Business Name"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
              <input
                type="text"
                required
                value={newPaidPhone}
                onChange={(e) => setNewPaidPhone(e.target.value)}
                placeholder="Mobile Number"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
              <input
                type="url"
                value={newPaidWebsite}
                onChange={(e) => setNewPaidWebsite(e.target.value)}
                placeholder="Website URL (optional)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
              <input
                type="number"
                value={newPaidFee}
                onChange={(e) => setNewPaidFee(e.target.value)}
                placeholder="Monthly Fee"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#0B2545] px-4 py-2 text-xs font-bold text-white hover:bg-[#133866]"
              >
                Add Client
              </button>
            </div>
          </form>

          {/* Payment History */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Payment History ({payments.length})
            </h3>
            {payments.length === 0 ? (
              <p className="text-xs text-slate-400">
                No payments recorded yet. Enter an amount above to record your first payment.
              </p>
            ) : (
              <div className="space-y-2">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">
                        {p.businessName}
                      </span>{' '}
                      • <strong className="text-emerald-700">₹{p.amount}</strong>{' '}
                      • {p.paymentMonth} ({p.paymentDate}) • {p.paymentMode}
                      {p.notes ? ` • ${p.notes}` : ''}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deletePayment(p.id);
                        onToast('Payment entry deleted');
                        await loadAdminData();
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 1: OVERVIEW */}
      {section === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Total Leads</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {stats?.totalLeads ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                Total Courses
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {courses.length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                Video Classes
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {totalLessons}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">
                Attendance Logs
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {attendance.length}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Quick App Controls
            </h2>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={onAddLead}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B2545] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#133866]"
              >
                <Plus className="h-4 w-4" />
                Add New Lead
              </button>
              <button
                type="button"
                onClick={handleSyncSheet}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <RefreshCw
                  className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`}
                />
                {syncing ? 'Syncing...' : 'Sync Google Sheet Now'}
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('courses')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <BookOpen className="h-4 w-4 text-blue-600" />
                Open Student Courses
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('leads')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                <Users className="h-4 w-4 text-blue-600" />
                Manage Leads
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Google Firebase Cloud Database
                </h2>
                <p className="text-xs text-slate-500">
                  Project:{' '}
                  <span className="font-semibold text-slate-700">
                    {firebaseStatus?.projectId || 'big-boss-digital-marketing-app'}
                  </span>{' '}
                  • Mode: {firebaseStatus?.authMode || 'api_key'}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  firebaseStatus?.connected
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    firebaseStatus?.connected ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {firebaseStatus?.connected
                  ? 'Connected & Live Syncing'
                  : firebaseStatus?.databaseExists === false
                    ? 'Create Firestore DB in Console'
                    : 'Checking / Not Connected'}
              </span>
            </div>

            {firebaseStatus?.lastError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1.5">
                <p className="font-semibold">{firebaseStatus.lastError}</p>
                {!firebaseStatus.databaseExists && (
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseStatus.projectId || 'big-boss-digital-marketing-app'}/firestore`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block font-bold text-blue-700 underline"
                  >
                    Open Firebase Console → Firestore Database → Create Database
                  </a>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncingFirebase}
                onClick={async () => {
                  setSyncingFirebase(true);
                  try {
                    const res = await api.syncFirebaseNow();
                    setFirebaseStatus(res);
                    onToast(
                      res.ok
                        ? 'All app data synced to Firebase Firestore!'
                        : res.lastError || 'Firebase sync failed'
                    );
                  } catch (err) {
                    setFirebaseStatus((prev) =>
                      prev
                        ? {
                            ...prev,
                            connected: false,
                            lastError:
                              err instanceof Error ? err.message : String(err),
                          }
                        : prev
                    );
                    onToast('Firebase sync error — check Firestore status');
                  } finally {
                    setSyncingFirebase(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncingFirebase ? 'animate-spin' : ''}`}
                />
                {syncingFirebase ? 'Syncing Firebase...' : 'Sync All to Firebase'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await api.getFirebaseStatus();
                  setFirebaseStatus(res);
                  onToast(
                    res.connected
                      ? 'Firebase Firestore is connected!'
                      : res.lastError || 'Firebase not connected yet'
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Check Connection
              </button>
              {firebaseStatus?.lastSyncedAt && (
                <span className="text-[11px] text-slate-500">
                  Last synced:{' '}
                  {new Date(firebaseStatus.lastSyncedAt).toLocaleTimeString()}
                </span>
              )}
            </div>

            {firebaseStatus?.syncedCounts &&
              Object.keys(firebaseStatus.syncedCounts).length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {Object.entries(firebaseStatus.syncedCounts).map(
                    ([col, count]) => (
                      <span
                        key={col}
                        className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                      >
                        {col}: {count}
                      </span>
                    )
                  )}
                </div>
              )}
          </div>

          {/* Team Roles & Earnings Control */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Team Accounts &amp; Roles ({teamMembers.length})
            </h2>
            {teamMembers.length === 0 ? (
              <p className="text-xs text-slate-400">
                No Google accounts joined yet.
              </p>
            ) : (
              <div className="space-y-2">
                {teamMembers.map((emp) => (
                  <div
                    key={emp.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">
                        {emp.name}
                      </span>{' '}
                      ({emp.email}) • Earned:{' '}
                      <strong className="text-emerald-700">
                        ₹{emp.totalEarned}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={emp.role}
                        onChange={async (e) => {
                          const role = e.target.value as 'admin' | 'employee';
                          await api.updateEmployeeRole(emp.id, role);
                          onToast(`${emp.name} role set to ${role}`);
                          await loadAdminData();
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold outline-none"
                      >
                        <option value="employee">Employee</option>
                        <option value="admin">Admin</option>
                      </select>
                      {emp.balanceDue > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.recordEmployeePayout(emp.id, {
                              amount: emp.balanceDue,
                              notes: 'Admin payout',
                            });
                            onToast(
                              `Paid ₹${emp.balanceDue} to ${emp.name}`
                            );
                            await loadAdminData();
                          }}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          Pay ₹{emp.balanceDue}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Change Admin PIN */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              Admin Security PIN
            </h2>
            <div className="flex max-w-sm gap-2">
              <input
                type="text"
                value={newAdminPin}
                onChange={(e) => setNewAdminPin(e.target.value)}
                placeholder="New PIN"
                className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={async () => {
                  const res = await api.updateSettings({
                    adminPin: newAdminPin.trim() || '1234',
                  });
                  onSettingsUpdated(res.settings);
                  onToast('Admin PIN updated');
                }}
                className="rounded-xl bg-[#0B2545] px-4 py-2 text-xs font-bold text-white"
              >
                Save PIN
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: COURSES & VIDEO UPLOAD */}
      {section === 'courses' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left: Course List + Create Course */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
              <h2 className="text-sm font-bold text-slate-900">
                All Courses ({courses.length})
              </h2>
              <div className="space-y-2">
                {courses.map((c) => {
                  const active = c.id === selectedCourseId;
                  return (
                    <div
                      key={c.id}
                      className={`flex items-center justify-between rounded-xl border p-3 transition ${
                        active
                          ? 'border-blue-500 bg-sky-50'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCourseId(c.id);
                          setTargetModuleId(c.modules[0]?.id || '');
                        }}
                        className="flex-1 text-left"
                      >
                        <p className="text-xs font-bold text-slate-900">
                          {c.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {c.category} • {c.modules.length} modules
                        </p>
                      </button>
                      <button
                        type="button"
                        title="Delete Course"
                        onClick={async () => {
                          if (window.confirm(`Delete course "${c.title}"?`)) {
                            await api.deleteCourse(c.id);
                            onToast('Course deleted');
                            await loadAdminData();
                          }
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Create New Course */}
            <form
              onSubmit={handleCreateCourse}
              className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
            >
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                <Plus className="h-4 w-4 text-blue-600" />
                Create New Course
              </h3>
              <input
                type="text"
                required
                value={newCourseTitle}
                onChange={(e) => setNewCourseTitle(e.target.value)}
                placeholder="Course Title (e.g. Advanced Web Design)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
              <select
                value={newCourseCategory}
                onChange={(e) => setNewCourseCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-blue-500"
              >
                {COURSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                value={newCourseDesc}
                onChange={(e) => setNewCourseDesc(e.target.value)}
                placeholder="Course description..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-[#0B2545] py-2 text-xs font-bold text-white hover:bg-[#133866]"
              >
                Create Course
              </button>
            </form>
          </div>

          {/* Right: Modules & Video Upload for Selected Course */}
          <div className="lg:col-span-2 space-y-4">
            {selectedCourse ? (
              <>
                {/* Upload Video Class Form */}
                <form
                  onSubmit={handleAddLesson}
                  className="rounded-2xl border border-blue-200 bg-sky-50/40 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-bold text-[#0B2545]">
                      <Film className="h-4 w-4 text-blue-600" />
                      Upload Video Class to &ldquo;{selectedCourse.title}&rdquo;
                    </h3>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-blue-700 border border-blue-200">
                      {selectedCourse.category}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Select Module *
                      </label>
                      <select
                        value={
                          targetModuleId || selectedCourse.modules[0]?.id || ''
                        }
                        onChange={(e) => setTargetModuleId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-blue-500"
                      >
                        {selectedCourse.modules.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Class / Lesson Title *
                      </label>
                      <input
                        type="text"
                        required
                        value={lessonTitle}
                        onChange={(e) => setLessonTitle(e.target.value)}
                        placeholder="e.g. Lesson 1: Figma Hero Design"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Upload Video File (MP4/WebM) or Paste Video URL
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={lessonVideoUrl}
                          onChange={(e) => setLessonVideoUrl(e.target.value)}
                          placeholder="/uploads/videos/... or https://..."
                          className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-blue-500"
                        />
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700">
                          <Upload className="h-3.5 w-3.5" />
                          {uploadingVideo ? 'Uploading...' : 'Upload Video'}
                          <input
                            type="file"
                            accept="video/*"
                            onChange={handleVideoFileUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Duration
                      </label>
                      <input
                        type="text"
                        value={lessonDuration}
                        onChange={(e) => setLessonDuration(e.target.value)}
                        placeholder="15:00"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={lessonDesc}
                      onChange={(e) => setLessonDesc(e.target.value)}
                      placeholder="Short class notes / summary..."
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={savingLesson || uploadingVideo}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B2545] px-5 py-2 text-xs font-bold text-white hover:bg-[#133866] disabled:opacity-50"
                    >
                      <Plus className="h-4 w-4" />
                      {savingLesson ? 'Adding...' : 'Add Class Video'}
                    </button>
                  </div>
                </form>

                {/* Add Module Form */}
                <form
                  onSubmit={handleCreateModule}
                  className="flex gap-2 rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <input
                    type="text"
                    value={newModuleTitle}
                    onChange={(e) => setNewModuleTitle(e.target.value)}
                    placeholder={`Add a new module to ${selectedCourse.title}...`}
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-900"
                  >
                    <FolderPlus className="h-4 w-4" />
                    Add Module
                  </button>
                </form>

                {/* Modules & Lessons List */}
                <div className="space-y-3">
                  {selectedCourse.modules.map((mod) => (
                    <div
                      key={mod.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-slate-900">
                          {mod.title}
                        </h4>
                        <button
                          type="button"
                          onClick={async () => {
                            if (window.confirm(`Delete module "${mod.title}"?`)) {
                              await api.deleteModule(mod.id);
                              onToast('Module deleted');
                              await loadAdminData();
                            }
                          }}
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {mod.lessons.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          No classes in this module yet.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {mod.lessons.map((lesson) => (
                            <div
                              key={lesson.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-slate-800">
                                  {lesson.title}
                                </p>
                                <p className="truncate text-[11px] text-slate-500">
                                  {lesson.duration} •{' '}
                                  {lesson.videoUrl
                                    ? `Video attached (${lesson.videoUrl})`
                                    : 'No video uploaded yet'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.deleteLesson(lesson.id);
                                  onToast('Lesson removed');
                                  await loadAdminData();
                                }}
                                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
                Select or create a course on the left to manage modules and upload class videos.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: ATTENDANCE CONTROL */}
      {section === 'attendance' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              All Staff Attendance Records ({attendance.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('attendance')}
              className="text-xs font-bold text-blue-600 hover:underline"
            >
              Open Attendance View
            </button>
          </div>
          {attendance.length === 0 ? (
            <p className="text-xs text-slate-400">No attendance records yet.</p>
          ) : (
            <div className="space-y-2">
              {attendance.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900">
                      {rec.employeeName}
                    </span>{' '}
                    • {rec.date} • <strong>{rec.status}</strong> (In:{' '}
                    {rec.checkInTime}
                    {rec.checkOutTime ? `, Out: ${rec.checkOutTime}` : ''})
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteAttendance(rec.id);
                      onToast('Attendance record deleted');
                      await loadAdminData();
                    }}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: APP SETTINGS */}
      {section === 'settings' && (
        <SettingsView
          settings={settings}
          onSettingsUpdated={onSettingsUpdated}
          onSyncCompleted={onDataRefresh}
        />
      )}
    </div>
  );
};
