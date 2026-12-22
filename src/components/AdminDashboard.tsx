import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Archive,
  BarChart3,
  Check,
  Copy,
  Database,
  Download,
  Flag,
  LayoutDashboard,
  Lock,
  LogOut,
  Palette,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Ticket,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import {
  CLASSIC_JURY_POINTS,
  DEFAULT_JURY_POINTS,
  DEFAULT_TELE_FIXED_55_7,
  DEFAULT_TELE_FIXED_60_8,
} from '../shared/defaults';
import {
  AdminOverviewPayload,
  AuthSession,
  ContestSettings,
  CountryEntry,
  Language,
  NotificationKind,
  PublicMemberSummary,
  PublicStatePayload,
} from '../shared/types';
import { CountryFlag } from './CountryFlag';
import { AdminCustomization } from './admin/AdminCustomization';
import { AdminStatsHistory } from './admin/AdminStatsHistory';

interface AdminDashboardProps {
  state: PublicStatePayload;
  lang: Language;
  session: AuthSession;
  onSessionChange: (session: AuthSession | null) => void;
  onRefreshPublic: () => Promise<void>;
  notify: (kind: NotificationKind, title: string, message: string, hint?: string) => void;
}

type AdminTab =
  | 'overview'
  | 'countries'
  | 'members'
  | 'codes'
  | 'rules'
  | 'stats'
  | 'customize'
  | 'database';

