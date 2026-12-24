import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type {
  ChatMessage,
  M3Mode,
  M3Palette,
  PeerInfo,
  RoomInfo,
  VideoPeerState,
  VoicePeerState,
} from '../types';
import { formatBytes, formatTimestamp, sanitizeRoomName } from '../lib/format';
import { VoiceBar } from './VoiceBar';
import { VideoCallStage } from './VideoCallStage';
import { AttachmentMenu } from './AttachmentMenu';
import {
  CloseIcon,
  DownloadIcon,
  HashIcon,
  OpenTabIcon,
  PlusIcon,
  QrIcon,
  SendIcon,
  ShieldIcon,
  TrashIcon,
  VideoIcon,
} from './Icons';

interface TerminalViewProps {
  selfPeer: PeerInfo;
  peers: PeerInfo[];
  rooms: RoomInfo[];
  activeChannel: string;
  messages: ChatMessage[];
  unreadByChannel: Record<string, number>;
  typingUsers: Record<string, { nick: string; expiresAt: number }>;
  palette: M3Palette;
  mode: M3Mode;
  mobileSidebarOpen: boolean;
  onCloseMobileSidebar: () => void;
  onSelectChannel: (channelId: string) => void;
  onCreateRoom: (roomName: string) => void;
  onUpdateNick: (nick: string) => void;
  onSendInput: (raw: string) => void;
  onTyping: () => void;
  onPickFile: (file: File) => void;
  onClearChannel: () => void;
  onOpenConnectQr: () => void;
  voiceJoined: boolean;
  voiceMuted: boolean;
  voiceBusy: boolean;
  voiceLevel: number;
  voicePeers: Record<string, VoicePeerState>;
  onToggleVoice: () => void;
  onToggleMute: () => void;
  videoJoined: boolean;
  videoMuted: boolean;
  videoCamOff: boolean;
  videoFacing: 'user' | 'environment';
  videoMinimized: boolean;
  videoBusy: boolean;
  localVideoStream: MediaStream | null;
  remoteVideoStreams: Record<string, MediaStream>;
  videoPeers: Record<string, VideoPeerState>;
  onToggleVideoCall: () => void;
  onToggleVideoMute: () => void;
  onToggleVideoCamera: () => void;
  onFlipCamera: () => void;
  onToggleVideoMinimize: () => void;
  onStartVideoCall: () => void;
  onEndVideoCall: () => void;
  totpEnabled: boolean;
  onOpenSecurity: () => void;
}

const SLASH_COMMANDS = [
  { cmd: '/help', desc: 'List available commands' },
  { cmd: '/nick ', desc: 'Change your nickname' },
  { cmd: '/room ', desc: 'Join or create a room' },
  { cmd: '/who', desc: 'List nearby peers' },
  { cmd: '/msg ', desc: 'DM: /msg <nick> <text>' },
  { cmd: '/voice', desc: 'Join or leave voice' },
  { cmd: '/mute', desc: 'Mute or unmute mic' },
  { cmd: '/theme ', desc: 'carbon | emerald | blue | violet' },
  { cmd: '/mode', desc: 'Toggle light / dark mode' },
  { cmd: '/clear', desc: 'Clear this chat' },
  { cmd: '/export', desc: 'Open LAN Kit' },
];

function avatarInitial(name: string): string {
  const cleaned = name.trim();
  return cleaned ? cleaned[0].toUpperCase() : '?';
}

