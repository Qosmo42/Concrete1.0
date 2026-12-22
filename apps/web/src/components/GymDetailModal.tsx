'use client';

import React, { useEffect, useState } from 'react';
import { type Locale } from '@hkbarbell/i18n';
import {
  X,
  MapPin,
  ExternalLink,
  Heart,
  Star,
  ShieldCheck,
  MessageSquare,
  LogIn,
  Clock,
  Share2,
  Check,
} from 'lucide-react';
import { CHAIN_LABELS, type HkGym } from '@/data/hkData';
import { getSupabaseClient, type DbGymRatingSummary, type DbGymReview } from '@/lib/supabase';
import { useAuth } from './AuthContext';

interface Props {
  gym: HkGym;
  locale: Locale;
  summary?: DbGymRatingSummary | null;
  isFav: boolean;
  onToggleFav: () => void;
  onRequestAuth: () => void;
  onClaimGym: (gym: HkGym) => void;
  onRatingSubmitted: (gymId: string, stars: number) => void;
  onClose: () => void;
}

function StarRow({
  value,
  onChange,
  size = 'md',
}: {
  value: number;
  onChange: (n: number) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((st) => (
        <button
          key={st}
          type="button"
          onClick={() => onChange(st)}
          className="p-0.5 transition hover:scale-110"
          title={`${st} ★`}
        >
          <Star
            className={`${size === 'sm' ? 'h-3.5 w-3.5' : 'h-5 w-5'} ${
              st <= value ? 'fill-yellow-400 text-yellow-400' : 'text-[#6b7485]'
            }`}
          />
        </button>
      ))}
    </div>
  );
}

