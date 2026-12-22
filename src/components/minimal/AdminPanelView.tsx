import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Flag,
  Lock,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Settings,
  ShieldAlert,
  Ticket,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { useFirebase } from '../../lib/FirebaseContext';
import {
  adminDeleteComplaint,
  adminDeleteUser,
  adminRespondComplaint,
  adminUpdateUserRole,
  archiveCurrentResults,
  deleteArchive,
  deleteVotingCode,
  fetchUsersPrivateEmails,
  fetchVotingCodesList,
  generateVotingCodes,
  initializeCoreDatabase,
  removeCountry,
  resetVotes,
  saveContestConfig,
  saveCountry,
  seedStarterCountries,
  toggleJuryBallotLock,
  toggleVotingCodeRevoked,
} from '../../lib/firestoreService';
import {
  AppUserRole,
  ComplaintStatus,
  computeFirestoreLeaderboard,
  FirestoreCountry,
  FirestoreVotingCode,
  formatTimestamp,
  UserPublicProfile,
} from '../../lib/firestoreTypes';
import { NotificationKind } from '../../shared/types';
import { CountryFlag } from '../CountryFlag';
import { ThemeStudio } from './ThemeStudio';

export type AdminSection =
  | 'users'
  | 'complaints'
  | 'countries'
  | 'theme'
  | 'settings'
  | 'codes'
  | 'archive';

interface AdminPanelViewProps {
  initialSection?: AdminSection;
  onSignIn: () => void;
  notify: (kind: NotificationKind, title: string, message: string) => void;
}

const ROLE_LABELS: Record<AppUserRole, string> = {
  participant: 'Учасник',
  curator: 'Куратор',
  jury: 'Журі',
  admin: 'Адмін',
};

const COMPLAINT_STATUS_LABELS: Record<ComplaintStatus, string> = {
  new: 'Нова',
  in_review: 'На розгляді',
  resolved: 'Вирішено',
  rejected: 'Відхилено',
};

