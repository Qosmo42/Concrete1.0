'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Search,
  RotateCcw,
  Cloud,
  Database,
  LogOut,
  Lock,
} from 'lucide-react';
import { useAuth } from './AuthContext';
import { getSupabaseClient, type DbGymRow } from '@/lib/supabase';
import { CHAIN_LABELS, HK_GYMS, type HkGym } from '@/data/hkData';

const PENDING_GYMS_STORAGE_KEY = 'hkbarbell_custom_gyms_v1';

interface ReviewGymItem {
  id: string;
  chain: keyof typeof CHAIN_LABELS;
  nameZh: string;
  nameEn: string;
  region: string;
  mtrZh: string;
  dropInHkd: number;
  monthlyHkd: number;
  chalkOk: boolean;
  comboRack: boolean;
  calibratedPlates: boolean;
  open24h: boolean;
  whatsappContact: string;
  igHandle: string;
  openingHours: string;
  noteZh: string;
  claimTargetId: string | null;
  status: 'pending' | 'approved' | 'rejected';
  verified: boolean;
  ownerProof: string;
  adminReviewNote: string;
  createdAt?: string;
  source: 'supabase' | 'local';
}

const REGION_LABELS: Record<string, string> = {
  'hk-island': '香港島',
  kowloon: '九龍',
  'new-territories': '新界',
  islands: '離島',
};

function mapDbRow(row: DbGymRow): ReviewGymItem {
  return {
    id: row.id,
    chain: row.chain,
    nameZh: row.name_zh,
    nameEn: row.name_en,
    region: row.region,
    mtrZh: row.mtr_zh,
    dropInHkd: row.drop_in_hkd,
    monthlyHkd: row.monthly_hkd || 0,
    chalkOk: row.chalk_ok,
    comboRack: row.combo_rack,
    calibratedPlates: row.calibrated_plates,
    open24h: row.open_24h,
    whatsappContact: row.whatsapp_contact || '',
    igHandle: row.ig_handle || '',
    openingHours: row.opening_hours || '',
    noteZh: row.note_zh || '',
    claimTargetId: row.claim_target_id || null,
    status: row.status,
    verified: row.verified,
    ownerProof: row.owner_proof || '',
    adminReviewNote: row.admin_review_note || '',
    createdAt: row.created_at,
    source: 'supabase',
  };
}

function mapLocalGym(g: HkGym): ReviewGymItem {
  return {
    id: g.id,
    chain: g.chain,
    nameZh: g.nameZh,
    nameEn: g.nameEn,
    region: g.region,
    mtrZh: g.mtrZh,
    dropInHkd: g.dropInHkd,
    monthlyHkd: g.monthlyHkd || 0,
    chalkOk: g.allowsDryChalk,
    comboRack: g.hasComboRack,
    calibratedPlates: g.hasCalibratedPlates,
    open24h: g.is24Hours,
    whatsappContact: g.whatsappContact || '',
    igHandle: g.igHandle || '',
    openingHours: g.openingHours || '',
    noteZh: g.notesZh || '',
    claimTargetId: g.claimTargetId || null,
    status: g.status,
    verified: g.verified,
    ownerProof: g.ownerProof || '官方預設資料',
    adminReviewNote: g.adminReviewNote || '',
    source: 'local',
  };
}

