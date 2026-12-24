import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_ROOMS,
  MAX_FILE_BYTES,
  type AppView,
  type ChatMessage,
  type M3Mode,
  type M3Palette,
  type PeerInfo,
  type PeerTransport,
  type RoomInfo,
  type VideoPeerState,
  type VoicePeerState,
  type WirePacket,
} from './types';
import { OfflineTransport } from './lib/localTransport';
import {
  createShortId,
  detectPlatform,
  formatBytes,
  makeMessageId,
  sanitizeRoomName,
} from './lib/format';
import { playTerminalBeep } from './lib/audio';
import { TerminalView } from './components/TerminalView';
import { DirectLinkView, type P2PLinkRecord } from './components/DirectLinkView';
import { LanKitView } from './components/LanKitView';
import { TotpModal } from './components/TotpModal';
import { TotpLockScreen } from './components/TotpLockScreen';
import { GuideModal } from './components/GuideModal';
import { ConnectQrModal } from './components/ConnectQrModal';
import { VoiceBar } from './components/VoiceBar';
import { AppearanceMenu } from './components/AppearanceMenu';
import {
  GuideIcon,
  HashIcon,
  MenuIcon,
  OpenTabIcon,
  QrIcon,
  TrashIcon,
  VideoIcon,
} from './components/Icons';

const PREFS_KEY = 'phosphor-lan-m3-prefs-v1';
const GUIDE_SEEN_KEY = 'phosphor-lan-guide-seen-v1';
const PRESENCE_INTERVAL_MS = 2500;
const PEER_TTL_MS = 9000;

const VALID_PALETTES: M3Palette[] = ['carbon', 'emerald', 'blue', 'violet'];

