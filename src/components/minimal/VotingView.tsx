import { FormEvent, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Lock, RotateCcw, Send, Ticket } from 'lucide-react';
import { useFirebase } from '../../lib/FirebaseContext';
import {
  submitJuryBallot,
  submitTeleVoteAtomic,
  verifyVotingCodeDoc,
} from '../../lib/firestoreService';
import { FirestoreVotingCode, VoteAllocation } from '../../lib/firestoreTypes';
import { NotificationKind } from '../../shared/types';
import { CountryFlag } from '../CountryFlag';

interface VotingViewProps {
  onSignIn: () => void;
  notify: (kind: NotificationKind, title: string, message: string) => void;
}

export function VotingView({ onSignIn, notify }: VotingViewProps) {
  const { user, profile, isAdmin, config, countries, juryVotes } = useFirebase();
  const [mode, setMode] = useState<'jury' | 'tele'>('jury');

  const assignedCountries = useMemo(() => {
    if (!user) return [];
    if (isAdmin) return countries;
    const ids = new Set(profile?.assignedCountryIds || []);
    return countries.filter((c) => ids.has(c.id));
  }, [user, isAdmin, profile, countries]);

  const [selectedFromId, setSelectedFromId] = useState('');
  const [juryMap, setJuryMap] = useState<Record<number, string>>({});
  const [juryBusy, setJuryBusy] = useState(false);

  useEffect(() => {
    if (assignedCountries.length > 0 && !assignedCountries.some((c) => c.id === selectedFromId)) {
      setSelectedFromId(assignedCountries[0].id);
    }
  }, [assignedCountries, selectedFromId]);

  const activeFromCountry = assignedCountries.find((c) => c.id === selectedFromId) || null;
  const existingBallot = useMemo(
    () => juryVotes.find((v) => v.fromCountryId === selectedFromId) || null,
    [juryVotes, selectedFromId]
  );

  useEffect(() => {
    if (!existingBallot) {
      setJuryMap({});
      return;
    }
    const next: Record<number, string> = {};
    existingBallot.allocations.forEach((a) => {
      next[a.points] = a.countryId;
    });
    setJuryMap(next);
  }, [existingBallot, selectedFromId]);

  const eligibleJuryTargets = useMemo(
    () => countries.filter((c) => c.id !== selectedFromId),
    [countries, selectedFromId]
  );

  const juryScale = useMemo(() => {
    const sorted = [...config.juryPoints].sort((a, b) => b - a);
    return sorted.slice(0, Math.min(sorted.length, eligibleJuryTargets.length));
  }, [config.juryPoints, eligibleJuryTargets.length]);

  const juryUsedIds = useMemo(() => new Set(Object.values(juryMap).filter(Boolean)), [juryMap]);
  const juryLocked = Boolean(existingBallot?.locked) && !isAdmin;
  const juryReady =
    juryScale.length > 0 && juryScale.every((pts) => Boolean(juryMap[pts]));

  const handleAssignJury = (pts: number, targetId: string) => {
    setJuryMap((prev) => {
      const next = { ...prev };
      if (targetId) {
        for (const k of Object.keys(next)) {
          const num = Number(k);
          if (num !== pts && next[num] === targetId) delete next[num];
        }
        next[pts] = targetId;
      } else {
        delete next[pts];
      }
      return next;
    });
  };

  const handleSubmitJury = async () => {
    if (!user || !activeFromCountry || !juryReady) return;
    setJuryBusy(true);
    try {
      const allocations: VoteAllocation[] = juryScale.map((pts) => ({
        countryId: juryMap[pts],
        points: pts,
      }));
      await submitJuryBallot({
        fromCountryId: activeFromCountry.id,
        memberId: user.uid,
        voterName: profile?.displayName || user.displayName || 'Журі',
        allocations,
      });
      notify('success', 'Збережено', `Бали журі для «${activeFromCountry.nameUk}» зараховано.`);
    } catch (err) {
      notify(
        'voting',
        'Помилка голосування',
        err instanceof Error ? err.message : 'Не вдалося зберегти бали журі.'
      );
    } finally {
      setJuryBusy(false);
    }
  };

  const [codeInput, setCodeInput] = useState('');
  const [verifiedCode, setVerifiedCode] = useState<FirestoreVotingCode | null>(null);
  const [teleMap, setTeleMap] = useState<Record<number, string>>({});
  const [teleFlex, setTeleFlex] = useState<Record<string, number>>({});
  const [teleBusy, setTeleBusy] = useState(false);

  const teleEligible = useMemo(() => {
    if (config.teleRestrictOwnCountry && verifiedCode?.homeCountryId) {
      return countries.filter((c) => c.id !== verifiedCode.homeCountryId);
    }
    return countries;
  }, [countries, config.teleRestrictOwnCountry, verifiedCode]);

  const teleRequiredCount = Math.min(config.teleCountryCount, teleEligible.length);
  const teleSlots = useMemo(
    () =>
      [...config.teleFixedDistribution]
        .slice(0, teleRequiredCount)
        .sort((a, b) => b - a),
    [config.teleFixedDistribution, teleRequiredCount]
  );

  const teleUsedIds = useMemo(() => new Set(Object.values(teleMap).filter(Boolean)), [teleMap]);
  const flexEntries = Object.entries(teleFlex).filter(([, v]) => v > 0);
  const flexSum = flexEntries.reduce((acc, [, v]) => acc + v, 0);

  const teleReady =
    config.teleMode === 'fixed'
      ? teleSlots.length > 0 && teleSlots.every((_, idx) => Boolean(teleMap[idx]))
      : flexEntries.length === teleRequiredCount && flexSum === config.teleTotalPoints;

  const handleVerifyCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onSignIn();
      return;
    }
    setTeleBusy(true);
    try {
      const rec = await verifyVotingCodeDoc(codeInput);
      setVerifiedCode(rec);
      setTeleMap({});
      setTeleFlex({});
      notify('success', 'Код підтверджено', `Можете розподілити бали за кодом ${rec.code}.`);
    } catch (err) {
      notify(
        'voting',
        'Код недійсний',
        err instanceof Error ? err.message : 'Перевірте код і спробуйте ще раз.'
      );
    } finally {
      setTeleBusy(false);
    }
  };

  const handleSubmitTele = async () => {
    if (!verifiedCode || !teleReady) return;
    setTeleBusy(true);
    try {
      const allocations: VoteAllocation[] =
        config.teleMode === 'fixed'
          ? teleSlots.map((pts, idx) => ({ countryId: teleMap[idx], points: pts }))
          : flexEntries.map(([countryId, points]) => ({ countryId, points }));

      await submitTeleVoteAtomic({
        code: verifiedCode.code,
        homeCountryId: verifiedCode.homeCountryId,
        voterLabel: profile?.displayName || verifiedCode.label || 'Глядач',
        allocations,
      });
      setVerifiedCode(null);
      setCodeInput('');
      setTeleMap({});
      setTeleFlex({});
      notify('success', 'Голос зараховано', 'Ваш телеголос збережено у хмарній базі даних.');
    } catch (err) {
      notify(
        'voting',
        'Помилка',
        err instanceof Error ? err.message : 'Не вдалося зберегти голос.'
      );
    } finally {
      setTeleBusy(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
            Голосування
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Офіційні бали журі та одноразове телеголосування глядачів.
          </p>
        </div>

        <div className="flex items-center border border-[var(--border)] bg-[var(--surface)] rounded-lg p-0.5 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setMode('jury')}
            className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
              mode === 'jury'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            Журі / куратори
          </button>
          <button
            type="button"
            onClick={() => setMode('tele')}
            className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
              mode === 'tele'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            Телеголосування
          </button>
        </div>
      </div>

      {mode === 'jury' && (
        <div className="space-y-5">
          {!user ? (
            <div className="min-card p-8 text-center space-y-4">
              <p className="text-sm text-[var(--ink-muted)]">
                Увійдіть через Google, щоб побачити закріплені за вами країни та подати бали журі.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="min-btn-primary rounded-lg px-5 py-2.5 text-sm font-medium cursor-pointer"
              >
                Увійти через Google
              </button>
            </div>
          ) : assignedCountries.length === 0 ? (
            <div className="min-card p-8 text-center space-y-2">
              <div className="text-sm font-semibold text-[var(--ink)]">
                За вашим акаунтом ще не закріплено країн
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                Попросіть адміністратора призначити вас куратором або журі та вибрати країну у панелі «Користувачі».
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {!config.juryOpen && !isAdmin && (
                <div className="min-card px-4 py-3 text-sm text-[var(--warn)] flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0" />
                  Голосування журі наразі закрито адміністратором.
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {assignedCountries.map((c) => {
                  const active = c.id === selectedFromId;
                  const voted = juryVotes.some((v) => v.fromCountryId === c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedFromId(c.id)}
                      className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium border cursor-pointer ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                          : 'bg-[var(--surface)] text-[var(--ink-secondary)] border-[var(--border)] hover:border-[var(--accent)]'
                      }`}
                    >
                      <CountryFlag code={c.code} size="sm" />
                      <span>{c.nameUk}</span>
                      {voted && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ok)]" />}
                    </button>
                  );
                })}
              </div>

              {activeFromCountry && (
                <div className="min-card p-6 space-y-5">
                  <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
                    <div className="flex items-center gap-3">
                      <CountryFlag code={activeFromCountry.code} size="md" />
                      <div>
                        <h2 className="font-display text-lg font-bold text-[var(--ink)]">
                          Журі: {activeFromCountry.nameUk}
                        </h2>
                        <div className="text-xs text-[var(--ink-muted)]">
                          Свою країну автоматично виключено зі списку.
                        </div>
                      </div>
                    </div>
                    <div className="font-tabular text-sm font-semibold text-[var(--ink)]">
                      {juryScale.filter((pts) => Boolean(juryMap[pts])).length} / {juryScale.length}
                    </div>
                  </div>

                  {juryLocked && (
                    <div className="text-xs text-[var(--ok)] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Бюлетень подано та заблоковано. Для змін зверніться до адміністратора.
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {juryScale.map((pts) => {
                      const chosen = juryMap[pts] || '';
                      return (
                        <div
                          key={pts}
                          className="flex items-center gap-3 p-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                        >
                          <div className="w-10 h-9 rounded-md bg-[var(--accent)] text-[var(--accent-ink)] font-tabular text-sm font-bold flex items-center justify-center shrink-0">
                            {pts}
                          </div>
                          <select
                            value={chosen}
                            disabled={juryLocked || (!config.juryOpen && !isAdmin)}
                            onChange={(e) => handleAssignJury(pts, e.target.value)}
                            className="min-input flex-1 min-w-0 px-2.5 py-2 text-xs disabled:opacity-60"
                          >
                            <option value="">Оберіть країну...</option>
                            {eligibleJuryTargets.map((t) => (
                              <option
                                key={t.id}
                                value={t.id}
                                disabled={juryUsedIds.has(t.id) && chosen !== t.id}
                              >
                                {t.code} — {t.nameUk} ({t.artist})
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[var(--border)]">
                    <button
                      type="button"
                      disabled={juryLocked}
                      onClick={() => setJuryMap({})}
                      className="min-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Очистити
                    </button>
                    <button
                      type="button"
                      disabled={juryLocked || !juryReady || juryBusy || (!config.juryOpen && !isAdmin)}
                      onClick={handleSubmitJury}
                      className="min-btn-primary inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-medium cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {juryBusy ? 'Збереження...' : 'Надіслати бали журі'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {mode === 'tele' && (
        <div className="space-y-5">
          {!config.teleOpen && (
            <div className="min-card px-4 py-3 text-sm text-[var(--warn)] flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              Телеголосування наразі закрито.
            </div>
          )}

          {!verifiedCode ? (
            <form onSubmit={handleVerifyCode} className="min-card p-6 space-y-4">
              <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                <Ticket className="w-4 h-4 text-[var(--accent)]" />
                <span>
                  {config.teleMode === 'fixed'
                    ? `Фіксований розподіл: ${teleSlots.join(' · ')} (разом ${config.teleTotalPoints})`
                    : `Вільний розподіл: ${config.teleTotalPoints} балів на ${teleRequiredCount} країн`}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="SV09-XXXX-XXXX"
                  className="min-input font-tabular uppercase tracking-widest flex-1 px-4 py-2.5 text-sm"
                  disabled={!config.teleOpen}
                />
                <button
                  type="submit"
                  disabled={teleBusy || !config.teleOpen}
                  className="min-btn-primary rounded-lg px-5 py-2.5 text-sm font-medium cursor-pointer shrink-0"
                >
                  {user ? 'Перевірити код' : 'Увійти та перевірити'}
                </button>
              </div>
            </form>
          ) : (
            <div className="min-card p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 text-xs">
                <span className="font-semibold text-[var(--ok)] font-tabular">
                  Підтверджено: {verifiedCode.code}
                </span>
                <button
                  type="button"
                  onClick={() => setVerifiedCode(null)}
                  className="text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  Інший код
                </button>
              </div>

              {config.teleMode === 'fixed' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {teleSlots.map((pts, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-3 p-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                    >
                      <div className="w-10 h-9 rounded-md bg-[var(--accent)] text-[var(--accent-ink)] font-tabular text-sm font-bold flex items-center justify-center shrink-0">
                        {pts}
                      </div>
                      <select
                        value={teleMap[idx] || ''}
                        onChange={(e) =>
                          setTeleMap((prev) => ({ ...prev, [idx]: e.target.value }))
                        }
                        className="min-input flex-1 min-w-0 px-2.5 py-2 text-xs"
                      >
                        <option value="">Оберіть країну...</option>
                        {teleEligible.map((c) => (
                          <option
                            key={c.id}
                            value={c.id}
                            disabled={teleUsedIds.has(c.id) && teleMap[idx] !== c.id}
                          >
                            {c.code} — {c.nameUk}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-xs font-tabular text-[var(--ink-secondary)]">
                    Обрано: {flexEntries.length}/{teleRequiredCount} · Сума: {flexSum}/
                    {config.teleTotalPoints}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {teleEligible.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                      >
                        <div className="flex items-center gap-2 min-w-0 text-xs font-medium text-[var(--ink)]">
                          <CountryFlag code={c.code} size="sm" />
                          <span className="truncate">{c.nameUk}</span>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={config.teleTotalPoints}
                          value={teleFlex[c.id] || ''}
                          onChange={(e) =>
                            setTeleFlex((prev) => ({
                              ...prev,
                              [c.id]: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                            }))
                          }
                          placeholder="0"
                          className="min-input font-tabular w-16 px-2 py-1 text-xs text-center"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-3 border-t border-[var(--border)]">
                <button
                  type="button"
                  disabled={!teleReady || teleBusy}
                  onClick={handleSubmitTele}
                  className="min-btn-primary inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-medium cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {teleBusy ? 'Збереження...' : 'Надіслати голос'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