export function AdminDashboard({
  state,
  lang,
  session,
  onSessionChange,
  onRefreshPublic,
  notify,
}: AdminDashboardProps) {
  const t = getTranslations(lang);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Country form state
  const [editingCountryId, setEditingCountryId] = useState<string | null>(null);
  const [countryForm, setCountryForm] = useState({
    code: '',
    nameEn: '',
    nameUk: '',
    artist: '',
    nickname: '',
    songTitle: '',
    duration: '03:00',
    runningOrder: 1,
    performanceInfo: '',
    performanceInfoUk: '',
  });

  // Member form state (jury / curator)
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberForm, setMemberForm] = useState({
    role: 'jury' as 'jury' | 'curator',
    fullName: '',
    username: '',
    nickname: '',
    password: '',
    assignedCountryIds: [] as string[],
    assignedJuryIds: [] as string[],
    active: true,
    notes: '',
  });

  // Codes form
  const [codeForm, setCodeForm] = useState({
    count: 10,
    label: 'Live Final Viewers',
    homeCountryId: '',
    customCode: '',
  });
  const [codeFilter, setCodeFilter] = useState<'all' | 'unused' | 'used' | 'revoked'>('all');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Rules draft
  const [rulesDraft, setRulesDraft] = useState({
    juryOpen: state.settings.juryOpen,
    teleOpen: state.settings.teleOpen,
    juryDeadline: state.settings.juryDeadline,
    teleDeadline: state.settings.teleDeadline,
    juryPointsStr: state.settings.juryPoints.join(', '),
    teleTotalPoints: state.settings.teleTotalPoints,
    teleCountryCount: state.settings.teleCountryCount,
    teleMode: state.settings.teleMode,
    teleFixedStr: state.settings.teleFixedDistribution.join(', '),
    teleRestrictOwnCountry: state.settings.teleRestrictOwnCountry,
    resultsPublic: state.settings.resultsPublic,
  });

  // Archive & Reset
  const [archiveTitle, setArchiveTitle] = useState('');
  const [confirmResetScope, setConfirmResetScope] = useState<
    'jury' | 'tele' | 'votes' | 'codes' | 'all' | null
  >(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAdminOverview(session.token);
      setOverview(data);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        onSessionChange(null);
      } else {
        notify(
          'database',
          'Load Error',
          err instanceof Error ? err.message : 'Unable to fetch admin overview.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [session.token, onSessionChange, notify]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview, state.stats.juryBallotsSubmitted, state.stats.teleBallotsSubmitted]);

  useEffect(() => {
    setRulesDraft({
      juryOpen: state.settings.juryOpen,
      teleOpen: state.settings.teleOpen,
      juryDeadline: state.settings.juryDeadline,
      teleDeadline: state.settings.teleDeadline,
      juryPointsStr: state.settings.juryPoints.join(', '),
      teleTotalPoints: state.settings.teleTotalPoints,
      teleCountryCount: state.settings.teleCountryCount,
      teleMode: state.settings.teleMode,
      teleFixedStr: state.settings.teleFixedDistribution.join(', '),
      teleRestrictOwnCountry: state.settings.teleRestrictOwnCountry,
      resultsPublic: state.settings.resultsPublic,
    });
  }, [state.settings]);

  const handleSaveSettings = async (partial: Partial<ContestSettings>) => {
    setSaving(true);
    try {
      await api.updateSettings(session.token, partial);
      await onRefreshPublic();
      notify('success', 'Settings Saved', 'Settings saved successfully! All connected devices updated.');
    } catch (err) {
      notify(
        err instanceof ApiError && err.code === 'VALIDATION_ERROR' ? 'validation' : 'error',
        'Save Failed',
        err instanceof Error ? err.message : 'Error! Settings could not be saved.',
        err instanceof ApiError ? err.hint : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  // Country CRUD
  const resetCountryForm = () => {
    setEditingCountryId(null);
    setCountryForm({
      code: '',
      nameEn: '',
      nameUk: '',
      artist: '',
      nickname: '',
      songTitle: '',
      duration: '03:00',
      runningOrder: state.countries.length + 1,
      performanceInfo: '',
      performanceInfoUk: '',
    });
  };

  const editCountry = (c: CountryEntry) => {
    setEditingCountryId(c.id);
    setCountryForm({
      code: c.code,
      nameEn: c.nameEn,
      nameUk: c.nameUk,
      artist: c.artist,
      nickname: c.nickname,
      songTitle: c.songTitle,
      duration: c.duration,
      runningOrder: c.runningOrder,
      performanceInfo: c.performanceInfo,
      performanceInfoUk: c.performanceInfoUk,
    });
  };

  const handleSubmitCountry = async (e: FormEvent) => {
    e.preventDefault();
    if (!countryForm.code.trim() || !countryForm.nameEn.trim() || !countryForm.artist.trim() || !countryForm.songTitle.trim()) {
      notify('validation', 'Required Fields', 'Please fill in country code, name, artist, and song title.');
      return;
    }
    setSaving(true);
    try {
      if (editingCountryId) {
        await api.updateCountry(session.token, editingCountryId, countryForm);
        notify('success', 'Country Updated', `${countryForm.nameEn} has been updated.`);
      } else {
        await api.createCountry(session.token, countryForm);
        notify('success', 'Country Added', `${countryForm.nameEn} joined the competition.`);
      }
      resetCountryForm();
      await onRefreshPublic();
      await loadOverview();
    } catch (err) {
      notify('error', 'Country Save Failed', err instanceof Error ? err.message : 'Unable to save country.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCountry = async (country: CountryEntry) => {
    try {
      await api.deleteCountry(session.token, country.id);
      notify('success', 'Country Removed', `${country.nameEn} was removed.`);
      await onRefreshPublic();
      await loadOverview();
    } catch (err) {
      notify('error', 'Delete Failed', err instanceof Error ? err.message : 'Unable to delete country.');
    }
  };

  // Member CRUD
  const resetMemberForm = () => {
    setEditingMemberId(null);
    setMemberForm({
      role: 'jury',
      fullName: '',
      username: '',
      nickname: '',
      password: '',
      assignedCountryIds: [],
      assignedJuryIds: [],
      active: true,
      notes: '',
    });
  };

  const editMember = (m: PublicMemberSummary) => {
    setEditingMemberId(m.id);
    setMemberForm({
      role: m.role,
      fullName: m.fullName,
      username: m.username,
      nickname: m.nickname,
      password: '',
      assignedCountryIds: [...m.assignedCountryIds],
      assignedJuryIds: [...m.assignedJuryIds],
      active: m.active,
      notes: m.notes,
    });
  };

  const toggleMemberCountry = (countryId: string) => {
    setMemberForm((prev) => ({
      ...prev,
      assignedCountryIds: prev.assignedCountryIds.includes(countryId)
        ? prev.assignedCountryIds.filter((id) => id !== countryId)
        : [...prev.assignedCountryIds, countryId],
    }));
  };

  const toggleMemberJury = (juryId: string) => {
    setMemberForm((prev) => ({
      ...prev,
      assignedJuryIds: prev.assignedJuryIds.includes(juryId)
        ? prev.assignedJuryIds.filter((id) => id !== juryId)
        : [...prev.assignedJuryIds, juryId],
    }));
  };

  const handleSubmitMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!memberForm.fullName.trim() || !memberForm.username.trim()) {
      notify('validation', 'Required Fields', 'Please enter full name and username.');
      return;
    }
    if (!editingMemberId && memberForm.password.length < 4) {
      notify('validation', 'Password Required', 'Password must be at least 4 characters for new accounts.');
      return;
    }
    setSaving(true);
    try {
      if (editingMemberId) {
        await api.updateMember(session.token, editingMemberId, {
          ...memberForm,
          password: memberForm.password || undefined,
        });
        notify('success', 'Account Updated', `${memberForm.fullName} updated successfully.`);
      } else {
        await api.createMember(session.token, memberForm);
        notify('success', 'Account Created', `${memberForm.role.toUpperCase()} account @${memberForm.username} created.`);
      }
      resetMemberForm();
      await loadOverview();
    } catch (err) {
      notify('error', 'Account Save Failed', err instanceof Error ? err.message : 'Unable to save member account.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMember = async (m: PublicMemberSummary) => {
    try {
      await api.deleteMember(session.token, m.id);
      notify('success', 'Account Deleted', `@${m.username} was removed.`);
      await loadOverview();
    } catch (err) {
      notify('error', 'Delete Failed', err instanceof Error ? err.message : 'Unable to delete account.');
    }
  };

  // Voting Codes
  const handleGenerateCodes = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.generateCodes(session.token, {
        count: codeForm.count,
        label: codeForm.label,
        homeCountryId: codeForm.homeCountryId || undefined,
        customCode: codeForm.customCode.trim() || undefined,
      });
      setCodeForm((prev) => ({ ...prev, customCode: '' }));
      notify('success', 'Codes Generated', `Created ${res.created.length} unique voting code(s).`);
      await loadOverview();
    } catch (err) {
      notify('error', 'Code Generation Failed', err instanceof Error ? err.message : 'Unable to generate codes.');
    } finally {
      setSaving(false);
    }
  };

  const copyToClipboard = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1600);
    } catch {
      notify('info', 'Copy Code', code);
    }
  };

  const exportCodesCsv = () => {
    if (!overview) return;
    const header = 'code,label,homeCountryId,used,revoked,createdAt\n';
    const rows = overview.codes
      .map(
        (c) =>
          `"${c.code}","${(c.label || '').replace(/"/g, '""')}","${c.homeCountryId || ''}",${c.used},${Boolean(c.revoked)},"${c.createdAt}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'starvision-09-voting-codes.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Save voting rules
  const handleSaveRules = async (e: FormEvent) => {
    e.preventDefault();
    const parsedJury = rulesDraft.juryPointsStr
      .split(',')
      .map((s) => Math.floor(Number(s.trim())))
      .filter((n) => Number.isFinite(n) && n > 0);
    const parsedTeleFixed = rulesDraft.teleFixedStr
      .split(',')
      .map((s) => Math.floor(Number(s.trim())))
      .filter((n) => Number.isFinite(n) && n > 0);

    if (parsedJury.length === 0) {
      notify('validation', 'Invalid Jury Points', 'Enter comma-separated positive integers for the jury scale.');
      return;
    }
    if (rulesDraft.teleMode === 'fixed') {
      const sum = parsedTeleFixed.reduce((a, b) => a + b, 0);
      if (parsedTeleFixed.length !== rulesDraft.teleCountryCount || sum !== rulesDraft.teleTotalPoints) {
        notify(
          'validation',
          'Invalid Televote Split',
          `Fixed distribution needs ${rulesDraft.teleCountryCount} numbers summing to ${rulesDraft.teleTotalPoints} (currently ${parsedTeleFixed.length} numbers summing to ${sum}).`
        );
        return;
      }
    }

    await handleSaveSettings({
      juryOpen: rulesDraft.juryOpen,
      teleOpen: rulesDraft.teleOpen,
      juryDeadline: rulesDraft.juryDeadline,
      teleDeadline: rulesDraft.teleDeadline,
      juryPoints: parsedJury,
      teleTotalPoints: rulesDraft.teleTotalPoints,
      teleCountryCount: rulesDraft.teleCountryCount,
      teleMode: rulesDraft.teleMode,
      teleFixedDistribution: parsedTeleFixed,
      teleRestrictOwnCountry: rulesDraft.teleRestrictOwnCountry,
      resultsPublic: rulesDraft.resultsPublic,
    });
  };

  // Archive / Backup / Reset
  const handleArchive = async () => {
    setSaving(true);
    try {
      await api.archiveContest(session.token, archiveTitle.trim() || undefined);
      setArchiveTitle('');
      notify('success', 'Contest Archived', 'Current results were saved to historical contest archives.');
      await onRefreshPublic();
    } catch (err) {
      notify('error', 'Archive Failed', err instanceof Error ? err.message : 'Unable to archive contest.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async (scope: 'jury' | 'tele' | 'votes' | 'codes' | 'all') => {
    setSaving(true);
    try {
      await api.resetContest(session.token, scope);
      setConfirmResetScope(null);
      notify('success', 'Reset Complete', `Selected data (${scope}) has been reset and broadcast live.`);
      await onRefreshPublic();
      await loadOverview();
    } catch (err) {
      notify('database', 'Reset Failed', err instanceof Error ? err.message : 'Database reset failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = async () => {
    try {
      const blob = await api.exportBackup(session.token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'starvision-09-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      notify('success', 'Backup Downloaded', 'JSON backup exported successfully.');
    } catch (err) {
      notify('database', 'Export Failed', err instanceof Error ? err.message : 'Unable to export backup.');
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; Icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: t.admin.tabs.overview, Icon: LayoutDashboard },
    { id: 'countries', label: t.admin.tabs.countries, Icon: Flag },
    { id: 'members', label: t.admin.tabs.members, Icon: Users },
    { id: 'codes', label: t.admin.tabs.codes, Icon: Ticket },
    { id: 'rules', label: t.admin.tabs.rules, Icon: SlidersHorizontal },
    { id: 'stats', label: t.admin.tabs.stats, Icon: BarChart3 },
    { id: 'customize', label: t.admin.tabs.customize, Icon: Palette },
    { id: 'database', label: t.admin.tabs.database, Icon: Database },
  ];

  const filteredCodes = (overview?.codes || []).filter((c) => {
    if (codeFilter === 'unused') return !c.used && !c.revoked;
    if (codeFilter === 'used') return c.used;
    if (codeFilter === 'revoked') return Boolean(c.revoked);
    return true;
  });

  const juryOnlyMembers = (overview?.members || []).filter((m) => m.role === 'jury');

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--sv-border)] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{t.admin.title}</h1>
          <p className="mt-1 text-sm text-[var(--sv-muted)]">
            {session.fullName} (@{session.username}) · {t.admin.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="sv-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {lang === 'uk' ? 'Оновити' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={() => onSessionChange(null)}
            className="sv-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.admin.signOut}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar nav */}
        <aside className="lg:col-span-3 space-y-1.5">
          {navItems.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`w-full flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#3d0e17] text-[var(--sv-accent)] border border-[var(--sv-accent)]/55'
                    : 'text-[var(--sv-muted)] hover:text-white hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main tab panel */}
        <div className="lg:col-span-9 min-w-0 space-y-6">
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="sv-surface rounded-xl p-4">
                  <div className="text-xs text-[var(--sv-muted)]">Countries</div>
                  <div className="mt-1 font-tabular text-2xl font-bold text-white">{state.countries.length}</div>
                </div>
                <div className="sv-surface rounded-xl p-4">
                  <div className="text-xs text-[var(--sv-muted)]">Jury Submitted</div>
                  <div className="mt-1 font-tabular text-2xl font-bold text-[var(--sv-accent)]">
                    {state.stats.juryBallotsSubmitted} / {state.countries.length}
                  </div>
                </div>
                <div className="sv-surface rounded-xl p-4">
                  <div className="text-xs text-[var(--sv-muted)]">Televotes Cast</div>
                  <div className="mt-1 font-tabular text-2xl font-bold text-white">{state.stats.teleBallotsSubmitted}</div>
                </div>
                <div className="sv-surface rounded-xl p-4">
                  <div className="text-xs text-[var(--sv-muted)]">Unused Codes</div>
                  <div className="mt-1 font-tabular text-2xl font-bold text-[var(--sv-accent)]">
                    {overview ? overview.codes.filter((c) => !c.used && !c.revoked).length : '—'}
                  </div>
                </div>
              </div>

              <div className="sv-surface rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-xl font-bold text-white">Quick Session Controls</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <button
                    type="button"
                    onClick={() => handleSaveSettings({ juryOpen: !state.settings.juryOpen })}
                    className="sv-surface-festive rounded-xl p-4 text-left hover:border-[var(--sv-accent)] transition-colors cursor-pointer"
                  >
                    <div className="text-xs text-[var(--sv-muted)]">Jury Voting</div>
                    <div className="mt-1 text-base font-bold text-white">
                      {state.settings.juryOpen ? 'Open — Click to Close' : 'Closed — Click to Open'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveSettings({ teleOpen: !state.settings.teleOpen })}
                    className="sv-surface-festive rounded-xl p-4 text-left hover:border-[var(--sv-accent)] transition-colors cursor-pointer"
                  >
                    <div className="text-xs text-[var(--sv-muted)]">Televoting</div>
                    <div className="mt-1 text-base font-bold text-white">
                      {state.settings.teleOpen ? 'Open — Click to Close' : 'Closed — Click to Open'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveSettings({ resultsPublic: !state.settings.resultsPublic })}
                    className="sv-surface-festive rounded-xl p-4 text-left hover:border-[var(--sv-accent)] transition-colors cursor-pointer"
                  >
                    <div className="text-xs text-[var(--sv-muted)]">Public Leaderboard</div>
                    <div className="mt-1 text-base font-bold text-white">
                      {state.settings.resultsPublic ? 'Visible — Click to Hide' : 'Hidden — Click to Reveal'}
                    </div>
                  </button>
                </div>
              </div>

              {overview && (
                <div className="sv-surface rounded-2xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-white/10">
                    <h2 className="font-display text-lg font-bold text-white">
                      Country Jury Submission Status
                    </h2>
                  </div>
                  <div className="overflow-x-auto sv-scroll">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/10 bg-black/25 text-[var(--sv-muted)]">
                          <th className="py-3 px-4">Country</th>
                          <th className="py-3 px-4">Curator</th>
                          <th className="py-3 px-4">Jury Members</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Correction</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8">
                        {overview.countryAssignments.map((row) => (
                          <tr key={row.countryId} className="hover:bg-white/[0.03]">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5 text-white font-medium">
                                <CountryFlag code={row.code} size="sm" />
                                {lang === 'uk' ? row.nameUk : row.nameEn}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-[var(--sv-muted)]">
                              {row.curator ? `${row.curator.fullName} (@${row.curator.username})` : 'Unassigned'}
                            </td>
                            <td className="py-3 px-4 text-[var(--sv-muted)]">
                              {row.juryMembers.length > 0
                                ? row.juryMembers.map((j) => `@${j.username}`).join(', ')
                                : 'Unassigned'}
                            </td>
                            <td className="py-3 px-4 font-medium">
                              {row.submitted ? (
                                <span className={row.unlocked ? 'text-amber-300' : 'text-emerald-300'}>
                                  {row.unlocked ? 'Unlocked for edit' : 'Submitted'}
                                </span>
                              ) : (
                                <span className="text-[var(--sv-muted)]">Not submitted</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              {row.submitted && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.unlockJury(session.token, row.countryId, !row.unlocked);
                                    notify(
                                      'success',
                                      row.unlocked ? 'Jury Locked' : 'Jury Unlocked',
                                      `${row.nameEn} jury ballot ${row.unlocked ? 'locked' : 'unlocked for corrections'}.`
                                    );
                                    await loadOverview();
                                  }}
                                  className="inline-flex items-center gap-1.5 text-[var(--sv-accent)] hover:underline cursor-pointer"
                                >
                                  {row.unlocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                                  {row.unlocked ? t.admin.lock : t.admin.unlock}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* COUNTRIES & PARTICIPANTS CRUD */}
          {tab === 'countries' && (
            <div className="space-y-6">
              <form onSubmit={handleSubmitCountry} className="sv-surface rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-xl font-bold text-white">
                    {editingCountryId ? 'Edit Participating Country' : 'Add Participating Country'}
                  </h2>
                  {editingCountryId && (
                    <button
                      type="button"
                      onClick={resetCountryForm}
                      className="text-xs text-[var(--sv-muted)] hover:text-white cursor-pointer"
                    >
                      {t.admin.cancel}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <input
                    type="text"
                    placeholder="Code (e.g. TR, UA)"
                    value={countryForm.code}
                    onChange={(e) => setCountryForm({ ...countryForm, code: e.target.value.toUpperCase() })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                    maxLength={4}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Country Name (EN)"
                    value={countryForm.nameEn}
                    onChange={(e) => setCountryForm({ ...countryForm, nameEn: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Назва країни (UK)"
                    value={countryForm.nameUk}
                    onChange={(e) => setCountryForm({ ...countryForm, nameUk: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="number"
                    placeholder="Running Order"
                    value={countryForm.runningOrder}
                    min={1}
                    onChange={(e) => setCountryForm({ ...countryForm, runningOrder: Number(e.target.value) || 1 })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm font-tabular"
                  />
                  <input
                    type="text"
                    placeholder="Artist Name"
                    value={countryForm.artist}
                    onChange={(e) => setCountryForm({ ...countryForm, artist: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Participant Nickname"
                    value={countryForm.nickname}
                    onChange={(e) => setCountryForm({ ...countryForm, nickname: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Song Title"
                    value={countryForm.songTitle}
                    onChange={(e) => setCountryForm({ ...countryForm, songTitle: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Duration (03:00)"
                    value={countryForm.duration}
                    onChange={(e) => setCountryForm({ ...countryForm, duration: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm font-tabular"
                  />
                  <input
                    type="text"
                    placeholder="Stage / performance info (EN)"
                    value={countryForm.performanceInfo}
                    onChange={(e) => setCountryForm({ ...countryForm, performanceInfo: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm sm:col-span-2"
                  />
                  <input
                    type="text"
                    placeholder="Опис виступу (UK)"
                    value={countryForm.performanceInfoUk}
                    onChange={(e) => setCountryForm({ ...countryForm, performanceInfoUk: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm sm:col-span-2"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="sv-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {editingCountryId ? t.admin.saveChanges : t.admin.addCountry}
                  </button>
                </div>
              </form>

              <div className="sv-surface rounded-2xl overflow-hidden">
                <div className="overflow-x-auto sv-scroll">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-white/10 bg-black/25 text-xs text-[var(--sv-muted)]">
                        <th className="py-3 px-4">#</th>
                        <th className="py-3 px-4">Country</th>
                        <th className="py-3 px-4">Artist / Nickname</th>
                        <th className="py-3 px-4">Song</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8">
                      {state.countries.map((c) => (
                        <tr key={c.id} className="hover:bg-white/[0.03]">
                          <td className="py-3 px-4 font-tabular text-[var(--sv-muted)]">{c.runningOrder}</td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5 font-semibold text-white">
                              <CountryFlag code={c.code} size="sm" />
                              <span>{c.nameEn}</span>
                              <span className="text-xs font-normal text-[var(--sv-muted)]">{c.code}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[var(--sv-text)]/90">
                            {c.artist} <span className="text-xs text-[var(--sv-muted)]">(@{c.nickname})</span>
                          </td>
                          <td className="py-3 px-4 text-[var(--sv-muted)]">{c.songTitle}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                            <button
                              type="button"
                              onClick={() => editCountry(c)}
                              className="text-xs text-[var(--sv-accent)] hover:underline cursor-pointer"
                            >
                              {t.admin.edit}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCountry(c)}
                              className="text-xs text-red-300 hover:underline cursor-pointer"
                            >
                              {t.admin.delete}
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

          {/* JURY MEMBERS & CURATORS */}
          {tab === 'members' && (
            <div className="space-y-6">
              <form onSubmit={handleSubmitMember} className="sv-surface rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold text-white">
                    {editingMemberId ? 'Edit Jury / Curator Account' : 'Add Jury Member or Curator'}
                  </h2>
                  {editingMemberId && (
                    <button
                      type="button"
                      onClick={resetMemberForm}
                      className="text-xs text-[var(--sv-muted)] hover:text-white cursor-pointer"
                    >
                      {t.admin.cancel}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <select
                    value={memberForm.role}
                    onChange={(e) =>
                      setMemberForm({ ...memberForm, role: e.target.value as 'jury' | 'curator' })
                    }
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="jury">Jury Member</option>
                    <option value="curator">Curator</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Full Name"
                    value={memberForm.fullName}
                    onChange={(e) => setMemberForm({ ...memberForm, fullName: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Username (for login)"
                    value={memberForm.username}
                    onChange={(e) => setMemberForm({ ...memberForm, username: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Public Nickname"
                    value={memberForm.nickname}
                    onChange={(e) => setMemberForm({ ...memberForm, nickname: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="password"
                    placeholder={editingMemberId ? 'New Password (optional)' : 'Password (min 4 chars)'}
                    value={memberForm.password}
                    onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                    required={!editingMemberId}
                  />
                  <input
                    type="text"
                    placeholder="Internal Notes"
                    value={memberForm.notes}
                    onChange={(e) => setMemberForm({ ...memberForm, notes: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-[var(--sv-muted)]">
                    Assigned Countries ({memberForm.assignedCountryIds.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {state.countries.map((c) => {
                      const picked = memberForm.assignedCountryIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleMemberCountry(c.id)}
                          className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                            picked
                              ? 'bg-[#3d0e17] border-[var(--sv-accent)] text-white'
                              : 'bg-black/25 border-white/10 text-[var(--sv-muted)] hover:text-white'
                          }`}
                        >
                          <CountryFlag code={c.code} size="sm" />
                          {c.code}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {memberForm.role === 'curator' && juryOnlyMembers.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[var(--sv-muted)]">
                      Assigned Jury Members ({memberForm.assignedJuryIds.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {juryOnlyMembers.map((jm) => {
                        const picked = memberForm.assignedJuryIds.includes(jm.id);
                        return (
                          <button
                            key={jm.id}
                            type="button"
                            onClick={() => toggleMemberJury(jm.id)}
                            className={`rounded-lg border px-3 py-1.5 text-xs cursor-pointer ${
                              picked
                                ? 'bg-[#124a33] border-[var(--sv-accent)] text-white'
                                : 'bg-black/25 border-white/10 text-[var(--sv-muted)]'
                            }`}
                          >
                            {jm.fullName} (@{jm.username})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2">
                  <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={memberForm.active}
                      onChange={(e) => setMemberForm({ ...memberForm, active: e.target.checked })}
                      className="accent-[#e2bd5d]"
                    />
                    Active account (can log in)
                  </label>
                  <button
                    type="submit"
                    disabled={saving}
                    className="sv-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    {editingMemberId ? t.admin.saveChanges : 'Create Account'}
                  </button>
                </div>
              </form>

              {/* Curators summary */}
              {overview && overview.curatorSummaries.length > 0 && (
                <div className="sv-surface rounded-2xl p-6 space-y-4">
                  <h3 className="font-display text-lg font-bold text-white">Curator Overview</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {overview.curatorSummaries.map((cs) => (
                      <div key={cs.curator.id} className="rounded-xl bg-black/25 border border-white/10 p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-white">{cs.curator.fullName}</div>
                            <div className="text-xs text-[var(--sv-muted)]">@{cs.curator.username}</div>
                          </div>
                          <div className="text-xs font-tabular text-[var(--sv-accent)]">
                            {cs.submittedCount} / {cs.totalCountries} voted
                          </div>
                        </div>
                        <div className="text-xs text-[var(--sv-muted)]">
                          Countries: {cs.assignedCountries.map((c) => c.code).join(', ') || 'None'}
                        </div>
                        <div className="text-xs text-[var(--sv-muted)]">
                          Jury members: {cs.assignedJuryMembers.map((j) => `@${j.username}`).join(', ') || 'None'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* All accounts table */}
              <div className="sv-surface rounded-2xl overflow-hidden">
                <div className="overflow-x-auto sv-scroll">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 bg-black/25 text-[var(--sv-muted)]">
                        <th className="py-3 px-4">Role</th>
                        <th className="py-3 px-4">Name / Username</th>
                        <th className="py-3 px-4">Assigned Countries</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8">
                      {!overview || overview.members.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[var(--sv-muted)]">
                            No jury or curator accounts created yet.
                          </td>
                        </tr>
                      ) : (
                        overview.members.map((m) => (
                          <tr key={m.id} className="hover:bg-white/[0.03]">
                            <td className="py-3 px-4 font-semibold text-[var(--sv-accent)] uppercase">
                              {m.role}
                            </td>
                            <td className="py-3 px-4">
                              <div className="text-white font-medium">{m.fullName}</div>
                              <div className="text-[var(--sv-muted)]">@{m.username} · {m.nickname}</div>
                            </td>
                            <td className="py-3 px-4 text-white/90">
                              {m.assignedCountryIds.length > 0
                                ? m.assignedCountryIds
                                    .map((cid) => state.countries.find((c) => c.id === cid)?.code || cid)
                                    .join(', ')
                                : 'None'}
                            </td>
                            <td className="py-3 px-4 text-[var(--sv-muted)]">
                              {m.active ? 'Active' : 'Disabled'}
                            </td>
                            <td className="py-3 px-4 text-right space-x-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => editMember(m)}
                                className="text-[var(--sv-accent)] hover:underline cursor-pointer"
                              >
                                {t.admin.edit}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMember(m)}
                                className="text-red-300 hover:underline cursor-pointer"
                              >
                                {t.admin.delete}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* VOTING CODES */}
          {tab === 'codes' && (
            <div className="space-y-6">
              <form onSubmit={handleGenerateCodes} className="sv-surface rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-xl font-bold text-white">Generate Unique Voting Codes</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={codeForm.count}
                    onChange={(e) => setCodeForm({ ...codeForm, count: Number(e.target.value) || 1 })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm font-tabular"
                    placeholder="Quantity"
                  />
                  <input
                    type="text"
                    value={codeForm.label}
                    onChange={(e) => setCodeForm({ ...codeForm, label: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                    placeholder="Batch Label"
                  />
                  <select
                    value={codeForm.homeCountryId}
                    onChange={(e) => setCodeForm({ ...codeForm, homeCountryId: e.target.value })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="">No Home Country Restriction</option>
                    {state.countries.map((c) => (
                      <option key={c.id} value={c.id}>
                        Restrict own: {c.nameEn} ({c.code})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={codeForm.customCode}
                    onChange={(e) => setCodeForm({ ...codeForm, customCode: e.target.value.toUpperCase() })}
                    className="sv-input rounded-xl px-3.5 py-2.5 text-sm font-tabular"
                    placeholder="Optional Custom Code"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={exportCodesCsv}
                    className="sv-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t.admin.exportCsv}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="sv-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Generate Codes
                  </button>
                </div>
              </form>

              <div className="sv-surface rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-white">
                    {filteredCodes.length} Codes
                  </span>
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-black/30 border border-white/10">
                    {(['all', 'unused', 'used', 'revoked'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setCodeFilter(f)}
                        className={`px-3 py-1 rounded-md text-xs capitalize cursor-pointer ${
                          codeFilter === f
                            ? 'bg-[var(--sv-accent)] text-[#091811] font-semibold'
                            : 'text-[var(--sv-muted)]'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto sv-scroll max-h-[420px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#0b2017] border-b border-white/10 text-[var(--sv-muted)]">
                      <tr>
                        <th className="py-3 px-4">Code</th>
                        <th className="py-3 px-4">Label</th>
                        <th className="py-3 px-4">Home Country</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8">
                      {filteredCodes.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[var(--sv-muted)]">
                            No voting codes in this view.
                          </td>
                        </tr>
                      ) : (
                        filteredCodes.map((rec) => {
                          const home = rec.homeCountryId
                            ? state.countries.find((c) => c.id === rec.homeCountryId)
                            : null;
                          return (
                            <tr key={rec.code} className="hover:bg-white/[0.03]">
                              <td className="py-2.5 px-4 font-tabular font-semibold text-white">
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(rec.code)}
                                  className="inline-flex items-center gap-1.5 hover:text-[var(--sv-accent)] cursor-pointer"
                                >
                                  {rec.code}
                                  {copiedCode === rec.code ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5 opacity-60" />
                                  )}
                                </button>
                              </td>
                              <td className="py-2.5 px-4 text-[var(--sv-muted)]">{rec.label}</td>
                              <td className="py-2.5 px-4 text-[var(--sv-muted)]">
                                {home ? `${home.code} — ${home.nameEn}` : 'Any'}
                              </td>
                              <td className="py-2.5 px-4">
                                {rec.revoked ? (
                                  <span className="text-red-300">Revoked</span>
                                ) : rec.used ? (
                                  <span className="text-amber-300">Used</span>
                                ) : (
                                  <span className="text-emerald-300">Available</span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right space-x-3 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.revokeCode(session.token, rec.code, !rec.revoked);
                                    await loadOverview();
                                  }}
                                  className="text-[var(--sv-accent)] hover:underline cursor-pointer"
                                >
                                  {rec.revoked ? 'Restore' : 'Revoke'}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.deleteCode(session.token, rec.code);
                                    await loadOverview();
                                  }}
                                  className="text-red-300 hover:underline cursor-pointer"
                                >
                                  Delete
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* VOTING RULES & DEADLINES */}
          {tab === 'rules' && (
            <form onSubmit={handleSaveRules} className="sv-surface rounded-2xl p-6 space-y-6">
              <h2 className="font-display text-xl font-bold text-white">Voting Rules & Deadlines</h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="rounded-xl bg-black/25 border border-white/10 p-4 flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rulesDraft.juryOpen}
                    onChange={(e) => setRulesDraft({ ...rulesDraft, juryOpen: e.target.checked })}
                    className="accent-[#e2bd5d] w-4 h-4"
                  />
                  <span className="text-sm text-white">Jury Voting Open</span>
                </label>
                <label className="rounded-xl bg-black/25 border border-white/10 p-4 flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rulesDraft.teleOpen}
                    onChange={(e) => setRulesDraft({ ...rulesDraft, teleOpen: e.target.checked })}
                    className="accent-[#e2bd5d] w-4 h-4"
                  />
                  <span className="text-sm text-white">Televoting Open</span>
                </label>
                <label className="rounded-xl bg-black/25 border border-white/10 p-4 flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rulesDraft.teleRestrictOwnCountry}
                    onChange={(e) =>
                      setRulesDraft({ ...rulesDraft, teleRestrictOwnCountry: e.target.checked })
                    }
                    className="accent-[#e2bd5d] w-4 h-4"
                  />
                  <span className="text-sm text-white">Block Voters from Voting Own Country</span>
                </label>
                <label className="rounded-xl bg-black/25 border border-white/10 p-4 flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rulesDraft.resultsPublic}
                    onChange={(e) => setRulesDraft({ ...rulesDraft, resultsPublic: e.target.checked })}
                    className="accent-[#e2bd5d] w-4 h-4"
                  />
                  <span className="text-sm text-white">Show Public Live Leaderboard</span>
                </label>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--sv-muted)]">Jury Deadline</label>
                  <input
                    type="datetime-local"
                    value={rulesDraft.juryDeadline}
                    onChange={(e) => setRulesDraft({ ...rulesDraft, juryDeadline: e.target.value })}
                    className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm font-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--sv-muted)]">Televoting Deadline</label>
                  <input
                    type="datetime-local"
                    value={rulesDraft.teleDeadline}
                    onChange={(e) => setRulesDraft({ ...rulesDraft, teleDeadline: e.target.value })}
                    className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm font-tabular"
                  />
                </div>
              </div>

              <div className="border-t border-white/10 pt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-white">Jury Point Scale</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setRulesDraft({ ...rulesDraft, juryPointsStr: DEFAULT_JURY_POINTS.join(', ') })
                      }
                      className="text-xs text-[var(--sv-accent)] hover:underline cursor-pointer"
                    >
                      Custom 25pt preset
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRulesDraft({ ...rulesDraft, juryPointsStr: CLASSIC_JURY_POINTS.join(', ') })
                      }
                      className="text-xs text-[var(--sv-muted)] hover:text-white cursor-pointer"
                    >
                      Eurovision 12pt preset
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={rulesDraft.juryPointsStr}
                  onChange={(e) => setRulesDraft({ ...rulesDraft, juryPointsStr: e.target.value })}
                  className="sv-input w-full rounded-xl px-4 py-2.5 text-sm font-tabular"
                />
              </div>

              <div className="border-t border-white/10 pt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">Televoting Distribution</span>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setRulesDraft({
                          ...rulesDraft,
                          teleTotalPoints: 60,
                          teleCountryCount: 8,
                          teleFixedStr: DEFAULT_TELE_FIXED_60_8.join(', '),
                        })
                      }
                      className="text-xs text-[var(--sv-accent)] hover:underline cursor-pointer"
                    >
                      60 pts / 8 countries
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRulesDraft({
                          ...rulesDraft,
                          teleTotalPoints: 55,
                          teleCountryCount: 7,
                          teleFixedStr: DEFAULT_TELE_FIXED_55_7.join(', '),
                        })
                      }
                      className="text-xs text-[var(--sv-muted)] hover:text-white cursor-pointer"
                    >
                      55 pts / 7 countries
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1">
                    <label className="text-xs text-[var(--sv-muted)]">Total Points</label>
                    <input
                      type="number"
                      value={rulesDraft.teleTotalPoints}
                      onChange={(e) =>
                        setRulesDraft({ ...rulesDraft, teleTotalPoints: Number(e.target.value) || 60 })
                      }
                      className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm font-tabular"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-[var(--sv-muted)]">Countries Required</label>
                    <input
                      type="number"
                      value={rulesDraft.teleCountryCount}
                      onChange={(e) =>
                        setRulesDraft({ ...rulesDraft, teleCountryCount: Number(e.target.value) || 8 })
                      }
                      className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm font-tabular"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-[var(--sv-muted)]">Allocation Mode</label>
                    <select
                      value={rulesDraft.teleMode}
                      onChange={(e) =>
                        setRulesDraft({
                          ...rulesDraft,
                          teleMode: e.target.value as 'fixed' | 'flexible',
                        })
                      }
                      className="sv-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                    >
                      <option value="fixed">Fixed preset shares</option>
                      <option value="flexible">Flexible custom split</option>
                    </select>
                  </div>
                </div>
                {rulesDraft.teleMode === 'fixed' && (
                  <div className="space-y-1">
                    <label className="text-xs text-[var(--sv-muted)]">
                      Fixed Shares (comma-separated, must sum to {rulesDraft.teleTotalPoints})
                    </label>
                    <input
                      type="text"
                      value={rulesDraft.teleFixedStr}
                      onChange={(e) => setRulesDraft({ ...rulesDraft, teleFixedStr: e.target.value })}
                      className="sv-input w-full rounded-xl px-4 py-2.5 text-sm font-tabular"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="sv-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {saving ? t.admin.saving : t.admin.saveChanges}
                </button>
              </div>
            </form>
          )}

          {/* STATS & LOG */}
          {tab === 'stats' && overview && (
            <AdminStatsHistory overview={overview} lang={lang} />
          )}

          {/* CUSTOMIZATION */}
          {tab === 'customize' && (
            <AdminCustomization
              settings={state.settings}
              lang={lang}
              saving={saving}
              onSave={handleSaveSettings}
            />
          )}

          {/* DATABASE & ARCHIVE */}
          {tab === 'database' && (
            <div className="space-y-6">
              <section className="sv-surface rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-xl font-bold text-white">Archive Current Contest</h2>
                <p className="text-sm text-[var(--sv-muted)]">
                  Save a permanent snapshot of the current leaderboard and winner into the Past Winners archive before starting a new edition.
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={archiveTitle}
                    onChange={(e) => setArchiveTitle(e.target.value)}
                    placeholder={`${state.settings.contestName} — ${state.settings.contestYear}`}
                    className="sv-input flex-1 rounded-xl px-4 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleArchive}
                    className="sv-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Archive className="w-4 h-4" />
                    {t.admin.archiveNow}
                  </button>
                </div>
              </section>

              <section className="sv-surface rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-xl font-bold text-white">Database Backup & Reset</h2>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="sv-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    {t.admin.exportJson}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(
                    [
                      { scope: 'jury', label: 'Reset Jury Votes' },
                      { scope: 'tele', label: 'Reset Televotes' },
                      { scope: 'votes', label: 'Reset All Votes' },
                      { scope: 'all', label: 'Reset Votes & Codes' },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.scope}
                      type="button"
                      onClick={() => setConfirmResetScope(btn.scope)}
                      className="rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-3 text-sm font-medium text-red-200 hover:bg-red-950/60 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 inline mr-2" />
                      {btn.label}
                    </button>
                  ))}
                </div>

                {confirmResetScope && (
                  <div className="rounded-xl border border-red-400/60 bg-[#2d0c12] p-4 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm text-white">
                      Confirm permanent reset of <strong>{confirmResetScope}</strong>? This immediately clears the selected records from the database.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmResetScope(null)}
                        className="sv-btn-secondary rounded-lg px-4 py-2 text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleReset(confirmResetScope)}
                        className="rounded-lg bg-red-600 hover:bg-red-500 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
                      >
                        Confirm Reset
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {state.archives.length > 0 && (
                <section className="sv-surface rounded-2xl p-6 space-y-3">
                  <h3 className="font-display text-lg font-bold text-white">Saved Archives</h3>
                  <div className="divide-y divide-white/10">
                    {state.archives.map((arch) => (
                      <div key={arch.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                        <div>
                          <div className="font-semibold text-white">{arch.title}</div>
                          <div className="text-xs text-[var(--sv-muted)]">
                            Winner: {arch.winnerNameEn} ({arch.winnerTotalPoints} pts) · {new Date(arch.archivedAt).toLocaleDateString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.deleteArchive(session.token, arch.id);
                            notify('success', 'Archive Deleted', `${arch.title} removed.`);
                            await onRefreshPublic();
                          }}
                          className="text-xs text-red-300 hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