export default function GymDetailModal({
  gym,
  locale,
  summary,
  isFav,
  onToggleFav,
  onRequestAuth,
  onClaimGym,
  onRatingSubmitted,
  onClose,
}: Props) {
  const isZh = locale === 'zh-HK';
  const { user } = useAuth();

  const [reviews, setReviews] = useState<DbGymReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);

  const [stars, setStars] = useState<number>(0);
  const [rackScore, setRackScore] = useState<number>(0);
  const [queueScore, setQueueScore] = useState<number>(0);
  const [vibeScore, setVibeScore] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const localReviewsKey = `hkbarbell_demo_reviews_${gym.id}`;

  useEffect(() => {
    let active = true;
    const loadReviews = async () => {
      setLoadingReviews(true);
      const supabase = getSupabaseClient();
      if (supabase) {
        const { data } = await supabase
          .from('gym_ratings')
          .select('gym_id, user_id, stars, rack_score, queue_score, vibe_score, comment, reviewer_name, updated_at')
          .eq('gym_id', gym.id)
          .order('updated_at', { ascending: false })
          .limit(30);

        if (!active) return;
        const rows = (data || []) as DbGymReview[];
        setReviews(rows);
        if (user) {
          const mine = rows.find((r) => r.user_id === user.id);
          if (mine) {
            setStars(mine.stars);
            setRackScore(mine.rack_score || 0);
            setQueueScore(mine.queue_score || 0);
            setVibeScore(mine.vibe_score || 0);
            setComment(mine.comment || '');
          }
        }
        setLoadingReviews(false);
        return;
      }

      // Local demo fallback
      try {
        const raw = localStorage.getItem(localReviewsKey);
        const rows = raw ? (JSON.parse(raw) as DbGymReview[]) : [];
        if (active) {
          setReviews(rows);
          if (user) {
            const mine = rows.find((r) => r.user_id === user.id);
            if (mine) {
              setStars(mine.stars);
              setRackScore(mine.rack_score || 0);
              setQueueScore(mine.queue_score || 0);
              setVibeScore(mine.vibe_score || 0);
              setComment(mine.comment || '');
            }
          }
        }
      } catch {
        // ignore
      } finally {
        if (active) setLoadingReviews(false);
      }
    };
    loadReviews();
    return () => {
      active = false;
    };
  }, [gym.id, user?.id, localReviewsKey, user]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestAuth();
      return;
    }
    if (stars < 1 || stars > 5) {
      setStatusMsg(isZh ? '請先選擇 1 至 5 顆星總評分' : 'Please select 1 to 5 stars first');
      return;
    }

    setSubmitting(true);
    setStatusMsg('');
    const payload: DbGymReview = {
      gym_id: gym.id,
      user_id: user.id,
      stars,
      rack_score: rackScore || null,
      queue_score: queueScore || null,
      vibe_score: vibeScore || null,
      comment: comment.trim().slice(0, 120),
      reviewer_name: user.display_name || user.email.split('@')[0],
      updated_at: new Date().toISOString(),
    };

    try {
      const supabase = getSupabaseClient();
      if (supabase && !user.id.startsWith('demo-')) {
        const { error } = await supabase.from('gym_ratings').upsert(payload);
        if (error) {
          setStatusMsg(isZh ? `提交失敗：${error.message}` : `Failed: ${error.message}`);
          return;
        }
      } else {
        const nextLocal = [payload, ...reviews.filter((r) => r.user_id !== user.id)];
        try {
          localStorage.setItem(localReviewsKey, JSON.stringify(nextLocal));
        } catch {
          // ignore
        }
      }

      setReviews((prev) => [payload, ...prev.filter((r) => r.user_id !== user.id)]);
      onRatingSubmitted(gym.id, stars);
      setStatusMsg(isZh ? '✓ 已儲存你嘅健力友好度評分！' : '✓ Rating saved!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShare = async () => {
    const text = `${isZh ? gym.nameZh : gym.nameEn} — ${isZh ? gym.mtrZh : gym.mtrEn} (${typeof window !== 'undefined' ? window.location.origin : ''})`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const avgRating = summary?.rating_count ? Number(summary.avg_rating) : gym.ratingAvg;
  const totalCount = summary?.rating_count ?? gym.ratingCount;

  const subMetrics = [
    { label: isZh ? '深蹲架與空間' : 'Racks & Space', val: summary?.avg_rack },
    { label: isZh ? '尖峰排隊友善' : 'Queue / Off-Peak', val: summary?.avg_queue },
    { label: isZh ? '放槓與氣氛' : 'Lifting Vibe', val: summary?.avg_vibe },
  ];

  const whatsappHref = gym.whatsappContact
    ? `https://wa.me/${gym.whatsappContact.replace(/[^0-9]/g, '')}`
    : null;
  const igHref = gym.igHandle
    ? `https://instagram.com/${gym.igHandle.replace(/^@/, '')}`
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="surface-card max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-white/10 p-5 space-y-5 sm:rounded-2xl">
        {/* Top Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white">
                {isZh ? CHAIN_LABELS[gym.chain].zh : CHAIN_LABELS[gym.chain].en}
              </span>
              {gym.verified ? (
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                  <ShieldCheck className="h-3 w-3" />
                  {isZh ? '場主已認證' : 'Owner Verified'}
                </span>
              ) : (
                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-[#6b7485]">
                  {isZh ? '未認證場地' : 'Unverified'}
                </span>
              )}
            </div>
            <h2 className="text-lg font-bold text-white">{isZh ? gym.nameZh : gym.nameEn}</h2>
            <div className="mt-1 flex items-start gap-1.5 text-xs text-[#9aa3b2]">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
              <span>{isZh ? gym.mtrZh : gym.mtrEn}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleShare}
              title={isZh ? '複製場地資料' : 'Copy info'}
              className="rounded-lg border border-white/10 bg-[#0f1217] p-2 text-[#9aa3b2] hover:text-white"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Share2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleFav}
              aria-label="Favorite"
              className={`rounded-lg border p-2 ${
                isFav
                  ? 'border-pink-500/50 bg-pink-500/15 text-pink-400'
                  : 'border-white/10 bg-[#0f1217] text-[#9aa3b2] hover:text-white'
              }`}
            >
              <Heart className={`h-4 w-4 ${isFav ? 'fill-pink-400' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 bg-[#0f1217] p-2 text-[#9aa3b2] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Google Maps Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0f1217] px-3 py-2 text-xs">
          <span className="text-[#9aa3b2]">{isZh ? '導航及街景位置' : 'Directions & Location'}</span>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${gym.mapsQuery}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300"
          >
            Google Maps
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Verified Owner Official Info (Strictly Gated on gym.verified) */}
        {gym.verified && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
                {isZh ? '場主認證官方資料' : 'Verified Owner Details'}
              </span>
              {gym.openingHours && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#c7cfdc]">
                  <Clock className="h-3 w-3" />
                  {gym.openingHours}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-[#0d0f12] p-2.5">
                <div className="text-[10px] text-[#9aa3b2]">Drop-in</div>
                <div className="font-mono-num mt-0.5 text-sm font-bold text-white">
                  {gym.dropInHkd > 0 ? `HK$${gym.dropInHkd}` : isZh ? '會員制' : 'Members Only'}
                </div>
              </div>
              <div className="rounded-lg bg-[#0d0f12] p-2.5">
                <div className="text-[10px] text-[#9aa3b2]">{isZh ? '月費參考' : 'Monthly'}</div>
                <div className="font-mono-num mt-0.5 text-sm font-bold text-white">
                  {gym.monthlyHkd > 0 ? `~HK$${gym.monthlyHkd}` : isZh ? '向場館查詢' : 'Inquire'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                  gym.allowsDryChalk ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {gym.allowsDryChalk
                  ? isZh
                    ? '准用乾鎂粉'
                    : 'Dry Chalk OK'
                  : isZh
                    ? '僅限液體鎂粉'
                    : 'Liquid Chalk Only'}
              </span>
              {gym.hasComboRack && (
                <span className="rounded bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-400">
                  Combo Rack
                </span>
              )}
              {gym.hasCalibratedPlates && (
                <span className="rounded bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-400">
                  Calibrated kg
                </span>
              )}
              {gym.is24Hours && (
                <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white">24H</span>
              )}
            </div>

            {(gym.notesZh || gym.notesEn) && (
              <p className="text-xs leading-relaxed text-[#c7cfdc]">{isZh ? gym.notesZh : gym.notesEn}</p>
            )}

            {(whatsappHref || igHref) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {whatsappHref && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    WhatsApp {isZh ? '查詢試玩' : 'Inquire'}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {igHref && (
                  <a
                    href={igHref}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                  >
                    Instagram @{gym.igHandle?.replace(/^@/, '')}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* Powerlifting-Friendly Rating Summary */}
        <div className="surface-inset rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-white">
                {isZh ? '健力友好度（舉友主觀評分）' : 'Powerlifting-Friendliness (Community)'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#6b7485]">
                {totalCount > 0
                  ? isZh
                    ? `共 ${totalCount} 位香港舉友評分`
                    : `${totalCount} community ratings`
                  : isZh
                    ? '成為首位評分嘅舉友！'
                    : 'Be the first lifter to rate!'}
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono-num text-2xl font-bold text-yellow-400">
                {totalCount > 0 ? `${avgRating.toFixed(1)} ★` : '—'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            {subMetrics.map((m) => (
              <div key={m.label} className="rounded-lg bg-[#0d0f12] p-2 text-center">
                <div className="text-[10px] text-[#9aa3b2]">{m.label}</div>
                <div className="font-mono-num mt-0.5 text-xs font-bold text-white">
                  {m.val ? `${Number(m.val).toFixed(1)} ★` : '—'}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Submit / Edit Rating & Short Review */}
        <div className="rounded-xl border border-white/10 bg-[#0f1217] p-4 space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <MessageSquare className="h-3.5 w-3.5 text-red-500" />
            {isZh ? '留下你嘅健力評分與短評' : 'Rate & Write a Short Review'}
          </div>

          {!user ? (
            <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-white/8 bg-[#15181e] p-3 sm:flex-row sm:items-center">
              <p className="text-xs text-[#9aa3b2]">
                {isZh
                  ? '為防止惡意刷星，登入港力會員後即可提交 1–5 ★ 評分與 120 字實戰短評。'
                  : 'Sign in to submit a verified 1–5 ★ rating and short review.'}
              </p>
              <button
                type="button"
                onClick={onRequestAuth}
                className="btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                <LogIn className="h-3.5 w-3.5" />
                {isZh ? '登入後評分' : 'Sign In to Rate'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitReview} className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#c7cfdc]">
                  {isZh ? '總體健力友好度（必填）' : 'Overall PL-Friendly (Required)'}
                </span>
                <StarRow value={stars} onChange={setStars} />
              </div>

              <div className="grid gap-2 rounded-lg bg-[#15181e] p-2.5 sm:grid-cols-3">
                <div className="flex items-center justify-between sm:flex-col sm:items-start sm:gap-1">
                  <span className="text-[11px] text-[#9aa3b2]">{isZh ? '深蹲架與空間' : 'Racks & Space'}</span>
                  <StarRow value={rackScore} onChange={setRackScore} size="sm" />
                </div>
                <div className="flex items-center justify-between sm:flex-col sm:items-start sm:gap-1">
                  <span className="text-[11px] text-[#9aa3b2]">{isZh ? '尖峰排隊友善' : 'Queue Friendly'}</span>
                  <StarRow value={queueScore} onChange={setQueueScore} size="sm" />
                </div>
                <div className="flex items-center justify-between sm:flex-col sm:items-start sm:gap-1">
                  <span className="text-[11px] text-[#9aa3b2]">{isZh ? '放槓與氣氛' : 'Lifting Vibe'}</span>
                  <StarRow value={vibeScore} onChange={setVibeScore} size="sm" />
                </div>
              </div>

              <div>
                <textarea
                  rows={2}
                  maxLength={120}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={
                    isZh
                      ? '分享實戰體感（選填，限 120 字，例：平日夜晚 8 點深蹲架要等，朝早暢順）'
                      : 'Optional short review (max 120 chars, e.g. racks busy 8pm, great mornings)'
                  }
                  className="input-iron w-full rounded-lg px-3 py-2 text-xs"
                />
                <div className="mt-1 flex items-center justify-between text-[10px] text-[#6b7485]">
                  <span>{isZh ? '僅分享個人主觀體驗，請勿虛構官方收費' : 'Share personal experience only'}</span>
                  <span>{comment.length}/120</span>
                </div>
              </div>

              {statusMsg && (
                <div className="text-xs font-semibold text-emerald-400">{statusMsg}</div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full rounded-lg py-2 text-xs font-semibold disabled:opacity-50"
              >
                {submitting
                  ? isZh
                    ? '儲存中...'
                    : 'Saving...'
                  : isZh
                    ? '提交健力友好度評分'
                    : 'Submit Rating & Review'}
              </button>
            </form>
          )}
        </div>

        {/* Community Reviews List */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white">
              {isZh ? `舉友短評 (${reviews.filter((r) => r.comment).length})` : `Lifter Reviews (${reviews.filter((r) => r.comment).length})`}
            </h3>
            <span className="text-[10px] text-[#6b7485]">
              {isZh ? '純屬用戶主觀體驗' : 'User subjective opinions'}
            </span>
          </div>

          {loadingReviews ? (
            <div className="py-4 text-center text-xs text-[#6b7485]">{isZh ? '載入評價中...' : 'Loading reviews...'}</div>
          ) : reviews.filter((r) => r.comment).length === 0 ? (
            <div className="rounded-lg border border-white/5 bg-[#0f1217] py-5 text-center text-xs text-[#6b7485]">
              {isZh ? '暫未有舉友短評，歡迎寫下第一條實戰體驗！' : 'No written reviews yet — be the first!'}
            </div>
          ) : (
            <div className="space-y-2">
              {reviews
                .filter((r) => r.comment)
                .map((rev) => (
                  <div
                    key={`${rev.gym_id}-${rev.user_id}`}
                    className="rounded-lg border border-white/8 bg-[#0f1217] p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {rev.reviewer_name || (isZh ? '香港舉友' : 'HK Lifter')}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-yellow-400">{rev.stars} ★</span>
                        <span className="text-[10px] text-[#6b7485]">
                          {rev.updated_at ? rev.updated_at.slice(0, 10) : ''}
                        </span>
                      </div>
                    </div>
                    <p className="text-[#c7cfdc] leading-relaxed">{rev.comment}</p>
                    {(rev.rack_score || rev.queue_score || rev.vibe_score) && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px] text-[#9aa3b2]">
                        {rev.rack_score && <span className="rounded bg-white/5 px-1.5 py-0.5">{isZh ? '深蹲架' : 'Racks'} {rev.rack_score}★</span>}
                        {rev.queue_score && <span className="rounded bg-white/5 px-1.5 py-0.5">{isZh ? '排隊' : 'Queue'} {rev.queue_score}★</span>}
                        {rev.vibe_score && <span className="rounded bg-white/5 px-1.5 py-0.5">{isZh ? '氣氛' : 'Vibe'} {rev.vibe_score}★</span>}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Owner Claim Footer for Unverified Gyms */}
        {!gym.verified && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 text-xs">
            <span className="text-[#6b7485]">
              {isZh ? '未認證場地不公開收費與器材資料' : 'Unverified specs & fees are hidden'}
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onClaimGym(gym);
              }}
              className="font-semibold text-amber-300 underline-offset-2 hover:underline"
            >
              {isZh ? '你是場主？申請認證認領 →' : 'Owner? Claim & Verify →'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
