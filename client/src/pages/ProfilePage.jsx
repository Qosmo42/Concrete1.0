import { useEffect, useState } from 'react';
import { Lock, Save, ShieldCheck, User } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { extractApiError, formatDate, getInitials } from '../utils/helpers';

const ProfilePage = () => {
  const { user, updateUserState } = useAuth();

  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    roleTitle: user?.roleTitle || 'Software Developer',
    bio: user?.bio || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    if (user) {
      setProfileForm({
        name: user.name || '',
        roleTitle: user.roleTitle || 'Software Developer',
        bio: user.bio || '',
      });
    }
  }, [user]);

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!profileForm.name.trim() || profileForm.name.trim().length < 2) {
      toast.error('Name must be at least 2 characters.');
      return;
    }

    setSavingProfile(true);
    try {
      const { data } = await api.put('/users/profile', {
        name: profileForm.name.trim(),
        roleTitle: profileForm.roleTitle.trim(),
        bio: profileForm.bio.trim(),
      });
      updateUserState(data.user);
      toast.success('Profile updated successfully.');
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to update profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordError('');

    if (!passwordForm.currentPassword) {
      setPasswordError('Current password is required.');
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      await api.put('/users/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast.success('Password changed successfully.');
    } catch (error) {
      const msg = extractApiError(error, 'Failed to change password.');
      setPasswordError(msg);
      toast.error(msg);
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header summary card */}
      <div className="card flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-navy-900 text-xl font-bold text-white">
          {getInitials(user?.name)}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold text-slate-900">{user?.name}</h2>
          <p className="text-sm text-slate-500">{user?.email}</p>
          <p className="mt-1 text-xs text-slate-400">
            Member since {formatDate(user?.createdAt)} &bull; {user?.roleTitle || 'Software Developer'}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          Protected Account
        </div>
      </div>

      {/* Edit profile */}
      <div className="card p-6">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <User className="h-5 w-5 text-brand-600" />
          <div>
            <h3 className="text-base font-semibold text-slate-900">Profile Information</h3>
            <p className="text-xs text-slate-500">Update your display name and developer bio.</p>
          </div>
        </div>

        <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-name" className="label-text">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                value={profileForm.name}
                onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="profile-email" className="label-text">
                Email Address
              </label>
              <input
                id="profile-email"
                type="email"
                value={user?.email || ''}
                disabled
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label htmlFor="profile-role" className="label-text">
              Role / Title
            </label>
            <input
              id="profile-role"
              type="text"
              value={profileForm.roleTitle}
              onChange={(e) => setProfileForm((p) => ({ ...p, roleTitle: e.target.value }))}
              placeholder="e.g., Full-Stack Developer"
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="profile-bio" className="label-text">
              Bio
            </label>
            <textarea
              id="profile-bio"
              rows={3}
              value={profileForm.bio}
              onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))}
              placeholder="Short summary about your focus areas..."
              className="input-field resize-y"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={savingProfile} className="btn-primary">
              <Save className="h-4 w-4" />
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>

      {/* Change password */}
      <div className="card p-6">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <Lock className="h-5 w-5 text-brand-600" />
          <div>
            <h3 className="text-base font-semibold text-slate-900">Change Password</h3>
            <p className="text-xs text-slate-500">
              Use a strong password you don&apos;t reuse elsewhere.
            </p>
          </div>
        </div>

        <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-4">
          {passwordError && (
            <div
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
              role="alert"
            >
              {passwordError}
            </div>
          )}

          <div>
            <label htmlFor="current-password" className="label-text">
              Current Password
            </label>
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={passwordForm.currentPassword}
              onChange={(e) => setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))}
              className="input-field"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="new-password" className="label-text">
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={passwordForm.newPassword}
                onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="confirm-new-password" className="label-text">
                Confirm New Password
              </label>
              <input
                id="confirm-new-password"
                type="password"
                autoComplete="new-password"
                value={passwordForm.confirmPassword}
                onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={savingPassword} className="btn-primary">
              <Lock className="h-4 w-4" />
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ProfilePage;
