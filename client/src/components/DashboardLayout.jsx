import React, { useEffect, useRef, useState } from 'react';
import {
  Home,
  MessageSquare,
  Video,
  PenTool,
  FolderLock,
  Users,
  ShieldCheck,
  Search,
  LogOut,
  Download,
  Trash2,
  Lock,
  Plus,
  Upload,
} from 'lucide-react';
import { HuddleUpLogo, UserAvatar } from './Logo.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { AdminHomeView } from './AdminHomeView.jsx';
import { TeamChatsView } from './TeamChatsView.jsx';
import { api } from '../services/api.js';
import { deriveRoomKey, decryptBuffer, encryptBuffer } from '../services/crypto.js';
import { useToast } from '../context/ToastContext.jsx';

export function DashboardLayout({
  activeTab,
  onSelectTab,
  rooms,
  contacts,
  files,
  analytics,
  onJoinRoom,
  onCreateRoom,
  onOpenSecurity,
  onRefreshFiles,
}) {
  const { user, identityFingerprint, socketConnected, logout } = useAuth();
  const { addToast } = useToast();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [startingMeeting, setStartingMeeting] = useState(false);
  const [uploadingVault, setUploadingVault] = useState(false);
  const [selectedVaultRoom, setSelectedVaultRoom] = useState('');
  const vaultFileInputRef = useRef(null);

  useEffect(() => {
    if (!selectedVaultRoom && rooms.length > 0) {
      setSelectedVaultRoom(rooms[0].code);
    }
  }, [rooms, selectedVaultRoom]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navItems = [
    { id: 'home', label: 'Admin home', icon: Home },
    { id: 'chats', label: 'Team Chats', icon: MessageSquare },
    { id: 'meetings', label: 'Meetings', icon: Video },
    { id: 'whiteboard', label: 'Whiteboard', icon: PenTool },
    { id: 'files', label: 'Shared Files', icon: FolderLock },
    { id: 'contacts', label: 'Contacts', icon: Users },
    { id: 'security', label: 'Security & Keys', icon: ShieldCheck },
  ];

  const handleNavClick = (id) => {
    if (id === 'security') {
      onOpenSecurity();
      return;
    }
    onSelectTab(id);
  };

  const handleVaultDownload = async (fileMeta) => {
    try {
      const raw = await api.downloadFileRaw(fileMeta.id);
      let blob;
      if (raw.isEncrypted) {
        const derived = await deriveRoomKey(fileMeta.roomCode, '');
        const plain = await decryptBuffer(derived.key, raw.buffer, raw.iv);
        blob = new Blob([plain], { type: fileMeta.mimeType || 'application/octet-stream' });
      } else {
        blob = new Blob([raw.buffer], { type: fileMeta.mimeType || 'application/octet-stream' });
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileMeta.originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      addToast('File uses a custom room passphrase — open the room to decrypt', 'error');
    }
  };

  const handleDeleteFile = async (id) => {
    try {
      await api.deleteFile(id);
      addToast('Encrypted file removed', 'info');
      onRefreshFiles?.();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleStartNewMeeting = async () => {
    if (startingMeeting) return;
    setStartingMeeting(true);
    try {
      const meetingCount = rooms.filter((r) => r.category === 'meeting').length;
      const created = await onCreateRoom({
        title: `New Meeting ${meetingCount + 1}`,
        category: 'meeting',
      });
      if (created?.code) {
        onJoinRoom(created.code, 'video');
      }
    } finally {
      setStartingMeeting(false);
    }
  };

  const handleVaultFileUpload = async (fileList) => {
    const file = fileList?.[0];
    if (!file) return;
    const targetRoomCode = selectedVaultRoom || rooms[0]?.code || 'REBRAND-01';
    setUploadingVault(true);
    try {
      const derived = await deriveRoomKey(targetRoomCode, '');
      const buf = await file.arrayBuffer();
      const { encryptedBlob, iv } = await encryptBuffer(derived.key, buf);

      const formData = new FormData();
      formData.append('roomCode', targetRoomCode);
      formData.append('originalName', file.name);
      formData.append('originalMimeType', file.type || 'application/octet-stream');
      formData.append('originalSize', String(file.size));
      formData.append('isEncrypted', 'true');
      formData.append('iv', iv);
      formData.append('keyFingerprint', derived.fingerprint);
      formData.append('file', encryptedBlob, `${file.name}.enc`);

      await api.uploadFile(formData);
      addToast(`Encrypted & added "${file.name}" to ${targetRoomCode}`, 'security');
      onRefreshFiles?.();
    } catch (err) {
      addToast(err.message || 'Failed to upload file', 'error');
    } finally {
      setUploadingVault(false);
      if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';
    }
  };

  const filteredRooms = rooms.filter(
    (r) =>
      r.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.code.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const filteredContacts = contacts.filter(
    (c) =>
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.handle.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="h-screen overflow-hidden flex bg-[#111118] text-[#F4F4F5]">
      {/* Left Sidebar (#111118) */}
      <aside className="w-64 shrink-0 bg-[#111118] px-4 py-6 hidden md:flex flex-col justify-between border-r border-white/10">
        <div>
          <div className="px-3 mb-7">
            <HuddleUpLogo />
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-full text-sm font-medium transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#8B5CF6] text-white shadow-sm'
                      : 'text-[#A1A1AA] hover:bg-[#21212E] hover:text-[#F4F4F5]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </span>
                  {isActive && <span className="w-2 h-2 rounded-full bg-[#A3E635]" />}
                </button>
              );
            })}
          </nav>
        </div>

        {/* User Footer Card */}
        <div className="p-3 rounded-3xl bg-[#21212E] border border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar name={user?.name} color={user?.avatarColor} size="sm" online />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#F4F4F5] truncate">{user?.name}</div>
              <div className="text-[10px] text-[#A1A1AA] truncate">@{user?.handle}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="p-2 rounded-full hover:bg-[#2A2A3B] text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Area (#181822 + #7C3AED glow) */}
      <div className="flex-1 min-w-0 huddleup-studio-bg flex flex-col">
        {/* Top Floating Search Bar */}
        <header className="px-5 sm:px-8 pt-5 pb-3 flex items-center justify-between gap-4">
          <div className="md:hidden">
            <HuddleUpLogo compact />
          </div>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex-1 max-w-md mx-auto md:mx-0 flex items-center justify-between bg-[#21212E] hover:bg-[#2A2A3B] border border-white/10 rounded-full px-4 py-2.5 text-sm text-[#A1A1AA] shadow-2xs transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[#A1A1AA]" />
              <span>Search anything...</span>
            </span>
            <kbd className="text-[11px] font-medium text-[#A1A1AA] bg-[#2A2A3B] px-2 py-0.5 rounded-full border border-white/5">
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={startingMeeting}
              onClick={handleStartNewMeeting}
              className="px-4 py-2 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Video className="w-3.5 h-3.5" />
              {startingMeeting ? 'Starting Meeting...' : 'Start a New Meeting'}
            </button>
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="md:hidden px-5 pb-3 flex gap-2 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                activeTab === item.id
                  ? 'bg-[#8B5CF6] text-white'
                  : 'bg-[#21212E] text-[#A1A1AA] border border-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 px-5 sm:px-8 py-4 overflow-y-auto">
          {activeTab === 'home' && (
            <AdminHomeView
              rooms={rooms}
              analytics={analytics}
              socketConnected={socketConnected}
              identityFingerprint={identityFingerprint}
              onJoinRoom={onJoinRoom}
              onCreateRoom={onCreateRoom}
              onNavigateTab={onSelectTab}
              onOpenSecurity={onOpenSecurity}
            />
          )}

          {activeTab === 'chats' && (
            <TeamChatsView
              rooms={rooms}
              onCreateChannel={onCreateRoom}
              onOpenVideoRoom={(code) => onJoinRoom(code, 'video')}
            />
          )}

          {activeTab === 'meetings' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-[#F4F4F5]">Video Meetings</h1>
                  <p className="text-xs text-[#A1A1AA]">
                    Multi-user WebRTC video calling, screen sharing, and real-time rooms
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const room = await onCreateRoom({
                      title: `Studio Call ${rooms.length + 1}`,
                      category: 'meeting',
                    });
                    if (room?.code) onJoinRoom(room.code, 'video');
                  }}
                  className="px-4 py-2.5 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  New Instant Meeting
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {rooms
                  .filter((r) => r.category === 'meeting')
                  .map((room) => (
                    <div
                      key={room.code}
                      className="bg-[#21212E] rounded-[26px] p-5 border border-white/10 shadow-sm flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="px-2.5 py-1 rounded-full bg-[#2A2A3B] font-mono-code text-[11px] font-semibold text-[#F4F4F5]">
                            {room.code}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A3E635]">
                            <Lock className="w-3 h-3" />
                            AES-256-GCM
                          </span>
                        </div>
                        <h3 className="mt-3 text-lg font-bold text-[#F4F4F5]">{room.title}</h3>
                        <p className="text-xs text-[#A1A1AA] mt-1">{room.scheduledLabel}</p>
                        {room.summaryPoints?.length > 0 && (
                          <ul className="mt-3 space-y-1 text-xs text-[#A1A1AA] list-disc pl-4">
                            {room.summaryPoints.slice(0, 2).map((pt, i) => (
                              <li key={i} className="truncate">
                                {pt}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => onJoinRoom(room.code, 'video')}
                          className="flex-1 py-2.5 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Join Video Call
                        </button>
                        <button
                          type="button"
                          onClick={() => onJoinRoom(room.code, 'whiteboard')}
                          className="px-4 py-2.5 rounded-full bg-[#2A2A3B] hover:bg-[#35354B] text-[#F4F4F5] text-xs font-semibold cursor-pointer"
                        >
                          Whiteboard
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {activeTab === 'whiteboard' && (
            <div className="bg-[#21212E] rounded-[28px] p-8 border border-white/10 shadow-sm text-center max-w-2xl mx-auto mt-6">
              <div className="w-14 h-14 rounded-2xl bg-[#8B5CF6] text-white flex items-center justify-center mx-auto">
                <PenTool className="w-7 h-7" />
              </div>
              <h2 className="mt-4 text-2xl font-bold text-[#F4F4F5]">
                Collaborative Whiteboard Studios
              </h2>
              <p className="mt-2 text-sm text-[#A1A1AA]">
                Draw freehand diagrams, highlight designs, insert shapes, and write text notes synced
                across participants in real time over Socket.io &amp; MongoDB.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                {rooms
                  .filter((r) => r.category === 'meeting')
                  .map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => onJoinRoom(r.code, 'whiteboard')}
                      className="px-5 py-2.5 rounded-full bg-[#2A2A3B] hover:bg-[#8B5CF6] border border-white/10 text-[#F4F4F5] text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Open {r.title} Board ({r.code})
                    </button>
                  ))}
              </div>
            </div>
          )}

          {activeTab === 'files' && (
            <div className="bg-[#21212E] rounded-[28px] p-6 border border-white/10 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                <div>
                  <h2 className="text-lg font-bold text-[#F4F4F5]">Encrypted File Vault</h2>
                  <p className="text-xs text-[#A1A1AA]">
                    Files shared across rooms with client-side AES-256-GCM encryption &amp; SHA-256 integrity
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {rooms.length > 0 && (
                    <select
                      value={selectedVaultRoom}
                      onChange={(e) => setSelectedVaultRoom(e.target.value)}
                      aria-label="Target room for upload"
                      className="px-3.5 py-2 rounded-full bg-[#2A2A3B] border border-white/10 text-xs font-semibold text-[#F4F4F5] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                    >
                      {rooms.map((r) => (
                        <option key={r.code} value={r.code} className="bg-[#21212E] text-[#F4F4F5]">
                          {r.title} ({r.code})
                        </option>
                      ))}
                    </select>
                  )}

                  <input
                    ref={vaultFileInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => handleVaultFileUpload(e.target.files)}
                  />
                  <button
                    type="button"
                    disabled={uploadingVault}
                    onClick={() => vaultFileInputRef.current?.click()}
                    className="px-4 py-2 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingVault ? 'Encrypting & Uploading...' : 'Add New File'}
                  </button>
                </div>
              </div>
              {files.length === 0 ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleVaultFileUpload(e.dataTransfer.files);
                  }}
                  className="py-12 px-4 rounded-2xl border border-dashed border-white/15 bg-[#2A2A3B]/60 text-center text-sm text-[#A1A1AA]"
                >
                  No files uploaded yet. Click <span className="font-semibold text-[#F4F4F5]">Add New File</span> or drag &amp; drop a file here to encrypt and share it.
                </div>
              ) : (
                <div className="divide-y divide-white/10">
                  {files.map((f) => (
                    <div key={f.id} className="py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#F4F4F5] truncate">
                            {f.originalName}
                          </span>
                          {f.isEncrypted && (
                            <span className="px-2 py-0.5 rounded-full bg-[#A3E635]/15 text-[#A3E635] text-[10px] font-semibold">
                              AES-256-GCM
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#A1A1AA] mt-0.5">
                          Room {f.roomCode} · Uploaded by {f.uploaderName} ·{' '}
                          {(f.size / 1024).toFixed(1)} KB · SHA-256 {f.sha256.slice(0, 12)}…
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleVaultDownload(f)}
                          className="px-3.5 py-1.5 rounded-full bg-[#2A2A3B] hover:bg-[#8B5CF6] text-[#F4F4F5] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Decrypt
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFile(f.id)}
                          className="p-2 rounded-full hover:bg-rose-500/15 text-[#A1A1AA] hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'contacts' && (
            <div className="bg-[#21212E] rounded-[28px] p-6 border border-white/10 shadow-sm">
              <h2 className="text-lg font-bold text-[#F4F4F5] mb-4">
                Workspace Directory ({contacts.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {contacts.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-2xl bg-[#2A2A3B] border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar name={c.name} color={c.avatarColor} online={Boolean(c.online)} />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#F4F4F5] truncate">{c.name}</div>
                        <div className="text-xs text-[#A1A1AA] truncate">
                          @{c.handle} · {c.title}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJoinRoom('REBRAND-01', 'video')}
                      className="p-2 rounded-full bg-[#181822] border border-white/10 text-[#F4F4F5] hover:bg-[#8B5CF6] transition-colors cursor-pointer"
                      title="Invite to Rebranding studio"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ⌘K Command Palette */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-[#21212E] rounded-[26px] shadow-2xl border border-white/10 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[#A1A1AA]" />
              <input
                autoFocus
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to meeting room, team channel, or contact..."
                className="flex-1 text-sm bg-transparent text-[#F4F4F5] placeholder-[#A1A1AA]/70 focus:outline-none"
              />
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1">
              {filteredRooms.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    if (r.category === 'meeting') onJoinRoom(r.code, 'video');
                    else onSelectTab('chats');
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl hover:bg-[#2A2A3B] text-left cursor-pointer"
                >
                  <span className="text-sm font-medium text-[#F4F4F5]">{r.title}</span>
                  <span className="text-xs font-mono-code text-[#A1A1AA]">{r.code}</span>
                </button>
              ))}
              {filteredContacts.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    onSelectTab('contacts');
                  }}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl hover:bg-[#2A2A3B] text-left cursor-pointer"
                >
                  <span className="text-sm font-medium text-[#F4F4F5]">{c.name}</span>
                  <span className="text-xs text-[#A1A1AA]">@{c.handle}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
