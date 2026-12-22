import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  Video,
  VideoOff,
  PenTool,
  MessageSquare,
  FolderLock,
  ShieldCheck,
  MoreVertical,
  Sparkles,
  Mic,
  MicOff,
  MonitorUp,
  MonitorOff,
  PhoneOff,
  Send,
  Upload,
  Download,
  Lock,
  Copy,
  UserPlus,
  LogOut,
  Camera,
  Crown,
  Hand,
  UserCheck,
  UserX,
  Pin,
  Clock,
} from 'lucide-react';
import { api } from '../services/api.js';
import { getSocket } from '../services/socket.js';
import {
  deriveRoomKey,
  encryptText,
  decryptText,
  encryptBuffer,
  decryptBuffer,
} from '../services/crypto.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useWebRTC } from '../hooks/useWebRTC.js';
import { UserAvatar } from './Logo.jsx';
import { VideoTile } from './VideoTile.jsx';
import { WhiteboardCanvas } from './WhiteboardCanvas.jsx';
import { SecurityInspectorModal } from './SecurityInspectorModal.jsx';
import { HostControlsModal } from './HostControlsModal.jsx';

function ToggleSwitch({ checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
        checked ? 'bg-[#8B5CF6]' : 'bg-[#3B3B52]'
      }`}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function MeetingRoomView({
  roomCode,
  initialMode = 'video',
  initialConfig = null,
  onMoveToWaiting,
  onExitToDashboard,
}) {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [room, setRoom] = useState(null);
  const [settings, setSettings] = useState({
    noiseSuppression: initialConfig?.noiseSuppression ?? true,
    videoStabilization: true,
    autoSubtitles: true,
    e2eeEnforced: true,
  });
  const [hostControls, setHostControls] = useState({
    allowParticipantMic: true,
    allowParticipantCam: true,
    allowScreenShare: true,
    allowWhiteboard: true,
    allowChat: true,
  });
  const [isLocked, setIsLocked] = useState(false);
  const [waitingRoomEnabled, setWaitingRoomEnabled] = useState(false);
  const [waitingQueue, setWaitingQueue] = useState([]);
  const [coHostIds, setCoHostIds] = useState([]);

  const [summaryPoints, setSummaryPoints] = useState([
    'Discussed changing the communication tone',
    'Visual inspiration examples: Apple, Figma',
    'Design phase budget approved',
  ]);
  const [stageMode, setStageMode] = useState(initialMode);
  const [rightTab, setRightTab] = useState('participants');
  const [spotlightId, setSpotlightId] = useState('local');
  const [menuOpen, setMenuOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [hostModalOpen, setHostModalOpen] = useState(false);
  const [openPeerMenuId, setOpenPeerMenuId] = useState(null);

  const [passphrase, setPassphrase] = useState(initialConfig?.passphrase || '');
  const [roomKeyInfo, setRoomKeyInfo] = useState(null);

  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);
  const chatEndRef = useRef(null);

  const isPrimaryHost = Boolean(room && user && room.hostId === user.id);
  const isModerator = Boolean(
    isPrimaryHost || (user && coHostIds.includes(user.id))
  );

  const handleForceMute = useCallback(
    (byName) => {
      addToast(`Muted by ${byName || 'host'}`, 'info');
    },
    [addToast]
  );

  const handleForceCamOff = useCallback(
    (byName) => {
      addToast(`Camera turned off by ${byName || 'host'}`, 'info');
    },
    [addToast]
  );

  const handleForceStopScreen = useCallback(
    (byName) => {
      setStageMode('video');
      addToast(`Screen share stopped by ${byName || 'host'}`, 'info');
    },
    [addToast]
  );

  const handleWaitingQueueUpdated = useCallback((queue) => {
    setWaitingQueue(queue || []);
  }, []);

  const handleHostSpotlight = useCallback(
    ({ targetUserId, byName }) => {
      if (!targetUserId) return;
      if (targetUserId === user?.id) {
        setSpotlightId('local');
      } else {
        setSpotlightId(`user:${targetUserId}`);
      }
      setStageMode('video');
      addToast(`${byName || 'Host'} spotlighted a participant for everyone`, 'info');
    },
    [user?.id, addToast]
  );

  const handleMovedToWaiting = useCallback(
    ({ byName }) => {
      addToast(`${byName || 'Host'} moved you back to the Waiting Room`, 'info');
      onMoveToWaiting?.();
    },
    [addToast, onMoveToWaiting]
  );

  const handleRemovedFromRoom = useCallback(
    ({ byName }) => {
      addToast(`${byName || 'Host'} removed you from this meeting`, 'error');
      onExitToDashboard?.();
    },
    [addToast, onExitToDashboard]
  );

  const handleMeetingEnded = useCallback(
    ({ byName }) => {
      addToast(`${byName || 'Host'} ended the meeting for all participants`, 'info');
      onExitToDashboard?.();
    },
    [addToast, onExitToDashboard]
  );

  const {
    peers,
    remoteStreams,
    localStream,
    screenStream,
    micOn,
    camOn,
    handRaised,
    isScreenSharing,
    isDemoFeed,
    captions,
    toggleMic,
    toggleCam,
    toggleHand,
    switchToVirtualCam,
    startScreenShare,
    stopScreenShare,
    sendCaptionSample,
  } = useWebRTC({
    roomCode,
    user,
    settings,
    initialConfig,
    onForceMute: handleForceMute,
    onForceCamOff: handleForceCamOff,
    onForceStopScreen: handleForceStopScreen,
    onWaitingQueueUpdated: handleWaitingQueueUpdated,
    onHostSpotlight: handleHostSpotlight,
    onMovedToWaiting: handleMovedToWaiting,
    onRemovedFromRoom: handleRemovedFromRoom,
    onMeetingEnded: handleMeetingEnded,
  });

  useEffect(() => {
    if (typeof spotlightId === 'string' && spotlightId.startsWith('user:')) {
      const uid = spotlightId.slice(5);
      const match = peers.find((p) => p.userId === uid);
      if (match) {
        setSpotlightId(match.socketId);
      }
    }
  }, [spotlightId, peers]);

  useEffect(() => {
    let active = true;
    deriveRoomKey(roomCode, passphrase).then((info) => {
      if (active) setRoomKeyInfo(info);
    });
    return () => {
      active = false;
    };
  }, [roomCode, passphrase]);

  useEffect(() => {
    let active = true;
    async function loadRoomData() {
      try {
        const [roomData, msgData, fileData] = await Promise.all([
          api.getRoom(roomCode),
          api.getMessages(roomCode),
          api.getRoomFiles(roomCode),
        ]);
        if (!active) return;

        setRoom(roomData.room);
        if (roomData.room.settings) {
          setSettings(() => ({
            ...roomData.room.settings,
            ...(typeof initialConfig?.noiseSuppression === 'boolean'
              ? { noiseSuppression: initialConfig.noiseSuppression }
              : {}),
          }));
        }
        if (roomData.room.hostControls) setHostControls(roomData.room.hostControls);
        setIsLocked(Boolean(roomData.room.isLocked));
        setWaitingRoomEnabled(Boolean(roomData.room.waitingRoomEnabled));
        setCoHostIds(roomData.room.coHostIds || []);
        if (roomData.room.summaryPoints?.length) {
          setSummaryPoints(roomData.room.summaryPoints);
        }
        setFiles(fileData.files || []);

        const keyInfo = await deriveRoomKey(roomCode, passphrase);
        const decodedMsgs = await Promise.all(
          (msgData.messages || []).map(async (m) => {
            if (!m.isEncrypted) return { ...m, displayText: m.plaintext };
            try {
              const plain = await decryptText(keyInfo.key, m.ciphertext, m.iv);
              return { ...m, displayText: plain };
            } catch {
              return { ...m, displayText: '[Encrypted — unlock passphrase]', decryptFailed: true };
            }
          })
        );
        if (active) setMessages(decodedMsgs);
      } catch (err) {
        addToast(err.message, 'error');
      }
    }
    loadRoomData();
    return () => {
      active = false;
    };
  }, [roomCode, passphrase, initialConfig?.noiseSuppression, addToast]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || !roomKeyInfo) return;

    const onChatMessage = async (msg) => {
      if (msg.roomCode !== roomCode.toUpperCase()) return;
      let displayText = msg.plaintext || '';
      let decryptFailed = false;
      if (msg.isEncrypted) {
        try {
          displayText = await decryptText(roomKeyInfo.key, msg.ciphertext, msg.iv);
        } catch {
          displayText = '[Encrypted — unlock passphrase]';
          decryptFailed = true;
        }
      }
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, { ...msg, displayText, decryptFailed }];
      });
    };

    const onFileShared = (fileDto) => {
      if (fileDto.roomCode !== roomCode.toUpperCase()) return;
      setFiles((prev) => {
        if (prev.some((f) => f.id === fileDto.id)) return prev;
        return [fileDto, ...prev];
      });
      addToast(`${fileDto.uploaderName} shared ${fileDto.originalName}`, 'security');
    };

    const onFileDeleted = ({ id }) => {
      setFiles((prev) => prev.filter((f) => f.id !== id));
    };

    const onSettingsUpdated = ({
      settings: nextSettings,
      summaryPoints: nextSummary,
      isLocked: nextLocked,
      waitingRoomEnabled: nextWaiting,
      hostControls: nextHostControls,
      coHostIds: nextCoHosts,
    }) => {
      if (nextSettings) setSettings(nextSettings);
      if (nextSummary) setSummaryPoints(nextSummary);
      if (typeof nextLocked === 'boolean') setIsLocked(nextLocked);
      if (typeof nextWaiting === 'boolean') setWaitingRoomEnabled(nextWaiting);
      if (nextHostControls) setHostControls(nextHostControls);
      if (Array.isArray(nextCoHosts)) setCoHostIds(nextCoHosts);
    };

    sock.on('chat-message', onChatMessage);
    sock.on('file-shared', onFileShared);
    sock.on('file-deleted', onFileDeleted);
    sock.on('room-settings-updated', onSettingsUpdated);

    return () => {
      sock.off('chat-message', onChatMessage);
      sock.off('file-shared', onFileShared);
      sock.off('file-deleted', onFileDeleted);
      sock.off('room-settings-updated', onSettingsUpdated);
    };
  }, [roomCode, roomKeyInfo, addToast]);

  useEffect(() => {
    if (rightTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, rightTab]);

  useEffect(() => {
    const sharer = peers.find((p) => p.screenSharing);
    if (sharer) {
      setSpotlightId(sharer.socketId);
    } else if (peers.length > 0 && spotlightId === 'local') {
      setSpotlightId(peers[0].socketId);
    } else if (peers.length === 0 && spotlightId !== 'local') {
      setSpotlightId('local');
    }
  }, [peers, spotlightId]);

  const handleToggleSetting = async (key, value) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    try {
      await api.updateRoomSettings(roomCode, {
        ...next,
        keyFingerprint: roomKeyInfo?.fingerprint || '',
      });
      getSocket()?.emit('room-settings-updated', { roomCode, settings: next });
    } catch {
      // keep optimistic state
    }
  };

  const handleUpdateHostPolicy = async (patch) => {
    try {
      const res = await api.updateRoomSettings(roomCode, patch);
      setRoom(res.room);
      if (typeof res.room.isLocked === 'boolean') setIsLocked(res.room.isLocked);
      if (typeof res.room.waitingRoomEnabled === 'boolean') {
        setWaitingRoomEnabled(res.room.waitingRoomEnabled);
      }
      if (res.room.hostControls) setHostControls(res.room.hostControls);
      addToast('Host controls updated', 'success');
    } catch (err) {
      addToast(err.message || 'Unable to update host controls', 'error');
    }
  };

  const handleMuteAll = () => {
    getSocket()?.emit('host-mute-all', { roomCode });
    addToast('Muted all participants', 'info');
  };

  const handleLowerAllHands = () => {
    getSocket()?.emit('lower-all-hands', { roomCode });
    addToast('Lowered all raised hands', 'info');
  };

  const handleAdmitUser = (targetSocketId) => {
    getSocket()?.emit('host-admit-user', { roomCode, targetSocketId });
  };

  const handleAdmitAll = () => {
    getSocket()?.emit('host-admit-all', { roomCode });
    addToast('Admitted all waiting participants', 'success');
  };

  const handleDenyUser = (targetSocketId) => {
    getSocket()?.emit('host-deny-user', { roomCode, targetSocketId });
  };

  const handleEndMeetingForAll = () => {
    getSocket()?.emit('host-end-meeting', { roomCode });
    setHostModalOpen(false);
  };

  const handleMicClick = () => {
    if (!micOn && !isModerator && !hostControls.allowParticipantMic) {
      addToast('The host has muted participants and disabled unmuting', 'error');
      return;
    }
    toggleMic();
  };

  const handleCamClick = () => {
    if (!camOn && !isModerator && !hostControls.allowParticipantCam) {
      addToast('The host has disabled participant cameras', 'error');
      return;
    }
    toggleCam();
  };

  const handleShareScreenClick = async () => {
    if (!isScreenSharing && !isModerator && !hostControls.allowScreenShare) {
      addToast('Only hosts and co-hosts can share their screen right now', 'error');
      return;
    }
    try {
      if (isScreenSharing) {
        await stopScreenShare();
        setStageMode('video');
      } else {
        await startScreenShare();
        setStageMode('screen');
      }
    } catch (err) {
      addToast(err.message || 'Screen sharing was cancelled', 'info');
    }
  };

  const handleSendChat = async (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    if (!isModerator && !hostControls.allowChat) {
      addToast('Chat is currently paused by the host', 'error');
      return;
    }
    const text = chatInput.trim();
    setChatInput('');
    const sock = getSocket();
    if (!sock) return;

    if (settings.e2eeEnforced && roomKeyInfo?.key) {
      const { ciphertext, iv } = await encryptText(roomKeyInfo.key, text);
      sock.emit('chat-message', {
        roomCode,
        isEncrypted: true,
        ciphertext,
        iv,
        keyFingerprint: roomKeyInfo.fingerprint,
      });
    } else {
      sock.emit('chat-message', {
        roomCode,
        isEncrypted: false,
        plaintext: text,
      });
    }
  };

  const handleFileUpload = async (fileList) => {
    const file = fileList?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('roomCode', roomCode);
      formData.append('originalName', file.name);
      formData.append('originalMimeType', file.type || 'application/octet-stream');
      formData.append('originalSize', String(file.size));

      if (settings.e2eeEnforced && roomKeyInfo?.key) {
        const buf = await file.arrayBuffer();
        const { encryptedBlob, iv } = await encryptBuffer(roomKeyInfo.key, buf);
        formData.append('isEncrypted', 'true');
        formData.append('iv', iv);
        formData.append('keyFingerprint', roomKeyInfo.fingerprint);
        formData.append('file', encryptedBlob, `${file.name}.enc`);
      } else {
        formData.append('isEncrypted', 'false');
        formData.append('file', file);
      }

      await api.uploadFile(formData);
      addToast(`Shared ${settings.e2eeEnforced ? 'AES-GCM encrypted ' : ''}${file.name}`, 'security');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadFile = async (fileMeta) => {
    try {
      const raw = await api.downloadFileRaw(fileMeta.id);
      let finalBlob;
      if (raw.isEncrypted && roomKeyInfo?.key) {
        const plainBuf = await decryptBuffer(roomKeyInfo.key, raw.buffer, raw.iv);
        finalBlob = new Blob([plainBuf], { type: fileMeta.mimeType || 'application/octet-stream' });
      } else {
        finalBlob = new Blob([raw.buffer], { type: fileMeta.mimeType || 'application/octet-stream' });
      }
      const url = URL.createObjectURL(finalBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileMeta.originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      addToast('Decryption failed — set the matching room passphrase in Security', 'error');
    }
  };

  const handleRefreshSummaryAndShare = async () => {
    const recentHighlights = messages
      .filter((m) => m.displayText && !m.decryptFailed && m.type === 'text')
      .slice(-2)
      .map((m) => `${m.senderName}: ${m.displayText}`);

    const updatedPoints =
      recentHighlights.length > 0
        ? Array.from(new Set([...summaryPoints.slice(0, 2), ...recentHighlights])).slice(0, 4)
        : summaryPoints;

    setSummaryPoints(updatedPoints);
    try {
      await api.updateRoomSummary(roomCode, updatedPoints);
      getSocket()?.emit('room-settings-updated', { roomCode, summaryPoints: updatedPoints });
      await navigator.clipboard?.writeText(
        `HuddleUp Summary — ${room?.title || roomCode}\n` +
          updatedPoints.map((p) => `• ${p}`).join('\n')
      );
      addToast('Summary saved (AES-GCM at rest) & copied to clipboard', 'success');
    } catch {
      addToast('Summary saved to room', 'success');
    }
  };

  const copyInviteCode = () => {
    const inviteText = `Join my HuddleUp encrypted studio "${room?.title || roomCode}" — Room Code: ${roomCode}`;
    navigator.clipboard?.writeText(inviteText);
    addToast(`Copied room code ${roomCode}`, 'success');
  };

  const allParticipants = useMemo(() => {
    const selfEntry = {
      socketId: 'local',
      userId: user?.id,
      name: user?.name || 'You',
      handle: user?.handle || 'you',
      avatarColor: user?.avatarColor || '#8B5CF6',
      isHost: isPrimaryHost,
      isCoHost: !isPrimaryHost && coHostIds.includes(user?.id),
      micOn,
      camOn,
      handRaised,
      screenSharing: isScreenSharing,
      isLocal: true,
    };
    const sortedPeers = [...peers].sort((a, b) => Number(b.handRaised) - Number(a.handRaised));
    return [selfEntry, ...sortedPeers];
  }, [user, isPrimaryHost, coHostIds, micOn, camOn, handRaised, isScreenSharing, peers]);

  const activeSpotlightPeer =
    allParticipants.find((p) => p.socketId === spotlightId) || allParticipants[0];

  const spotlightStream = activeSpotlightPeer?.isLocal
    ? isScreenSharing && screenStream
      ? screenStream
      : localStream
    : remoteStreams[activeSpotlightPeer?.socketId];

  const formattedNow = new Date().toLocaleString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#181822] text-[#F4F4F5] flex">
      {/* Slim Left Icon Rail (#111118) */}
      <aside className="w-[72px] shrink-0 bg-[#111118] border-r border-white/10 py-5 flex flex-col items-center justify-between">
        <div className="flex flex-col items-center gap-6">
          <UserAvatar name={user?.name} color={user?.avatarColor} size="lg" online />

          <nav className="flex flex-col items-center gap-3 mt-2">
            <button
              type="button"
              onClick={onExitToDashboard}
              title="Back to Dashboard"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[#A1A1AA] hover:bg-[#21212E] hover:text-[#F4F4F5] transition-colors cursor-pointer"
            >
              <Home className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setStageMode(isScreenSharing ? 'screen' : 'video')}
              title="Video Stage"
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                stageMode === 'video' || stageMode === 'screen'
                  ? 'bg-[#8B5CF6] text-white shadow-md shadow-violet-600/30'
                  : 'text-[#A1A1AA] hover:bg-[#21212E] hover:text-[#F4F4F5]'
              }`}
            >
              <Video className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setStageMode('whiteboard')}
              title="Collaborative Whiteboard"
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                stageMode === 'whiteboard'
                  ? 'bg-[#8B5CF6] text-white shadow-md shadow-violet-600/30'
                  : 'text-[#A1A1AA] hover:bg-[#21212E] hover:text-[#F4F4F5]'
              }`}
            >
              <PenTool className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setRightTab('chat')}
              title="Encrypted Chat"
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                rightTab === 'chat'
                  ? 'bg-[#2A2A3B] text-white border border-white/15'
                  : 'text-[#A1A1AA] hover:bg-[#21212E] hover:text-[#F4F4F5]'
              }`}
            >
              <MessageSquare className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setRightTab('files')}
              title="Shared Encrypted Files"
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                rightTab === 'files'
                  ? 'bg-[#2A2A3B] text-white border border-white/15'
                  : 'text-[#A1A1AA] hover:bg-[#21212E] hover:text-[#F4F4F5]'
              }`}
            >
              <FolderLock className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setSecurityOpen(true)}
              title="Security & E2EE Keys"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[#A1A1AA] hover:bg-[#A3E635]/15 hover:text-[#A3E635] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-5 h-5" />
            </button>

            {isModerator && (
              <button
                type="button"
                onClick={() => setHostModalOpen(true)}
                title="Host Controls"
                className="relative w-11 h-11 rounded-full flex items-center justify-center bg-[#2A2A3B] text-[#A3E635] hover:bg-[#8B5CF6] hover:text-white border border-white/10 transition-colors cursor-pointer"
              >
                <Crown className="w-5 h-5" />
                {waitingQueue.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#111118]">
                    {waitingQueue.length}
                  </span>
                )}
              </button>
            )}
          </nav>
        </div>

        <button
          type="button"
          onClick={onExitToDashboard}
          title="Leave studio"
          className="w-10 h-10 rounded-full flex items-center justify-center text-[#A1A1AA] hover:bg-rose-500/15 hover:text-rose-400 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </aside>

      {/* Center Stage (#181822) */}
      <main className="flex-1 min-w-0 flex flex-col px-6 py-5 overflow-hidden huddleup-studio-bg">
        {/* Stage Header */}
        <header className="flex items-center justify-between gap-4 shrink-0">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
              <span>{formattedNow}</span>
              <span className="px-2 py-0.5 rounded-full bg-[#21212E] border border-white/10 font-mono-code text-[10px] font-semibold text-[#F4F4F5]">
                {roomCode}
              </span>
              <button
                type="button"
                onClick={() => setSecurityOpen(true)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#A3E635]/15 text-[#A3E635] text-[10px] font-semibold cursor-pointer"
              >
                <Lock className="w-2.5 h-2.5" />
                {settings.e2eeEnforced ? 'AES-256-GCM' : 'TLS'}
              </button>
              {waitingRoomEnabled && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#8B5CF6]/20 text-[#DDD6FE] text-[10px] font-semibold">
                  <Clock className="w-2.5 h-2.5" />
                  Waiting Room
                </span>
              )}
              {isLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-semibold">
                  <Lock className="w-2.5 h-2.5" />
                  Locked
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold text-[#F4F4F5] tracking-tight mt-0.5">
              {room?.title || roomCode}
            </h1>
          </div>

          <div className="flex items-center gap-2 relative">
            <div className="hidden sm:inline-flex bg-[#21212E] p-1 rounded-full border border-white/10">
              <button
                type="button"
                onClick={() => setStageMode('video')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  stageMode === 'video' ? 'bg-[#8B5CF6] text-white' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                Video
              </button>
              <button
                type="button"
                onClick={() => setStageMode('whiteboard')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  stageMode === 'whiteboard' ? 'bg-[#8B5CF6] text-white' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                Whiteboard
              </button>
            </div>

            {isModerator && (
              <button
                type="button"
                onClick={() => setHostModalOpen(true)}
                className="relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#2A2A3B] hover:bg-[#8B5CF6] border border-white/10 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Crown className="w-3.5 h-3.5 text-[#A3E635]" />
                <span className="hidden md:inline">Host Controls</span>
                {waitingQueue.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                    {waitingQueue.length}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={copyInviteCode}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#21212E] hover:bg-[#2A2A3B] border border-white/10 text-xs font-semibold text-[#F4F4F5] cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Invite
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="w-10 h-10 rounded-full border border-white/10 bg-[#21212E] hover:bg-[#2A2A3B] flex items-center justify-center text-[#F4F4F5] cursor-pointer shrink-0"
              aria-label="Room options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-12 z-30 w-56 bg-[#21212E] rounded-2xl shadow-2xl border border-white/15 p-1.5 text-xs text-[#F4F4F5]">
                <button
                  type="button"
                  onClick={() => {
                    copyInviteCode();
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Room Code ({roomCode})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    switchToVirtualCam();
                    setMenuOpen(false);
                    addToast('Switched to Virtual Studio Camera feed', 'info');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Use Virtual Studio Cam
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sendCaptionSample(
                      `${user?.name}: Let's review the whiteboard layout and approve final assets.`
                    );
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#8B5CF6]" />
                  Test Live Subtitle Stream
                </button>
                {isModerator && (
                  <button
                    type="button"
                    onClick={() => {
                      setHostModalOpen(true);
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                  >
                    <Crown className="w-3.5 h-3.5 text-[#A3E635]" />
                    Open Host Controls
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSecurityOpen(true);
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#A3E635]" />
                  Encryption &amp; Key Inspector
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Top Thumbnail Strip */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 shrink-0">
          <VideoTile
            name={user?.name}
            handle={user?.handle}
            avatarColor={user?.avatarColor}
            stream={localStream}
            isLocal
            camOn={camOn}
            micOn={micOn}
            handRaised={handRaised}
            stabilized={settings.videoStabilization}
            selected={spotlightId === 'local' && stageMode === 'video'}
            badgeText={isDemoFeed ? 'Virtual Cam' : undefined}
            onClick={() => {
              setSpotlightId('local');
              setStageMode('video');
            }}
          />

          {peers.map((peer) => (
            <VideoTile
              key={peer.socketId}
              name={peer.name}
              handle={peer.handle}
              avatarColor={peer.avatarColor}
              stream={remoteStreams[peer.socketId]}
              camOn={peer.camOn}
              micOn={peer.micOn}
              handRaised={peer.handRaised}
              isScreen={peer.screenSharing}
              stabilized={settings.videoStabilization}
              selected={spotlightId === peer.socketId && stageMode === 'video'}
              onClick={() => {
                setSpotlightId(peer.socketId);
                setStageMode(peer.screenSharing ? 'screen' : 'video');
              }}
            />
          ))}

          {peers.length === 0 && (
            <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-[20px] border border-dashed border-white/15 bg-[#21212E]/75 px-5 py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#F4F4F5]">
                  Multi-User WebRTC Mesh Ready
                </div>
                <div className="text-[11px] text-[#A1A1AA] mt-0.5">
                  Open a second browser window, sign in as another demo user (e.g. Floyd or Cara),
                  and join <span className="font-mono-code font-semibold text-[#F4F4F5]">{roomCode}</span> for live P2P video.
                </div>
              </div>
              <button
                type="button"
                onClick={copyInviteCode}
                className="px-3.5 py-2 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                Copy Code
              </button>
            </div>
          )}
        </div>

        {/* Main Large Center Stage */}
        <div className="mt-4 flex-1 min-h-0 relative rounded-[24px] overflow-hidden shadow-lg">
          {stageMode === 'whiteboard' ? (
            <WhiteboardCanvas
              roomCode={roomCode}
              aesKey={roomKeyInfo?.key}
              keyFingerprint={roomKeyInfo?.fingerprint}
              e2eeEnabled={settings.e2eeEnforced}
              readOnly={!isModerator && !hostControls.allowWhiteboard}
            />
          ) : (
            <VideoTile
              large
              name={activeSpotlightPeer?.name}
              handle={activeSpotlightPeer?.handle}
              avatarColor={activeSpotlightPeer?.avatarColor}
              stream={spotlightStream}
              isLocal={activeSpotlightPeer?.isLocal && !isScreenSharing}
              isScreen={stageMode === 'screen' || Boolean(activeSpotlightPeer?.screenSharing)}
              camOn={activeSpotlightPeer?.camOn}
              micOn={activeSpotlightPeer?.micOn}
              handRaised={activeSpotlightPeer?.handRaised}
              stabilized={settings.videoStabilization}
              badgeText={
                isScreenSharing
                  ? 'You are sharing your screen'
                  : activeSpotlightPeer?.screenSharing
                    ? `${activeSpotlightPeer.name} is sharing screen`
                    : undefined
              }
            />
          )}

          {/* Automatic Live Subtitles Pill */}
          {settings.autoSubtitles && captions.length > 0 && stageMode !== 'whiteboard' && (
            <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-20 max-w-xl px-4 py-2 rounded-2xl bg-[#111118]/90 backdrop-blur-md text-white text-xs text-center shadow-lg border border-white/10">
              <span className="text-[#A3E635] font-semibold mr-1.5">
                {captions[captions.length - 1].name}:
              </span>
              {captions[captions.length - 1].text}
            </div>
          )}

          {/* Floating Translucent Bottom Control Dock */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-2 rounded-full bg-[#111118]/90 backdrop-blur-md border border-white/15 shadow-2xl">
            <button
              type="button"
              onClick={handleMicClick}
              title={
                !micOn && !isModerator && !hostControls.allowParticipantMic
                  ? 'Muted by host'
                  : micOn
                    ? 'Mute microphone'
                    : 'Unmute microphone'
              }
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                micOn
                  ? 'bg-white/15 hover:bg-white/25 text-white'
                  : 'bg-rose-500 text-white'
              }`}
            >
              {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleCamClick}
              title={
                !camOn && !isModerator && !hostControls.allowParticipantCam
                  ? 'Camera disabled by host'
                  : camOn
                    ? 'Turn camera off'
                    : 'Turn camera on'
              }
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                camOn
                  ? 'bg-white/15 hover:bg-white/25 text-white'
                  : 'bg-rose-500 text-white'
              }`}
            >
              {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleShareScreenClick}
              title={isScreenSharing ? 'Stop screen share' : 'Share screen'}
              className={`px-3.5 h-10 rounded-full flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isScreenSharing
                  ? 'bg-[#A3E635] text-[#09090D]'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {isScreenSharing ? (
                <>
                  <MonitorOff className="w-4 h-4" />
                  <span className="hidden sm:inline">Stop Share</span>
                </>
              ) : (
                <>
                  <MonitorUp className="w-4 h-4" />
                  <span className="hidden sm:inline">Share</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setStageMode((m) => (m === 'whiteboard' ? 'video' : 'whiteboard'))
              }
              title="Toggle Whiteboard"
              className={`px-3.5 h-10 rounded-full flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                stageMode === 'whiteboard'
                  ? 'bg-[#8B5CF6] text-white'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              <PenTool className="w-4 h-4" />
              <span className="hidden sm:inline">Board</span>
            </button>

            <button
              type="button"
              onClick={toggleHand}
              title={handRaised ? 'Lower hand' : 'Raise hand'}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                handRaised
                  ? 'bg-amber-400 text-[#09090D]'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              <Hand className="w-4 h-4" />
            </button>

            {isModerator && (
              <button
                type="button"
                onClick={() => setHostModalOpen(true)}
                title="Host Controls"
                className="relative w-10 h-10 rounded-full bg-white/15 hover:bg-[#8B5CF6] text-[#A3E635] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <Crown className="w-4 h-4" />
                {waitingQueue.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {waitingQueue.length}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onExitToDashboard}
              title="Leave meeting"
              className="w-11 h-10 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      </main>

      {/* Right Docked Collaboration Panel (#21212E cards) */}
      <aside className="hidden lg:flex w-[350px] xl:w-[375px] shrink-0 flex-col gap-4 py-5 pr-5 bg-[#181822]">
        {/* Top Surface Card: Settings + AI Summary */}
        <section className="bg-[#21212E] rounded-[24px] p-5 border border-white/10 shadow-sm shrink-0">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#F4F4F5]">Settings</h2>
            {isModerator && (
              <button
                type="button"
                onClick={() => setHostModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2A2A3B] hover:bg-[#8B5CF6] text-[11px] font-semibold text-[#F4F4F5] transition-colors cursor-pointer"
              >
                <Crown className="w-3 h-3 text-[#A3E635]" />
                Host
              </button>
            )}
          </div>

          <div className="space-y-2">
            {[
              {
                key: 'noiseSuppression',
                label: 'Noise suppression',
                icon: Sparkles,
                iconColor: 'text-[#8B5CF6]',
              },
              {
                key: 'videoStabilization',
                label: 'Video stabilization',
                icon: Sparkles,
                iconColor: 'text-[#8B5CF6]',
              },
              {
                key: 'autoSubtitles',
                label: 'Automatic subtitles',
                icon: Sparkles,
                iconColor: 'text-[#8B5CF6]',
              },
              {
                key: 'e2eeEnforced',
                label: 'AES-256-GCM E2EE',
                icon: ShieldCheck,
                iconColor: 'text-[#A3E635]',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/5"
                >
                  <span className="flex items-center gap-2.5 text-xs font-medium text-[#F4F4F5]">
                    <Icon className={`w-4 h-4 ${item.iconColor}`} />
                    {item.label}
                  </span>
                  <ToggleSwitch
                    checked={Boolean(settings[item.key])}
                    onChange={(val) => handleToggleSetting(item.key, val)}
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-4 pt-3 border-t border-white/10">
            <h3 className="text-sm font-bold text-[#F4F4F5]">AI Summary</h3>
            <div className="mt-1 text-xs font-semibold text-[#A1A1AA]">Key points:</div>
            <ul className="mt-1.5 space-y-1 text-xs pl-4 list-disc">
              {summaryPoints.map((pt, idx) => (
                <li
                  key={idx}
                  className={
                    idx === summaryPoints.length - 1
                      ? 'text-[#A1A1AA]/70'
                      : 'text-[#F4F4F5]'
                  }
                >
                  {pt}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={handleRefreshSummaryAndShare}
              className="mt-4 w-full py-2.5 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs"
            >
              Save &amp; share summary
            </button>
          </div>
        </section>

        {/* Bottom Surface Card: Participants / Chat / Files */}
        <section className="bg-[#21212E] rounded-[24px] p-5 border border-white/10 shadow-sm flex-1 flex flex-col min-h-0">
          {/* Segmented Pill Switcher */}
          <div className="bg-[#2A2A3B] p-1 rounded-full flex items-center gap-1 shrink-0 border border-white/5">
            <button
              type="button"
              onClick={() => setRightTab('participants')}
              className={`flex-1 py-2 px-3 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                rightTab === 'participants'
                  ? 'bg-[#8B5CF6] text-white shadow-xs'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              Participants ({allParticipants.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('chat')}
              className={`py-2 px-3.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                rightTab === 'chat'
                  ? 'bg-[#8B5CF6] text-white shadow-xs'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setRightTab('files')}
              className={`py-2 px-3.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                rightTab === 'files'
                  ? 'bg-[#8B5CF6] text-white shadow-xs'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              Files ({files.length})
            </button>
          </div>

          {/* Tab Content */}
          <div className="mt-4 flex-1 min-h-0 flex flex-col">
            {rightTab === 'participants' && (
              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {isModerator && waitingQueue.length > 0 && (
                  <div className="p-3 rounded-2xl bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#DDD6FE]">
                        Waiting Room ({waitingQueue.length})
                      </span>
                      <button
                        type="button"
                        onClick={handleAdmitAll}
                        className="text-[10px] font-bold text-white bg-[#8B5CF6] px-2.5 py-0.5 rounded-full cursor-pointer"
                      >
                        Admit all
                      </button>
                    </div>
                    {waitingQueue.map((w) => (
                      <div
                        key={w.socketId}
                        className="flex items-center justify-between gap-2 bg-[#21212E] px-2.5 py-1.5 rounded-xl border border-white/10"
                      >
                        <span className="text-xs font-semibold text-[#F4F4F5] truncate">
                          {w.name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAdmitUser(w.socketId)}
                            title="Admit"
                            className="p-1.5 rounded-full bg-[#A3E635]/20 hover:bg-[#A3E635] text-[#A3E635] hover:text-[#09090D] transition-colors cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDenyUser(w.socketId)}
                            title="Deny"
                            className="p-1.5 rounded-full bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white transition-colors cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {allParticipants.map((p) => {
                  const pIsHost = p.isHost || p.userId === room?.hostId;
                  const pIsCoHost = !pIsHost && (p.isCoHost || coHostIds.includes(p.userId));
                  const canModerateTarget = isModerator && !p.isLocal && !pIsHost;

                  return (
                    <div
                      key={p.socketId}
                      className="flex items-center justify-between gap-2.5 relative"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          name={p.name}
                          color={p.avatarColor}
                          size="md"
                          online
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[#F4F4F5] truncate">
                              {p.name} {p.isLocal ? '(You)' : ''}
                            </span>
                            {pIsHost && (
                              <span className="px-1.5 py-0.5 rounded-full bg-[#111118] border border-white/10 text-[#A3E635] text-[9px] font-bold">
                                Host
                              </span>
                            )}
                            {pIsCoHost && (
                              <span className="px-1.5 py-0.5 rounded-full bg-[#8B5CF6]/20 text-[#DDD6FE] text-[9px] font-bold">
                                Co-Host
                              </span>
                            )}
                            {p.handRaised && (
                              <Hand className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-[#A1A1AA] truncate">
                            @{p.handle}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-[#F4F4F5] shrink-0">
                        {p.micOn ? (
                          <Mic className="w-4 h-4 text-[#F4F4F5]" />
                        ) : (
                          <MicOff className="w-4 h-4 text-[#A1A1AA]/60" />
                        )}
                        {p.camOn ? (
                          <Video className="w-4 h-4 text-[#F4F4F5]" />
                        ) : (
                          <VideoOff className="w-4 h-4 text-[#A1A1AA]/60" />
                        )}

                        {canModerateTarget && (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenPeerMenuId((curr) =>
                                curr === p.socketId ? null : p.socketId
                              )
                            }
                            className="p-1 rounded-full hover:bg-[#2A2A3B] text-[#A1A1AA] cursor-pointer"
                            title="Participant host controls"
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {openPeerMenuId === p.socketId && canModerateTarget && (
                        <div className="absolute right-0 top-9 z-30 w-48 bg-[#111118] rounded-2xl shadow-2xl border border-white/15 p-1.5 text-[11px] text-[#F4F4F5]">
                          <button
                            type="button"
                            onClick={() => {
                              getSocket()?.emit('host-mute-peer', {
                                roomCode,
                                targetSocketId: p.socketId,
                              });
                              setOpenPeerMenuId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                          >
                            <MicOff className="w-3.5 h-3.5" />
                            Mute Participant
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              getSocket()?.emit('host-stop-cam', {
                                roomCode,
                                targetSocketId: p.socketId,
                              });
                              setOpenPeerMenuId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                          >
                            <VideoOff className="w-3.5 h-3.5" />
                            Stop Video
                          </button>
                          {p.screenSharing && (
                            <button
                              type="button"
                              onClick={() => {
                                getSocket()?.emit('host-stop-screen', {
                                  roomCode,
                                  targetSocketId: p.socketId,
                                });
                                setOpenPeerMenuId(null);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                            >
                              <MonitorOff className="w-3.5 h-3.5" />
                              Stop Screen Share
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              getSocket()?.emit('host-spotlight', {
                                roomCode,
                                targetSocketId: p.socketId,
                                targetUserId: p.userId,
                              });
                              setOpenPeerMenuId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                          >
                            <Pin className="w-3.5 h-3.5" />
                            Spotlight for All
                          </button>
                          {isPrimaryHost && (
                            <button
                              type="button"
                              onClick={() => {
                                getSocket()?.emit('host-set-cohost', {
                                  roomCode,
                                  targetUserId: p.userId,
                                  makeCoHost: !pIsCoHost,
                                });
                                setOpenPeerMenuId(null);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                            >
                              <Crown className="w-3.5 h-3.5 text-[#A3E635]" />
                              {pIsCoHost ? 'Remove Co-Host' : 'Make Co-Host'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              getSocket()?.emit('host-move-to-waiting', {
                                roomCode,
                                targetSocketId: p.socketId,
                              });
                              setOpenPeerMenuId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-[#2A2A3B] text-left font-medium cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            Move to Waiting Room
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              getSocket()?.emit('host-remove-peer', {
                                roomCode,
                                targetSocketId: p.socketId,
                              });
                              setOpenPeerMenuId(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-rose-500/20 text-rose-400 text-left font-semibold cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            Remove from Meeting
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {rightTab === 'chat' && (
              <>
                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                  {messages.length === 0 && (
                    <div className="text-xs text-[#A1A1AA] text-center py-8">
                      No messages yet. Messages are encrypted with AES-256-GCM.
                    </div>
                  )}
                  {messages.map((m) => (
                    <div key={m.id} className="bg-[#2A2A3B] rounded-2xl px-3 py-2 border border-white/5">
                      <div className="flex items-center justify-between gap-2 text-[10px] text-[#A1A1AA]">
                        <span className="font-bold text-[#F4F4F5]">{m.senderName}</span>
                        {m.isEncrypted && (
                          <span className="inline-flex items-center gap-0.5 text-[#A3E635] font-semibold">
                            <Lock className="w-2.5 h-2.5" />
                            E2EE
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#F4F4F5] break-words">
                        {m.displayText}
                      </p>
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>

                {!isModerator && !hostControls.allowChat ? (
                  <div className="mt-3 px-3.5 py-2.5 rounded-full bg-[#2A2A3B] text-[11px] text-[#A1A1AA] text-center font-medium">
                    Chat is paused by the meeting host
                  </div>
                ) : (
                  <form onSubmit={handleSendChat} className="mt-3 flex gap-1.5">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Message room..."
                      className="flex-1 px-3.5 py-2 rounded-full bg-[#2A2A3B] border border-white/10 text-xs text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim()}
                      className="p-2 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white disabled:opacity-40 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}
              </>
            )}

            {rightTab === 'files' && (
              <div className="flex-1 flex flex-col min-h-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e.target.files)}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFileUpload(e.dataTransfer.files);
                  }}
                  className="w-full py-3 px-4 rounded-2xl border border-dashed border-[#8B5CF6]/50 bg-[#8B5CF6]/15 hover:bg-[#8B5CF6]/25 text-[#DDD6FE] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer shrink-0"
                >
                  <Upload className="w-4 h-4" />
                  {uploading
                    ? 'Encrypting & uploading...'
                    : 'Upload or Drop File (AES-256-GCM)'}
                </button>

                <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
                  {files.length === 0 && (
                    <div className="text-xs text-[#A1A1AA] text-center py-6">
                      Shared files are encrypted in your browser before upload.
                    </div>
                  )}
                  {files.map((f) => (
                    <div
                      key={f.id}
                      className="p-2.5 rounded-2xl bg-[#2A2A3B] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#F4F4F5] truncate">
                          {f.originalName}
                        </div>
                        <div className="text-[10px] text-[#A1A1AA]">
                          {f.uploaderName} · {(f.size / 1024).toFixed(1)} KB
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadFile(f)}
                        className="p-2 rounded-full bg-[#181822] hover:bg-[#8B5CF6] border border-white/10 text-[#F4F4F5] transition-colors cursor-pointer shrink-0"
                        title="Decrypt & Download"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </aside>

      <SecurityInspectorModal
        open={securityOpen}
        onClose={() => setSecurityOpen(false)}
        roomCode={roomCode}
        roomKeyFingerprint={roomKeyInfo?.fingerprint}
        passphrase={passphrase}
        onApplyPassphrase={(nextPass) => {
          setPassphrase(nextPass);
          addToast(
            nextPass
              ? 'Custom room AES-256-GCM passphrase applied'
              : 'Reverted to workspace room key',
            'security'
          );
        }}
        peers={peers}
        e2eeEnabled={settings.e2eeEnforced}
      />

      <HostControlsModal
        open={hostModalOpen}
        onClose={() => setHostModalOpen(false)}
        roomCode={roomCode}
        isLocked={isLocked}
        waitingRoomEnabled={waitingRoomEnabled}
        hostControls={hostControls}
        waitingQueue={waitingQueue}
        onUpdatePolicy={handleUpdateHostPolicy}
        onMuteAll={handleMuteAll}
        onLowerAllHands={handleLowerAllHands}
        onAdmitAll={handleAdmitAll}
        onAdmitUser={handleAdmitUser}
        onDenyUser={handleDenyUser}
        onEndMeetingForAll={handleEndMeetingForAll}
      />
    </div>
  );
}
