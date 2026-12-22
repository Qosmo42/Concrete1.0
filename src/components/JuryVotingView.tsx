import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, KeyRound, Lock, LogOut, RotateCcw, Send, Unlock } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import {
  AuthSession,
  CountryEntry,
  Language,
  NotificationKind,
  PublicStatePayload,
  VoteAllocation,
} from '../shared/types';
import { CountryFlag } from './CountryFlag';

interface JuryVotingViewProps {
  state: PublicStatePayload;
  lang: Language;
  session: AuthSession | null;
  onSessionChange: (session: AuthSession | null) => void;
  notify: (kind: NotificationKind, title: string, message: string, hint?: string) => void;
}

interface AssignmentRow {
  country: CountryEntry;
  submitted: boolean;
  unlocked: boolean;
  existingVote: {
    id: string;
    allocations: VoteAllocation[];
    submittedAt: string;
    updatedAt?: string;
  } | null;
}

export function JuryVotingView({
  state,
  lang,
  session,
  onSessionChange,
  notify,
}: JuryVotingViewProps) {
  const t = getTranslations(lang);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [selectedFromCountryId, setSelectedFromCountryId] = useState('');
  const [pointMap, setPointMap] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [receiptCountryName, setReceiptCountryName] = useState<string | null>(null);

  const sortedPoints = useMemo(
    () => [...state.settings.juryPoints].sort((a, b) => b - a),
    [state.settings.juryPoints]
  );

  const loadAssignments = useCallback(async () => {
    if (!session) return;
    setLoadingAssignments(true);
    try {
      const data = await api.getJuryAssignments(session.token);
      setAssignments(data.assignments);
      if (data.assignments.length > 0) {
        setSelectedFromCountryId((prev) =>
          data.assignments.some((a) => a.country.id === prev) ? prev : data.assignments[0].country.id
        );
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionChange(null);
      } else {
        notify(
          'error',
          'Assignments Load Failed',
          err instanceof Error ? err.message : 'Unable to fetch assigned countries.'
        );
      }
    } finally {
      setLoadingAssignments(false);
    }
  }, [session, onSessionChange, notify]);

  useEffect(() => {
    if (session) {
      loadAssignments();
    } else {
      setAssignments([]);
      setSelectedFromCountryId('');
      setPointMap({});
    }
  }, [session, loadAssignments]);

  const activeAssignment = assignments.find((a) => a.country.id === selectedFromCountryId) || null;

  // Populate existing vote when unlocked or inspecting
  useEffect(() => {
    if (!activeAssignment) {
      setPointMap({});
      return;
    }
    if (activeAssignment.existingVote) {
      const map: Record<number, string> = {};
      for (const alloc of activeAssignment.existingVote.allocations) {
        map[alloc.points] = alloc.countryId;
      }
      setPointMap(map);
    } else {
      setPointMap({});
    }
    setReceiptCountryName(null);
  }, [activeAssignment?.country.id, activeAssignment?.submitted, activeAssignment?.unlocked]);

  const eligibleCountries = useMemo(() => {
    if (!activeAssignment) return [];
    return state.countries.filter((c) => c.id !== activeAssignment.country.id);
  }, [state.countries, activeAssignment]);

  const requiredPoints = useMemo(() => {
    return sortedPoints.slice(0, Math.min(sortedPoints.length, eligibleCountries.length));
  }, [sortedPoints, eligibleCountries.length]);

  const selectedCountryIds = useMemo(() => new Set(Object.values(pointMap).filter(Boolean)), [pointMap]);

  const assignedCount = requiredPoints.filter((pts) => Boolean(pointMap[pts])).length;

  const isLocked =
    Boolean(activeAssignment?.submitted) &&
    !activeAssignment?.unlocked &&
    session?.role !== 'admin';

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      notify('validation', 'Missing Credentials', 'Please enter both username and password.');
      return;
    }
    setLoginBusy(true);
    try {
      const res = await api.login({ mode: 'member', username: username.trim(), password });
      onSessionChange(res.session);
      setPassword('');
      notify('success', 'Signed In', `Welcome back, ${res.session.nickname}!`);
    } catch (err) {
      notify(
        'error',
        'Sign In Failed',
        err instanceof Error ? err.message : 'Unable to sign in.',
        err instanceof ApiError ? err.hint : undefined
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const handleAssignPoint = (pts: number, targetCountryId: string) => {
    setPointMap((prev) => {
      const next = { ...prev };
      // If country already has another point value, clear the old slot
      if (targetCountryId) {
        for (const key of Object.keys(next)) {
          const numKey = Number(key);
          if (numKey !== pts && next[numKey] === targetCountryId) {
            delete next[numKey];
          }
        }
        next[pts] = targetCountryId;
      } else {
        delete next[pts];
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (!session || !activeAssignment) return;
    if (assignedCount !== requiredPoints.length) {
      notify(
        'validation',
        'Incomplete Ballot',
        `Please assign all ${requiredPoints.length} point values before submitting.`
      );
      return;
    }

    const allocations: VoteAllocation[] = requiredPoints.map((pts) => ({
      points: pts,
      countryId: pointMap[pts],
    }));

    setSubmitting(true);
    try {
      await api.submitJuryVote(session.token, activeAssignment.country.id, allocations);
      const cName = lang === 'uk' ? activeAssignment.country.nameUk : activeAssignment.country.nameEn;
      setReceiptCountryName(cName);
      notify(
        'success',
        'Jury Ballot Saved',
        `Official jury points for ${cName} were saved and broadcast live.`
      );
      await loadAssignments();
    } catch (err) {
      notify(
        'voting',
        'Jury Submission Failed',
        err instanceof Error ? err.message : 'Voting could not be completed. Please try again.',
        err instanceof ApiError ? err.hint : undefined
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Unauthenticated login screen
  if (!session) {
    return (
      <div className="max-w-lg mx-auto py-10 space-y-6">
        <div className="text-center space-y-2">
          <h1 className="font-display text-3xl font-bold text-white">{t.jury.title}</h1>
          <p className="text-sm text-[var(--sv-muted)]">{t.jury.subtitle}</p>
        </div>

        <form onSubmit={handleLogin} className="sv-surface-festive rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2.5 text-sm text-[var(--sv-accent)]">
            <KeyRound className="w-4 h-4" />
            <span>{t.jury.availablePoints}: {sortedPoints.join(', ')}</span>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="jury-username" className="block text-xs font-medium text-[var(--sv-muted)]">
              {t.jury.username}
            </label>
            <input
              id="jury-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="sv-input w-full rounded-xl px-4 py-3 text-sm"
              placeholder="e.g. jury_ukraine"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="jury-password" className="block text-xs font-medium text-[var(--sv-muted)]">
              {t.jury.password}
            </label>
            <input
              id="jury-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="sv-input w-full rounded-xl px-4 py-3 text-sm"
              placeholder="••••••••"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loginBusy}
            className="sv-btn-primary w-full rounded-xl py-3 text-sm font-semibold cursor-pointer"
          >
            {loginBusy ? t.common.loading : t.jury.signIn}
          </button>

          <p className="text-xs text-[var(--sv-muted)] text-center">
            Jury & curator accounts are created and assigned by the contest administrator in the Admin Console.
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--sv-border)] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{t.jury.title}</h1>
          <p className="mt-1 text-sm text-[var(--sv-muted)]">
            {t.jury.signedInAs} <span className="text-white font-semibold">{session.nickname}</span> ({session.role}) · @{session.username}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSessionChange(null)}
          className="sv-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          {t.jury.signOut}
        </button>
      </div>

      {!state.settings.juryOpen && session.role !== 'admin' && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-950/50 px-5 py-4 text-sm text-amber-200 flex items-center gap-3">
          <Lock className="w-4 h-4 shrink-0" />
          <span>{t.jury.votingClosed}</span>
        </div>
      )}

      {loadingAssignments ? (
        <div className="sv-surface rounded-xl p-10 text-center text-sm text-[var(--sv-muted)]">
          {t.common.loading}
        </div>
      ) : assignments.length === 0 ? (
        <div className="sv-surface rounded-xl p-10 text-center text-sm text-[var(--sv-muted)]">
          {t.jury.noAssignments}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Assigned countries selector */}
          <aside className="lg:col-span-4 space-y-3">
            <h2 className="text-xs font-semibold tracking-wider text-[var(--sv-accent)]">
              {t.jury.assignedCountries} ({assignments.length})
            </h2>
            <div className="space-y-2">
              {assignments.map((row) => {
                const active = row.country.id === selectedFromCountryId;
                return (
                  <button
                    key={row.country.id}
                    type="button"
                    onClick={() => setSelectedFromCountryId(row.country.id)}
                    className={`w-full text-left rounded-xl p-3.5 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      active
                        ? 'bg-[#3d0e17] border-[var(--sv-accent)] text-white'
                        : 'sv-surface hover:border-[var(--sv-accent)]/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CountryFlag code={row.country.code} size="md" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">
                          {lang === 'uk' ? row.country.nameUk : row.country.nameEn}
                        </div>
                        <div className="text-xs text-[var(--sv-muted)]">
                          {row.submitted
                            ? row.unlocked
                              ? t.jury.unlockedForEdit
                              : t.jury.alreadySubmitted
                            : t.jury.awaitingVote}
                        </div>
                      </div>
                    </div>
                    {row.submitted ? (
                      row.unlocked ? (
                        <Unlock className="w-4 h-4 text-amber-300 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )
                    ) : (
                      <span className="text-xs text-[var(--sv-accent)] shrink-0">→</span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Ballot builder */}
          <div className="lg:col-span-8 space-y-5">
            {receiptCountryName && (
              <div className="rounded-xl border border-emerald-400/45 bg-emerald-950/60 p-5 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">{t.jury.receiptTitle} — {receiptCountryName}</div>
                  <p className="mt-1 text-sm text-emerald-100/85">{t.jury.receiptBody}</p>
                </div>
              </div>
            )}

            {activeAssignment && (
              <div className="sv-surface-festive rounded-2xl p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div className="flex items-center gap-3">
                    <CountryFlag code={activeAssignment.country.code} size="lg" />
                    <div>
                      <div className="text-xs text-[var(--sv-accent)]">{t.jury.selfBlocked}</div>
                      <h2 className="font-display text-2xl font-bold text-white">
                        {lang === 'uk' ? activeAssignment.country.nameUk : activeAssignment.country.nameEn}
                      </h2>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-tabular text-2xl font-bold text-[var(--sv-accent)]">
                      {assignedCount} / {requiredPoints.length}
                    </div>
                    <div className="text-xs text-[var(--sv-muted)]">{t.jury.assignedSoFar}</div>
                  </div>
                </div>

                {isLocked && (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-950/40 px-4 py-3 text-sm text-amber-200 flex items-center gap-2.5">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>{t.jury.lockedNotice}</span>
                  </div>
                )}

                <p className="text-sm text-[var(--sv-muted)]">{t.jury.assignInstruction}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {requiredPoints.map((pts) => {
                    const chosenId = pointMap[pts] || '';
                    const isTop = pts === Math.max(...requiredPoints);
                    return (
                      <div
                        key={pts}
                        className={`rounded-xl border p-3.5 flex items-center gap-3 ${
                          isTop
                            ? 'bg-[#3d0e17]/80 border-[var(--sv-accent)]/60'
                            : 'bg-[#071c14]/80 border-[var(--sv-border)]'
                        }`}
                      >
                        <div className="w-12 h-11 rounded-lg bg-[var(--sv-accent)] text-[#091811] font-tabular font-bold text-lg flex items-center justify-center shrink-0">
                          {pts}
                        </div>
                        <select
                          value={chosenId}
                          disabled={isLocked || (!state.settings.juryOpen && session.role !== 'admin')}
                          onChange={(e) => handleAssignPoint(pts, e.target.value)}
                          className="sv-input flex-1 min-w-0 rounded-lg px-3 py-2.5 text-sm disabled:opacity-60"
                        >
                          <option value="">{t.jury.pickCountry}</option>
                          {eligibleCountries.map((country) => {
                            const usedElsewhere =
                              selectedCountryIds.has(country.id) && chosenId !== country.id;
                            return (
                              <option
                                key={country.id}
                                value={country.id}
                                disabled={usedElsewhere}
                              >
                                {country.code} — {lang === 'uk' ? country.nameUk : country.nameEn} ({country.artist})
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setPointMap({})}
                    className="sv-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-40 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    {t.jury.resetSelection}
                  </button>

                  <button
                    type="button"
                    disabled={
                      isLocked ||
                      submitting ||
                      assignedCount !== requiredPoints.length ||
                      (!state.settings.juryOpen && session.role !== 'admin')
                    }
                    onClick={handleSubmit}
                    className="sv-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {submitting
                      ? t.common.loading
                      : activeAssignment.submitted && activeAssignment.unlocked
                        ? t.jury.updateBallot
                        : t.jury.submitBallot}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
