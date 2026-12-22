import { FormEvent, useMemo, useState } from 'react';
import { CheckCircle2, Lock, RotateCcw, Send, ShieldCheck, Ticket } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import {
  Language,
  NotificationKind,
  PublicStatePayload,
  VoteAllocation,
} from '../shared/types';
import { CountryFlag } from './CountryFlag';

interface TelevotingViewProps {
  state: PublicStatePayload;
  lang: Language;
  notify: (kind: NotificationKind, title: string, message: string, hint?: string) => void;
}

interface VerifiedCodeInfo {
  code: string;
  label: string;
  homeCountryId: string | null;
  homeCountryNameEn: string | null;
  homeCountryNameUk: string | null;
  restrictedOwnCountry: boolean;
}

export function TelevotingView({ state, lang, notify }: TelevotingViewProps) {
  const t = getTranslations(lang);
  const { settings, countries } = state;

  const [codeInput, setCodeInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState<VerifiedCodeInfo | null>(null);

  // For fixed distribution mode: map slot index -> countryId
  const [fixedMap, setFixedMap] = useState<Record<number, string>>({});
  // For flexible mode: map countryId -> points
  const [flexMap, setFlexMap] = useState<Record<string, number>>({});

  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<{ code: string; allocations: VoteAllocation[] } | null>(null);

  const eligibleCountries = useMemo(() => {
    if (verified?.restrictedOwnCountry && verified.homeCountryId) {
      return countries.filter((c) => c.id !== verified.homeCountryId);
    }
    return countries;
  }, [countries, verified]);

  const requiredCount = Math.min(settings.teleCountryCount, eligibleCountries.length);
  const requiredTotal = settings.teleTotalPoints;

  const fixedSlots = useMemo(
    () =>
      [...settings.teleFixedDistribution]
        .slice(0, requiredCount)
        .sort((a, b) => b - a),
    [settings.teleFixedDistribution, requiredCount]
  );

  const fixedUsedCountries = useMemo(() => new Set(Object.values(fixedMap).filter(Boolean)), [fixedMap]);
  const fixedAssignedCount = fixedSlots.filter((_, idx) => Boolean(fixedMap[idx])).length;

  const flexEntries = useMemo(
    () => Object.entries(flexMap).filter(([, pts]) => pts > 0),
    [flexMap]
  );
  const flexSum = useMemo(() => flexEntries.reduce((acc, [, pts]) => acc + pts, 0), [flexEntries]);

  const isReady =
    settings.teleMode === 'fixed'
      ? fixedAssignedCount === fixedSlots.length
      : flexEntries.length === requiredCount && flexSum === requiredTotal;

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = codeInput.trim();
    if (!cleaned) {
      notify('validation', 'Code Required', 'Please enter your unique televoting code.');
      return;
    }
    setVerifying(true);
    try {
      const res = await api.verifyTeleCode(cleaned);
      setVerified(res);
      setFixedMap({});
      setFlexMap({});
      setReceipt(null);
      notify('success', 'Code Verified', `Voting code ${res.code} is valid and ready for use.`);
    } catch (err) {
      notify(
        'voting',
        'Invalid Voting Code',
        err instanceof Error ? err.message : 'Unable to verify voting code.',
        err instanceof ApiError ? err.hint : undefined
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleFixedSelect = (slotIdx: number, countryId: string) => {
    setFixedMap((prev) => {
      const next = { ...prev };
      if (countryId) {
        for (const k of Object.keys(next)) {
          const i = Number(k);
          if (i !== slotIdx && next[i] === countryId) {
            delete next[i];
          }
        }
        next[slotIdx] = countryId;
      } else {
        delete next[slotIdx];
      }
      return next;
    });
  };

  const toggleFlexCountry = (countryId: string) => {
    setFlexMap((prev) => {
      const next = { ...prev };
      if (next[countryId] !== undefined) {
        delete next[countryId];
      } else {
        if (Object.keys(next).length >= requiredCount) {
          notify(
            'validation',
            'Maximum Countries Selected',
            `You can only select exactly ${requiredCount} countries.`
          );
          return prev;
        }
        const remaining = Math.max(1, requiredTotal - Object.values(next).reduce((a, b) => a + b, 0));
        const slotsLeft = Math.max(1, requiredCount - Object.keys(next).length);
        next[countryId] = Math.max(1, Math.floor(remaining / slotsLeft));
      }
      return next;
    });
  };

  const handleFlexPoints = (countryId: string, raw: string) => {
    const val = Math.max(0, Math.min(requiredTotal, Math.floor(Number(raw) || 0)));
    setFlexMap((prev) => ({ ...prev, [countryId]: val }));
  };

  const handleSubmit = async () => {
    if (!verified || !isReady) {
      notify(
        'validation',
        'Incomplete Ballot',
        `Please select exactly ${requiredCount} countries distributing exactly ${requiredTotal} points.`
      );
      return;
    }

    const allocations: VoteAllocation[] =
      settings.teleMode === 'fixed'
        ? fixedSlots.map((pts, idx) => ({ countryId: fixedMap[idx], points: pts }))
        : flexEntries.map(([countryId, points]) => ({ countryId, points }));

    setSubmitting(true);
    try {
      const res = await api.submitTeleVote(verified.code, allocations);
      setReceipt({ code: verified.code, allocations: res.allocations });
      setVerified(null);
      setCodeInput('');
      setFixedMap({});
      setFlexMap({});
      notify('success', 'Televote Saved', 'Your vote has been verified and added to the live leaderboard.');
    } catch (err) {
      notify(
        'voting',
        'Televote Failed',
        err instanceof Error ? err.message : 'Voting could not be completed. Please try again.',
        err instanceof ApiError ? err.hint : undefined
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-16">
      <div className="border-b border-[var(--sv-border)] pb-5 space-y-2">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{t.tele.title}</h1>
        <p className="text-sm text-[var(--sv-muted)]">
          {t.tele.subtitle} · {requiredTotal} {t.common.points} / {requiredCount} {t.home.countriesStat.toLowerCase()}
        </p>
      </div>

      {!settings.teleOpen && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-950/50 px-5 py-4 text-sm text-amber-200 flex items-center gap-3">
          <Lock className="w-4 h-4 shrink-0" />
          <span>{t.tele.closedNotice}</span>
        </div>
      )}

      {receipt && (
        <div className="sv-surface-festive rounded-2xl p-6 sm:p-8 space-y-5 border-emerald-400/45">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-300 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-xl font-bold text-white">{t.tele.receiptTitle}</h2>
              <p className="mt-1 text-sm text-[var(--sv-muted)]">{t.tele.receiptBody}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {receipt.allocations.map((alloc) => {
              const c = countries.find((item) => item.id === alloc.countryId);
              if (!c) return null;
              return (
                <div
                  key={alloc.countryId}
                  className="rounded-xl bg-black/25 border border-white/10 px-4 py-2.5 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <CountryFlag code={c.code} size="sm" />
                    <span className="text-sm text-white">
                      {lang === 'uk' ? c.nameUk : c.nameEn}
                    </span>
                  </div>
                  <span className="font-tabular font-bold text-[var(--sv-accent)]">
                    +{alloc.points}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!verified ? (
        <form onSubmit={handleVerify} className="sv-surface-festive rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2.5 text-sm text-[var(--sv-accent)]">
            <Ticket className="w-4 h-4" />
            <span>
              {settings.teleMode === 'fixed'
                ? `Fixed distribution: ${fixedSlots.join(' · ')} (${requiredTotal} ${t.common.points})`
                : `Flexible split: ${requiredTotal} ${t.common.points} across ${requiredCount} countries`}
            </span>
          </div>

          <div className="space-y-2">
            <label htmlFor="tele-code" className="block text-xs font-medium text-[var(--sv-muted)]">
              {t.tele.codeLabel}
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="tele-code"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder={t.tele.codePlaceholder}
                className="sv-input font-tabular tracking-widest uppercase flex-1 rounded-xl px-4 py-3 text-base"
                disabled={!settings.teleOpen}
              />
              <button
                type="submit"
                disabled={verifying || !settings.teleOpen}
                className="sv-btn-primary rounded-xl px-6 py-3 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {verifying ? t.common.loading : t.tele.verifyBtn}
              </button>
            </div>
          </div>

          <p className="text-xs text-[var(--sv-muted)]">
            Unique single-use voting codes are generated inside the Administrator Panel.
          </p>
        </form>
      ) : (
        <div className="sv-surface-festive rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-emerald-300 font-semibold">
                <ShieldCheck className="w-4 h-4" />
                {t.tele.verifiedFor}: <span className="font-tabular">{verified.code}</span>
              </div>
              {verified.restrictedOwnCountry && (
                <div className="text-xs text-amber-200">
                  {t.tele.homeRestriction}{' '}
                  {lang === 'uk' ? verified.homeCountryNameUk : verified.homeCountryNameEn}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setVerified(null)}
              className="sv-btn-secondary rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
            >
              {t.tele.changeCode}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
            <p className="text-[var(--sv-muted)]">
              {settings.teleMode === 'fixed' ? t.tele.fixedHint : t.tele.flexibleHint}
            </p>
            <div className="font-tabular text-sm font-semibold text-white">
              {settings.teleMode === 'fixed' ? (
                <>
                  {t.tele.selectedCount}:{' '}
                  <span className="text-[var(--sv-accent)]">
                    {fixedAssignedCount} / {fixedSlots.length}
                  </span>
                </>
              ) : (
                <>
                  {t.tele.selectedCount}:{' '}
                  <span className={flexEntries.length === requiredCount ? 'text-emerald-300' : 'text-[var(--sv-accent)]'}>
                    {flexEntries.length} / {requiredCount}
                  </span>
                  {' · '}
                  {t.tele.pointsUsed}:{' '}
                  <span className={flexSum === requiredTotal ? 'text-emerald-300' : 'text-amber-300'}>
                    {flexSum} / {requiredTotal}
                  </span>
                </>
              )}
            </div>
          </div>

          {settings.teleMode === 'fixed' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {fixedSlots.map((pts, idx) => {
                const chosenId = fixedMap[idx] || '';
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-[var(--sv-border)] bg-[#071c14]/80 p-3.5 flex items-center gap-3"
                  >
                    <div className="w-12 h-11 rounded-lg bg-[var(--sv-accent)] text-[#081911] font-tabular font-bold text-lg flex items-center justify-center shrink-0">
                      {pts}
                    </div>
                    <select
                      value={chosenId}
                      onChange={(e) => handleFixedSelect(idx, e.target.value)}
                      className="sv-input flex-1 min-w-0 rounded-lg px-3 py-2.5 text-sm"
                    >
                      <option value="">{t.jury.pickCountry}</option>
                      {eligibleCountries.map((country) => (
                        <option
                          key={country.id}
                          value={country.id}
                          disabled={fixedUsedCountries.has(country.id) && chosenId !== country.id}
                        >
                          {country.code} — {lang === 'uk' ? country.nameUk : country.nameEn} ({country.artist})
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {Object.keys(flexMap).length > 0 && (
                <div className="space-y-2">
                  {Object.entries(flexMap).map(([countryId, pts]) => {
                    const c = eligibleCountries.find((item) => item.id === countryId);
                    if (!c) return null;
                    return (
                      <div
                        key={countryId}
                        className="rounded-xl border border-[var(--sv-accent)]/40 bg-[#3a0d16]/60 px-4 py-3 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CountryFlag code={c.code} size="md" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {lang === 'uk' ? c.nameUk : c.nameEn}
                            </div>
                            <div className="text-xs text-[var(--sv-muted)] truncate">{c.artist}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min={1}
                            max={requiredTotal}
                            value={pts}
                            onChange={(e) => handleFlexPoints(countryId, e.target.value)}
                            className="sv-input font-tabular w-20 rounded-lg px-3 py-1.5 text-center text-sm font-bold"
                          />
                          <button
                            type="button"
                            onClick={() => toggleFlexCountry(countryId)}
                            className="text-xs text-red-300 hover:underline px-2 py-1 cursor-pointer"
                          >
                            {t.admin.delete}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-2">
                <div className="text-xs text-[var(--sv-muted)] mb-2.5">{t.tele.addCountry}</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {eligibleCountries.map((c) => {
                    const picked = flexMap[c.id] !== undefined;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleFlexCountry(c.id)}
                        className={`rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                          picked
                            ? 'bg-[#3d0e17] border-[var(--sv-accent)] text-white'
                            : 'sv-surface hover:border-[var(--sv-accent)]/50'
                        }`}
                      >
                        <CountryFlag code={c.code} size="sm" />
                        <span className="text-xs font-medium truncate">
                          {lang === 'uk' ? c.nameUk : c.nameEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                setFixedMap({});
                setFlexMap({});
              }}
              className="sv-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              {t.tele.clearAll}
            </button>

            <button
              type="button"
              disabled={!isReady || submitting}
              onClick={handleSubmit}
              className="sv-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {submitting ? t.common.loading : t.tele.submitTele}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
