import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, AlertCircle, Trash2 } from 'lucide-react';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  exportUserData,
  updatePassword,
  updateProfile,
} from '../services/authService';
import { deleteDocument, listDocuments } from '../services/documentService';
import { STORAGE_BUCKET, requireSupabase } from '../lib/supabase';
import { formatDate } from '../lib/format';

export function SettingsPage() {
  const { user, setUser, logout, applyTheme } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>(
    user?.preferences?.theme || 'light'
  );
  const [notifications, setNotifications] = useState({
    documentProcessed: user?.preferences?.notifications?.documentProcessed ?? true,
    summaryReady: user?.preferences?.notifications?.summaryReady ?? true,
    weeklyDigest: user?.preferences?.notifications?.weeklyDigest ?? false,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const [exporting, setExporting] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deletingData, setDeletingData] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      showToast('Please enter at least 2 characters for your name.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await updateProfile(user.uid, { displayName: trimmed });
      setUser(updated);
      showToast('Profile updated', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePreferences = async () => {
    if (!user) return;
    setSavingPrefs(true);
    try {
      const updated = await updateProfile(user.uid, {
        preferences: { theme, notifications },
      });
      setUser(updated);
      applyTheme(theme);
      showToast('Preferences saved', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setPwError('New password must be at least 8 characters and include a letter and number.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError('New passwords do not match.');
      return;
    }
    setSavingPw(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmNewPassword('');
      showToast('Password updated successfully', 'success');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setSavingPw(false);
    }
  };

  const handleExport = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const exported = await exportUserData(user.uid);
      const blob = new Blob([JSON.stringify(exported, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'brainvault-export.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Data export downloaded', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not export account data.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteWorkspaceData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setDeleteError('');
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Please type DELETE to confirm.');
      return;
    }
    setDeletingData(true);
    try {
      const supabase = requireSupabase();
      // Remove documents via service so storage objects are cleaned up under RLS
      const docs = await listDocuments({ limit: 500 });
      for (const doc of docs) {
        await deleteDocument(doc.documentId);
      }
      // Best-effort cleanup of remaining folders in user's storage prefix
      const { data: listed } = await supabase.storage.from(STORAGE_BUCKET).list(user.uid);
      if (listed && listed.length > 0) {
        const paths = listed.map((item) => `${user.uid}/${item.name}`);
        await supabase.storage.from(STORAGE_BUCKET).remove(paths);
      }
      await Promise.all([
        supabase.from('summaries').delete().eq('user_id', user.uid),
        supabase.from('notes').delete().eq('user_id', user.uid),
        supabase.from('conversations').delete().eq('user_id', user.uid),
      ]);
      setDeleteModalOpen(false);
      await logout();
      showToast(
        'All your documents, notes, summaries, and conversations have been deleted. Contact an administrator if you also need your login record removed.',
        'info'
      );
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not remove workspace data.');
    } finally {
      setDeletingData(false);
    }
  };

  return (
    <AppLayout title="Profile & Settings">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Profile */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-[#172554] dark:text-white">Profile</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Member since {user ? formatDate(user.createdAt) : '—'}
          </p>
          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="settings-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Display name
              </label>
              <input
                id="settings-name"
                type="text"
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="settings-email"
                className="block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Email address
              </label>
              <input
                id="settings-email"
                type="email"
                disabled
                value={user?.email || ''}
                className="mt-1.5 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {savingProfile ? 'Saving...' : 'Save profile'}
            </button>
          </form>
        </section>

        {/* Preferences */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-[#172554] dark:text-white">
            Appearance &amp; Notifications
          </h2>
          <div className="mt-4 space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Theme preference
              </label>
              <div className="mt-2 inline-flex rounded-lg border border-slate-200 bg-[#F4F7FB] p-1 dark:border-slate-700 dark:bg-slate-950">
                {(['light', 'dark', 'system'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setTheme(opt);
                      applyTheme(opt);
                    }}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                      theme === opt
                        ? 'bg-white text-[#172554] shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                In-app activity preferences
              </p>
              {[
                { key: 'documentProcessed' as const, label: 'Show document processing updates' },
                { key: 'summaryReady' as const, label: 'Notify when summaries are saved' },
                { key: 'weeklyDigest' as const, label: 'Include weekly study recap preference' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300"
                >
                  <input
                    type="checkbox"
                    checked={notifications[item.key]}
                    onChange={(e) =>
                      setNotifications((prev) => ({
                        ...prev,
                        [item.key]: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleSavePreferences()}
              disabled={savingPrefs}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {savingPrefs ? 'Saving...' : 'Save preferences'}
            </button>
          </div>
        </section>

        {/* Password */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-[#172554] dark:text-white">
            Change password
          </h2>
          {pwError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{pwError}</span>
            </div>
          )}
          <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="new-pw"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  New password
                </label>
                <input
                  id="new-pw"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="confirm-new-pw"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  Confirm new password
                </label>
                <input
                  id="confirm-new-pw"
                  type="password"
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingPw}
              className="rounded-lg bg-[#172554] px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              {savingPw ? 'Updating...' : 'Update password'}
            </button>
          </form>
        </section>

        {/* Data export & Delete account */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-[#172554] dark:text-white">
            Data &amp; Account
          </h2>
          <div className="mt-4 flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-center dark:border-slate-800">
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Export your BrainVault data
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Download your profile, document metadata, notes, summaries, and chat history as JSON.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={exporting}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? 'Preparing...' : 'Export JSON'}
            </button>
          </div>

          <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-medium text-red-700 dark:text-red-400">
                Delete my BrainVault data
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Removes your uploaded PDFs, notes, summaries, and chat history under your account permissions. Full removal of your authentication login record requires a privileged server-side admin endpoint.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDeleteError('');
                setDeleteConfirmText('');
                setDeleteModalOpen(true);
              }}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete my data
            </button>
          </div>
        </section>
      </div>

      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-data-title"
          onClick={() => setDeleteModalOpen(false)}
        >
          <form
            onSubmit={handleDeleteWorkspaceData}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h2
              id="delete-data-title"
              className="text-lg font-semibold text-red-700 dark:text-red-400"
            >
              Permanently delete your data?
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              This removes all uploaded PDF files, extracted passages, notes, summaries, and conversations linked to your account. Type <span className="font-mono font-semibold">DELETE</span> to confirm.
            </p>
            {deleteError && (
              <p className="mt-3 text-sm text-red-600 dark:text-red-400" role="alert">
                {deleteError}
              </p>
            )}
            <label
              htmlFor="delete-text-confirm"
              className="mt-4 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Confirmation
            </label>
            <input
              id="delete-text-confirm"
              type="text"
              required
              placeholder="DELETE"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={deletingData || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingData ? 'Deleting...' : 'Confirm delete'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppLayout>
  );
}