export function AdminPanelView({
  initialSection = 'users',
  onSignIn,
  notify,
}: AdminPanelViewProps) {
  const {
    user,
    isAdmin,
    config,
    configExists,
    countries,
    juryVotes,
    teleVotes,
    complaints,
    newComplaintsCount,
    directoryUsers,
    archives,
    activeTheme,
  } = useFirebase();

  const [section, setSection] = useState<AdminSection>(initialSection);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const [emailsMap, setEmailsMap] = useState<Record<string, string>>({});
  const [editingUser, setEditingUser] = useState<UserPublicProfile | null>(null);
  const [userDraft, setUserDraft] = useState<{
    role: AppUserRole;
    assignedCountryIds: string[];
    active: boolean;
    notes: string;
  }>({ role: 'participant', assignedCountryIds: [], active: true, notes: '' });

  const [cmpFilter, setCmpFilter] = useState<'all' | ComplaintStatus>('all');
  const [replyDrafts, setReplyDrafts] = useState<
    Record<string, { status: ComplaintStatus; reply: string }>
  >({});

  const [editingCountryId, setEditingCountryId] = useState<string | null>(null);
  const [countryForm, setCountryForm] = useState({
    code: '',
    nameUk: '',
    nameEn: '',
    artist: '',
    nickname: '',
    songTitle: '',
    duration: '03:00',
    runningOrder: 1,
    performanceInfoUk: '',
    curatorUid: '',
  });

  const [settingsDraft, setSettingsDraft] = useState({
    contestName: config.contestName,
    mainTitle: config.mainTitle,
    slogan: config.slogan,
    hostCity: config.hostCity,
    hostCountry: config.hostCountry,
    hostCountryCode: config.hostCountryCode,
    contestYear: config.contestYear,
    headerNote: config.headerNote,
    footerText: config.footerText,
    juryOpen: config.juryOpen,
    teleOpen: config.teleOpen,
    juryDeadline: config.juryDeadline,
    teleDeadline: config.teleDeadline,
    juryPointsStr: config.juryPoints.join(', '),
    teleTotalPoints: config.teleTotalPoints,
    teleCountryCount: config.teleCountryCount,
    teleMode: config.teleMode,
    teleFixedStr: config.teleFixedDistribution.join(', '),
    teleRestrictOwnCountry: config.teleRestrictOwnCountry,
    resultsPublic: config.resultsPublic,
  });

  useEffect(() => {
    setSettingsDraft({
      contestName: config.contestName,
      mainTitle: config.mainTitle,
      slogan: config.slogan,
      hostCity: config.hostCity,
      hostCountry: config.hostCountry,
      hostCountryCode: config.hostCountryCode,
      contestYear: config.contestYear,
      headerNote: config.headerNote,
      footerText: config.footerText,
      juryOpen: config.juryOpen,
      teleOpen: config.teleOpen,
      juryDeadline: config.juryDeadline,
      teleDeadline: config.teleDeadline,
      juryPointsStr: config.juryPoints.join(', '),
      teleTotalPoints: config.teleTotalPoints,
      teleCountryCount: config.teleCountryCount,
      teleMode: config.teleMode,
      teleFixedStr: config.teleFixedDistribution.join(', '),
      teleRestrictOwnCountry: config.teleRestrictOwnCountry,
      resultsPublic: config.resultsPublic,
    });
  }, [config]);

  const [codes, setCodes] = useState<FirestoreVotingCode[]>([]);
  const [codeForm, setCodeForm] = useState({
    count: 5,
    label: 'Глядачі фіналу',
    homeCountryId: '',
    customCode: '',
  });
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [archiveTitle, setArchiveTitle] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    if (section === 'users') {
      fetchUsersPrivateEmails().then(setEmailsMap).catch(() => undefined);
    }
    if (section === 'codes') {
      fetchVotingCodesList().then(setCodes).catch(() => undefined);
    }
  }, [isAdmin, section]);

  const filteredComplaints = useMemo(
    () =>
      cmpFilter === 'all' ? complaints : complaints.filter((c) => c.status === cmpFilter),
    [complaints, cmpFilter]
  );

  const curatorsList = useMemo(
    () => directoryUsers.filter((u) => u.role === 'curator' || u.role === 'admin'),
    [directoryUsers]
  );

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center">
        <div className="min-card p-8 space-y-4">
          <Lock className="w-8 h-8 text-[var(--accent)] mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[var(--ink)]">
            Панель адміністратора
          </h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Увійдіть через Google-акаунт адміністратора, щоб керувати кураторами, скаргами, дизайном, новинами та налаштуваннями конкурсу.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="min-btn-primary rounded-lg px-5 py-2.5 text-sm font-medium cursor-pointer"
          >
            Увійти через Google
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center">
        <div className="min-card p-8 space-y-3">
          <ShieldAlert className="w-8 h-8 text-[var(--danger)] mx-auto" />
          <h1 className="font-display text-xl font-bold text-[var(--ink)]">Доступ обмежено</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Цей розділ доступний лише адміністратору конкурсу. Якщо ви хочете стати куратором, повідомте адміністратора — ваш акаунт вже є у списку підключених користувачів.
          </p>
        </div>
      </div>
    );
  }

  const startEditUser = (u: UserPublicProfile) => {
    setEditingUser(u);
    setUserDraft({
      role: u.role,
      assignedCountryIds: [...(u.assignedCountryIds || [])],
      active: u.active,
      notes: u.notes || '',
    });
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    try {
      await adminUpdateUserRole(editingUser.uid, userDraft);
      notify(
        'success',
        'Роль збережено',
        `${editingUser.displayName} тепер: ${ROLE_LABELS[userDraft.role]}.`
      );
      setEditingUser(null);
    } catch (err) {
      notify(
        'error',
        'Помилка',
        err instanceof Error ? err.message : 'Не вдалося оновити користувача.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    const parsedJury = settingsDraft.juryPointsStr
      .split(',')
      .map((s) => Math.floor(Number(s.trim())))
      .filter((n) => Number.isFinite(n) && n > 0);
    const parsedTele = settingsDraft.teleFixedStr
      .split(',')
      .map((s) => Math.floor(Number(s.trim())))
      .filter((n) => Number.isFinite(n) && n > 0);

    if (parsedJury.length === 0) {
      notify('validation', 'Невірна шкала журі', 'Вкажіть додатні числа через кому.');
      return;
    }

    setSaving(true);
    try {
      await saveContestConfig({
        contestName: settingsDraft.contestName,
        mainTitle: settingsDraft.mainTitle,
        slogan: settingsDraft.slogan,
        hostCity: settingsDraft.hostCity,
        hostCountry: settingsDraft.hostCountry,
        hostCountryCode: settingsDraft.hostCountryCode,
        contestYear: settingsDraft.contestYear,
        headerNote: settingsDraft.headerNote,
        footerText: settingsDraft.footerText,
        juryOpen: settingsDraft.juryOpen,
        teleOpen: settingsDraft.teleOpen,
        juryDeadline: settingsDraft.juryDeadline,
        teleDeadline: settingsDraft.teleDeadline,
        juryPoints: parsedJury,
        teleTotalPoints: settingsDraft.teleTotalPoints,
        teleCountryCount: settingsDraft.teleCountryCount,
        teleMode: settingsDraft.teleMode,
        teleFixedDistribution: parsedTele.length > 0 ? parsedTele : config.teleFixedDistribution,
        teleRestrictOwnCountry: settingsDraft.teleRestrictOwnCountry,
        resultsPublic: settingsDraft.resultsPublic,
        seeded: true,
        ...activeTheme,
      });
      notify(
        'success',
        'Налаштування збережено',
        'Усі зміни збережено постійно у хмарній базі даних.'
      );
    } catch (err) {
      notify(
        'error',
        'Помилка збереження',
        err instanceof Error ? err.message : 'Спробуйте ще раз.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCountry = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveCountry({
        existingId: editingCountryId || undefined,
        id: editingCountryId || countryForm.code.toLowerCase(),
        code: countryForm.code,
        nameUk: countryForm.nameUk,
        nameEn: countryForm.nameEn || countryForm.nameUk,
        artist: countryForm.artist,
        nickname: countryForm.nickname || countryForm.artist,
        songTitle: countryForm.songTitle,
        duration: countryForm.duration,
        runningOrder: countryForm.runningOrder,
        performanceInfoUk: countryForm.performanceInfoUk,
        performanceInfo: countryForm.performanceInfoUk,
        curatorUid: countryForm.curatorUid,
        active: true,
      });
      notify('success', 'Збережено', editingCountryId ? 'Країну оновлено.' : 'Країну додано.');
      setEditingCountryId(null);
      setCountryForm({
        code: '',
        nameUk: '',
        nameEn: '',
        artist: '',
        nickname: '',
        songTitle: '',
        duration: '03:00',
        runningOrder: countries.length + 1,
        performanceInfoUk: '',
        curatorUid: '',
      });
    } catch (err) {
      notify(
        'error',
        'Помилка',
        err instanceof Error ? err.message : 'Не вдалося зберегти країну.'
      );
    } finally {
      setSaving(false);
    }
  };

  const editCountry = (c: FirestoreCountry) => {
    setEditingCountryId(c.id);
    setCountryForm({
      code: c.code,
      nameUk: c.nameUk,
      nameEn: c.nameEn,
      artist: c.artist,
      nickname: c.nickname,
      songTitle: c.songTitle,
      duration: c.duration,
      runningOrder: c.runningOrder,
      performanceInfoUk: c.performanceInfoUk,
      curatorUid: c.curatorUid || '',
    });
  };

  const handleGenerateCodes = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await generateVotingCodes(codeForm);
      setCodeForm((prev) => ({ ...prev, customCode: '' }));
      notify('success', 'Створено коди', `Згенеровано ${created.length} код(ів).`);
      const fresh = await fetchVotingCodesList();
      setCodes(fresh);
    } catch (err) {
      notify(
        'error',
        'Помилка',
        err instanceof Error ? err.message : 'Не вдалося створити коди.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    const { leaderboard, winner } = computeFirestoreLeaderboard(
      countries,
      juryVotes,
      teleVotes,
      config.juryPoints
    );
    if (!winner) {
      notify('validation', 'Немає голосів', 'Неможливо архівувати конкурс без жодного голосу.');
      return;
    }
    setSaving(true);
    try {
      await archiveCurrentResults({
        title: archiveTitle.trim() || `${config.contestName} — ${config.contestYear}`,
        contestName: config.contestName,
        contestYear: config.contestYear,
        hostCity: config.hostCity,
        hostCountry: config.hostCountry,
        winnerCountryId: winner.country.id,
        winnerCode: winner.country.code,
        winnerNameUk: winner.country.nameUk,
        winnerNameEn: winner.country.nameEn,
        winnerArtist: winner.country.artist,
        winnerSong: winner.country.songTitle,
        winnerTotalPoints: winner.totalPoints,
        standings: leaderboard.map((r) => ({
          rank: r.rank,
          countryId: r.country.id,
          code: r.country.code,
          nameUk: r.country.nameUk,
          nameEn: r.country.nameEn,
          artist: r.country.artist,
          songTitle: r.country.songTitle,
          juryPoints: r.juryPoints,
          telePoints: r.telePoints,
          totalPoints: r.totalPoints,
        })),
        juryBallotsCount: juryVotes.length,
        teleBallotsCount: teleVotes.length,
        public: true,
      });
      setArchiveTitle('');
      notify('success', 'Архів створено', 'Результати збережено в історію.');
    } catch (err) {
      notify('error', 'Помилка', err instanceof Error ? err.message : 'Не вдалося архівувати.');
    } finally {
      setSaving(false);
    }
  };

  const navItems: Array<{ id: AdminSection; label: string; Icon: typeof Users; badge?: number }> = [
    { id: 'theme', label: 'Дизайн і тема', Icon: Palette },
    { id: 'users', label: 'Користувачі і куратори', Icon: Users, badge: directoryUsers.length },
    {
      id: 'complaints',
      label: 'Скарги',
      Icon: ShieldAlert,
      badge: newComplaintsCount > 0 ? newComplaintsCount : undefined,
    },
    { id: 'countries', label: 'Країни та журі', Icon: Flag },
    { id: 'settings', label: 'Налаштування', Icon: Settings },
    { id: 'codes', label: 'Коди голосування', Icon: Ticket },
    { id: 'archive', label: 'Архів та база', Icon: Archive },
  ];

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-[var(--border)] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
            Адміністрування
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Усі налаштування, дизайн, ролі кураторів, скарги та голоси зберігаються у хмарній базі постійно.
          </p>
        </div>
        {!configExists && (
          <button
            type="button"
            onClick={async () => {
              await initializeCoreDatabase(user.uid);
              notify('success', 'Базу ініціалізовано', 'Початкові налаштування і чати створено.');
            }}
            className="min-btn-primary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer shrink-0"
          >
            Ініціалізувати базу
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 space-y-1">
          {navItems.map(({ id, label, Icon, badge }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={`w-full flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-sm font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                {badge !== undefined && (
                  <span
                    className={`font-tabular text-xs ${
                      active
                        ? 'opacity-85'
                        : id === 'complaints'
                          ? 'text-[var(--danger)] font-semibold'
                          : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        <div className="lg:col-span-9 min-w-0 space-y-5">
          {/* THEME & CHRISTMAS MODE */}
          {section === 'theme' && (
            <div className="min-card p-6">
              <ThemeStudio notify={notify} />
            </div>
          )}

          {/* USERS & CURATORS */}
          {section === 'users' && (
            <div className="space-y-5">
              <div className="min-card p-5 space-y-2">
                <h2 className="font-display text-base font-bold text-[var(--ink)]">
                  Підключені користувачі ({directoryUsers.length})
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Щойно людина входить через Google, вона автоматично з’являється в цьому списку. Натисніть «Призначити», щоб записати її у куратори або журі й закріпити країни.
                </p>
              </div>

              {editingUser && (
                <form
                  onSubmit={handleSaveUser}
                  className="min-card p-5 space-y-4 border-[var(--accent)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[var(--ink)]">
                        {editingUser.displayName}
                      </div>
                      <div className="text-xs text-[var(--ink-muted)]">
                        {emailsMap[editingUser.uid] || '—'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      Скасувати
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[var(--ink-secondary)]">Роль</label>
                      <select
                        value={userDraft.role}
                        onChange={(e) =>
                          setUserDraft({ ...userDraft, role: e.target.value as AppUserRole })
                        }
                        disabled={editingUser.uid === user.uid}
                        className="min-input w-full px-3 py-2 text-sm disabled:opacity-60"
                      >
                        {editingUser.uid === user.uid ? (
                          <option value="admin">Адміністратор (лише ви)</option>
                        ) : (
                          <>
                            <option value="participant">Учасник</option>
                            <option value="curator">Куратор</option>
                            <option value="jury">Журі</option>
                          </>
                        )}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[var(--ink-secondary)]">
                        Нотатка
                      </label>
                      <input
                        type="text"
                        value={userDraft.notes}
                        onChange={(e) => setUserDraft({ ...userDraft, notes: e.target.value })}
                        placeholder="Коментар для себе..."
                        className="min-input w-full px-3 py-2 text-sm"
                        maxLength={300}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--ink-secondary)]">
                      Закріплені країни ({userDraft.assignedCountryIds.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {countries.length === 0 ? (
                        <span className="text-xs text-[var(--ink-muted)]">
                          Спочатку додайте країни у розділі «Країни та журі».
                        </span>
                      ) : (
                        countries.map((c) => {
                          const picked = userDraft.assignedCountryIds.includes(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() =>
                                setUserDraft((prev) => ({
                                  ...prev,
                                  assignedCountryIds: picked
                                    ? prev.assignedCountryIds.filter((id) => id !== c.id)
                                    : [...prev.assignedCountryIds, c.id],
                                }))
                              }
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs cursor-pointer ${
                                picked
                                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                                  : 'bg-[var(--surface)] text-[var(--ink-secondary)] border-[var(--border)] hover:border-[var(--accent)]'
                              }`}
                            >
                              <CountryFlag code={c.code} size="sm" />
                              {c.code}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={userDraft.active}
                        onChange={(e) => setUserDraft({ ...userDraft, active: e.target.checked })}
                        className="accent-[var(--accent)]"
                      />
                      Акаунт активний
                    </label>
                    <button
                      type="submit"
                      disabled={saving}
                      className="min-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Зберегти роль
                    </button>
                  </div>
                </form>
              )}

              <div className="min-card overflow-hidden">
                <div className="overflow-x-auto min-scroll">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-muted)]">
                        <th className="py-2.5 px-4">Користувач</th>
                        <th className="py-2.5 px-4">Роль</th>
                        <th className="py-2.5 px-4">Країни</th>
                        <th className="py-2.5 px-4 hidden sm:table-cell">Приєднався</th>
                        <th className="py-2.5 px-4 text-right">Дії</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {directoryUsers.map((u) => (
                        <tr key={u.uid} className="hover:bg-[var(--surface-hover)]">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              {u.photoURL ? (
                                <img
                                  src={u.photoURL}
                                  alt={u.displayName}
                                  referrerPolicy="no-referrer"
                                  className="w-7 h-7 rounded-full border border-[var(--border)] object-cover shrink-0"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold flex items-center justify-center shrink-0">
                                  {u.displayName.slice(0, 1).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-[var(--ink)] truncate">
                                  {u.displayName}
                                </div>
                                <div className="text-[var(--ink-muted)] truncate">
                                  {emailsMap[u.uid] || u.nickname}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-medium">
                            <span
                              className={
                                u.role === 'admin'
                                  ? 'text-[var(--danger)]'
                                  : u.role === 'curator'
                                    ? 'text-[var(--ok)]'
                                    : 'text-[var(--ink-secondary)]'
                              }
                            >
                              {ROLE_LABELS[u.role]}
                            </span>
                            {!u.active && <span className="text-[var(--ink-muted)]"> · вимк.</span>}
                          </td>
                          <td className="py-3 px-4 font-tabular text-[var(--ink-secondary)]">
                            {u.assignedCountryIds.length > 0
                              ? u.assignedCountryIds
                                  .map(
                                    (id) =>
                                      countries.find((c) => c.id === id)?.code || id.toUpperCase()
                                  )
                                  .join(', ')
                              : '—'}
                          </td>
                          <td className="py-3 px-4 hidden sm:table-cell font-tabular text-[var(--ink-muted)]">
                            {formatTimestamp(u.joinedAt)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                            <button
                              type="button"
                              onClick={() => startEditUser(u)}
                              className="font-medium text-[var(--ink)] hover:underline cursor-pointer"
                            >
                              Призначити
                            </button>
                            {u.uid !== user.uid && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await adminDeleteUser(u.uid);
                                  notify(
                                    'success',
                                    'Видалено',
                                    `${u.displayName} видалено зі списку.`
                                  );
                                }}
                                className="text-[var(--danger)] hover:underline cursor-pointer"
                              >
                                Видалити
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* COMPLAINTS INBOX */}
          {section === 'complaints' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-[var(--ink)]">
                  Вхідні скарги ({filteredComplaints.length})
                </h2>
                <div className="flex flex-wrap gap-1 border border-[var(--border)] bg-[var(--surface)] rounded-lg p-0.5 text-xs">
                  {(['all', 'new', 'in_review', 'resolved', 'rejected'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setCmpFilter(st)}
                      className={`px-2.5 py-1 rounded-md cursor-pointer ${
                        cmpFilter === st
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-medium'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {st === 'all' ? 'Усі' : COMPLAINT_STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>

              {filteredComplaints.length === 0 ? (
                <div className="min-card p-10 text-center text-sm text-[var(--ink-muted)]">
                  Скарг у цій категорії немає.
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredComplaints.map((c) => {
                    const draft = replyDrafts[c.id] || {
                      status: c.status,
                      reply: c.adminReply || '',
                    };
                    return (
                      <article key={c.id} className="min-card p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                          <div className="flex items-center gap-2">
                            <span
                              className={
                                c.status === 'new'
                                  ? 'text-[var(--danger)] font-semibold'
                                  : c.status === 'resolved'
                                    ? 'text-[var(--ok)] font-medium'
                                    : 'text-[var(--ink-secondary)] font-medium'
                              }
                            >
                              {COMPLAINT_STATUS_LABELS[c.status]}
                            </span>
                            <span>·</span>
                            <span className="text-[var(--ink)] font-medium">{c.authorName}</span>
                            {c.countryCode && (
                              <>
                                <span>·</span>
                                <span className="font-tabular">{c.countryCode}</span>
                              </>
                            )}
                          </div>
                          <span className="font-tabular">{formatTimestamp(c.createdAt)}</span>
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-sm font-bold text-[var(--ink)]">{c.subject}</h3>
                          <p className="text-sm text-[var(--ink-secondary)] whitespace-pre-line">
                            {c.message}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-[var(--border)] space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <select
                              value={draft.status}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({
                                  ...prev,
                                  [c.id]: {
                                    ...draft,
                                    status: e.target.value as ComplaintStatus,
                                  },
                                }))
                              }
                              className="min-input px-3 py-1.5 text-xs"
                            >
                              <option value="new">Нова</option>
                              <option value="in_review">На розгляді</option>
                              <option value="resolved">Вирішено</option>
                              <option value="rejected">Відхилено</option>
                            </select>
                            <input
                              type="text"
                              value={draft.reply}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({
                                  ...prev,
                                  [c.id]: { ...draft, reply: e.target.value },
                                }))
                              }
                              placeholder="Відповідь автору скарги..."
                              className="min-input px-3 py-1.5 text-xs sm:col-span-2"
                              maxLength={1500}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                await adminDeleteComplaint(c.id);
                                notify('success', 'Видалено', 'Скаргу видалено.');
                              }}
                              className="text-xs text-[var(--danger)] hover:underline cursor-pointer inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Видалити
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await adminRespondComplaint(c.id, draft.status, draft.reply);
                                notify(
                                  'success',
                                  'Оновлено',
                                  'Відповідь збережено та видима автору.'
                                );
                              }}
                              className="min-btn-primary rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                            >
                              Зберегти відповідь
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* COUNTRIES & JURY LOCKS */}
          {section === 'countries' && (
            <div className="space-y-5">
              <form onSubmit={handleSaveCountry} className="min-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-[var(--ink)]">
                    {editingCountryId ? 'Редагувати країну' : 'Додати країну'}
                  </h2>
                  {countries.length === 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await seedStarterCountries();
                        notify('success', 'Додано', 'Імпортовано 8 стартових країн.');
                      }}
                      className="text-xs font-medium text-[var(--ok)] hover:underline cursor-pointer"
                    >
                      Додати стартові країни
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    type="text"
                    placeholder="Код (UA, TR)"
                    value={countryForm.code}
                    onChange={(e) =>
                      setCountryForm({ ...countryForm, code: e.target.value.toUpperCase() })
                    }
                    className="min-input px-3 py-2 text-sm"
                    maxLength={4}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Назва країни (UK)"
                    value={countryForm.nameUk}
                    onChange={(e) => setCountryForm({ ...countryForm, nameUk: e.target.value })}
                    className="min-input px-3 py-2 text-sm"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Артист"
                    value={countryForm.artist}
                    onChange={(e) => setCountryForm({ ...countryForm, artist: e.target.value })}
                    className="min-input px-3 py-2 text-sm"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Пісня"
                    value={countryForm.songTitle}
                    onChange={(e) => setCountryForm({ ...countryForm, songTitle: e.target.value })}
                    className="min-input px-3 py-2 text-sm"
                    required
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder="Порядок"
                    value={countryForm.runningOrder}
                    onChange={(e) =>
                      setCountryForm({ ...countryForm, runningOrder: Number(e.target.value) || 1 })
                    }
                    className="min-input px-3 py-2 text-sm font-tabular"
                  />
                  <select
                    value={countryForm.curatorUid}
                    onChange={(e) => setCountryForm({ ...countryForm, curatorUid: e.target.value })}
                    className="min-input px-3 py-2 text-sm sm:col-span-2"
                  >
                    <option value="">Куратор не призначений</option>
                    {curatorsList.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({ROLE_LABELS[u.role]})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-btn-primary inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {editingCountryId ? 'Оновити' : 'Додати'}
                  </button>
                </div>
              </form>

              <div className="min-card overflow-hidden">
                <div className="overflow-x-auto min-scroll">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-muted)]">
                        <th className="py-2.5 px-4">№</th>
                        <th className="py-2.5 px-4">Країна</th>
                        <th className="py-2.5 px-4">Артист · Пісня</th>
                        <th className="py-2.5 px-4">Журі</th>
                        <th className="py-2.5 px-4 text-right">Дії</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {countries.map((c) => {
                        const ballot = juryVotes.find((v) => v.fromCountryId === c.id);
                        return (
                          <tr key={c.id} className="hover:bg-[var(--surface-hover)]">
                            <td className="py-2.5 px-4 font-tabular text-[var(--ink-muted)]">
                              {c.runningOrder}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-[var(--ink)]">
                              <div className="flex items-center gap-2">
                                <CountryFlag code={c.code} size="sm" />
                                {c.nameUk}
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-[var(--ink-secondary)]">
                              {c.artist} · «{c.songTitle}»
                            </td>
                            <td className="py-2.5 px-4">
                              {ballot ? (
                                <button
                                  type="button"
                                  onClick={() => toggleJuryBallotLock(c.id, !ballot.locked)}
                                  className="inline-flex items-center gap-1 text-[var(--ok)] hover:underline cursor-pointer"
                                >
                                  {ballot.locked ? (
                                    <Lock className="w-3 h-3" />
                                  ) : (
                                    <Unlock className="w-3 h-3" />
                                  )}
                                  {ballot.locked ? 'Подано' : 'Розблок.'}
                                </button>
                              ) : (
                                <span className="text-[var(--ink-muted)]">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right space-x-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => editCountry(c)}
                                className="font-medium text-[var(--ink)] hover:underline cursor-pointer"
                              >
                                Ред.
                              </button>
                              <button
                                type="button"
                                onClick={() => removeCountry(c.id)}
                                className="text-[var(--danger)] hover:underline cursor-pointer"
                              >
                                Видалити
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* PERSISTENT SETTINGS */}
          {section === 'settings' && (
            <form onSubmit={handleSaveSettings} className="min-card p-6 space-y-5">
              <h2 className="font-display text-base font-bold text-[var(--ink)]">
                Налаштування конкурсу (зберігаються постійно)
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Коротка назва
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.contestName}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, contestName: e.target.value })
                    }
                    className="min-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">Рік</label>
                  <input
                    type="text"
                    value={settingsDraft.contestYear}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, contestYear: e.target.value })
                    }
                    className="min-input w-full px-3 py-2 text-sm font-tabular"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Головний заголовок
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.mainTitle}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, mainTitle: e.target.value })
                    }
                    className="min-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Гасло / опис
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.slogan}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, slogan: e.target.value })}
                    className="min-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Місто-господар
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.hostCity}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, hostCity: e.target.value })
                    }
                    className="min-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Країна-господар
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.hostCountry}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, hostCountry: e.target.value })
                    }
                    className="min-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Шкала балів журі (через кому)
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.juryPointsStr}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, juryPointsStr: e.target.value })
                    }
                    className="min-input w-full px-3 py-2 text-sm font-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Режим телеголосування
                  </label>
                  <select
                    value={settingsDraft.teleMode}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        teleMode: e.target.value as 'fixed' | 'flexible',
                      })
                    }
                    className="min-input w-full px-3 py-2 text-sm"
                  >
                    <option value="fixed">Фіксований набір балів</option>
                    <option value="flexible">Вільний розподіл</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Сума балів телеголосування
                  </label>
                  <input
                    type="number"
                    value={settingsDraft.teleTotalPoints}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        teleTotalPoints: Number(e.target.value) || 60,
                      })
                    }
                    className="min-input w-full px-3 py-2 text-sm font-tabular"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-[var(--ink-secondary)]">
                    Фіксований розподіл (через кому)
                  </label>
                  <input
                    type="text"
                    value={settingsDraft.teleFixedStr}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, teleFixedStr: e.target.value })
                    }
                    className="min-input w-full px-3 py-2 text-sm font-tabular"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border)] flex flex-wrap gap-5 text-xs text-[var(--ink-secondary)]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.juryOpen}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, juryOpen: e.target.checked })
                    }
                    className="accent-[var(--accent)]"
                  />
                  Голосування журі відкрито
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.teleOpen}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, teleOpen: e.target.checked })
                    }
                    className="accent-[var(--accent)]"
                  />
                  Телеголосування відкрито
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.resultsPublic}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, resultsPublic: e.target.checked })
                    }
                    className="accent-[var(--accent)]"
                  />
                  Публічна таблиця результатів
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.teleRestrictOwnCountry}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        teleRestrictOwnCountry: e.target.checked,
                      })
                    }
                    className="accent-[var(--accent)]"
                  />
                  Заборонити голос за свою країну
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="min-btn-primary inline-flex items-center gap-1.5 rounded-lg px-5 py-2.5 text-sm font-medium cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Збереження...' : 'Зберегти налаштування'}
                </button>
              </div>
            </form>
          )}

          {/* VOTING CODES */}
          {section === 'codes' && (
            <div className="space-y-5">
              <form
                onSubmit={handleGenerateCodes}
                className="min-card p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
              >
                <div className="space-y-1">
                  <label className="text-xs text-[var(--ink-muted)]">Кількість</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={codeForm.count}
                    onChange={(e) =>
                      setCodeForm({ ...codeForm, count: Number(e.target.value) || 1 })
                    }
                    className="min-input w-full px-3 py-2 text-sm font-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--ink-muted)]">Мітка</label>
                  <input
                    type="text"
                    value={codeForm.label}
                    onChange={(e) => setCodeForm({ ...codeForm, label: e.target.value })}
                    className="min-input w-full px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--ink-muted)]">Свій код (опц.)</label>
                  <input
                    type="text"
                    value={codeForm.customCode}
                    onChange={(e) =>
                      setCodeForm({ ...codeForm, customCode: e.target.value.toUpperCase() })
                    }
                    placeholder="SV09-VIP1"
                    className="min-input w-full px-3 py-2 text-sm font-tabular uppercase"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-btn-primary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer"
                >
                  Створити
                </button>
              </form>

              <div className="min-card overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--ink)]">Коди ({codes.length})</span>
                  <button
                    type="button"
                    onClick={() => fetchVotingCodesList().then(setCodes)}
                    className="inline-flex items-center gap-1 text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Оновити
                  </button>
                </div>
                <div className="overflow-x-auto min-scroll">
                  <table className="w-full text-left border-collapse text-xs">
                    <tbody className="divide-y divide-[var(--border)]">
                      {codes.map((c) => (
                        <tr key={c.code} className="hover:bg-[var(--surface-hover)]">
                          <td className="py-2.5 px-4 font-tabular font-semibold text-[var(--ink)]">
                            {c.code}
                          </td>
                          <td className="py-2.5 px-4 text-[var(--ink-muted)]">{c.label}</td>
                          <td className="py-2.5 px-4">
                            {c.used ? (
                              <span className="text-[var(--ink-muted)]">Використаний</span>
                            ) : c.revoked ? (
                              <span className="text-[var(--danger)]">Відкликаний</span>
                            ) : (
                              <span className="text-[var(--ok)]">Активний</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right space-x-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(c.code);
                                setCopiedCode(c.code);
                                setTimeout(() => setCopiedCode(null), 1500);
                              }}
                              className="text-[var(--ink-secondary)] hover:text-[var(--ink)] inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedCode === c.code ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              Копіювати
                            </button>
                            {!c.used && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await toggleVotingCodeRevoked(c.code, !c.revoked);
                                  setCodes(await fetchVotingCodesList());
                                }}
                                className="text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
                              >
                                {c.revoked ? 'Відновити' : 'Відкликати'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteVotingCode(c.code);
                                setCodes(await fetchVotingCodesList());
                              }}
                              className="text-[var(--danger)] hover:underline cursor-pointer"
                            >
                              Видалити
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ARCHIVE & RESET */}
          {section === 'archive' && (
            <div className="space-y-5">
              <div className="min-card p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-[var(--ink)]">
                  Архівувати поточні результати
                </h2>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={archiveTitle}
                    onChange={(e) => setArchiveTitle(e.target.value)}
                    placeholder={`${config.contestName} — ${config.contestYear}`}
                    className="min-input flex-1 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleArchive}
                    className="min-btn-primary rounded-lg px-4 py-2 text-sm font-medium cursor-pointer shrink-0"
                  >
                    Зберегти в архів
                  </button>
                </div>
              </div>

              <div className="min-card p-5 space-y-3">
                <h2 className="font-display text-base font-bold text-[var(--ink)]">
                  Скидання голосів
                </h2>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await resetVotes('jury');
                      notify('success', 'Скинуто', 'Голоси журі очищено.');
                    }}
                    className="min-btn-danger rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    Очистити журі
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await resetVotes('tele');
                      notify('success', 'Скинуто', 'Голоси глядачів очищено.');
                    }}
                    className="min-btn-danger rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    Очистити телеголоси
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await resetVotes('both');
                      notify('success', 'Скинуто', 'Усі голоси очищено.');
                    }}
                    className="min-btn-danger rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
                  >
                    Очистити все
                  </button>
                </div>
              </div>

              {archives.length > 0 && (
                <div className="min-card divide-y divide-[var(--border)]">
                  {archives.map((a) => (
                    <div
                      key={a.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div>
                        <div className="font-semibold text-[var(--ink)]">{a.title}</div>
                        <div className="text-xs text-[var(--ink-muted)]">
                          Переможець: {a.winnerNameUk} · {a.winnerTotalPoints} балів
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteArchive(a.id)}
                        className="text-xs text-[var(--danger)] hover:underline cursor-pointer"
                      >
                        Видалити
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
