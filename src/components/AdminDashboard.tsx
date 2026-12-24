import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Code2,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  createCuratedSample,
  deleteCloudSnippet,
  deleteCuratedSample,
  fetchAdminsList,
  fetchAdminUsers,
  fetchAllSnippetsAdmin,
  fetchCuratedSamples,
  grantAdminRole,
  revokeAdminRole,
  type CloudAdminRecord,
  type CloudCuratedSample,
  type CloudSavedSnippet,
  type CloudUserRecord,
} from '../services/firestore.ts';
import { BOOTSTRAPPED_ADMIN_EMAIL, type AuthSessionUser } from '../shared/auth.ts';
import type { SampleCategory } from '../shared/samples.ts';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '../shared/types.ts';

interface AdminDashboardProps {
  sessionUser: AuthSessionUser;
  onLoadCodeInWorkbench: (code: string, language: SupportedLanguage) => void;
  onSamplesUpdated: () => void;
}

type AdminTab = 'users' | 'samples' | 'snippets';

const CATEGORIES: SampleCategory[] = [
  'Valid Demo',
  'Syntax Error',
  'Undefined Variable',
  'Logic Bug',
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  sessionUser,
  onLoadCodeInWorkbench,
  onSamplesUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<CloudUserRecord[]>([]);
  const [admins, setAdmins] = useState<CloudAdminRecord[]>([]);
  const [samples, setSamples] = useState<CloudCuratedSample[]>([]);
  const [snippets, setSnippets] = useState<CloudSavedSnippet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Curated Sample form state
  const [sampleTitle, setSampleTitle] = useState('');
  const [sampleLanguage, setSampleLanguage] = useState<SupportedLanguage>('Python');
  const [sampleCategory, setSampleCategory] = useState<SampleCategory>('Valid Demo');
  const [sampleDescription, setSampleDescription] = useState('');
  const [sampleCode, setSampleCode] = useState('');
  const [creatingSample, setCreatingSample] = useState(false);
  const [formMessage, setFormMessage] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersData, adminsData, samplesData, snippetsData] = await Promise.all([
        fetchAdminUsers(),
        fetchAdminsList(),
        fetchCuratedSamples(),
        fetchAllSnippetsAdmin(),
      ]);
      setUsers(usersData);
      setAdmins(adminsData);
      setSamples(samplesData);
      setSnippets(snippetsData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load admin console records. Please verify your permissions.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const adminUidSet = useMemo(() => new Set(admins.map((a) => a.uid)), [admins]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [users, searchTerm]);

  const handleGrantAdmin = async (user: CloudUserRecord) => {
    const emailToUse = user.email || '';
    if (!emailToUse) {
      setError(`Cannot grant admin to ${user.displayName}: verified email record not found.`);
      return;
    }
    setActionBusyId(user.uid);
    setError(null);
    try {
      await grantAdminRole(user.uid, emailToUse);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to grant admin role.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRevokeAdmin = async (user: CloudUserRecord) => {
    setActionBusyId(user.uid);
    setError(null);
    try {
      await revokeAdminRole(user.uid);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke admin role.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCreateSample = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMessage(null);
    setError(null);

    if (!sampleTitle.trim() || !sampleDescription.trim() || !sampleCode.trim()) {
      setError('Please enter a title, description, and code snippet for the curated sample.');
      return;
    }

    setCreatingSample(true);
    try {
      await createCuratedSample({
        title: sampleTitle,
        language: sampleLanguage,
        category: sampleCategory,
        description: sampleDescription,
        code: sampleCode,
      });
      setSampleTitle('');
      setSampleDescription('');
      setSampleCode('');
      setFormMessage('Curated sample published to the FIXORA Sample Library.');
      await loadAdminData();
      onSamplesUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish curated sample.');
    } finally {
      setCreatingSample(false);
    }
  };

  const handleDeleteSample = async (sampleId: string) => {
    setActionBusyId(sampleId);
    setError(null);
    try {
      await deleteCuratedSample(sampleId);
      await loadAdminData();
      onSamplesUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete curated sample.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDeleteSnippet = async (snippetId: string) => {
    setActionBusyId(snippetId);
    setError(null);
    try {
      await deleteCloudSnippet(snippetId);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete saved snippet.');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-6 py-4">
      {/* Console Header */}
      <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-emerald-300">
            FIXORA Administrator Console · {sessionUser.email}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl text-balance">
            Users, Roles & Curated Lesson Library
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Manage learner accounts, delegate administrator access, review cloud snippets, and
            publish starter programs.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAdminData}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start whitespace-nowrap shrink-0 rounded-lg border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh Data
        </button>
      </div>

      {/* KPI Row (Real Firestore Counts) */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#0C0C14]/85 p-4">
          <span className="text-xs font-medium text-slate-400">Registered Users</span>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {users.length}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0C0C14]/85 p-4">
          <span className="text-xs font-medium text-slate-400">Admin Accounts</span>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-300 tabular-nums">
            {Math.max(1, admins.length)}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0C0C14]/85 p-4">
          <span className="text-xs font-medium text-slate-400">Cloud Saved Snippets</span>
          <div className="mt-1.5 font-mono text-2xl font-bold text-violet-300 tabular-nums">
            {snippets.length}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0C0C14]/85 p-4">
          <span className="text-xs font-medium text-slate-400">Curated Samples</span>
          <div className="mt-1.5 font-mono text-2xl font-bold text-white tabular-nums">
            {samples.length}
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Segmented Console Tabs */}
      <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0C0C14]/90">
        <div
          role="tablist"
          aria-label="Admin sections"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#10101B] px-4 py-3"
        >
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#07070D] p-1">
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'users'}
              onClick={() => setActiveTab('users')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'users'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Users & Roles
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'samples'}
              onClick={() => setActiveTab('samples')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'samples'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Curated Samples
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'snippets'}
              onClick={() => setActiveTab('snippets')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'snippets'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              Cloud Snippets
            </button>
          </div>

          {activeTab === 'users' && (
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Search users"
                placeholder="Search name or email..."
                className="w-full rounded-lg border border-white/10 bg-[#07070D] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Tab Body */}
        <div className="p-5">
          {loading ? (
            <div className="space-y-2.5" aria-busy="true">
              <div className="h-10 rounded-lg border border-white/[0.06] bg-white/[0.03]" />
              <div className="h-10 rounded-lg border border-white/[0.06] bg-white/[0.03]" />
              <div className="h-10 rounded-lg border border-white/[0.06] bg-white/[0.03]" />
            </div>
          ) : activeTab === 'users' ? (
            filteredUsers.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                No matching user records found yet. Users appear here automatically once they sign
                in with Google.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-slate-400">
                      <th className="py-2.5 pr-4 font-semibold">Account</th>
                      <th className="py-2.5 pr-4 font-semibold">Email</th>
                      <th className="py-2.5 pr-4 font-semibold">Role</th>
                      <th className="py-2.5 pr-4 font-semibold">Last Updated</th>
                      <th className="py-2.5 text-right font-semibold">Permissions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredUsers.map((u) => {
                      const isPrimaryOwner =
                        (u.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
                      const isElevated = isPrimaryOwner || adminUidSet.has(u.uid) || u.role === 'admin';
                      const isSelf = u.uid === sessionUser.uid;
                      const isBusy = actionBusyId === u.uid;

                      return (
                        <tr key={u.uid} className="hover:bg-white/[0.02]">
                          <td className="py-3 pr-4">
                            <div className="font-semibold text-white">{u.displayName}</div>
                            <div className="font-mono text-[11px] text-slate-500">{u.uid}</div>
                          </td>
                          <td className="py-3 pr-4 text-slate-300">
                            {u.email || 'Private email'}
                          </td>
                          <td className="py-3 pr-4">
                            {isElevated ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                {isPrimaryOwner ? 'Owner Admin' : 'Admin'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-slate-300">
                                <Shield className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                                Student / User
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4 font-mono text-slate-400 tabular-nums">
                            {new Date(u.updatedAtMs).toLocaleDateString()}
                          </td>
                          <td className="py-3 text-right">
                            {isPrimaryOwner || isSelf ? (
                              <span className="text-slate-500">Protected</span>
                            ) : isElevated ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRevokeAdmin(u)}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                              >
                                <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                                Revoke Admin
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleGrantAdmin(u)}
                                className="inline-flex items-center gap-1 rounded-md border border-violet-500/30 bg-violet-500/10 px-2.5 py-1.5 font-medium text-violet-200 hover:bg-violet-500/20 disabled:opacity-50 cursor-pointer"
                              >
                                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                Make Admin
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : activeTab === 'samples' ? (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              {/* Publish Form */}
              <form
                onSubmit={handleCreateSample}
                className="space-y-4 rounded-xl border border-white/10 bg-[#08080F] p-5 lg:col-span-5"
              >
                <div className="flex items-center gap-2">
                  <Plus className="h-4 w-4 text-violet-300" aria-hidden="true" />
                  <h3 className="font-display text-base font-bold text-white">
                    Publish Curated Sample
                  </h3>
                </div>

                {formMessage && (
                  <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200">
                    {formMessage}
                  </p>
                )}

                <div>
                  <label htmlFor="sample-title" className="block text-xs font-semibold text-slate-300">
                    Lesson Title
                  </label>
                  <input
                    id="sample-title"
                    type="text"
                    value={sampleTitle}
                    onChange={(e) => setSampleTitle(e.target.value)}
                    placeholder="e.g., Nested Loop Multiplication Table"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#050509] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="sample-lang" className="block text-xs font-semibold text-slate-300">
                      Language
                    </label>
                    <select
                      id="sample-lang"
                      value={sampleLanguage}
                      onChange={(e) => setSampleLanguage(e.target.value as SupportedLanguage)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#050509] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                    >
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang} className="bg-[#0B0B13]">
                          {lang}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sample-cat" className="block text-xs font-semibold text-slate-300">
                      Category
                    </label>
                    <select
                      id="sample-cat"
                      value={sampleCategory}
                      onChange={(e) => setSampleCategory(e.target.value as SampleCategory)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#050509] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat} className="bg-[#0B0B13]">
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="sample-desc" className="block text-xs font-semibold text-slate-300">
                    Description
                  </label>
                  <input
                    id="sample-desc"
                    type="text"
                    value={sampleDescription}
                    onChange={(e) => setSampleDescription(e.target.value)}
                    placeholder="Short plain-English summary for learners"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#050509] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="sample-code" className="block text-xs font-semibold text-slate-300">
                    Starter Code
                  </label>
                  <textarea
                    id="sample-code"
                    rows={5}
                    value={sampleCode}
                    onChange={(e) => setSampleCode(e.target.value)}
                    placeholder="Paste starter code here..."
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#050509] p-3 font-mono text-xs leading-5 text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={creatingSample}
                  className="w-full rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-60 cursor-pointer"
                >
                  {creatingSample ? 'Publishing...' : 'Publish to Sample Library'}
                </button>
              </form>

              {/* Curated List */}
              <div className="space-y-3 lg:col-span-7">
                <h3 className="font-display text-base font-bold text-white">
                  Admin-Published Samples ({samples.length})
                </h3>
                {samples.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#08080F] p-8 text-center text-sm text-slate-400">
                    No custom curated samples published yet. Built-in starter demos remain active
                    for all learners.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {samples.map((s) => (
                      <div
                        key={s.id}
                        className="space-y-2.5 rounded-xl border border-white/10 bg-[#08080F] p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-xs text-slate-400">
                              <span className="font-semibold text-violet-300">{s.language}</span>
                              <span aria-hidden="true"> · </span>
                              <span>{s.category}</span>
                            </div>
                            <h4 className="mt-0.5 font-display text-sm font-bold text-white">
                              {s.title}
                            </h4>
                            <p className="mt-1 text-xs text-slate-400">{s.description}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onLoadCodeInWorkbench(s.code, s.language)}
                              className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/[0.09] cursor-pointer"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              disabled={actionBusyId === s.id}
                              onClick={() => handleDeleteSample(s.id)}
                              aria-label={`Delete sample ${s.title}`}
                              className="rounded-md border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <pre className="overflow-x-auto rounded-lg border border-white/[0.06] bg-[#050509] p-3 font-mono text-[11px] leading-5 text-slate-200">
                          <code>{s.code}</code>
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : snippets.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No learner snippets have been saved to Firestore yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-slate-400">
                    <th className="py-2.5 pr-4 font-semibold">Title & Overview</th>
                    <th className="py-2.5 pr-4 font-semibold">Language</th>
                    <th className="py-2.5 pr-4 font-semibold">Issues</th>
                    <th className="py-2.5 pr-4 font-semibold">Saved</th>
                    <th className="py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {snippets.map((item) => (
                    <tr key={item.id} className="hover:bg-white/[0.02]">
                      <td className="max-w-md py-3 pr-4">
                        <div className="font-semibold text-white">{item.title}</div>
                        <p className="mt-0.5 line-clamp-1 text-slate-400">{item.overview}</p>
                      </td>
                      <td className="py-3 pr-4 font-medium text-violet-300">{item.language}</td>
                      <td className="py-3 pr-4 font-mono text-slate-300 tabular-nums">
                        {item.issuesCount}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-400 tabular-nums">
                        {new Date(item.createdAtMs).toLocaleDateString()}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onLoadCodeInWorkbench(item.code, item.language)}
                            className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 font-medium text-slate-200 hover:bg-white/[0.09] cursor-pointer"
                          >
                            Inspect
                          </button>
                          <button
                            type="button"
                            disabled={actionBusyId === item.id}
                            onClick={() => handleDeleteSnippet(item.id)}
                            aria-label={`Delete saved snippet ${item.title}`}
                            className="rounded-md border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
