import React, { useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import type { ContactMessage, MessageStatus, StaffRole, StaffUser } from '../../types';
import { isValidIdString } from '../../utils/sanitize';

interface StaffManagerProps {
  staff: StaffUser[];
  currentUid: string;
  onSaveStaff: (
    payload: { uid: string; email: string; displayName: string; role: StaffRole; active: boolean },
    isNew: boolean
  ) => Promise<void>;
  onDeleteStaff: (member: StaffUser) => void;
}

export const StaffManager: React.FC<StaffManagerProps> = ({
  staff,
  currentUid,
  onSaveStaff,
  onDeleteStaff,
}) => {
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<StaffRole>('editor');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidIdString(uid.trim())) {
      setError('Enter a valid Firebase Auth UID (letters, numbers, underscores, or hyphens).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid Google email address.');
      return;
    }
    setBusy(true);
    try {
      await onSaveStaff(
        {
          uid: uid.trim(),
          email: email.trim().toLowerCase(),
          displayName: displayName.trim() || email.trim(),
          role,
          active: true,
        },
        true
      );
      setUid('');
      setEmail('');
      setDisplayName('');
      setRole('editor');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white border border-[#E4E5E9] rounded-lg p-6">
        <h2 className="font-display text-lg font-bold text-[#111318]">Team &amp; Roles</h2>
        <p className="text-xs text-[#6B7280] mt-1">
          Admins can manage settings, users, categories, deletions, and featured posts. Editors can create, edit, publish, and schedule articles.
        </p>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-[#E4E5E9] text-xs text-[#6B7280]">
                <th className="py-2.5 pr-4 font-medium">Name &amp; Email</th>
                <th className="py-2.5 pr-4 font-medium">Role</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {staff.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-xs text-[#6B7280]">
                    No additional staff accounts configured yet. The primary administrator account has full access.
                  </td>
                </tr>
              ) : (
                staff.map((m) => (
                  <tr key={m.uid}>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-[#111318]">{m.displayName}</p>
                      <p className="text-xs text-[#6B7280]">{m.email}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <select
                        value={m.role}
                        onChange={(e) =>
                          void onSaveStaff(
                            {
                              uid: m.uid,
                              email: m.email,
                              displayName: m.displayName,
                              role: e.target.value as StaffRole,
                              active: m.active,
                            },
                            false
                          )
                        }
                        className="px-2.5 py-1 text-xs border border-[#D4D7DE] rounded bg-white"
                      >
                        <option value="editor">Editor</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() =>
                          void onSaveStaff(
                            {
                              uid: m.uid,
                              email: m.email,
                              displayName: m.displayName,
                              role: m.role,
                              active: !m.active,
                            },
                            false
                          )
                        }
                        className={`text-xs font-medium cursor-pointer ${
                          m.active ? 'text-[#15803D]' : 'text-[#6B7280]'
                        }`}
                      >
                        {m.active ? 'Active' : 'Suspended'}
                      </button>
                    </td>
                    <td className="py-3 text-right">
                      {m.uid !== currentUid && (
                        <button
                          type="button"
                          onClick={() => onDeleteStaff(m)}
                          aria-label={`Remove ${m.email}`}
                          className="p-1.5 text-[#555B66] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={handleAdd} className="bg-white border border-[#E4E5E9] rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#111318]" />
          <h3 className="font-display text-base font-bold text-[#111318]">Authorize Admin or Editor</h3>
        </div>
        <p className="text-xs text-[#6B7280]">
          Ask the collaborator to sign in once at <span className="font-mono">/admin</span> to view their Firebase UID, then register their role here.
        </p>
        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={uid}
            onChange={(e) => setUid(e.target.value)}
            placeholder="Firebase User UID"
            className="px-3 py-2 font-mono text-xs border border-[#D4D7DE] rounded-md"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Google email address"
            className="px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
          />
          <input
            type="text"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Display name"
            className="px-3 py-2 text-xs border border-[#D4D7DE] rounded-md"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as StaffRole)}
            className="px-3 py-2 text-xs border border-[#D4D7DE] rounded-md bg-white"
          >
            <option value="editor">Editor (manage articles)</option>
            <option value="admin">Admin (full access)</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-md hover:bg-[#1D4ED8] cursor-pointer disabled:opacity-50"
        >
          {busy ? 'Saving...' : 'Add Team Member'}
        </button>
      </form>
    </div>
  );
};

interface MessagesInboxProps {
  messages: ContactMessage[];
  onStatusChange: (id: string, status: MessageStatus) => Promise<void>;
  onDelete: (msg: ContactMessage) => void;
}

export const MessagesInbox: React.FC<MessagesInboxProps> = ({
  messages,
  onStatusChange,
  onDelete,
}) => {
  return (
    <div className="bg-white border border-[#E4E5E9] rounded-lg p-6 max-w-4xl">
      <h2 className="font-display text-lg font-bold text-[#111318]">Contact Messages</h2>
      <p className="text-xs text-[#6B7280] mt-1">
        Submissions sent from the public Prem Editor contact form.
      </p>

      {messages.length === 0 ? (
        <p className="mt-6 text-sm text-[#6B7280]">No contact messages received yet.</p>
      ) : (
        <ul className="mt-5 divide-y divide-[#E4E5E9]">
          {messages.map((msg) => (
            <li key={msg.id} className="py-5 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#111318]">{msg.subject}</p>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    {msg.name} · {msg.email}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={msg.status}
                    onChange={(e) => void onStatusChange(msg.id, e.target.value as MessageStatus)}
                    className="px-2 py-1 text-xs border border-[#D4D7DE] rounded bg-white"
                  >
                    <option value="new">New</option>
                    <option value="read">Read</option>
                    <option value="archived">Archived</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => onDelete(msg)}
                    aria-label="Delete message"
                    className="p-1.5 text-[#555B66] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <p className="text-sm text-[#242830] leading-relaxed whitespace-pre-wrap">
                {msg.message}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