export default function AdminDashboard() {
  const { user, loading, cloudEnabled, signInDemo, signOut } = useAuth();
  const [items, setItems] = useState<ReviewGymItem[]>([]);
  const [fetching, setFetching] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [search, setSearch] = useState('');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [toast, setToast] = useState('');

  const flashToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const loadGyms = async () => {
    setFetching(true);
    const supabase = getSupabaseClient();

    if (supabase && user?.role === 'admin') {
      const { data, error } = await supabase
        .from('gyms')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        setItems((data as DbGymRow[]).map(mapDbRow));
        setFetching(false);
        return;
      }
    }

    // LocalStorage fallback (merges custom owner submissions + built-in pending examples)
    try {
      const raw = localStorage.getItem(PENDING_GYMS_STORAGE_KEY);
      const custom = raw ? (JSON.parse(raw) as HkGym[]) : [];
      const builtInPending = HK_GYMS.filter((g) => g.status === 'pending');
      const customIds = new Set(custom.map((c) => c.id));
      const merged = [
        ...custom.map(mapLocalGym),
        ...builtInPending.filter((b) => !customIds.has(b.id)).map(mapLocalGym),
      ];
      setItems(merged);
    } catch {
      setItems(HK_GYMS.filter((g) => g.status === 'pending').map(mapLocalGym));
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    if (!loading && user?.role === 'admin') {
      loadGyms();
    } else if (!loading) {
      setFetching(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user?.id, user?.role]);

  const updateGymStatus = async (
    gymId: string,
    nextStatus: 'pending' | 'approved' | 'rejected',
  ) => {
    const current = items.find((i) => i.id === gymId);
    if (!current) return;
    const note = notesDraft[gymId] ?? current.adminReviewNote ?? '';
    const supabase = getSupabaseClient();

    if (supabase && current.source === 'supabase') {
      if (nextStatus === 'approved' && current.claimTargetId) {
        // Merge verified owner details directly onto the existing target gym to avoid duplicates
        const { error: mergeErr } = await supabase
          .from('gyms')
          .update({
            drop_in_hkd: current.dropInHkd,
            monthly_hkd: current.monthlyHkd,
            chalk_ok: current.chalkOk,
            combo_rack: current.comboRack,
            calibrated_plates: current.calibratedPlates,
            open_24h: current.open24h,
            whatsapp_contact: current.whatsappContact,
            ig_handle: current.igHandle,
            opening_hours: current.openingHours,
            note_zh: current.noteZh,
            note_en: current.noteZh,
            owner_proof: current.ownerProof,
            admin_review_note: note,
            status: 'approved',
            verified: true,
            reviewed_by: user?.id,
            reviewed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', current.claimTargetId);

        if (mergeErr) {
          flashToast(`合併認領失敗：${mergeErr.message}`);
          return;
        }
        await supabase.from('gyms').delete().eq('id', gymId);
        await loadGyms();
        flashToast('✓ 已通過認領認證，資料已直接合併至現有場地並公開！');
        return;
      }

      const { error } = await supabase
        .from('gyms')
        .update({
          status: nextStatus,
          verified: nextStatus === 'approved',
          admin_review_note: note,
          reviewed_by: user?.id,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', gymId);

      if (error) {
        flashToast(`更新失敗：${error.message}`);
        return;
      }
    } else {
      // Persist to localStorage so main /gyms directory immediately reflects the approval
      try {
        const raw = localStorage.getItem(PENDING_GYMS_STORAGE_KEY);
        const existing = raw ? (JSON.parse(raw) as HkGym[]) : [];
        const existsIdx = existing.findIndex((g) => g.id === gymId);
        if (existsIdx >= 0) {
          const updated: HkGym = {
            ...existing[existsIdx],
            id: nextStatus === 'approved' && current.claimTargetId ? current.claimTargetId : existing[existsIdx].id,
            claimTargetId: nextStatus === 'approved' ? null : existing[existsIdx].claimTargetId,
            status: nextStatus,
            verified: nextStatus === 'approved',
            adminReviewNote: note,
          };
          const deduped = existing.filter((g, idx) => idx !== existsIdx && g.id !== updated.id);
          localStorage.setItem(PENDING_GYMS_STORAGE_KEY, JSON.stringify([updated, ...deduped]));
        }
      } catch {
        // ignore
      }
    }

    setItems((prev) =>
      prev.map((item) =>
        item.id === gymId
          ? {
              ...item,
              status: nextStatus,
              verified: nextStatus === 'approved',
              adminReviewNote: note,
            }
          : item,
      ),
    );

    flashToast(
      nextStatus === 'approved'
        ? '✓ 已通過場主認證並正式公開上線！'
        : nextStatus === 'rejected'
          ? '已拒絕此上架申請並記錄備註。'
          : '已退回至待審核佇列。',
    );
  };

  const counts = useMemo(
    () => ({
      pending: items.filter((i) => i.status === 'pending').length,
      approved: items.filter((i) => i.status === 'approved').length,
      rejected: items.filter((i) => i.status === 'rejected').length,
      all: items.length,
    }),
    [items],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (
        q &&
        !`${i.nameZh} ${i.nameEn} ${i.mtrZh} ${i.ownerProof}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, statusFilter, search]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0d0f12] text-sm text-[#9aa3b2]">
        載入權限中...
      </div>
    );
  }

  // Access Gate: must be role === 'admin'
  if (!user || user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-[#0d0f12] px-4 py-12 text-[#f3f5f8]">
        <div className="mx-auto max-w-md space-y-5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-[#9aa3b2] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回 港力 HKBarbell 主頁
          </Link>

          <div className="surface-card rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-red-400">
              <Lock className="h-5 w-5" />
              <h1 className="text-lg font-bold text-white">管理員專屬審核後台 (/admin)</h1>
            </div>
            <p className="text-xs leading-relaxed text-[#9aa3b2]">
              此頁面僅限 <code className="rounded bg-white/10 px-1.5 py-0.5 text-white">role = &apos;admin&apos;</code>{' '}
              帳號進入，以防止未經認證場地被隨意公開上線。
            </p>

            {cloudEnabled ? (
              <div className="rounded-lg border border-white/10 bg-[#0d0f12] p-3 text-xs text-[#9aa3b2] space-y-2">
                <div className="font-semibold text-white">如何開通 Supabase 管理員權限：</div>
                <ol className="list-decimal space-y-1 pl-4">
                  <li>先於主頁註冊並登入你的 Supabase 帳號。</li>
                  <li>
                    在 Supabase SQL Editor 執行：
                    <pre className="mt-1 overflow-x-auto rounded bg-black/60 p-2 font-mono text-[11px] text-emerald-300">
                      {`update public.profiles\nset role = 'admin'\nwhere email = 'your-email@example.com';`}
                    </pre>
                  </li>
                  <li>重新整理此頁面即可進入審核後台。</li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  目前為本地預覽模式（尚未填入 Supabase 環境變數）。你可以一鍵切換為「Demo 管理員」立即測試場主審核流程：
                </div>
                <button
                  type="button"
                  onClick={() => signInDemo('admin')}
                  className="btn-primary flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold"
                >
                  <ShieldCheck className="h-4 w-4" />
                  一鍵以 Demo 管理員進入後台
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0d0f12] text-[#f3f5f8]">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0d0f12]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回主頁
            </Link>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span className="text-sm font-bold text-white">場主上架審核後台</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              className={`hidden items-center gap-1 rounded-full px-2.5 py-1 font-medium sm:inline-flex ${
                cloudEnabled
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              {cloudEnabled ? <Cloud className="h-3 w-3" /> : <Database className="h-3 w-3" />}
              {cloudEnabled ? 'Supabase Live' : 'Local Demo Mode'}
            </span>
            <span className="rounded-lg bg-white/5 px-2.5 py-1 text-[#c7cfdc]">{user.display_name}</span>
            <button
              type="button"
              onClick={() => signOut()}
              className="btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              登出
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        {toast && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-300">
            {toast}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[#9aa3b2]">待審核申請</div>
            <div className="font-mono-num mt-1 text-2xl font-bold text-amber-400">{counts.pending}</div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[#9aa3b2]">已認證上線</div>
            <div className="font-mono-num mt-1 text-2xl font-bold text-emerald-400">{counts.approved}</div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[#9aa3b2]">已拒絕申請</div>
            <div className="font-mono-num mt-1 text-2xl font-bold text-red-400">{counts.rejected}</div>
          </div>
          <div className="surface-card rounded-xl p-4">
            <div className="text-xs text-[#9aa3b2]">審核佇列總數</div>
            <div className="font-mono-num mt-1 text-2xl font-bold text-white">{counts.all}</div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-xl p-3">
          <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
            {(
              [
                { id: 'pending', label: `待審核 (${counts.pending})` },
                { id: 'approved', label: `已通過 (${counts.approved})` },
                { id: 'rejected', label: `已拒絕 (${counts.rejected})` },
                { id: 'all', label: `全部 (${counts.all})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  statusFilter === tab.id
                    ? 'bg-red-600 text-white'
                    : 'bg-[#0d0f12] text-[#9aa3b2] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#6b7485]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋場地名稱 / 認證憑證..."
              className="input-dark w-full rounded-lg py-1.5 pl-8 pr-3 text-xs"
            />
          </div>
        </div>

        {/* Submission Cards */}
        {fetching ? (
          <div className="surface-card rounded-xl p-8 text-center text-xs text-[#9aa3b2]">
            載入場地申請資料中...
          </div>
        ) : filtered.length === 0 ? (
          <div className="surface-card rounded-xl p-10 text-center space-y-2">
            <Clock className="mx-auto h-6 w-6 text-[#6b7485]" />
            <div className="text-sm font-semibold text-white">目前沒有符合條件的場地申請</div>
            <p className="text-xs text-[#9aa3b2]">
              場主在主頁「香港場地」點擊「場主申請上架」提交資料後，會即時出現於此佇列等待核實。
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="surface-card rounded-xl p-4 space-y-3 border border-white/8"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span
                        className={`rounded px-2 py-0.5 ${
                          item.status === 'pending'
                            ? 'bg-amber-500/20 text-amber-300'
                            : item.status === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-red-500/20 text-red-300'
                        }`}
                      >
                        {item.status === 'pending'
                          ? '⏳ 待審核'
                          : item.status === 'approved'
                            ? '✓ 已認證上線'
                            : '✕ 已拒絕'}
                      </span>
                      {item.claimTargetId && (
                        <span className="rounded bg-blue-500/20 px-2 py-0.5 text-blue-300">
                          🏷 認領現有場地 ({item.claimTargetId})
                        </span>
                      )}
                      <span className="rounded bg-white/8 px-2 py-0.5 text-[#c7cfdc]">
                        {CHAIN_LABELS[item.chain]?.zh || item.chain}
                      </span>
                      <span className="text-[#9aa3b2]">
                        {REGION_LABELS[item.region] || item.region} · {item.mtrZh}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-white">{item.nameZh}</h3>
                  </div>

                  <div className="rounded-lg bg-[#0d0f12] px-3 py-1.5 text-right font-mono-num text-xs">
                    <div className="text-[10px] text-[#9aa3b2]">Drop-in / 月費</div>
                    <div className="font-bold text-white">
                      {item.dropInHkd > 0 ? `HK$${item.dropInHkd}` : '會員制'}
                      {item.monthlyHkd > 0 ? ` · ~HK$${item.monthlyHkd}` : ''}
                    </div>
                  </div>
                </div>

                {/* Owner Verification Proof Box */}
                <div className="rounded-lg border border-blue-500/25 bg-blue-500/10 p-3 text-xs space-y-1">
                  <div className="font-semibold text-blue-300">場主提交認證憑證（商業登記 / IG / 聯絡方式）：</div>
                  <div className="font-mono text-white break-all">
                    {item.ownerProof || '（未填寫）'}
                  </div>
                  {(item.whatsappContact || item.igHandle || item.openingHours) && (
                    <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-[#c7cfdc]">
                      {item.whatsappContact && <span>WhatsApp: {item.whatsappContact}</span>}
                      {item.igHandle && <span>IG: {item.igHandle}</span>}
                      {item.openingHours && <span>營業時間: {item.openingHours}</span>}
                    </div>
                  )}
                </div>

                {/* Equipment tags */}
                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span
                    className={`rounded px-2 py-0.5 ${
                      item.chalkOk ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                    }`}
                  >
                    {item.chalkOk ? '准用乾鎂粉' : '僅限液體粉'}
                  </span>
                  {item.comboRack && (
                    <span className="rounded bg-blue-500/15 px-2 py-0.5 text-blue-400">Combo Rack</span>
                  )}
                  {item.calibratedPlates && (
                    <span className="rounded bg-red-500/15 px-2 py-0.5 text-red-400">Calibrated kg</span>
                  )}
                  {item.open24h && (
                    <span className="rounded bg-white/10 px-2 py-0.5 text-white">24H</span>
                  )}
                </div>

                {/* Admin Review Note + Action Buttons */}
                <div className="flex flex-col gap-2.5 border-t border-white/8 pt-3 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={notesDraft[item.id] ?? item.adminReviewNote}
                    onChange={(e) =>
                      setNotesDraft((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder="管理員審核備註（例如：已核實 IG 官方帳號 / 欠缺地址）..."
                    className="input-dark flex-1 rounded-lg px-3 py-1.5 text-xs"
                  />

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {item.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => updateGymStatus(item.id, 'approved')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        通過認證並上線
                      </button>
                    )}
                    {item.status !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => updateGymStatus(item.id, 'rejected')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/25"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        拒絕
                      </button>
                    )}
                    {item.status !== 'pending' && (
                      <button
                        type="button"
                        onClick={() => updateGymStatus(item.id, 'pending')}
                        className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        退回待審核
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
