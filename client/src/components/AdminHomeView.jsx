import React, { useState } from 'react';
import {
  ArrowUpRight,
  Video,
  Plus,
  Lock,
  PenTool,
  Users,
  Radio,
  ArrowRight,
} from 'lucide-react';

export function AdminHomeView({
  rooms,
  analytics,
  socketConnected,
  identityFingerprint,
  onJoinRoom,
  onCreateRoom,
  onNavigateTab,
  onOpenSecurity,
}) {
  const [timeframe, setTimeframe] = useState('7d');
  const [joinCode, setJoinCode] = useState('');
  const [newRoomTitle, setNewRoomTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const meetingRooms = rooms.filter((r) => r.category === 'meeting');

  const kpis =
    timeframe === '7d'
      ? {
          conversations: (
            analytics?.messages7d ??
            analytics?.totalMessages ??
            0
          ).toLocaleString(),
          convBadge: `${analytics?.encryptedMessages ?? 0} E2EE`,
          usersCount: (analytics?.totalUsers ?? 0).toLocaleString(),
          usersBadge: `${analytics?.onlineUsers ?? 0} online`,
          meetingsCount: (analytics?.meetingRoomsCount ?? meetingRooms.length).toLocaleString(),
          meetingsBadge: `${analytics?.livePeers ?? 0} in call`,
        }
      : {
          conversations: (analytics?.messagesToday ?? 0).toLocaleString(),
          convBadge: `${analytics?.encryptedMessages ?? 0} E2EE`,
          usersCount: (analytics?.onlineUsers ?? 0).toLocaleString(),
          usersBadge: `${analytics?.totalUsers ?? 0} total`,
          meetingsCount: (analytics?.meetingRoomsCount ?? meetingRooms.length).toLocaleString(),
          meetingsBadge: `${analytics?.livePeers ?? 0} live`,
        };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newRoomTitle.trim()) return;
    setCreating(true);
    try {
      const created = await onCreateRoom({
        title: newRoomTitle.trim(),
        category: 'meeting',
      });
      setNewRoomTitle('');
      if (created?.code) {
        onJoinRoom(created.code);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleQuickJoin = (e) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned) {
      onJoinRoom(cleaned);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#A1A1AA]">
            HUDDLEUP STUDIO · SECURITY-FIRST WORKSPACE
          </p>
          <h1 className="mt-1 text-3xl sm:text-[40px] leading-tight tracking-[-0.03em] text-[#F4F4F5]">
            <span className="font-bold">Admin</span>{' '}
            <span className="font-light text-[#A1A1AA]">home</span>
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#A1A1AA]">
            {rooms.length} rooms · {analytics?.totalUsers ?? 0} verified users ·{' '}
            {analytics?.totalFiles ?? 0} encrypted files · Key{' '}
            <span className="font-mono-code text-[#F4F4F5]">
              {identityFingerprint?.slice(0, 14) || 'ECDH-P256'}
            </span>
          </p>
        </div>

        {/* Today / Last 7 days segmented pill */}
        <div className="inline-flex items-center bg-[#21212E] border border-white/10 p-1 rounded-full shadow-2xs self-start">
          <button
            type="button"
            onClick={() => setTimeframe('today')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              timeframe === 'today'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setTimeframe('7d')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              timeframe === '7d'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            Last 7 days
          </button>
        </div>
      </div>

      {/* SYSTEM STATUS horizontal pill bar */}
      <div className="bg-[#21212E]/95 backdrop-blur-sm border border-white/10 rounded-full px-5 py-3 shadow-2xs flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
        <div className="flex items-center gap-2 pr-4 border-r border-white/10">
          <span className="text-[10px] font-bold tracking-[0.14em] uppercase text-[#A1A1AA]">
            SYSTEM STATUS
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#A3E635]">
            <span className="w-2 h-2 rounded-full bg-[#A3E635] animate-pulse" />
            Live
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#A3E635]" />
          <span className="font-semibold text-[#F4F4F5]">WebRTC</span>
          <span className="text-[#A1A1AA]">Mesh Ready</span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              socketConnected ? 'bg-[#A3E635]' : 'bg-amber-400'
            }`}
          />
          <span className="font-semibold text-[#F4F4F5]">Socket.io</span>
          <span className="text-[#A1A1AA]">
            {socketConnected ? 'Connected' : 'Connecting'}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenSecurity}
          className="flex items-center gap-2 hover:opacity-80 cursor-pointer"
        >
          <span className="w-2 h-2 rounded-full bg-[#A3E635]" />
          <span className="font-semibold text-[#F4F4F5]">Encryption</span>
          <span className="text-[#A1A1AA]">AES-256-GCM</span>
        </button>

        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#A3E635]" />
          <span className="font-semibold text-[#F4F4F5]">Whiteboard</span>
          <span className="text-[#A1A1AA]">Synced</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#A3E635]" />
          <span className="font-semibold text-[#F4F4F5]">MongoDB</span>
          <span className="text-[#A1A1AA]">Connected</span>
        </div>
      </div>

      {/* Section Title: Every conversation */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-4">
          <h2 className="text-xl tracking-tight text-[#F4F4F5]">
            <span className="font-bold">Every</span>{' '}
            <span className="font-normal text-[#A1A1AA]">conversation</span>
          </h2>
          <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-[#A1A1AA]">
            VIDEO CALLS, CHATS AND WHITEBOARD, COUNTED TOGETHER ·{' '}
            {timeframe === '7d' ? 'LAST 7 DAYS' : 'TODAY'}
          </span>
        </div>

        {/* 3 Graphite & Electric Violet Signature Gradient Dot-Matrix KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: Electric Violet Orbital */}
          <div
            onClick={() => onNavigateTab('chats')}
            className="group cursor-pointer relative rounded-[28px] p-6 min-h-[235px] flex flex-col justify-between overflow-hidden shadow-md transition-transform hover:-translate-y-0.5"
            style={{
              background:
                'linear-gradient(135deg, #6D28D9 0%, #8B5CF6 56%, #DDD6FE 100%)',
            }}
          >
            <div className="flex items-start justify-between">
              <span className="text-sm font-medium text-white">
                Conversations
              </span>
              <span className="w-9 h-9 rounded-full bg-black/25 backdrop-blur-xs flex items-center justify-center text-white group-hover:bg-white group-hover:text-[#09090D] transition-colors">
                <ArrowUpRight className="w-4 h-4" />
              </span>
            </div>

            <div className="my-2 flex items-center justify-center opacity-90">
              <svg width="160" height="58" viewBox="0 0 160 58" fill="none">
                <ellipse cx="80" cy="29" rx="68" ry="18" stroke="white" strokeWidth="1.2" strokeOpacity="0.8" />
                <ellipse cx="80" cy="29" rx="45" ry="11" stroke="white" strokeWidth="1.2" strokeOpacity="0.9" />
                <ellipse cx="80" cy="29" rx="22" ry="5.5" stroke="white" strokeWidth="1.2" />
                <circle cx="80" cy="29" r="3" fill="white" />
                <circle cx="136" cy="21" r="2.5" fill="white" />
              </svg>
            </div>

            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-dotmatrix text-[40px] leading-none text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
                  {kpis.conversations}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#09090D] text-[11px] font-bold">
                  {kpis.convBadge}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-white/85 font-medium">
                Actual workspace &amp; encrypted messages
              </p>
            </div>
          </div>

          {/* Card 2: Magenta-Rose Concentric Arcs — Workspace Users */}
          <div
            onClick={() => onNavigateTab('contacts')}
            className="group cursor-pointer relative rounded-[28px] p-6 min-h-[235px] flex flex-col justify-between overflow-hidden shadow-md transition-transform hover:-translate-y-0.5"
            style={{
              background:
                'linear-gradient(135deg, #BE185D 0%, #F472B6 55%, #FBCFE8 100%)',
            }}
          >
            <div className="flex items-start justify-between">
              <span className="text-sm font-medium text-white">
                {timeframe === '7d' ? 'Workspace Users' : 'Users Online'}
              </span>
              <span className="w-9 h-9 rounded-full bg-black/25 backdrop-blur-xs flex items-center justify-center text-white group-hover:bg-white group-hover:text-[#09090D] transition-colors">
                <ArrowUpRight className="w-4 h-4" />
              </span>
            </div>

            <div className="my-2 flex items-center justify-center opacity-90">
              <svg width="160" height="62" viewBox="0 0 160 62" fill="none">
                <path d="M26 52 C26 16, 134 16, 134 52" stroke="white" strokeWidth="1.25" />
                <path d="M38 52 C38 24, 122 24, 122 52" stroke="white" strokeWidth="1.25" strokeOpacity="0.9" />
                <path d="M50 52 C50 32, 110 32, 110 52" stroke="white" strokeWidth="1.25" strokeOpacity="0.85" />
                <path d="M62 52 C62 40, 98 40, 98 52" stroke="white" strokeWidth="1.25" strokeOpacity="0.8" />
                <line x1="20" y1="52" x2="140" y2="52" stroke="white" strokeWidth="1.2" strokeOpacity="0.7" />
              </svg>
            </div>

            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-dotmatrix text-[40px] leading-none text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
                  {kpis.usersCount}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#09090D] text-[11px] font-bold">
                  {kpis.usersBadge}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-white/85 font-medium">
                Registered members ready to collaborate
              </p>
            </div>
          </div>

          {/* Card 3: Deep Teal Pulse Waveform — Meeting Rooms */}
          <div
            onClick={() => onNavigateTab('meetings')}
            className="group cursor-pointer relative rounded-[28px] p-6 min-h-[235px] flex flex-col justify-between overflow-hidden shadow-md transition-transform hover:-translate-y-0.5"
            style={{
              background:
                'linear-gradient(135deg, #0F766E 0%, #14B8A6 55%, #99F6E4 100%)',
            }}
          >
            <div className="flex items-start justify-between">
              <span className="text-sm font-medium text-white">
                Meeting Rooms
              </span>
              <span className="w-9 h-9 rounded-full bg-black/25 backdrop-blur-xs flex items-center justify-center text-white group-hover:bg-white group-hover:text-[#09090D] transition-colors">
                <ArrowUpRight className="w-4 h-4" />
              </span>
            </div>

            <div className="my-2 flex items-center justify-center opacity-90">
              <svg width="175" height="58" viewBox="0 0 175 58" fill="none">
                <path
                  d="M10 30 H48 L56 19 L64 43 L74 10 L82 48 L90 22 L97 30 H120"
                  stroke="white"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="136" cy="30" r="8" stroke="white" strokeWidth="1.3" />
                <circle cx="136" cy="30" r="2.5" fill="white" />
                <line x1="148" y1="30" x2="165" y2="30" stroke="white" strokeWidth="1.3" />
              </svg>
            </div>

            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-dotmatrix text-[40px] leading-none text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
                  {kpis.meetingsCount}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#A3E635] text-[#09090D] text-[11px] font-bold">
                  {kpis.meetingsBadge}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-white/85 font-medium">
                Active multi-user WebRTC &amp; whiteboard rooms
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Studio Rooms & Quick Launch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Active Video & Whiteboard Rooms */}
        <div className="lg:col-span-7 bg-[#21212E] rounded-[28px] p-6 border border-white/10 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-[#F4F4F5]">Live Meeting Room</h3>
              <p className="text-xs text-[#A1A1AA]">
                Join an existing multi-user video, screen share, and whiteboard studio
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('meetings')}
              className="text-xs font-semibold text-[#8B5CF6] hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>

          <div className="space-y-3">
            {meetingRooms.map((room) => (
              <div
                key={room.code}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#2A2A3B] hover:bg-[#323246] border border-white/10 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#8B5CF6] text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Video className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-[#F4F4F5] truncate">
                        {room.title}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#181822] border border-white/10 font-mono-code text-[10px] font-semibold text-[#F4F4F5]">
                        {room.code}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#A3E635] bg-[#A3E635]/15 px-2 py-0.5 rounded-full">
                        <Lock className="w-2.5 h-2.5" />
                        E2EE
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-xs text-[#A1A1AA]">
                      <span>{room.scheduledLabel}</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {room.activeParticipants || 0} live
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onJoinRoom(room.code, 'whiteboard')}
                    className="px-3 py-2 rounded-full bg-[#181822] border border-white/10 text-xs font-semibold text-[#F4F4F5] hover:bg-[#111118] flex items-center gap-1.5 cursor-pointer"
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    Board
                  </button>
                  <button
                    type="button"
                    onClick={() => onJoinRoom(room.code, 'video')}
                    className="px-4 py-2 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5 text-[#A3E635]" />
                    Join Studio
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Create or Join by Code */}
        <div className="lg:col-span-5 bg-[#21212E] rounded-[28px] p-6 border border-white/10 shadow-sm flex flex-col justify-between gap-5">
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#A3E635] ring-4 ring-[#A3E635]/20" />
              <h3 className="text-base font-bold text-[#F4F4F5]">Start Instant Encrypted Room</h3>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Spins up a WebRTC mesh room with collaborative whiteboard, screen share, and E2EE file vault.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={newRoomTitle}
                onChange={(e) => setNewRoomTitle(e.target.value)}
                placeholder="e.g. Q4 Architecture Review"
                className="flex-1 px-4 py-2.5 rounded-full bg-[#2A2A3B] border border-white/10 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
              <button
                type="submit"
                disabled={creating || !newRoomTitle.trim()}
                className="px-4 py-2.5 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create
              </button>
            </div>
          </form>

          <form onSubmit={handleQuickJoin} className="pt-4 border-t border-white/10 space-y-2.5">
            <label className="block text-xs font-semibold text-[#A1A1AA]">
              Join existing room by code
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Enter code (e.g. REBRAND-01)"
                className="flex-1 px-4 py-2.5 rounded-full bg-[#2A2A3B] border border-white/10 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/60 uppercase font-mono-code focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
              />
              <button
                type="submit"
                disabled={!joinCode.trim()}
                className="px-4 py-2.5 rounded-full bg-[#111118] hover:bg-[#8B5CF6] border border-white/10 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
              >
                Join
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
