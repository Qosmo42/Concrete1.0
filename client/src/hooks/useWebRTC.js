import { useCallback, useEffect, useRef, useState } from 'react';
import { getSocket } from '../services/socket.js';

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

/**
 * Creates a smooth synthetic studio video stream via HTML5 Canvas so multi-user
 * WebRTC video calling works even in environments without physical webcams.
 */
export function createVirtualStudioStream(name = 'Studio User', color = '#2563EB') {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  let rafId = null;
  let stopped = false;

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const drawFrame = (time) => {
    if (stopped) return;
    const t = time * 0.0012;

    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#121722');
    grad.addColorStop(0.55, '#1B2436');
    grad.addColorStop(1, '#262F48');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < 3; i++) {
      const r = 110 + i * 52 + Math.sin(t + i) * 8;
      ctx.beginPath();
      ctx.arc(canvas.width / 2, canvas.height / 2 - 12, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(183, 240, 61, ${0.14 - i * 0.035})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2 - 12, 74, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 46px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials || 'U', canvas.width / 2, canvas.height / 2 - 10);

    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${name} · Virtual Studio Feed`, canvas.width / 2, canvas.height / 2 + 100);

    rafId = requestAnimationFrame(drawFrame);
  };

  rafId = requestAnimationFrame(drawFrame);
  const stream = canvas.captureStream(20);
  stream._stopVirtual = () => {
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    stream.getTracks().forEach((tr) => tr.stop());
  };
  return stream;
}

export function useWebRTC({
  roomCode,
  user,
  settings,
  initialConfig,
  onForceMute,
  onForceCamOff,
  onForceStopScreen,
  onWaitingQueueUpdated,
  onHostSpotlight,
  onMovedToWaiting,
  onRemovedFromRoom,
  onMeetingEnded,
}) {
  const startMicOn = initialConfig?.initialMicOn ?? true;
  const startCamOn = initialConfig?.initialCamOn ?? true;

  const [peers, setPeers] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [localStream, setLocalStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [micOn, setMicOn] = useState(startMicOn);
  const [camOn, setCamOn] = useState(startCamOn);
  const [handRaised, setHandRaised] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isDemoFeed, setIsDemoFeed] = useState(Boolean(initialConfig?.forceVirtualCam));
  const [captions, setCaptions] = useState([]);

  const pcsRef = useRef(new Map());
  const pendingIceRef = useRef(new Map());
  const localStreamRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const micOnRef = useRef(startMicOn);
  const camOnRef = useRef(startCamOn);
  const handRaisedRef = useRef(false);
  const screenSharingRef = useRef(false);

  const callbacksRef = useRef({
    onForceMute,
    onForceCamOff,
    onForceStopScreen,
    onWaitingQueueUpdated,
    onHostSpotlight,
    onMovedToWaiting,
    onRemovedFromRoom,
    onMeetingEnded,
  });
  callbacksRef.current = {
    onForceMute,
    onForceCamOff,
    onForceStopScreen,
    onWaitingQueueUpdated,
    onHostSpotlight,
    onMovedToWaiting,
    onRemovedFromRoom,
    onMeetingEnded,
  };

  const cleanupPeer = useCallback((socketId) => {
    const pc = pcsRef.current.get(socketId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      pcsRef.current.delete(socketId);
    }
    pendingIceRef.current.delete(socketId);
    setRemoteStreams((prev) => {
      if (!prev[socketId]) return prev;
      const next = { ...prev };
      delete next[socketId];
      return next;
    });
  }, []);

  const getActiveOutgoingVideoTrack = useCallback(() => {
    if (screenSharingRef.current && screenStreamRef.current) {
      return screenStreamRef.current.getVideoTracks()[0] || null;
    }
    return cameraStreamRef.current?.getVideoTracks()[0] || null;
  }, []);

  const createPeerConnection = useCallback(
    (targetSocketId) => {
      if (pcsRef.current.has(targetSocketId)) {
        return pcsRef.current.get(targetSocketId);
      }

      const pc = new RTCPeerConnection(ICE_CONFIG);
      pcsRef.current.set(targetSocketId, pc);

      const baseStream = cameraStreamRef.current;
      if (baseStream) {
        baseStream.getAudioTracks().forEach((track) => {
          pc.addTrack(track, baseStream);
        });
      }
      const videoTrack = getActiveOutgoingVideoTrack();
      if (videoTrack) {
        pc.addTrack(
          videoTrack,
          screenSharingRef.current && screenStreamRef.current
            ? screenStreamRef.current
            : baseStream
        );
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          getSocket()?.emit('rtc-ice-candidate', {
            targetSocketId,
            roomCode,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          setRemoteStreams((prev) => ({
            ...prev,
            [targetSocketId]: stream,
          }));
        } else {
          setRemoteStreams((prev) => {
            const existing = prev[targetSocketId] || new MediaStream();
            existing.addTrack(event.track);
            return { ...prev, [targetSocketId]: existing };
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeer(targetSocketId);
        }
      };

      return pc;
    },
    [cleanupPeer, getActiveOutgoingVideoTrack, roomCode]
  );

  // Initialize local camera/mic using Green Room device selections & fallback
  useEffect(() => {
    let cancelled = false;

    async function initMedia() {
      let stream = null;
      let virtualUsed = Boolean(initialConfig?.forceVirtualCam);

      if (!virtualUsed && navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: initialConfig?.videoDeviceId
              ? {
                  deviceId: { exact: initialConfig.videoDeviceId },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                }
              : { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: initialConfig?.audioDeviceId
              ? {
                  deviceId: { exact: initialConfig.audioDeviceId },
                  noiseSuppression: settings?.noiseSuppression ?? true,
                  echoCancellation: true,
                  autoGainControl: true,
                }
              : {
                  noiseSuppression: settings?.noiseSuppression ?? true,
                  echoCancellation: true,
                  autoGainControl: true,
                },
          });
        } catch {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              audio: initialConfig?.audioDeviceId
                ? { deviceId: { exact: initialConfig.audioDeviceId } }
                : true,
            });
            const vStream = createVirtualStudioStream(user?.name, user?.avatarColor);
            audioOnly.getAudioTracks().forEach((t) => vStream.addTrack(t));
            stream = vStream;
            virtualUsed = true;
          } catch {
            stream = createVirtualStudioStream(user?.name, user?.avatarColor);
            virtualUsed = true;
          }
        }
      } else {
        stream = createVirtualStudioStream(user?.name, user?.avatarColor);
        if (navigator.mediaDevices?.getUserMedia) {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({
              audio: initialConfig?.audioDeviceId
                ? { deviceId: { exact: initialConfig.audioDeviceId } }
                : true,
            });
            audioOnly.getAudioTracks().forEach((t) => stream.addTrack(t));
          } catch {
            // ignore
          }
        }
        virtualUsed = true;
      }

      if (cancelled) {
        stream._stopVirtual?.();
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      stream.getAudioTracks().forEach((t) => {
        t.enabled = micOnRef.current;
      });
      stream.getVideoTracks().forEach((t) => {
        t.enabled = camOnRef.current;
      });

      cameraStreamRef.current = stream;
      localStreamRef.current = stream;
      setLocalStream(stream);
      setIsDemoFeed(virtualUsed);

      for (const pc of pcsRef.current.values()) {
        const senders = pc.getSenders();
        stream.getTracks().forEach((track) => {
          const matching = senders.find((s) => s.track?.kind === track.kind);
          if (matching) {
            matching.replaceTrack(track).catch(() => {});
          } else {
            pc.addTrack(track, stream);
          }
        });
      }
    }

    initMedia();

    return () => {
      cancelled = true;
      cameraStreamRef.current?._stopVirtual?.();
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      for (const sid of Array.from(pcsRef.current.keys())) {
        cleanupPeer(sid);
      }
    };
  }, [
    user?.name,
    user?.avatarColor,
    initialConfig?.audioDeviceId,
    initialConfig?.videoDeviceId,
    initialConfig?.forceVirtualCam,
    cleanupPeer,
  ]);

  useEffect(() => {
    const audioTrack = cameraStreamRef.current?.getAudioTracks()[0];
    if (audioTrack?.applyConstraints) {
      audioTrack
        .applyConstraints({
          noiseSuppression: Boolean(settings?.noiseSuppression),
          echoCancellation: true,
        })
        .catch(() => {});
    }
  }, [settings?.noiseSuppression]);

  const stopScreenShare = useCallback(async () => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    screenSharingRef.current = false;
    setScreenStream(null);
    setIsScreenSharing(false);

    const camTrack = cameraStreamRef.current?.getVideoTracks()[0];
    if (camTrack) {
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(camTrack).catch(() => {});
        }
      }
    }
    getSocket()?.emit('media-state', { roomCode, screenSharing: false });
  }, [roomCode]);

  // Socket.io Room Join, WebRTC Signaling & Host Control Enforcement Handlers
  useEffect(() => {
    const sock = getSocket();
    if (!sock || !roomCode) return;

    const flushIce = async (socketId, pc) => {
      const queue = pendingIceRef.current.get(socketId) || [];
      pendingIceRef.current.delete(socketId);
      for (const cand of queue) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore
        }
      }
    };

    const onRoomPeers = async ({ peers: existingPeers }) => {
      setPeers(existingPeers || []);
      for (const peer of existingPeers || []) {
        const pc = createPeerConnection(peer.socketId);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sock.emit('rtc-offer', {
            targetSocketId: peer.socketId,
            roomCode,
            sdp: pc.localDescription,
          });
        } catch (err) {
          console.error('[WebRTC] Offer failed:', err);
        }
      }
    };

    const onPeerJoined = ({ peer }) => {
      setPeers((prev) => {
        if (prev.some((p) => p.socketId === peer.socketId)) return prev;
        return [...prev, peer];
      });
      createPeerConnection(peer.socketId);
    };

    const onPeerLeft = ({ socketId }) => {
      setPeers((prev) => prev.filter((p) => p.socketId !== socketId));
      cleanupPeer(socketId);
    };

    const onRtcOffer = async ({ fromSocketId, sdp }) => {
      const pc = createPeerConnection(fromSocketId);
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushIce(fromSocketId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sock.emit('rtc-answer', {
          targetSocketId: fromSocketId,
          roomCode,
          sdp: pc.localDescription,
        });
      } catch (err) {
        console.error('[WebRTC] Handle offer error:', err);
      }
    };

    const onRtcAnswer = async ({ fromSocketId, sdp }) => {
      const pc = pcsRef.current.get(fromSocketId);
      if (!pc) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushIce(fromSocketId, pc);
      } catch (err) {
        console.error('[WebRTC] Handle answer error:', err);
      }
    };

    const onIceCandidate = async ({ fromSocketId, candidate }) => {
      const pc = pcsRef.current.get(fromSocketId);
      if (!pc || !pc.remoteDescription) {
        const list = pendingIceRef.current.get(fromSocketId) || [];
        list.push(candidate);
        pendingIceRef.current.set(fromSocketId, list);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore
      }
    };

    const onPeerMediaState = ({ socketId, ...state }) => {
      setPeers((prev) =>
        prev.map((p) => (p.socketId === socketId ? { ...p, ...state } : p))
      );
    };

    const onLiveCaption = (cap) => {
      setCaptions((prev) => [...prev.slice(-4), cap]);
    };

    const handleForceMute = ({ byName }) => {
      micOnRef.current = false;
      setMicOn(false);
      cameraStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
      callbacksRef.current.onForceMute?.(byName);
    };

    const handleForceCamOff = ({ byName }) => {
      camOnRef.current = false;
      setCamOn(false);
      cameraStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = false;
      });
      callbacksRef.current.onForceCamOff?.(byName);
    };

    const handleForceStopScreen = ({ byName }) => {
      stopScreenShare();
      callbacksRef.current.onForceStopScreen?.(byName);
    };

    const handleForceLowerHand = () => {
      handRaisedRef.current = false;
      setHandRaised(false);
    };

    const handleWaitingUpdated = ({ waiting }) => {
      callbacksRef.current.onWaitingQueueUpdated?.(waiting || []);
    };

    const handleHostSpotlight = (payload) => {
      callbacksRef.current.onHostSpotlight?.(payload);
    };

    const handleMovedToWaiting = (payload) => {
      callbacksRef.current.onMovedToWaiting?.(payload);
    };

    const handleRemovedFromRoom = (payload) => {
      callbacksRef.current.onRemovedFromRoom?.(payload);
    };

    const handleMeetingEnded = (payload) => {
      callbacksRef.current.onMeetingEnded?.(payload);
    };

    sock.on('room-peers', onRoomPeers);
    sock.on('peer-joined', onPeerJoined);
    sock.on('peer-left', onPeerLeft);
    sock.on('rtc-offer', onRtcOffer);
    sock.on('rtc-answer', onRtcAnswer);
    sock.on('rtc-ice-candidate', onIceCandidate);
    sock.on('peer-media-state', onPeerMediaState);
    sock.on('live-caption', onLiveCaption);
    sock.on('force-mute', handleForceMute);
    sock.on('force-cam-off', handleForceCamOff);
    sock.on('force-stop-screen', handleForceStopScreen);
    sock.on('force-lower-hand', handleForceLowerHand);
    sock.on('waiting-room-updated', handleWaitingUpdated);
    sock.on('host-spotlight-updated', handleHostSpotlight);
    sock.on('moved-to-waiting', handleMovedToWaiting);
    sock.on('removed-from-room', handleRemovedFromRoom);
    sock.on('meeting-ended', handleMeetingEnded);

    sock.emit('join-room', {
      roomCode,
      mediaState: {
        micOn: micOnRef.current,
        camOn: camOnRef.current,
        screenSharing: screenSharingRef.current,
        isDemoFeed,
      },
    });

    return () => {
      sock.emit('leave-room');
      sock.off('room-peers', onRoomPeers);
      sock.off('peer-joined', onPeerJoined);
      sock.off('peer-left', onPeerLeft);
      sock.off('rtc-offer', onRtcOffer);
      sock.off('rtc-answer', onRtcAnswer);
      sock.off('rtc-ice-candidate', onIceCandidate);
      sock.off('peer-media-state', onPeerMediaState);
      sock.off('live-caption', onLiveCaption);
      sock.off('force-mute', handleForceMute);
      sock.off('force-cam-off', handleForceCamOff);
      sock.off('force-stop-screen', handleForceStopScreen);
      sock.off('force-lower-hand', handleForceLowerHand);
      sock.off('waiting-room-updated', handleWaitingUpdated);
      sock.off('host-spotlight-updated', handleHostSpotlight);
      sock.off('moved-to-waiting', handleMovedToWaiting);
      sock.off('removed-from-room', handleRemovedFromRoom);
      sock.off('meeting-ended', handleMeetingEnded);
    };
  }, [roomCode, createPeerConnection, cleanupPeer, stopScreenShare]);

  // Web Speech API live captioning when Auto Subtitles enabled
  useEffect(() => {
    if (!settings?.autoSubtitles || !roomCode) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    let stopped = false;
    const recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
      const latest = event.results[event.results.length - 1];
      if (latest && latest.isFinal) {
        const transcript = latest[0]?.transcript?.trim();
        if (transcript) {
          getSocket()?.emit('live-caption', { roomCode, text: transcript });
        }
      }
    };

    recognition.onend = () => {
      if (!stopped) {
        try {
          recognition.start();
        } catch {
          // ignore
        }
      }
    };

    try {
      recognition.start();
    } catch {
      // ignore
    }

    return () => {
      stopped = true;
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    };
  }, [settings?.autoSubtitles, roomCode]);

  const toggleMic = useCallback(() => {
    const next = !micOnRef.current;
    micOnRef.current = next;
    setMicOn(next);
    cameraStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    getSocket()?.emit('media-state', { roomCode, micOn: next });
  }, [roomCode]);

  const toggleCam = useCallback(() => {
    const next = !camOnRef.current;
    camOnRef.current = next;
    setCamOn(next);
    cameraStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    getSocket()?.emit('media-state', { roomCode, camOn: next });
  }, [roomCode]);

  const toggleHand = useCallback(() => {
    const next = !handRaisedRef.current;
    handRaisedRef.current = next;
    setHandRaised(next);
    getSocket()?.emit('media-state', { roomCode, handRaised: next });
  }, [roomCode]);

  const switchToVirtualCam = useCallback(async () => {
    const vStream = createVirtualStudioStream(user?.name, user?.avatarColor);
    const oldAudio = cameraStreamRef.current?.getAudioTracks() || [];
    oldAudio.forEach((t) => vStream.addTrack(t));
    const oldVideo = cameraStreamRef.current?.getVideoTracks() || [];
    oldVideo.forEach((t) => t.stop());
    cameraStreamRef.current?._stopVirtual?.();

    cameraStreamRef.current = vStream;
    localStreamRef.current = vStream;
    setLocalStream(vStream);
    setIsDemoFeed(true);
    camOnRef.current = true;
    setCamOn(true);

    const newVideoTrack = vStream.getVideoTracks()[0];
    if (newVideoTrack && !screenSharingRef.current) {
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(newVideoTrack).catch(() => {});
        }
      }
    }
    getSocket()?.emit('media-state', { roomCode, camOn: true, isDemoFeed: true });
  }, [roomCode, user?.name, user?.avatarColor]);

  const startScreenShare = useCallback(async () => {
    if (screenSharingRef.current) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Screen sharing is not supported in this browser context');
    }
    const dispStream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always' },
      audio: false,
    });
    const screenTrack = dispStream.getVideoTracks()[0];
    screenTrack.onended = () => {
      stopScreenShare();
    };

    screenStreamRef.current = dispStream;
    screenSharingRef.current = true;
    setScreenStream(dispStream);
    setIsScreenSharing(true);

    for (const pc of pcsRef.current.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(screenTrack).catch(() => {});
      } else {
        pc.addTrack(screenTrack, dispStream);
      }
    }

    getSocket()?.emit('media-state', { roomCode, screenSharing: true });
  }, [roomCode, stopScreenShare]);

  const sendCaptionSample = useCallback(
    (text) => {
      if (!text?.trim()) return;
      getSocket()?.emit('live-caption', { roomCode, text: text.trim() });
    },
    [roomCode]
  );

  return {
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
  };
}