export function TerminalView({
  selfPeer,
  peers,
  rooms,
  activeChannel,
  messages,
  unreadByChannel,
  typingUsers,
  palette,
  mode,
  mobileSidebarOpen,
  onCloseMobileSidebar,
  onSelectChannel,
  onCreateRoom,
  onUpdateNick,
  onSendInput,
  onTyping,
  onPickFile,
  onClearChannel,
  onOpenConnectQr,
  voiceJoined,
  voiceMuted,
  voiceBusy,
  voiceLevel,
  voicePeers,
  onToggleVoice,
  onToggleMute,
  videoJoined,
  videoMuted,
  videoCamOff,
  videoFacing,
  videoMinimized,
  videoBusy,
  localVideoStream,
  remoteVideoStreams,
  videoPeers,
  onToggleVideoCall,
  onToggleVideoMute,
  onToggleVideoCamera,
  onFlipCamera,
  onToggleVideoMinimize,
  onStartVideoCall,
  onEndVideoCall,
  totpEnabled,
  onOpenSecurity,
}: TerminalViewProps) {
  const [nickDraft, setNickDraft] = useState(selfPeer.nick);
  const [roomDraft, setRoomDraft] = useState('');
  const [showNewRoom, setShowNewRoom] = useState(false);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const [dragOver, setDragOver] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const lastTypingSentRef = useRef<number>(0);

  useEffect(() => {
    setNickDraft(selfPeer.nick);
  }, [selfPeer.nick]);

  const channelMessages = useMemo(
    () => messages.filter((m) => m.channelId === activeChannel),
    [messages, activeChannel]
  );

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [channelMessages.length, activeChannel]);

  const otherPeers = useMemo(() => peers.filter((p) => p.id !== selfPeer.id), [peers, selfPeer.id]);

  const activeHeader = useMemo(() => {
    if (activeChannel.startsWith('dm:')) {
      const targetId = activeChannel.slice(3);
      const found = peers.find((p) => p.id === targetId);
      return {
        label: found ? found.nick : targetId,
        subtitle: found
          ? `Direct message · ${found.transport === 'p2p' ? 'P2P link' : 'Local tab'} · ${found.platform}`
          : 'Direct message · peer offline',
        isDm: true,
      };
    }
    const roomId = activeChannel.slice(5);
    const roomObj = rooms.find((r) => r.id === roomId);
    return {
      label: roomObj ? roomObj.label : roomId,
      subtitle: `${otherPeers.length} ${otherPeers.length === 1 ? 'peer' : 'peers'} nearby · Offline local chat`,
      isDm: false,
    };
  }, [activeChannel, peers, otherPeers.length, rooms]);

  const activeTyping = useMemo(() => {
    const entry = typingUsers[activeChannel];
    if (!entry || entry.expiresAt < Date.now()) return null;
    return entry.nick;
  }, [typingUsers, activeChannel]);

  const commandHints = useMemo(() => {
    if (!input.startsWith('/')) return [];
    const q = input.toLowerCase();
    return SLASH_COMMANDS.filter((c) => c.cmd.toLowerCase().startsWith(q.split(' ')[0])).slice(0, 5);
  }, [input]);

  function handleNickSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = nickDraft.trim();
    if (cleaned) onUpdateNick(cleaned);
  }

  function handleRoomSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = sanitizeRoomName(roomDraft);
    if (!cleaned) return;
    onCreateRoom(cleaned);
    setRoomDraft('');
    setShowNewRoom(false);
    onCloseMobileSidebar();
  }

  function handleSend(e: FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    onSendInput(trimmed);
    setHistory((prev) => [trimmed, ...prev.filter((h) => h !== trimmed)].slice(0, 40));
    setHistoryIdx(-1);
    setInput('');
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowUp' && history.length > 0) {
      e.preventDefault();
      const next = Math.min(historyIdx + 1, history.length - 1);
      setHistoryIdx(next);
      setInput(history[next]);
    } else if (e.key === 'ArrowDown' && historyIdx >= 0) {
      e.preventDefault();
      const next = historyIdx - 1;
      setHistoryIdx(next);
      setInput(next < 0 ? '' : history[next]);
    } else if (e.key === 'Tab' && commandHints.length > 0 && input.startsWith('/') && !input.includes(' ')) {
      e.preventDefault();
      setInput(commandHints[0].cmd);
    }
  }

  function handleOpenSecondTab() {
    const a = document.createElement('a');
    a.href = window.location.href;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col gap-3 p-3">
      {/* Desktop Sidebar Brand Mark */}
      <div className="hidden shrink-0 items-center gap-2 px-2 pb-0.5 pt-1 md:flex">
        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--md-sys-color-primary)]" aria-hidden="true" />
        <span className="text-[14px] font-semibold tracking-tight text-[var(--md-sys-color-on-surface)]">
          Phosphor LAN
        </span>
      </div>

      {/* Identity Card */}
      <section className="apple-inset-card shrink-0 rounded-[22px] p-3">
        <div className="mb-2.5 flex items-center gap-2.5 px-0.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-sm font-semibold text-[var(--md-sys-color-on-primary-container)]">
            {avatarInitial(selfPeer.nick)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
              Your profile
            </div>
            <div className="truncate font-mono-data text-[11px] tabular-nums text-[var(--md-sys-color-on-surface-variant)]">
              ID · {selfPeer.id}
            </div>
          </div>
        </div>
        <form onSubmit={handleNickSubmit} className="flex gap-1.5">
          <input
            type="text"
            value={nickDraft}
            onChange={(e) => setNickDraft(e.target.value)}
            maxLength={20}
            aria-label="Your nickname"
            placeholder="Nickname"
            className="min-w-0 flex-1 rounded-full border border-[var(--md-sys-color-outline-variant)]/60 bg-[var(--md-sys-color-surface)]/80 px-3.5 py-2 text-sm text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-[40px] shrink-0 whitespace-nowrap rounded-full bg-[var(--md-sys-color-primary)] px-3.5 text-xs font-medium text-[var(--md-sys-color-on-primary)] transition-opacity hover:opacity-90 md:min-h-0"
          >
            Save
          </button>
        </form>
      </section>

      {/* Rooms */}
      <section className="flex shrink-0 flex-col border-t border-[var(--md-sys-color-outline-variant)]/40 pt-3">
        <div className="mb-2 flex items-center justify-between px-2.5">
          <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">Rooms</span>
          <button
            type="button"
            onClick={() => setShowNewRoom((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--md-sys-color-primary)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)]/60"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            New
          </button>
        </div>

        {showNewRoom && (
          <form onSubmit={handleRoomSubmit} className="mb-2 flex gap-1.5 px-1">
            <input
              type="text"
              value={roomDraft}
              onChange={(e) => setRoomDraft(e.target.value)}
              placeholder="Room name"
              maxLength={24}
              autoFocus
              className="min-w-0 flex-1 rounded-full border border-[var(--md-sys-color-outline-variant)]/60 bg-[var(--md-sys-color-surface)]/80 px-3.5 py-1.5 text-xs text-[var(--md-sys-color-on-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[34px] shrink-0 rounded-full bg-[var(--md-sys-color-primary)] px-3.5 text-xs font-medium text-[var(--md-sys-color-on-primary)]"
            >
              Join
            </button>
          </form>
        )}

        <div className="md-scroll flex max-h-[210px] flex-col gap-1 overflow-y-auto">
          {rooms.map((room) => {
            const channelId = `room:${room.id}`;
            const active = activeChannel === channelId;
            const unread = unreadByChannel[channelId] || 0;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => {
                  onSelectChannel(channelId);
                  onCloseMobileSidebar();
                }}
                className={`flex min-h-[42px] items-center justify-between rounded-full px-3.5 py-2 text-left text-sm transition-all md:min-h-[38px] ${
                  active
                    ? 'apple-pill-active bg-[var(--md-sys-color-secondary-container)] font-semibold text-[var(--md-sys-color-on-secondary-container)]'
                    : 'text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]/55'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5 truncate">
                  <HashIcon className="h-4 w-4 shrink-0 opacity-75" />
                  <span className="truncate">{room.label}</span>
                </span>
                {unread > 0 && !active && (
                  <span className="ml-2 shrink-0 rounded-full bg-[var(--md-sys-color-primary)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--md-sys-color-on-primary)]">
                    {unread}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Nearby Peers — expands to fill all remaining space */}
      <section className="flex min-h-0 flex-1 flex-col border-t border-[var(--md-sys-color-outline-variant)]/40 pt-3">
        <div className="mb-2 flex shrink-0 items-center justify-between px-2.5 text-xs text-[var(--md-sys-color-on-surface-variant)]">
          <span className="font-medium">Nearby peers</span>
          <span className="rounded-full bg-[var(--md-sys-color-surface-container-high)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--md-sys-color-on-surface)]">
            {peers.length}
          </span>
        </div>

        <div className="md-scroll flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
          <div className="flex shrink-0 items-center gap-2.5 rounded-full bg-[var(--md-sys-color-surface)]/45 px-2.5 py-2 text-sm text-[var(--md-sys-color-on-surface)]">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-xs font-semibold text-[var(--md-sys-color-on-primary-container)]">
              {avatarInitial(selfPeer.nick)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{selfPeer.nick}</div>
              <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                You{voiceJoined ? (voiceMuted ? ' · Muted' : ' · In voice') : videoJoined ? ' · In video' : ''}
              </div>
            </div>
          </div>

          {otherPeers.length === 0 ? (
            <div className="mt-1 flex flex-1 flex-col items-center justify-center gap-2.5 rounded-[20px] border border-dashed border-[var(--md-sys-color-outline-variant)]/60 bg-[var(--md-sys-color-surface)]/40 p-4 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]">
                <QrIcon className="h-5 w-5" />
              </div>
              <div className="text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
                No other peers yet
              </div>
              <p className="max-w-[200px] text-[11px] leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                Open a second local tab or share your Connect QR to pair nearby devices.
              </p>
            </div>
          ) : (
            otherPeers.map((peer) => {
              const dmId = `dm:${peer.id}`;
              const active = activeChannel === dmId;
              const unread = unreadByChannel[dmId] || 0;
              const vp = voicePeers[peer.id];
              return (
                <button
                  key={peer.id}
                  type="button"
                  onClick={() => {
                    onSelectChannel(dmId);
                    onCloseMobileSidebar();
                  }}
                  className={`flex min-h-[46px] shrink-0 items-center gap-2.5 rounded-full px-2.5 py-1.5 text-left transition-all ${
                    active
                      ? 'apple-pill-active bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                      : 'text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]/55'
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      active
                        ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                        : 'bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)]'
                    }`}
                  >
                    {avatarInitial(peer.nick)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{peer.nick}</div>
                    <div className="truncate text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                      {peer.transport === 'p2p' ? 'P2P' : 'Tab'} · {peer.platform}
                      {vp?.joined ? (vp.speaking ? ' · Speaking' : vp.muted ? ' · Muted' : ' · Voice') : ''}
                    </div>
                  </div>
                  {unread > 0 && !active && (
                    <span className="mr-1 shrink-0 rounded-full bg-[var(--md-sys-color-primary)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--md-sys-color-on-primary)]">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Pinned Bottom Quick Actions */}
      <section className="apple-inset-card mt-auto flex shrink-0 flex-col gap-1.5 rounded-[22px] p-2.5">
        <button
          type="button"
          onClick={() => {
            onOpenConnectQr();
            onCloseMobileSidebar();
          }}
          className="apple-pill-active flex min-h-[42px] w-full items-center justify-between rounded-full bg-[var(--md-sys-color-primary)] px-3.5 py-2 text-xs font-medium text-[var(--md-sys-color-on-primary)] transition-opacity hover:opacity-90 md:min-h-[38px]"
        >
          <span className="inline-flex items-center gap-2">
            <QrIcon className="h-4 w-4 shrink-0" />
            Connect QR
          </span>
          <span className="text-[11px] opacity-80">Share</span>
        </button>

        <button
          type="button"
          onClick={() => {
            handleOpenSecondTab();
            onCloseMobileSidebar();
          }}
          className="flex min-h-[40px] w-full items-center justify-between rounded-full px-3.5 py-2 text-xs font-medium text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)]/60 md:min-h-[36px]"
        >
          <span className="inline-flex items-center gap-2">
            <OpenTabIcon className="h-4 w-4 shrink-0 text-[var(--md-sys-color-on-surface-variant)]" />
            Open Local Tab
          </span>
          <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">New</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSecurity();
            onCloseMobileSidebar();
          }}
          className="flex min-h-[40px] w-full items-center justify-between rounded-full px-3.5 py-2 text-xs font-medium text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)]/60 md:min-h-[36px]"
        >
          <span className="inline-flex items-center gap-2">
            <ShieldIcon className="h-4 w-4 shrink-0 text-[var(--md-sys-color-primary)]" />
            Security / 2FA
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] ${
              totpEnabled
                ? 'bg-[var(--md-sys-color-primary-container)] font-semibold text-[var(--md-sys-color-on-primary-container)]'
                : 'text-[var(--md-sys-color-on-surface-variant)]'
            }`}
          >
            {totpEnabled ? 'On' : 'Off'}
          </span>
        </button>
      </section>
    </div>
  );

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden">
      {/* Floating Apple Glass Pill Sidebar (Tablet & Desktop) */}
      <aside className="apple-panel m-3 mr-0 hidden w-[244px] shrink-0 overflow-hidden rounded-[28px] md:block lg:w-[278px]">
        {sidebarContent}
      </aside>

      {/* Mobile Floating Slide-Out Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="absolute inset-0 bg-[var(--md-sys-color-scrim)] backdrop-blur-xs" onClick={onCloseMobileSidebar} />
          <aside className="apple-panel relative z-10 m-2.5 flex h-[calc(100%-20px)] w-[300px] max-w-[88vw] flex-col overflow-hidden rounded-[28px]">
            <div className="flex items-center justify-between border-b border-[var(--md-sys-color-outline-variant)]/25 px-5 py-3">
              <span className="text-[15px] font-semibold text-[var(--md-sys-color-on-surface)]">
                Channels &amp; Peers
              </span>
              <button
                type="button"
                onClick={onCloseMobileSidebar}
                aria-label="Close menu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)]/70"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1">{sidebarContent}</div>
          </aside>
        </div>
      )}

      {/* Main Chat Pane */}
      <section
        className={`relative flex min-w-0 flex-1 flex-col bg-transparent ${
          dragOver ? 'ring-2 ring-inset ring-[var(--md-sys-color-primary)]' : ''
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) onPickFile(dropped);
        }}
      >
        {/* Floating Room Header Pill Bar (mobile & tablet; merged into top bar on lg+) */}
        <div className="apple-pill mx-3 mt-3 flex min-h-[52px] flex-wrap items-center justify-between gap-2 rounded-[24px] px-3 py-2 md:flex-nowrap md:rounded-full md:px-3.5 lg:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-xs font-semibold text-[var(--md-sys-color-on-primary-container)] sm:h-9 sm:w-9 sm:text-sm">
              {activeHeader.isDm ? avatarInitial(activeHeader.label) : <HashIcon className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="truncate text-[14px] font-semibold leading-tight text-[var(--md-sys-color-on-surface)] sm:text-[15px]">
                {activeHeader.label}
              </div>
              <div className="truncate text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                {activeHeader.isDm ? 'Direct message' : `${otherPeers.length} ${otherPeers.length === 1 ? 'peer' : 'peers'}`}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5 md:flex-nowrap">
            <VoiceBar
              joined={voiceJoined}
              muted={voiceMuted}
              busy={voiceBusy}
              level={voiceLevel}
              palette={palette}
              mode={mode}
              speakingPeers={Object.values(voicePeers).filter((v) => v.joined && v.speaking)}
              activeVoiceCount={
                (voiceJoined ? 1 : 0) +
                Object.values(voicePeers).filter((v) => v.joined && v.peerId !== selfPeer.id).length
              }
              onToggleJoin={onToggleVoice}
              onToggleMute={onToggleMute}
            />
            <button
              type="button"
              onClick={onToggleVideoCall}
              disabled={videoBusy}
              aria-pressed={videoJoined}
              title={videoJoined ? 'End video call' : 'Start live P2P video call'}
              aria-label={videoJoined ? 'End video call' : 'Start live P2P video call'}
              className={`inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all whitespace-nowrap disabled:opacity-60 ${
                videoJoined
                  ? 'bg-[#DC2626] text-white hover:bg-[#EF4444]'
                  : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]'
              }`}
            >
              <VideoIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {videoBusy ? 'Starting...' : videoJoined ? 'End Video' : 'Video Call'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleOpenSecondTab}
              title="Open new local tab"
              aria-label="Open new local tab"
              className="hidden h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)] sm:inline-flex"
            >
              <OpenTabIcon className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onClearChannel}
              title="Clear chat"
              aria-label="Clear chat"
              className="inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] px-3 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)] hover:text-[var(--md-sys-color-on-surface)] whitespace-nowrap"
            >
              <TrashIcon className="h-3.5 w-3.5" />
              <span className="md:hidden">Clear</span>
            </button>
          </div>
        </div>

        {/* Collapsible Carbon Video Call Stage / Floating PiP */}
        <VideoCallStage
          localStream={localVideoStream}
          remoteStreams={remoteVideoStreams}
          videoPeers={videoPeers}
          peers={peers}
          selfNick={selfPeer.nick}
          joined={videoJoined}
          muted={videoMuted}
          camOff={videoCamOff}
          facing={videoFacing}
          minimized={videoMinimized}
          busy={videoBusy}
          onToggleMinimize={onToggleVideoMinimize}
          onToggleMute={onToggleVideoMute}
          onToggleCamera={onToggleVideoCamera}
          onFlipCamera={onFlipCamera}
          onJoinVideo={onStartVideoCall}
          onEndCall={onEndVideoCall}
        />

        {/* Message Bubbles Stream */}
        <div
          className="md-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6"
          onClick={() => textInputRef.current?.focus()}
        >
          {channelMessages.length === 0 ? (
            <div className="flex min-h-full items-center justify-center py-4">
              <div className="apple-card w-full max-w-[380px] rounded-[24px] p-6 text-center">
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-low)] px-2.5 py-1 text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--md-sys-color-primary)]"
                    aria-hidden="true"
                  />
                  <span>100% Offline Local P2P</span>
                </div>
                <h2 className="text-xl font-semibold tracking-tight text-[var(--md-sys-color-on-surface)]">
                  {activeHeader.isDm ? activeHeader.label : `# ${activeHeader.label}`}
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                  {activeHeader.isDm
                    ? 'Private direct room with zero cloud servers or internet access.'
                    : 'Messages, files, and voice stay strictly on your local network.'}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenConnectQr}
                    className="apple-pill-active inline-flex min-h-[38px] items-center gap-2 rounded-full bg-[var(--md-sys-color-primary)] px-4 text-xs font-medium text-[var(--md-sys-color-on-primary)] transition-opacity hover:opacity-90 whitespace-nowrap"
                  >
                    <QrIcon className="h-3.5 w-3.5" />
                    Share Connect QR
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenSecondTab}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-4 text-xs font-medium text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)] whitespace-nowrap"
                  >
                    <OpenTabIcon className="h-3.5 w-3.5" />
                    Open Local Tab
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-[860px] flex-col gap-3">
              {channelMessages.map((msg) => {
                if (msg.kind === 'system') {
                  return (
                    <div key={msg.id} className="flex justify-center py-1">
                      <div className="max-w-[90%] whitespace-pre-wrap break-words rounded-[18px] bg-[var(--md-sys-color-surface-container)] px-3.5 py-1.5 text-center text-xs leading-relaxed text-[var(--md-sys-color-on-surface-variant)]">
                        {msg.text}
                      </div>
                    </div>
                  );
                }

                const isSelf = msg.senderId === selfPeer.id;

                return (
                  <div
                    key={msg.id}
                    className={`flex items-end gap-2.5 ${isSelf ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isSelf && (
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--md-sys-color-surface-container-highest)] text-xs font-semibold text-[var(--md-sys-color-on-surface)]">
                        {avatarInitial(msg.senderNick)}
                      </div>
                    )}

                    <div className={`flex max-w-[82%] flex-col gap-1 sm:max-w-[70%] ${isSelf ? 'items-end' : 'items-start'}`}>
                      <div className="flex items-center gap-2 px-1 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                        {!isSelf && (
                          <span className="font-semibold text-[var(--md-sys-color-on-surface)]">
                            {msg.senderNick}
                          </span>
                        )}
                        {msg.transport === 'p2p' && (
                          <span className="rounded-full bg-[var(--md-sys-color-surface-container-highest)] px-1.5 py-0.5 text-[10px] font-medium">
                            P2P
                          </span>
                        )}
                        <span className="tabular-nums">{formatTimestamp(msg.timestamp)}</span>
                      </div>

                      <div
                        className={`overflow-hidden px-4 py-2.5 text-sm leading-relaxed shadow-xs ${
                          isSelf
                            ? 'rounded-[20px] rounded-br-[6px] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                            : 'rounded-[20px] rounded-bl-[6px] bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)]'
                        }`}
                      >
                        {msg.kind === 'chat' && (
                          <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                        )}

                        {msg.kind === 'file' && msg.file && (
                          <div className="flex flex-col gap-2.5">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="truncate text-sm font-semibold">{msg.file.name}</div>
                                <div className="text-xs opacity-80 tabular-nums">
                                  {formatBytes(msg.file.size)}
                                </div>
                              </div>
                              <a
                                href={msg.file.dataUrl}
                                download={msg.file.name}
                                className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-[28px] px-3.5 text-xs font-medium whitespace-nowrap transition-opacity hover:opacity-90 ${
                                  isSelf
                                    ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                                    : 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                                }`}
                              >
                                <DownloadIcon className="h-3.5 w-3.5" />
                                Save
                              </a>
                            </div>
                            {msg.file.mime.startsWith('image/') && (
                              <img
                                src={msg.file.dataUrl}
                                alt={msg.file.name}
                                className="max-h-60 w-auto rounded-[14px] object-contain"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {activeTyping && (
                <div className="flex items-center gap-2 pl-10 text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  <span>{activeTyping} is typing...</span>
                </div>
              )}

              <div ref={logEndRef} />
            </div>
          )}
        </div>

        {/* Slash command hint pills */}
        {commandHints.length > 0 && (
          <div className="bg-transparent px-4 py-1.5">
            <div className="mx-auto flex max-w-[860px] flex-wrap gap-1.5">
              {commandHints.map((h) => (
                <button
                  key={h.cmd}
                  type="button"
                  onClick={() => {
                    setInput(h.cmd);
                    textInputRef.current?.focus();
                  }}
                  className="apple-pill rounded-full px-3 py-1 text-xs text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-secondary-container)]"
                >
                  <span className="font-mono-data font-semibold">{h.cmd.trim()}</span>{' '}
                  <span className="text-[var(--md-sys-color-on-surface-variant)]">{h.desc}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Floating Apple Pill Composer */}
        <form
          onSubmit={handleSend}
          className="bg-transparent px-3 pt-1.5"
        >
          <div className="apple-pill relative mx-auto mb-3 flex w-full max-w-[860px] items-center gap-2 rounded-full px-2 py-1.5 focus-within:ring-2 focus-within:ring-[var(--md-sys-color-primary)]">
            <input
              ref={mediaInputRef}
              type="file"
              accept="image/*,video/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onPickFile(f);
                e.target.value = '';
              }}
            />
            <input
              ref={docInputRef}
              type="file"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onPickFile(f);
                e.target.value = '';
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onPickFile(f);
                e.target.value = '';
              }}
            />

            <div className="relative shrink-0">
              <button
                type="button"
                data-attachment-trigger="true"
                onClick={() => setAttachMenuOpen((v) => !v)}
                aria-label="Open attachment menu"
                aria-haspopup="menu"
                aria-expanded={attachMenuOpen}
                title="Attach or share"
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${
                  attachMenuOpen
                    ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)] hover:text-[var(--md-sys-color-on-surface)]'
                }`}
              >
                <PlusIcon
                  className={`h-5 w-5 transition-transform duration-200 ${attachMenuOpen ? 'rotate-45' : ''}`}
                />
              </button>

              <AttachmentMenu
                open={attachMenuOpen}
                onClose={() => setAttachMenuOpen(false)}
                onPickMedia={() => mediaInputRef.current?.click()}
                onPickDocument={() => docInputRef.current?.click()}
                onPickCamera={() => cameraInputRef.current?.click()}
              />
            </div>

            <input
              ref={textInputRef}
              type="text"
              value={input}
              onChange={(e) => {
                const val = e.target.value;
                setInput(val);
                if (val && !val.startsWith('/')) {
                  const now = Date.now();
                  if (now - lastTypingSentRef.current > 1200) {
                    lastTypingSentRef.current = now;
                    onTyping();
                  }
                }
              }}
              onKeyDown={handleKeyDown}
              autoComplete="off"
              spellCheck={false}
              placeholder={`Message ${activeHeader.label}...`}
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[16px] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:outline-none md:text-sm"
            />

            <button
              type="submit"
              aria-label="Send message"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[28px] bg-[var(--md-sys-color-primary)] px-4 text-xs font-medium text-[var(--md-sys-color-on-primary)] transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              <SendIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </form>

        {dragOver && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[24px] bg-[var(--md-sys-color-surface)]/85 text-sm font-semibold text-[var(--md-sys-color-primary)]">
            Drop file to share locally (max 2 MB)
          </div>
        )}
      </section>
    </div>
  );
}
