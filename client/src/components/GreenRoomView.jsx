import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Clock,
  KeyRound,
  Lock,
  Mic,
  MicOff,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { api } from '../services/api.js';
import { getSocket } from '../services/socket.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { HuddleUpLogo } from './Logo.jsx';
import { VideoTile } from './VideoTile.jsx';
import { createVirtualStudioStream } from '../hooks/useWebRTC.js';

export function GreenRoomView({
  roomCode,
  initialMode = 'video',
  initialWaitingPending = false,
  onCancel,
  onEnterRoom,
}) {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [room, setRoom] = useState(null);
  const [loadingRoom, setLoadingRoom] = useState(true);
  const [previewStream, setPreviewStream] = useState(null);
  const [micOn, setMicOn] = useState(!initialWaitingPending);
  const [camOn, setCamOn] = useState(!initialWaitingPending);
  const [useVirtualCam, setUseVirtualCam] = useState(false);
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [passphrase, setPassphrase] = useState('');
  const [audioDevices, setAudioDevices] = useState([]);
  const [videoDevices, setVideoDevices] = useState([]);
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [waitingStatus, setWaitingStatus] = useState(
    initialWaitingPending ? 'pending' : 'idle'
  );
  const [deniedReason, setDeniedReason] = useState('');

  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);

  const isHost = Boolean(
    room &&
      user &&
      (room.hostId === user.id ||
        (Array.isArray(room.coHostIds) && room.coHostIds.includes(user.id)))
  );

  useEffect(() => {
    let active = true;
    async function loadRoom() {
      setLoadingRoom(true);
      try {
        const data = await api.getRoom(roomCode);
        if (!active) return;
        setRoom(data.room);
        if (typeof data.room?.settings?.noiseSuppression === 'boolean') {
          setNoiseSuppression(data.room.settings.noiseSuppression);
        }
      } catch (err) {
        addToast(err.message || 'Unable to load meeting room', 'error');
        onCancel?.();
      } finally {
        if (active) setLoadingRoom(false);
      }
    }
    loadRoom();
    return () => {
      active = false;
    };
  }, [roomCode, addToast, onCancel]);

  const stopPreviewStream = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current._stopVirtual?.();
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function setupPreview() {
      stopPreviewStream();
      let stream = null;
      let virtualFallback = useVirtualCam;

      if (!useVirtualCam && navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: selectedVideoId
              ? { deviceId: { exact: selectedVideoId }, width: { ideal: 1280 }, height: { ideal: 720 } }
              : { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: selectedAudioId
              ? {
                  deviceId: { exact: selectedAudioId },
                  noiseSuppression,
                  echoCancellation: true,
                  autoGainControl: true,
                }
              : {
                  noiseSuppression,
                  echoCancellation: true,
                  autoGainControl: true,
                },
          });
        } catch {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              audio: selectedAudioId
                ? { deviceId: { exact: selectedAudioId }, noiseSuppression }
                : { noiseSuppression },
            });
            const vStream = createVirtualStudioStream(user?.name, user?.avatarColor);
            audioOnly.getAudioTracks().forEach((t) => vStream.addTrack(t));
            stream = vStream;
            virtualFallback = true;
          } catch {
            stream = createVirtualStudioStream(user?.name, user?.avatarColor);
            virtualFallback = true;
          }
        }
      } else {
        stream = createVirtualStudioStream(user?.name, user?.avatarColor);
        if (navigator.mediaDevices?.getUserMedia) {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              audio: selectedAudioId
                ? { deviceId: { exact: selectedAudioId }, noiseSuppression }
                : { noiseSuppression },
            });
            audioOnly.getAudioTracks().forEach((t) => stream.addTrack(t));
          } catch {
            // no mic available
          }
        }
        virtualFallback = true;
      }

      if (cancelled) {
        stream._stopVirtual?.();
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      stream.getAudioTracks().forEach((t) => {
        t.enabled = micOn;
      });
      stream.getVideoTracks().forEach((t) => {
        t.enabled = camOn;
      });

      streamRef.current = stream;
      setPreviewStream(stream);
      if (virtualFallback !== useVirtualCam && virtualFallback) {
        setUseVirtualCam(true);
      }

      if (navigator.mediaDevices?.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) {
            setAudioDevices(devices.filter((d) => d.kind === 'audioinput'));
            setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
          }
        } catch {
          // ignore
        }
      }

      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack && (window.AudioContext || window.webkitAudioContext)) {
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          audioCtxRef.current = ctx;

          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (cancelled) return;
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i];
            const avg = sum / data.length;
            setMicLevel(Math.min(100, Math.round(avg * 1.8)));
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        } catch {
          // ignore
        }
      }
    }

    setupPreview();
    return () => {
      cancelled = true;
      stopPreviewStream();
    };
  }, [
    user?.name,
    user?.avatarColor,
    selectedAudioId,
    selectedVideoId,
    useVirtualCam,
    noiseSuppression,
    stopPreviewStream,
  ]);

  useEffect(() => {
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = micOn;
    });
    if (!micOn) setMicLevel(0);
  }, [micOn]);

  useEffect(() => {
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = camOn;
    });
  }, [camOn]);

  const enterStudioNow = useCallback(() => {
    stopPreviewStream();
    onEnterRoom?.({
      initialMicOn: micOn,
      initialCamOn: camOn,
      audioDeviceId: selectedAudioId || '',
      videoDeviceId: selectedVideoId || '',
      forceVirtualCam: useVirtualCam,
      passphrase,
      noiseSuppression,
      initialMode,
    });
  }, [
    stopPreviewStream,
    onEnterRoom,
    micOn,
    camOn,
    selectedAudioId,
    selectedVideoId,
    useVirtualCam,
    passphrase,
    noiseSuppression,
    initialMode,
  ]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock) return;

    const onPending = ({ roomCode: code }) => {
      if (code !== roomCode.toUpperCase()) return;
      setWaitingStatus('pending');
      setDeniedReason('');
    };

    const onAdmitted = ({ roomCode: code }) => {
      if (code !== roomCode.toUpperCase()) return;
      addToast('Admitted into the meeting studio', 'success');
      enterStudioNow();
    };

    const onDenied = ({ roomCode: code, reason }) => {
      if (code !== roomCode.toUpperCase()) return;
      setWaitingStatus('denied');
      setDeniedReason(reason || 'Entry declined by host.');
      addToast(reason || 'Entry declined by host.', 'error');
    };

    const onMeetingEnded = ({ roomCode: code }) => {
      if (code !== roomCode.toUpperCase()) return;
      addToast('The host ended this meeting', 'info');
      stopPreviewStream();
      onCancel?.();
    };

    const onSettingsUpdated = ({ isLocked, waitingRoomEnabled }) => {
      setRoom((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...(typeof isLocked === 'boolean' ? { isLocked } : {}),
          ...(typeof waitingRoomEnabled === 'boolean' ? { waitingRoomEnabled } : {}),
        };
      });
    };

    sock.on('waiting-room-pending', onPending);
    sock.on('waiting-admitted', onAdmitted);
    sock.on('waiting-denied', onDenied);
    sock.on('room-join-denied', onDenied);
    sock.on('meeting-ended', onMeetingEnded);
    sock.on('room-settings-updated', onSettingsUpdated);

    return () => {
      sock.off('waiting-room-pending', onPending);
      sock.off('waiting-admitted', onAdmitted);
      sock.off('waiting-denied', onDenied);
      sock.off('room-join-denied', onDenied);
      sock.off('meeting-ended', onMeetingEnded);
      sock.off('room-settings-updated', onSettingsUpdated);
    };
  }, [roomCode, addToast, enterStudioNow, stopPreviewStream, onCancel]);

  const handleToggleHostWaitingRoom = async (enabled) => {
    if (!isHost) return;
    try {
      const res = await api.updateRoomSettings(roomCode, {
        waitingRoomEnabled: enabled,
      });
      setRoom(res.room);
      addToast(
        enabled ? 'Waiting Room enabled for participants' : 'Waiting Room disabled',
        'info'
      );
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleJoinClick = () => {
    if (!room) return;
    if (isHost || !room.waitingRoomEnabled) {
      if (room.isLocked && !isHost) {
        setWaitingStatus('denied');
        setDeniedReason('This meeting is currently locked by the host.');
        return;
      }
      enterStudioNow();
      return;
    }

    const sock = getSocket();
    if (!sock) {
      addToast('Socket connection not ready yet', 'error');
      return;
    }
    setDeniedReason('');
    setWaitingStatus('pending');
    sock.emit('knock-room', {
      roomCode,
      mediaState: { micOn, camOn },
    });
  };

  const handleCancelWaiting = () => {
    getSocket()?.emit('cancel-knock', { roomCode });
    setWaitingStatus('idle');
  };

  const handleLeaveGreenRoom = () => {
    if (waitingStatus === 'pending') {
      getSocket()?.emit('cancel-knock', { roomCode });
    }
    stopPreviewStream();
    onCancel?.();
  };

  return (
    <div className="min-h-screen huddleup-studio-bg flex flex-col p-4 sm:p-8 text-[#F4F4F5]">
      {/* Header */}
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4">
          <HuddleUpLogo />
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#21212E] border border-white/10 text-xs font-semibold text-[#F4F4F5]">
            <span className="w-2 h-2 rounded-full bg-[#A3E635]" />
            Pre-Join Green Room
          </span>
        </div>

        <button
          type="button"
          onClick={handleLeaveGreenRoom}
          className="px-4 py-2 rounded-full bg-[#21212E] hover:bg-[#2A2A3B] border border-white/10 text-xs font-semibold text-[#F4F4F5] flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Workspace
        </button>
      </header>

      {/* Main Two-Column Green Room */}
      <div className="max-w-6xl w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: Live Camera & Audio Check */}
        <div className="lg:col-span-7 bg-[#21212E] rounded-[30px] p-5 border border-white/10 shadow-xl space-y-4">
          <div className="relative aspect-[16/10] w-full rounded-[24px] overflow-hidden bg-[#09090D]">
            <VideoTile
              large
              name={user?.name}
              handle={user?.handle}
              avatarColor={user?.avatarColor}
              stream={previewStream}
              isLocal
              camOn={camOn}
              micOn={micOn}
              badgeText={useVirtualCam ? 'Virtual Studio Cam' : 'Live Camera Preview'}
            />

            {/* Floating Green Room Media Bar */}
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-2 rounded-full bg-[#111118]/85 backdrop-blur-md border border-white/15">
              <button
                type="button"
                onClick={() => setMicOn((v) => !v)}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  micOn ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-rose-500 text-white'
                }`}
                title={micOn ? 'Mute microphone' : 'Unmute microphone'}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setCamOn((v) => !v)}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  camOn ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-rose-500 text-white'
                }`}
                title={camOn ? 'Turn camera off' : 'Turn camera on'}
              >
                {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setUseVirtualCam((v) => !v);
                  setCamOn(true);
                }}
                className={`px-3.5 h-10 rounded-full flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  useVirtualCam
                    ? 'bg-[#A3E635] text-[#09090D]'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                {useVirtualCam ? 'Virtual Cam On' : 'Virtual Cam'}
              </button>
            </div>
          </div>

          {/* Device Pickers & Mic Input Level */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-2xl bg-[#2A2A3B] border border-white/10">
              <label className="block text-[11px] font-semibold text-[#A1A1AA] mb-1">
                Microphone
              </label>
              <select
                value={selectedAudioId}
                onChange={(e) => setSelectedAudioId(e.target.value)}
                className="w-full bg-transparent text-xs font-semibold text-[#F4F4F5] focus:outline-none"
              >
                <option value="" className="bg-[#21212E]">Default System Microphone</option>
                {audioDevices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId} className="bg-[#21212E]">
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))}
              </select>
              <div className="mt-2 flex items-center gap-2">
                <Volume2 className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" />
                <div className="flex-1 h-1.5 rounded-full bg-[#181822] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#A3E635] transition-all duration-75"
                    style={{ width: `${micOn ? micLevel : 0}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#2A2A3B] border border-white/10">
              <label className="block text-[11px] font-semibold text-[#A1A1AA] mb-1">
                Camera Source
              </label>
              <select
                value={selectedVideoId}
                disabled={useVirtualCam}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                className="w-full bg-transparent text-xs font-semibold text-[#F4F4F5] focus:outline-none disabled:opacity-50"
              >
                <option value="" className="bg-[#21212E]">Default System Camera</option>
                {videoDevices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId} className="bg-[#21212E]">
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
              <div className="mt-2 text-[11px] text-[#A1A1AA]">
                {useVirtualCam
                  ? 'Streaming animated HuddleUp Virtual Studio canvas'
                  : 'WebRTC HD 720p capture ready'}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Room Info, Security & Waiting Room Admission */}
        <div className="lg:col-span-5 bg-[#21212E] rounded-[30px] p-7 border border-white/10 shadow-xl space-y-5">
          {loadingRoom ? (
            <div className="py-12 text-center text-sm text-[#A1A1AA]">
              Checking room status &amp; encryption keys...
            </div>
          ) : (
            <>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-[#2A2A3B] font-mono-code text-[11px] font-semibold text-[#F4F4F5]">
                    {room?.code}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#A3E635]/15 text-[#A3E635] text-[11px] font-semibold">
                    <Lock className="w-3 h-3" />
                    AES-256-GCM
                  </span>
                  {isHost && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#111118] border border-white/10 text-[#A3E635] text-[11px] font-semibold">
                      <ShieldCheck className="w-3 h-3" />
                      Host
                    </span>
                  )}
                </div>

                <h1 className="mt-3 text-2xl font-bold text-[#F4F4F5] tracking-tight">
                  {room?.title}
                </h1>
                <p className="mt-1 text-xs text-[#A1A1AA]">
                  {room?.hostName ? `Hosted by ${room.hostName} · ` : ''}
                  {room?.activeParticipants || 0} active in call right now
                </p>
              </div>

              {/* Pre-Join Options */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/5">
                  <span className="flex items-center gap-2 text-xs font-medium text-[#F4F4F5]">
                    <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
                    Noise suppression
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={noiseSuppression}
                    onClick={() => setNoiseSuppression((v) => !v)}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                      noiseSuppression ? 'bg-[#8B5CF6]' : 'bg-[#3B3B52]'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        noiseSuppression ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {isHost && (
                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#2A2A3B] border border-white/5">
                    <span className="flex items-center gap-2 text-xs font-medium text-[#F4F4F5]">
                      <UserCheck className="w-4 h-4 text-[#8B5CF6]" />
                      Require Waiting Room
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(room?.waitingRoomEnabled)}
                      onClick={() =>
                        handleToggleHostWaitingRoom(!room?.waitingRoomEnabled)
                      }
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                        room?.waitingRoomEnabled ? 'bg-[#8B5CF6]' : 'bg-[#3B3B52]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                          room?.waitingRoomEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                )}

                <div className="p-3 rounded-2xl bg-[#2A2A3B] border border-white/5">
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#A1A1AA] mb-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#A3E635]" />
                    Optional Zero-Knowledge Passphrase
                  </label>
                  <input
                    type="password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="Leave blank for workspace room key"
                    className="w-full px-3 py-2 rounded-xl bg-[#181822] border border-white/10 text-xs text-[#F4F4F5] placeholder-[#A1A1AA]/60 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]"
                  />
                </div>
              </div>

              {/* Waiting Room / Locked Notices */}
              {room?.isLocked && !isHost && (
                <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 font-medium">
                  This meeting is locked by the host and is not accepting new participants.
                </div>
              )}

              {deniedReason && (
                <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 font-medium">
                  {deniedReason}
                </div>
              )}

              {waitingStatus === 'pending' ? (
                <div className="p-5 rounded-2xl bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 text-center space-y-3">
                  <div className="w-11 h-11 rounded-full bg-[#8B5CF6]/20 text-[#8B5CF6] flex items-center justify-center mx-auto animate-pulse">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#F4F4F5]">
                      You&apos;re in the Waiting Room
                    </div>
                    <p className="text-xs text-[#A1A1AA] mt-1">
                      Please wait while the host admits you into{' '}
                      <span className="font-semibold text-[#F4F4F5]">{room?.title}</span>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelWaiting}
                    className="px-4 py-2 rounded-full bg-[#2A2A3B] border border-white/10 text-xs font-semibold text-[#F4F4F5] hover:bg-[#35354B] cursor-pointer"
                  >
                    Cancel Request
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 pt-1">
                  {room?.waitingRoomEnabled && !isHost && !room?.isLocked && (
                    <div className="p-3 rounded-2xl bg-[#8B5CF6]/15 border border-[#8B5CF6]/30 text-[11px] text-[#DDD6FE]">
                      Waiting Room is enabled. The host will receive a notification to admit you.
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(room?.isLocked && !isHost)}
                    onClick={handleJoinClick}
                    className="w-full py-3.5 px-5 rounded-full bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-white text-sm font-semibold transition-all shadow-sm cursor-pointer"
                  >
                    {isHost || !room?.waitingRoomEnabled
                      ? 'Join Meeting Studio'
                      : 'Ask to Join (Waiting Room)'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