interface StoredPrefs {
  nick?: string;
  palette?: M3Palette;
  mode?: M3Mode;
  soundEnabled?: boolean;
  customRooms?: RoomInfo[];
  totpEnabled?: boolean;
  totpSecret?: string;
  carbonDefaultApplied?: boolean;
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as StoredPrefs;
  } catch {
    return {};
  }
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const selfIdRef = useRef<string>(createShortId());
  const platformRef = useRef<string>(detectPlatform());

  const [view, setView] = useState<AppView>('terminal');
  const [nick, setNick] = useState<string>(
    initialPrefs.nick?.trim() || `node-${selfIdRef.current.slice(0, 4).toLowerCase()}`
  );
  const [palette, setPalette] = useState<M3Palette>(() => {
    if (!initialPrefs.carbonDefaultApplied) return 'carbon';
    return initialPrefs.palette && VALID_PALETTES.includes(initialPrefs.palette)
      ? initialPrefs.palette
      : 'carbon';
  });
  const [mode, setMode] = useState<M3Mode>(initialPrefs.mode || 'dark');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(initialPrefs.soundEnabled ?? false);
  const [rooms, setRooms] = useState<RoomInfo[]>(() => {
    const extras = initialPrefs.customRooms || [];
    const seen = new Set(DEFAULT_ROOMS.map((r) => r.id));
    return [...DEFAULT_ROOMS, ...extras.filter((r) => !seen.has(r.id))];
  });
  const [activeChannel, setActiveChannel] = useState<string>('room:general');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Optional offline 2FA (TOTP) state — disabled by default
  const [totpEnabled, setTotpEnabled] = useState<boolean>(
    Boolean(initialPrefs.totpEnabled && initialPrefs.totpSecret)
  );
  const [totpSecret, setTotpSecret] = useState<string>(initialPrefs.totpSecret || '');
  const [appLocked, setAppLocked] = useState<boolean>(
    Boolean(initialPrefs.totpEnabled && initialPrefs.totpSecret)
  );
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [showConnectQr, setShowConnectQr] = useState(false);
  const [pendingOfferCode, setPendingOfferCode] = useState<string>('');

  // First-time offline User Guide auto-popup (stored locally)
  const [showGuideModal, setShowGuideModal] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GUIDE_SEEN_KEY) !== '1';
    } catch {
      return false;
    }
  });

  const [remotePeers, setRemotePeers] = useState<Record<string, PeerInfo>>({});
  const [p2pLinks, setP2PLinks] = useState<Record<string, P2PLinkRecord>>({});
  const [unreadByChannel, setUnreadByChannel] = useState<Record<string, number>>({});
  const [typingUsers, setTypingUsers] = useState<Record<string, { nick: string; expiresAt: number }>>({});

  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // Offline P2P Voice Chat state
  const [voiceJoined, setVoiceJoined] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [voicePeers, setVoicePeers] = useState<Record<string, VoicePeerState>>({});
  const [remoteAudioStreams, setRemoteAudioStreams] = useState<Record<string, MediaStream>>({});

  // Offline P2P Video Call state
  const [videoJoined, setVideoJoined] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [videoCamOff, setVideoCamOff] = useState(false);
  const [videoFacing, setVideoFacing] = useState<'user' | 'environment'>('user');
  const [videoMinimized, setVideoMinimized] = useState(false);
  const [videoBusy, setVideoBusy] = useState(false);
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [remoteVideoStreams, setRemoteVideoStreams] = useState<Record<string, MediaStream>>({});
  const [videoPeers, setVideoPeers] = useState<Record<string, VideoPeerState>>({});

  const activeChannelRef = useRef(activeChannel);
  activeChannelRef.current = activeChannel;
  const nickRef = useRef(nick);
  nickRef.current = nick;
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const knownPeersRef = useRef<Set<string>>(new Set());
  const transportRef = useRef<OfflineTransport | null>(null);
  const remotePeersRef = useRef(remotePeers);
  remotePeersRef.current = remotePeers;

  // Web Audio API refs (local mic is never routed to speakers)
  const localStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const localAnalyserRef = useRef<AnalyserNode | null>(null);
  const localSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const remoteAnalysersRef = useRef<Map<string, { source: MediaStreamAudioSourceNode; analyser: AnalyserNode }>>(new Map());
  const audioRafRef = useRef<number | null>(null);
  const voiceJoinedRef = useRef(false);
  voiceJoinedRef.current = voiceJoined;
  const voiceMutedRef = useRef(false);
  voiceMutedRef.current = voiceMuted;
  const localSpeakingRef = useRef(false);
  const lastVoiceBroadcastRef = useRef(0);

  // Video call refs
  const localVideoStreamRef = useRef<MediaStream | null>(null);
  const videoJoinedRef = useRef(false);
  videoJoinedRef.current = videoJoined;
  const videoMutedRef = useRef(false);
  videoMutedRef.current = videoMuted;
  const videoCamOffRef = useRef(false);
  videoCamOffRef.current = videoCamOff;
  const videoFacingRef = useRef<'user' | 'environment'>('user');
  videoFacingRef.current = videoFacing;

  const selfPeer: PeerInfo = useMemo(
    () => ({
      id: selfIdRef.current,
      nick,
      platform: platformRef.current,
      transport: 'tab',
      lastSeen: Date.now(),
      isSelf: true,
    }),
    [nick]
  );

  // Persist local preferences only
  useEffect(() => {
    try {
      const defaultIds = new Set(DEFAULT_ROOMS.map((r) => r.id));
      const payload: StoredPrefs = {
        nick,
        palette,
        mode,
        soundEnabled,
        customRooms: rooms.filter((r) => !defaultIds.has(r.id)),
        totpEnabled,
        totpSecret,
        carbonDefaultApplied: true,
      };
      localStorage.setItem(PREFS_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [nick, palette, mode, soundEnabled, rooms, totpEnabled, totpSecret]);

  // Apply Material 3 palette and dark/light mode on document root
  useEffect(() => {
    document.documentElement.setAttribute('data-palette', palette);
    document.documentElement.setAttribute('data-mode', mode);
  }, [palette, mode]);

  const appendSystemMessage = useCallback((channelId: string, text: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: makeMessageId(),
        channelId,
        senderId: 'system',
        senderNick: 'system',
        kind: 'system',
        text,
        timestamp: Date.now(),
        transport: 'local',
      },
    ]);
  }, []);

  const announcePresence = useCallback(() => {
    transportRef.current?.broadcast({
      type: 'presence',
      peer: {
        id: selfIdRef.current,
        nick: nickRef.current,
        platform: platformRef.current,
        transport: 'tab',
        lastSeen: Date.now(),
      },
    });
    if (videoJoinedRef.current) {
      transportRef.current?.broadcast({
        type: 'video-state',
        peerId: selfIdRef.current,
        nick: nickRef.current,
        joined: true,
        camOff: videoCamOffRef.current,
        muted: videoMutedRef.current,
        timestamp: Date.now(),
      });
    }
  }, []);

  const handlePacket = useCallback(
    (packet: WirePacket, transport: PeerTransport) => {
      if (packet.type === 'presence') {
        if (packet.peer.id === selfIdRef.current) return;
        const isNew = !knownPeersRef.current.has(packet.peer.id);
        knownPeersRef.current.add(packet.peer.id);

        setRemotePeers((prev) => ({
          ...prev,
          [packet.peer.id]: {
            ...packet.peer,
            transport: transport === 'p2p' ? 'p2p' : prev[packet.peer.id]?.transport === 'p2p' ? 'p2p' : 'tab',
            lastSeen: Date.now(),
          },
        }));

        if (isNew) {
          appendSystemMessage(
            'room:general',
            `${packet.peer.nick} joined via ${transport === 'p2p' ? 'direct P2P link' : 'local tab'}.`
          );
          if (soundRef.current) playTerminalBeep('join');
          announcePresence();
        }
        return;
      }

      if (packet.type === 'goodbye') {
        knownPeersRef.current.delete(packet.peerId);
        setRemotePeers((prev) => {
          const existing = prev[packet.peerId];
          if (!existing) return prev;
          const next = { ...prev };
          delete next[packet.peerId];
          appendSystemMessage('room:general', `${existing.nick} disconnected.`);
          return next;
        });
        setVoicePeers((prev) => {
          if (!prev[packet.peerId]) return prev;
          const next = { ...prev };
          delete next[packet.peerId];
          return next;
        });
        setVideoPeers((prev) => {
          if (!prev[packet.peerId]) return prev;
          const next = { ...prev };
          delete next[packet.peerId];
          return next;
        });
        setRemoteVideoStreams((prev) => {
          const key = `tab:${packet.peerId}`;
          if (!prev[key]) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
        return;
      }

      if (packet.type === 'voice-state') {
        if (packet.peerId === selfIdRef.current) return;
        setVoicePeers((prev) => {
          if (!packet.joined) {
            if (!prev[packet.peerId]) return prev;
            const next = { ...prev };
            delete next[packet.peerId];
            return next;
          }
          return {
            ...prev,
            [packet.peerId]: {
              peerId: packet.peerId,
              nick: packet.nick,
              joined: packet.joined,
              muted: packet.muted,
              speaking: packet.speaking,
              level: packet.level,
              updatedAt: Date.now(),
            },
          };
        });
        return;
      }

      if (packet.type === 'video-state') {
        if (packet.peerId === selfIdRef.current) return;
        setVideoPeers((prev) => {
          if (!packet.joined) {
            if (!prev[packet.peerId]) return prev;
            const next = { ...prev };
            delete next[packet.peerId];
            return next;
          }
          return {
            ...prev,
            [packet.peerId]: {
              peerId: packet.peerId,
              nick: packet.nick,
              joined: packet.joined,
              camOff: packet.camOff,
              muted: packet.muted,
              updatedAt: Date.now(),
            },
          };
        });
        if (!packet.joined) {
          setRemoteVideoStreams((prev) => {
            const key = `tab:${packet.peerId}`;
            if (!prev[key]) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
          });
        }
        return;
      }

      if (packet.type === 'typing') {
        if (packet.senderId === selfIdRef.current) return;
        const channelKey = packet.channelId.startsWith('dm:')
          ? packet.channelId.slice(3) === selfIdRef.current
            ? `dm:${packet.senderId}`
            : ''
          : packet.channelId;
        if (!channelKey) return;
        setTypingUsers((prev) => ({
          ...prev,
          [channelKey]: { nick: packet.senderNick, expiresAt: Date.now() + 2600 },
        }));
        return;
      }

      if (packet.type === 'chat') {
        const incoming = packet.message;
        if (incoming.senderId === selfIdRef.current) return;
        if (incoming.targetId && incoming.targetId !== selfIdRef.current) return;

        const targetChannel = incoming.targetId ? `dm:${incoming.senderId}` : incoming.channelId;

        if (targetChannel.startsWith('room:')) {
          const roomId = targetChannel.slice(5);
          setRooms((prev) =>
            prev.some((r) => r.id === roomId) ? prev : [...prev, { id: roomId, label: roomId }]
          );
        }

        const normalized: ChatMessage = {
          ...incoming,
          channelId: targetChannel,
          transport,
        };

        setMessages((prev) => {
          if (prev.some((m) => m.id === normalized.id)) return prev;
          return [...prev, normalized];
        });

        if (targetChannel !== activeChannelRef.current) {
          setUnreadByChannel((prev) => ({
            ...prev,
            [targetChannel]: (prev[targetChannel] || 0) + 1,
          }));
        }

        if (soundRef.current) playTerminalBeep('receive');
      }
    },
    [announcePresence, appendSystemMessage]
  );

  useEffect(() => {
    const ensureAudioCtx = () => {
      if (!audioCtxRef.current) {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AC) audioCtxRef.current = new AC();
      }
      if (audioCtxRef.current?.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    };

    const handleRemoteAudio = (sourceId: string, stream: MediaStream | null) => {
      setRemoteAudioStreams((prev) => {
        if (!stream) {
          if (!prev[sourceId]) return prev;
          const next = { ...prev };
          delete next[sourceId];
          return next;
        }
        return { ...prev, [sourceId]: stream };
      });

      const old = remoteAnalysersRef.current.get(sourceId);
      if (old) {
        try {
          old.source.disconnect();
        } catch {
          // ignore
        }
        remoteAnalysersRef.current.delete(sourceId);
      }

      if (stream) {
        const ctx = ensureAudioCtx();
        if (ctx) {
          try {
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.65;
            source.connect(analyser);
            remoteAnalysersRef.current.set(sourceId, { source, analyser });
          } catch {
            // ignore
          }
        }
      }
    };

    const handleRemoteVideo = (sourceId: string, stream: MediaStream | null) => {
      setRemoteVideoStreams((prev) => {
        if (!stream) {
          if (!prev[sourceId]) return prev;
          const next = { ...prev };
          delete next[sourceId];
          return next;
        }
        return { ...prev, [sourceId]: stream };
      });
    };

    const transport = new OfflineTransport(
      selfIdRef.current,
      handlePacket,
      (connectionId, state) => {
        setP2PLinks((prev) => {
          const existing = prev[connectionId];
          if (!existing) return prev;
          if (state === 'closed') {
            const next = { ...prev };
            delete next[connectionId];
            return next;
          }
          return { ...prev, [connectionId]: { ...existing, state } };
        });
        if (state === 'connected') {
          appendSystemMessage('room:general', `Direct P2P link ${connectionId} connected.`);
          if (soundRef.current) playTerminalBeep('join');
          setTimeout(() => announcePresence(), 150);
        }
      },
      handleRemoteAudio,
      handleRemoteVideo
    );
    transportRef.current = transport;

    announcePresence();
    const hb = setInterval(announcePresence, PRESENCE_INTERVAL_MS);

    const prune = setInterval(() => {
      const now = Date.now();
      setRemotePeers((prev) => {
        let changed = false;
        const next: Record<string, PeerInfo> = {};
        for (const [id, peer] of Object.entries(prev)) {
          if (peer.transport === 'p2p' || now - peer.lastSeen < PEER_TTL_MS) {
            next[id] = peer;
          } else {
            changed = true;
            knownPeersRef.current.delete(id);
          }
        }
        return changed ? next : prev;
      });
      setTypingUsers((prev) => {
        let changed = false;
        const next: Record<string, { nick: string; expiresAt: number }> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v.expiresAt > now) next[k] = v;
          else changed = true;
        }
        return changed ? next : prev;
      });
      setVoicePeers((prev) => {
        let changed = false;
        const next: Record<string, VoicePeerState> = {};
        for (const [id, vp] of Object.entries(prev)) {
          if (id === selfIdRef.current || now - vp.updatedAt < PEER_TTL_MS) {
            next[id] = vp;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setVideoPeers((prev) => {
        let changed = false;
        const next: Record<string, VideoPeerState> = {};
        for (const [id, vp] of Object.entries(prev)) {
          if (id === selfIdRef.current || now - vp.updatedAt < PEER_TTL_MS) {
            next[id] = vp;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 2000);

    const onUnload = () => {
      if (voiceJoinedRef.current) {
        transport.broadcast({
          type: 'voice-state',
          peerId: selfIdRef.current,
          nick: nickRef.current,
          joined: false,
          muted: false,
          speaking: false,
          level: 0,
          timestamp: Date.now(),
        });
      }
      if (videoJoinedRef.current) {
        transport.broadcast({
          type: 'video-state',
          peerId: selfIdRef.current,
          nick: nickRef.current,
          joined: false,
          camOff: true,
          muted: true,
          timestamp: Date.now(),
        });
      }
      transport.broadcast({ type: 'goodbye', peerId: selfIdRef.current });
    };
    window.addEventListener('beforeunload', onUnload);

    return () => {
      clearInterval(hb);
      clearInterval(prune);
      window.removeEventListener('beforeunload', onUnload);
      onUnload();
      if (audioRafRef.current !== null) cancelAnimationFrame(audioRafRef.current);
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      localVideoStreamRef.current?.getTracks().forEach((t) => t.stop());
      localVideoStreamRef.current = null;
      remoteAnalysersRef.current.forEach(({ source }) => {
        try {
          source.disconnect();
        } catch {
          // ignore
        }
      });
      remoteAnalysersRef.current.clear();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      transport.destroy();
      transportRef.current = null;
    };
  }, [announcePresence, appendSystemMessage, handlePacket]);

  useEffect(() => {
    if (!voiceJoined && !videoJoined) return;
    const ids = new Set<string>();
    Object.values(voicePeers).forEach((v) => {
      if (v.joined && v.peerId !== selfIdRef.current && remotePeers[v.peerId]?.transport !== 'p2p') {
        ids.add(v.peerId);
      }
    });
    Object.values(videoPeers).forEach((v) => {
      if (v.joined && v.peerId !== selfIdRef.current && remotePeers[v.peerId]?.transport !== 'p2p') {
        ids.add(v.peerId);
      }
    });
    transportRef.current?.syncTabMediaPeers(Array.from(ids));
  }, [voiceJoined, videoJoined, voicePeers, videoPeers, remotePeers]);

  useEffect(() => {
    const hasRemoteStreams = Object.keys(remoteAudioStreams).length > 0;
    if (!voiceJoined && !hasRemoteStreams) {
      setVoiceLevel(0);
      if (audioRafRef.current !== null) {
        cancelAnimationFrame(audioRafRef.current);
        audioRafRef.current = null;
      }
      return;
    }

    const buf = new Uint8Array(128);
    const computeRms = (analyser: AnalyserNode): number => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const centered = (buf[i] - 128) / 128;
        sum += centered * centered;
      }
      return Math.min(1, Math.sqrt(sum / buf.length) * 3.4);
    };

    const tick = () => {
      let localLvl = 0;
      if (voiceJoinedRef.current && !voiceMutedRef.current && localAnalyserRef.current) {
        localLvl = computeRms(localAnalyserRef.current);
      }

      let remotePeak = 0;
      remoteAnalysersRef.current.forEach(({ analyser }) => {
        const lvl = computeRms(analyser);
        if (lvl > remotePeak) remotePeak = lvl;
      });

      const peak = Math.max(localLvl, remotePeak);
      setVoiceLevel((prev) => prev * 0.55 + peak * 0.45);

      if (voiceJoinedRef.current) {
        const threshold = localSpeakingRef.current ? 0.08 : 0.14;
        const speakingNow = !voiceMutedRef.current && localLvl > threshold;
        const now = Date.now();
        if (speakingNow !== localSpeakingRef.current || now - lastVoiceBroadcastRef.current > 900) {
          localSpeakingRef.current = speakingNow;
          lastVoiceBroadcastRef.current = now;
          const selfVoice: VoicePeerState = {
            peerId: selfIdRef.current,
            nick: nickRef.current,
            joined: true,
            muted: voiceMutedRef.current,
            speaking: speakingNow,
            level: localLvl,
            updatedAt: now,
          };
          setVoicePeers((prev) => ({ ...prev, [selfIdRef.current]: selfVoice }));
          transportRef.current?.broadcast({
            type: 'voice-state',
            peerId: selfVoice.peerId,
            nick: selfVoice.nick,
            joined: true,
            muted: selfVoice.muted,
            speaking: selfVoice.speaking,
            level: selfVoice.level,
            timestamp: now,
          });
        }
      }

      audioRafRef.current = requestAnimationFrame(tick);
    };

    audioRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (audioRafRef.current !== null) {
        cancelAnimationFrame(audioRafRef.current);
        audioRafRef.current = null;
      }
    };
  }, [voiceJoined, remoteAudioStreams]);

  useEffect(() => {
    announcePresence();
  }, [nick, announcePresence]);

  const allPeers = useMemo(
    () => [selfPeer, ...Object.values(remotePeers).sort((a, b) => a.nick.localeCompare(b.nick))],
    [selfPeer, remotePeers]
  );

  const activeRoomMeta = useMemo(() => {
    const nearbyCount = Math.max(0, allPeers.length - 1);
    if (activeChannel.startsWith('dm:')) {
      const targetId = activeChannel.slice(3);
      const found = allPeers.find((p) => p.id === targetId);
      const label = found ? found.nick : targetId;
      return {
        label,
        subtitle: found ? (found.transport === 'p2p' ? 'P2P' : 'Local tab') : 'Offline',
        isDm: true,
        initial: label.trim() ? label.trim()[0].toUpperCase() : '?',
      };
    }
    const roomId = activeChannel.slice(5);
    const roomObj = rooms.find((r) => r.id === roomId);
    return {
      label: roomObj ? roomObj.label : roomId,
      subtitle: `${nearbyCount} ${nearbyCount === 1 ? 'peer' : 'peers'}`,
      isDm: false,
      initial: '#',
    };
  }, [activeChannel, allPeers, rooms]);

  const selectChannel = useCallback((channelId: string) => {
    setActiveChannel(channelId);
    setUnreadByChannel((prev) => {
      if (!prev[channelId]) return prev;
      const next = { ...prev };
      delete next[channelId];
      return next;
    });
  }, []);

  const createOrJoinRoom = useCallback(
    (rawName: string) => {
      const id = sanitizeRoomName(rawName);
      if (!id) return;
      const label = id.charAt(0).toUpperCase() + id.slice(1);
      setRooms((prev) => (prev.some((r) => r.id === id) ? prev : [...prev, { id, label }]));
      selectChannel(`room:${id}`);
    },
    [selectChannel]
  );

  const sendMessage = useCallback((channelId: string, text: string) => {
    const isDm = channelId.startsWith('dm:');
    const targetId = isDm ? channelId.slice(3) : undefined;
    const msg: ChatMessage = {
      id: makeMessageId(),
      channelId,
      senderId: selfIdRef.current,
      senderNick: nickRef.current,
      targetId,
      kind: 'chat',
      text,
      timestamp: Date.now(),
      transport: 'local',
    };
    setMessages((prev) => [...prev, msg]);
    transportRef.current?.broadcast({ type: 'chat', message: msg });
    if (soundRef.current) playTerminalBeep('send');
  }, []);

  const handleUpdateNick = useCallback(
    (rawNick: string) => {
      const cleaned = rawNick.trim().slice(0, 20);
      if (!cleaned) return;
      setNick(cleaned);
      appendSystemMessage(activeChannelRef.current, `Nickname updated to ${cleaned}.`);
    },
    [appendSystemMessage]
  );

  const handleLeaveVoice = useCallback(() => {
    try {
      localSourceRef.current?.disconnect();
    } catch {
      // ignore
    }
    localSourceRef.current = null;
    localAnalyserRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    localSpeakingRef.current = false;

    transportRef.current?.setLocalAudioStream(null);
    transportRef.current?.broadcast({
      type: 'voice-state',
      peerId: selfIdRef.current,
      nick: nickRef.current,
      joined: false,
      muted: false,
      speaking: false,
      level: 0,
      timestamp: Date.now(),
    });

    setVoiceJoined(false);
    setVoiceMuted(false);
    setVoiceLevel(0);
    setVoicePeers((prev) => {
      if (!prev[selfIdRef.current]) return prev;
      const next = { ...prev };
      delete next[selfIdRef.current];
      return next;
    });
    appendSystemMessage(activeChannelRef.current, 'Left offline voice chat.');
  }, [appendSystemMessage]);

  const handleJoinVoice = useCallback(async () => {
    if (videoJoinedRef.current) {
      appendSystemMessage(
        activeChannelRef.current,
        'Video call is already active — use the mic button in the Video Call stage.'
      );
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      appendSystemMessage(activeChannelRef.current, 'Microphone API unavailable in this browser.');
      if (soundRef.current) playTerminalBeep('error');
      return;
    }
    setVoiceBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current && AC) audioCtxRef.current = new AC();
      if (audioCtxRef.current?.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }

      if (audioCtxRef.current) {
        const source = audioCtxRef.current.createMediaStreamSource(stream);
        const analyser = audioCtxRef.current.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;
        source.connect(analyser);
        localSourceRef.current = source;
        localAnalyserRef.current = analyser;
      }

      localStreamRef.current = stream;
      setVoiceMuted(false);
      setVoiceJoined(true);

      const tabIds = Object.values(remotePeersRef.current)
        .filter((p) => p.transport !== 'p2p')
        .map((p) => p.id);
      transportRef.current?.setLocalAudioStream(stream, tabIds);

      const now = Date.now();
      setVoicePeers((prev) => ({
        ...prev,
        [selfIdRef.current]: {
          peerId: selfIdRef.current,
          nick: nickRef.current,
          joined: true,
          muted: false,
          speaking: false,
          level: 0,
          updatedAt: now,
        },
      }));
      transportRef.current?.broadcast({
        type: 'voice-state',
        peerId: selfIdRef.current,
        nick: nickRef.current,
        joined: true,
        muted: false,
        speaking: false,
        level: 0,
        timestamp: now,
      });

      appendSystemMessage(
        activeChannelRef.current,
        'Joined voice chat (echo cancellation, noise suppression & auto-gain enabled).'
      );
      if (soundRef.current) playTerminalBeep('join');
    } catch (err) {
      appendSystemMessage(
        activeChannelRef.current,
        `Could not start microphone: ${err instanceof Error ? err.message : 'permission denied'}.`
      );
      if (soundRef.current) playTerminalBeep('error');
    } finally {
      setVoiceBusy(false);
    }
  }, [appendSystemMessage]);

  const handleToggleVoice = useCallback(() => {
    if (voiceJoinedRef.current) handleLeaveVoice();
    else handleJoinVoice().catch(() => {});
  }, [handleJoinVoice, handleLeaveVoice]);

  const handleToggleMute = useCallback(() => {
    if (!voiceJoinedRef.current || !localStreamRef.current) return;
    const nextMuted = !voiceMutedRef.current;
    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setVoiceMuted(nextMuted);
    if (nextMuted) localSpeakingRef.current = false;

    const now = Date.now();
    setVoicePeers((prev) => ({
      ...prev,
      [selfIdRef.current]: {
        peerId: selfIdRef.current,
        nick: nickRef.current,
        joined: true,
        muted: nextMuted,
        speaking: false,
        level: 0,
        updatedAt: now,
      },
    }));
    transportRef.current?.broadcast({
      type: 'voice-state',
      peerId: selfIdRef.current,
      nick: nickRef.current,
      joined: true,
      muted: nextMuted,
      speaking: false,
      level: 0,
      timestamp: now,
    });
  }, []);

  const broadcastVideoState = useCallback((joined: boolean, camOff: boolean, muted: boolean) => {
    const now = Date.now();
    transportRef.current?.broadcast({
      type: 'video-state',
      peerId: selfIdRef.current,
      nick: nickRef.current,
      joined,
      camOff,
      muted,
      timestamp: now,
    });
  }, []);

  const handleEndVideoCall = useCallback(() => {
    const wasJoined = videoJoinedRef.current;

    if (localVideoStreamRef.current) {
      localVideoStreamRef.current.getTracks().forEach((t) => t.stop());
      localVideoStreamRef.current = null;
    }

    setLocalVideoStream(null);
    setVideoJoined(false);
    setVideoMuted(false);
    setVideoCamOff(false);
    setVideoMinimized(false);

    if (wasJoined) {
      transportRef.current?.setLocalMediaStream(null);
      broadcastVideoState(false, true, true);
      setVideoPeers((prev) => {
        if (!prev[selfIdRef.current]) return prev;
        const next = { ...prev };
        delete next[selfIdRef.current];
        return next;
      });
      appendSystemMessage(activeChannelRef.current, 'Ended video call.');
    } else {
      setRemoteVideoStreams({});
      setVideoPeers({});
    }
  }, [appendSystemMessage, broadcastVideoState]);

  const handleStartVideoCall = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      appendSystemMessage(activeChannelRef.current, 'Camera and microphone API unavailable in this browser.');
      if (soundRef.current) playTerminalBeep('error');
      return;
    }
    if (voiceJoinedRef.current) {
      handleLeaveVoice();
    }
    setVideoBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
          facingMode: videoFacingRef.current,
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      localVideoStreamRef.current = stream;
      setLocalVideoStream(stream);
      setVideoJoined(true);
      setVideoMuted(false);
      setVideoCamOff(false);
      setVideoMinimized(false);

      const tabIds = Object.values(remotePeersRef.current)
        .filter((p) => p.transport !== 'p2p')
        .map((p) => p.id);
      transportRef.current?.setLocalMediaStream(stream, tabIds);

      broadcastVideoState(true, false, false);
      appendSystemMessage(
        activeChannelRef.current,
        'Started live video call (720p · 30 fps · echo cancellation enabled).'
      );
      if (soundRef.current) playTerminalBeep('join');
    } catch (err) {
      appendSystemMessage(
        activeChannelRef.current,
        `Could not start video call: ${err instanceof Error ? err.message : 'permission denied'}.`
      );
      if (soundRef.current) playTerminalBeep('error');
    } finally {
      setVideoBusy(false);
    }
  }, [appendSystemMessage, broadcastVideoState, handleLeaveVoice]);

  const handleToggleVideoCall = useCallback(() => {
    if (videoJoinedRef.current) handleEndVideoCall();
    else handleStartVideoCall().catch(() => {});
  }, [handleEndVideoCall, handleStartVideoCall]);

  const handleToggleVideoMute = useCallback(() => {
    const stream = localVideoStreamRef.current;
    if (!videoJoinedRef.current || !stream) return;
    const nextMuted = !videoMutedRef.current;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setVideoMuted(nextMuted);
    broadcastVideoState(true, videoCamOffRef.current, nextMuted);
  }, [broadcastVideoState]);

  const handleToggleVideoCamera = useCallback(() => {
    const stream = localVideoStreamRef.current;
    if (!videoJoinedRef.current || !stream) return;
    const nextCamOff = !videoCamOffRef.current;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextCamOff;
    });
    setVideoCamOff(nextCamOff);
    broadcastVideoState(true, nextCamOff, videoMutedRef.current);
  }, [broadcastVideoState]);

  const handleFlipCamera = useCallback(async () => {
    const currentStream = localVideoStreamRef.current;
    if (!videoJoinedRef.current || !currentStream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;

    const nextFacing: 'user' | 'environment' =
      videoFacingRef.current === 'user' ? 'environment' : 'user';
    try {
      const videoOnly = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
          facingMode: { exact: nextFacing },
        },
        audio: false,
      });
      const newVideoTrack = videoOnly.getVideoTracks()[0];
      if (!newVideoTrack) {
        videoOnly.getTracks().forEach((t) => t.stop());
        throw new Error('No camera track returned');
      }
      newVideoTrack.enabled = !videoCamOffRef.current;

      const audioTracks = currentStream.getAudioTracks();
      const oldVideoTracks = currentStream.getVideoTracks();
      const nextStream = new MediaStream([newVideoTrack, ...audioTracks]);

      localVideoStreamRef.current = nextStream;
      setLocalVideoStream(nextStream);
      setVideoFacing(nextFacing);
      transportRef.current?.replaceVideoTrack(newVideoTrack);

      oldVideoTracks.forEach((t) => t.stop());
    } catch {
      appendSystemMessage(activeChannelRef.current, 'No alternate camera available on this device.');
    }
  }, [appendSystemMessage]);

  const handleSendInput = useCallback(
    (raw: string) => {
      if (!raw.startsWith('/')) {
        sendMessage(activeChannel, raw);
        return;
      }

      const [cmdRaw, ...rest] = raw.trim().split(/\s+/);
      const cmd = cmdRaw.toLowerCase();
      const arg = rest.join(' ').trim();

      if (cmd === '/help') {
        appendSystemMessage(
          activeChannel,
          'Commands: /nick <name> · /room <name> · /who · /msg <nick> <text> · /voice · /mute · /theme <carbon|emerald|blue|violet> · /mode · /clear · /export'
        );
        return;
      }
      if (cmd === '/voice') {
        handleToggleVoice();
        return;
      }
      if (cmd === '/mute') {
        if (!voiceJoinedRef.current) appendSystemMessage(activeChannel, 'Join voice first.');
        else handleToggleMute();
        return;
      }
      if (cmd === '/nick') {
        if (!arg) appendSystemMessage(activeChannel, 'Usage: /nick <name>');
        else handleUpdateNick(arg);
        return;
      }
      if (cmd === '/room' || cmd === '/join') {
        if (!arg) appendSystemMessage(activeChannel, 'Usage: /room <name>');
        else createOrJoinRoom(arg);
        return;
      }
      if (cmd === '/who') {
        const list = allPeers.map((p) => `${p.nick}${p.isSelf ? ' (you)' : ''} · ${p.transport}`).join(', ');
        appendSystemMessage(activeChannel, `Online (${allPeers.length}): ${list}`);
        return;
      }
      if (cmd === '/msg') {
        const targetNick = rest[0];
        const body = rest.slice(1).join(' ').trim();
        if (!targetNick || !body) {
          appendSystemMessage(activeChannel, 'Usage: /msg <nickname> <message>');
          return;
        }
        const peer = Object.values(remotePeers).find(
          (p) => p.nick.toLowerCase() === targetNick.toLowerCase() || p.id.toLowerCase() === targetNick.toLowerCase()
        );
        if (!peer) {
          appendSystemMessage(activeChannel, `Peer "${targetNick}" not found nearby.`);
          return;
        }
        const dmId = `dm:${peer.id}`;
        selectChannel(dmId);
        sendMessage(dmId, body);
        return;
      }
      if (cmd === '/theme') {
        if (VALID_PALETTES.includes(arg as M3Palette)) {
          setPalette(arg as M3Palette);
          appendSystemMessage(activeChannel, `Palette changed to ${arg}.`);
        } else {
          appendSystemMessage(activeChannel, 'Usage: /theme carbon | emerald | blue | violet');
        }
        return;
      }
      if (cmd === '/mode') {
        setMode((m) => (m === 'dark' ? 'light' : 'dark'));
        return;
      }
      if (cmd === '/clear') {
        setMessages((prev) => prev.filter((m) => m.channelId !== activeChannel));
        return;
      }
      if (cmd === '/export') {
        setView('lan-kit');
        return;
      }

      appendSystemMessage(activeChannel, `Unknown command: ${cmd}. Type /help to see commands.`);
    },
    [
      activeChannel,
      allPeers,
      appendSystemMessage,
      createOrJoinRoom,
      handleToggleMute,
      handleToggleVoice,
      handleUpdateNick,
      remotePeers,
      selectChannel,
      sendMessage,
    ]
  );

  const handlePickFile = useCallback(
    (file: File) => {
      if (file.size > MAX_FILE_BYTES) {
        appendSystemMessage(
          activeChannel,
          `"${file.name}" (${formatBytes(file.size)}) exceeds the 2 MB offline limit.`
        );
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const isDm = activeChannel.startsWith('dm:');
        const msg: ChatMessage = {
          id: makeMessageId(),
          channelId: activeChannel,
          senderId: selfIdRef.current,
          senderNick: nickRef.current,
          targetId: isDm ? activeChannel.slice(3) : undefined,
          kind: 'file',
          text: `Shared ${file.name}`,
          file: {
            name: file.name,
            size: file.size,
            mime: file.type || 'application/octet-stream',
            dataUrl,
          },
          timestamp: Date.now(),
          transport: 'local',
        };
        setMessages((prev) => [...prev, msg]);
        transportRef.current?.broadcast({ type: 'chat', message: msg });
        if (soundRef.current) playTerminalBeep('send');
      };
      reader.readAsDataURL(file);
    },
    [activeChannel, appendSystemMessage]
  );

  const handleCreateOffer = useCallback(async (linkId: string) => {
    if (!transportRef.current) throw new Error('Transport not initialized.');
    setP2PLinks((prev) => ({ ...prev, [linkId]: { id: linkId, role: 'host', state: 'new' } }));
    return transportRef.current.createHostOffer(linkId);
  }, []);

  const handleAcceptAnswer = useCallback(async (linkId: string, answerCode: string) => {
    if (!transportRef.current) throw new Error('Transport not initialized.');
    await transportRef.current.acceptHostAnswer(linkId, answerCode);
  }, []);

  const handleCreateAnswer = useCallback(async (linkId: string, offerCode: string) => {
    if (!transportRef.current) throw new Error('Transport not initialized.');
    setP2PLinks((prev) => ({ ...prev, [linkId]: { id: linkId, role: 'guest', state: 'new' } }));
    return transportRef.current.createJoinAnswer(linkId, offerCode);
  }, []);

  const handleDisconnectLink = useCallback((linkId: string) => {
    transportRef.current?.closeP2P(linkId);
  }, []);

  const closeGuideModal = useCallback(() => {
    setShowGuideModal(false);
    try {
      localStorage.setItem(GUIDE_SEEN_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  function openNewTab() {
    const a = document.createElement('a');
    a.href = window.location.href;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function handleScannedQr(raw: string) {
    if (raw.startsWith('phosphor-lan://connect?')) {
      try {
        const url = new URL(raw);
        const peerId = url.searchParams.get('id');
        const peerNick = url.searchParams.get('nick') || peerId || 'Peer';
        if (peerId && peerId !== selfIdRef.current) {
          setRemotePeers((prev) => ({
            ...prev,
            [peerId]: prev[peerId] || {
              id: peerId,
              nick: peerNick,
              platform: url.searchParams.get('platform') || 'Device',
              transport: 'p2p',
              lastSeen: Date.now(),
            },
          }));
          selectChannel(`dm:${peerId}`);
          setView('terminal');
          appendSystemMessage(
            `dm:${peerId}`,
            `Added ${peerNick} (${peerId}) from QR code. Use Direct Link to establish a live P2P tunnel if on separate devices.`
          );
          return;
        }
      } catch {
        // Fall through to Direct Link offer prefill
      }
    }
    setPendingOfferCode(raw);
    setView('direct-link');
  }

  if (appLocked && totpEnabled && totpSecret) {
    return (
      <TotpLockScreen
        secret={totpSecret}
        accountName={nick}
        onUnlock={() => setAppLocked(false)}
      />
    );
  }

  return (
    <div className="apple-canvas flex h-[100dvh] w-screen flex-col overflow-hidden text-[var(--md-sys-color-on-surface)]">
      {/* Floating Apple Pill Top Bar */}
      <header className="z-20 shrink-0 bg-transparent px-3 pb-0 pt-3">
        <div className="flex items-center justify-between gap-2.5 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-3">
          {/* Left Zone: Mobile Brand Pill OR Desktop Navigation Pill */}
          <div className="flex min-w-0 items-center gap-2 lg:justify-self-start">
            {/* Mobile Brand + Drawer Trigger */}
            <div className="apple-pill inline-flex h-[44px] min-w-0 shrink-0 items-center gap-2 rounded-full pl-1 pr-4 md:hidden">
              {view === 'terminal' && (
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  aria-label="Open channels and peers menu"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)]/70"
                >
                  <MenuIcon className="h-5 w-5" />
                </button>
              )}
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--md-sys-color-primary)] ${
                  view === 'terminal' ? 'hidden' : 'ml-2.5 inline-block'
                }`}
                aria-hidden="true"
              />
              <span className="truncate whitespace-nowrap text-[15px] font-semibold tracking-tight text-[var(--md-sys-color-on-surface)]">
                Phosphor LAN
              </span>
            </div>

            {/* Desktop Left Floating Navigation Pill */}
            <nav
              aria-label="Primary navigation"
              className="apple-pill hidden h-[44px] items-center gap-1 rounded-full p-1 md:flex"
            >
              {(
                [
                  { id: 'terminal', label: 'Chat' },
                  { id: 'direct-link', label: 'Direct Link' },
                  { id: 'lan-kit', label: 'LAN Kit' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`min-h-[34px] whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-all ${
                    view === item.id
                      ? 'apple-pill-active bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                      : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)]/60 hover:text-[var(--md-sys-color-on-surface)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowGuideModal(true)}
                className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-medium text-[var(--md-sys-color-on-surface-variant)] transition-all hover:bg-[var(--md-sys-color-surface-container-highest)]/60 hover:text-[var(--md-sys-color-on-surface)]"
              >
                <GuideIcon className="h-3.5 w-3.5" />
                Guide
              </button>
            </nav>
          </div>

          {/* Center Zone (Desktop): Active Chat Title Pill */}
          <div className="hidden min-w-0 lg:flex lg:justify-self-center">
            {view === 'terminal' ? (
              <div className="apple-pill inline-flex h-[44px] max-w-[320px] items-center gap-2 rounded-full pl-1.5 pr-4">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-xs font-semibold text-[var(--md-sys-color-on-primary-container)]">
                  {activeRoomMeta.isDm ? activeRoomMeta.initial : <HashIcon className="h-4 w-4" />}
                </div>
                <span className="truncate text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
                  {activeRoomMeta.label}
                </span>
                <span className="hidden shrink-0 text-xs text-[var(--md-sys-color-on-surface-variant)] xl:inline">
                  · {activeRoomMeta.subtitle}
                </span>
              </div>
            ) : (
              <div className="apple-pill inline-flex h-[44px] items-center gap-2 rounded-full px-4">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--md-sys-color-primary)]" aria-hidden="true" />
                <span className="whitespace-nowrap text-sm font-semibold text-[var(--md-sys-color-on-surface)]">
                  {view === 'direct-link' ? 'Direct Link' : 'LAN Kit'}
                </span>
              </div>
            )}
          </div>

          {/* Right Zone: Mobile Actions OR Tablet Brand OR Desktop Room Actions */}
          <div className="flex shrink-0 items-center gap-2 lg:justify-self-end">
            {/* Mobile Right Quick Actions Pill */}
            <div className="apple-pill flex shrink-0 items-center gap-0.5 rounded-full p-1 md:hidden">
              <AppearanceMenu
                palette={palette}
                mode={mode}
                soundEnabled={soundEnabled}
                onChangePalette={setPalette}
                onToggleMode={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))}
                onToggleSound={() => setSoundEnabled((v) => !v)}
                compact
              />
              <button
                type="button"
                onClick={() => setShowConnectQr(true)}
                aria-label="Connect QR"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)]/70"
              >
                <QrIcon className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setShowGuideModal(true)}
                aria-label="Quick setup guide"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)]/70"
              >
                <GuideIcon className="h-5 w-5" />
              </button>
            </div>

            {/* Tablet Brand + Appearance Pill (md only) */}
            <div className="apple-pill hidden h-[44px] items-center gap-2 rounded-full pl-4 pr-1 md:inline-flex lg:hidden">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--md-sys-color-primary)]" aria-hidden="true" />
              <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-[var(--md-sys-color-on-surface)]">
                Phosphor LAN
              </span>
              <AppearanceMenu
                palette={palette}
                mode={mode}
                soundEnabled={soundEnabled}
                onChangePalette={setPalette}
                onToggleMode={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))}
                onToggleSound={() => setSoundEnabled((v) => !v)}
                compact
              />
            </div>

            {/* Desktop Right Room Action Pill */}
            {view === 'terminal' ? (
              <div className="apple-pill hidden min-h-[44px] items-center gap-1.5 rounded-full p-1 lg:flex">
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
                  onToggleJoin={handleToggleVoice}
                  onToggleMute={handleToggleMute}
                />
                <button
                  type="button"
                  onClick={handleToggleVideoCall}
                  disabled={videoBusy}
                  aria-pressed={videoJoined}
                  title={videoJoined ? 'End video call' : 'Start live P2P video call'}
                  aria-label={videoJoined ? 'End video call' : 'Start live P2P video call'}
                  className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-all whitespace-nowrap disabled:opacity-60 ${
                    videoJoined
                      ? 'bg-[#DC2626] text-white hover:bg-[#EF4444]'
                      : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]'
                  }`}
                >
                  <VideoIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden xl:inline">
                    {videoBusy ? 'Starting...' : videoJoined ? 'End Video' : 'Video Call'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={openNewTab}
                  title="Open new local tab"
                  aria-label="Open new local tab"
                  className="inline-flex h-[34px] items-center gap-1.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] px-3 text-xs font-medium text-[var(--md-sys-color-on-surface)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)] whitespace-nowrap"
                >
                  <OpenTabIcon className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">New Tab</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMessages((prev) => prev.filter((m) => m.channelId !== activeChannel))}
                  title="Clear chat"
                  aria-label="Clear chat"
                  className="inline-flex h-[34px] items-center gap-1.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] px-3 text-xs font-medium text-[var(--md-sys-color-on-surface-variant)] transition-colors hover:bg-[var(--md-sys-color-surface-container-highest)] hover:text-[var(--md-sys-color-on-surface)] whitespace-nowrap"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">Clear</span>
                </button>
                <AppearanceMenu
                  palette={palette}
                  mode={mode}
                  soundEnabled={soundEnabled}
                  onChangePalette={setPalette}
                  onToggleMode={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))}
                  onToggleSound={() => setSoundEnabled((v) => !v)}
                />
              </div>
            ) : (
              <div className="apple-pill hidden h-[44px] items-center gap-2 rounded-full pl-4 pr-1 lg:inline-flex">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--md-sys-color-primary)]" aria-hidden="true" />
                <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-[var(--md-sys-color-on-surface)]">
                  Phosphor LAN
                </span>
                <AppearanceMenu
                  palette={palette}
                  mode={mode}
                  soundEnabled={soundEnabled}
                  onChangePalette={setPalette}
                  onToggleMode={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))}
                  onToggleSound={() => setSoundEnabled((v) => !v)}
                />
              </div>
            )}
          </div>
        </div>

        {/* Mobile Floating Segmented Pill Navigation */}
        <nav className="apple-pill mt-2 grid grid-cols-3 gap-1 rounded-full p-1 md:hidden">
          {(
            [
              { id: 'terminal', label: 'Chat' },
              { id: 'direct-link', label: 'Direct Link' },
              { id: 'lan-kit', label: 'LAN Kit' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`min-h-[36px] whitespace-nowrap rounded-full px-2 text-xs font-medium transition-all ${
                view === item.id
                  ? 'apple-pill-active bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {view === 'terminal' && (
        <TerminalView
          selfPeer={selfPeer}
          peers={allPeers}
          rooms={rooms}
          activeChannel={activeChannel}
          messages={messages}
          unreadByChannel={unreadByChannel}
          typingUsers={typingUsers}
          palette={palette}
          mode={mode}
          mobileSidebarOpen={mobileSidebarOpen}
          onCloseMobileSidebar={() => setMobileSidebarOpen(false)}
          onSelectChannel={selectChannel}
          onCreateRoom={createOrJoinRoom}
          onUpdateNick={handleUpdateNick}
          onSendInput={handleSendInput}
          onTyping={() => {
            transportRef.current?.broadcast({
              type: 'typing',
              channelId: activeChannel,
              senderId: selfIdRef.current,
              senderNick: nickRef.current,
              timestamp: Date.now(),
            });
          }}
          onPickFile={handlePickFile}
          onClearChannel={() => setMessages((prev) => prev.filter((m) => m.channelId !== activeChannel))}
          onOpenConnectQr={() => setShowConnectQr(true)}
          voiceJoined={voiceJoined}
          voiceMuted={voiceMuted}
          voiceBusy={voiceBusy}
          voiceLevel={voiceLevel}
          voicePeers={voicePeers}
          onToggleVoice={handleToggleVoice}
          onToggleMute={handleToggleMute}
          videoJoined={videoJoined}
          videoMuted={videoMuted}
          videoCamOff={videoCamOff}
          videoFacing={videoFacing}
          videoMinimized={videoMinimized}
          videoBusy={videoBusy}
          localVideoStream={localVideoStream}
          remoteVideoStreams={remoteVideoStreams}
          videoPeers={videoPeers}
          onToggleVideoCall={handleToggleVideoCall}
          onToggleVideoMute={handleToggleVideoMute}
          onToggleVideoCamera={handleToggleVideoCamera}
          onFlipCamera={handleFlipCamera}
          onToggleVideoMinimize={() => setVideoMinimized((v) => !v)}
          onStartVideoCall={() => {
            handleStartVideoCall().catch(() => {});
          }}
          onEndVideoCall={handleEndVideoCall}
          totpEnabled={totpEnabled}
          onOpenSecurity={() => setShowSecurityModal(true)}
        />
      )}

      {/* Hidden playback elements for incoming peer WebRTC audio streams */}
      <div hidden aria-hidden="true">
        {Object.entries(remoteAudioStreams).map(([sourceId, stream]) => (
          <RemoteAudioPlayer key={sourceId} stream={stream} />
        ))}
      </div>

      {view === 'direct-link' && (
        <DirectLinkView
          links={Object.values(p2pLinks)}
          initialOfferCode={pendingOfferCode}
          onClearInitialOffer={() => setPendingOfferCode('')}
          onCreateOffer={handleCreateOffer}
          onAcceptAnswer={handleAcceptAnswer}
          onCreateAnswer={handleCreateAnswer}
          onDisconnect={handleDisconnectLink}
          onGoTerminal={() => setView('terminal')}
          onOpenConnectQr={() => setShowConnectQr(true)}
        />
      )}

      {view === 'lan-kit' && <LanKitView />}

      {showSecurityModal && (
        <TotpModal
          accountName={nick}
          enabled={totpEnabled}
          secret={totpSecret}
          onEnable={(newSecret) => {
            setTotpSecret(newSecret);
            setTotpEnabled(true);
            appendSystemMessage(activeChannelRef.current, 'Optional offline 2FA app lock enabled.');
          }}
          onDisable={() => {
            setTotpEnabled(false);
            setTotpSecret('');
            setAppLocked(false);
            appendSystemMessage(activeChannelRef.current, 'Offline 2FA app lock disabled.');
          }}
          onLockNow={() => {
            setShowSecurityModal(false);
            setAppLocked(true);
          }}
          onClose={() => setShowSecurityModal(false)}
        />
      )}

      {showGuideModal && (
        <GuideModal
          onClose={closeGuideModal}
          onOpenDirectLink={() => setView('direct-link')}
          onOpenLanKit={() => setView('lan-kit')}
        />
      )}

      {showConnectQr && (
        <ConnectQrModal
          selfId={selfIdRef.current}
          selfNick={nick}
          selfPlatform={platformRef.current}
          onCreateOffer={handleCreateOffer}
          onOpenDirectLink={(scanned) => {
            if (scanned) handleScannedQr(scanned);
            else setView('direct-link');
          }}
          onClose={() => setShowConnectQr(false)}
        />
      )}
    </div>
  );
}

function RemoteAudioPlayer({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.play().catch(() => {});
    return () => {
      el.srcObject = null;
    };
  }, [stream]);

  return <audio ref={ref} autoPlay playsInline />;
}
