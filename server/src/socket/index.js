import { Server } from 'socket.io';
import { verifySocketToken } from '../middleware/auth.js';
import { corsOptions } from '../middleware/security.js';
import { Message } from '../models/Message.js';
import { Room } from '../models/Room.js';
import { WhiteboardDoc } from '../models/WhiteboardDoc.js';

function parseCookies(cookieHeader = '') {
  const result = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function isModerator(roomDoc, userId) {
  if (!roomDoc || !userId) return false;
  const uid = userId.toString();
  if (roomDoc.hostId?.toString() === uid) return true;
  return Array.isArray(roomDoc.coHostIds) && roomDoc.coHostIds.some((id) => id.toString() === uid);
}

export function createSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: corsOptions,
    maxHttpBufferSize: 5e6,
  });

  // Map<roomCode, Map<socketId, peerObj>>
  const roomPeers = new Map();
  // Map<roomCode, Map<socketId, waitingPeerObj>>
  const waitingQueues = new Map();
  // Map<roomCode, Set<userId>> (pre-admitted users cleared by host)
  const admittedUsers = new Map();
  // Map<userId, Set<socketId>>
  const userSockets = new Map();

  function getActivePeersMap() {
    const summary = {};
    for (const [roomCode, peers] of roomPeers.entries()) {
      summary[roomCode] = peers.size;
    }
    return summary;
  }

  function getOnlineUserIds() {
    return Array.from(userSockets.keys());
  }

  function getWaitingList(roomCode) {
    const queue = waitingQueues.get(roomCode);
    return queue ? Array.from(queue.values()) : [];
  }

  async function emitWaitingQueueToModerators(roomCode, roomDoc) {
    const peersMap = roomPeers.get(roomCode);
    if (!peersMap) return;
    const list = getWaitingList(roomCode);
    for (const [sid, peer] of peersMap.entries()) {
      if (isModerator(roomDoc, peer.userId)) {
        io.to(sid).emit('waiting-room-updated', {
          roomCode,
          waiting: list,
        });
      }
    }
  }

  function removeFromWaitingQueues(socket) {
    for (const [roomCode, queue] of waitingQueues.entries()) {
      if (queue.has(socket.id)) {
        queue.delete(socket.id);
        if (queue.size === 0) waitingQueues.delete(roomCode);
        Room.findOne({ code: roomCode })
          .then((roomDoc) => emitWaitingQueueToModerators(roomCode, roomDoc))
          .catch(() => {});
      }
    }
  }

  function leaveCurrentRooms(socket) {
    const userId = socket.user._id.toString();
    removeFromWaitingQueues(socket);
    for (const [roomCode, peers] of roomPeers.entries()) {
      if (peers.has(socket.id)) {
        peers.delete(socket.id);
        socket.leave(roomCode);
        socket.to(roomCode).emit('peer-left', {
          socketId: socket.id,
          userId,
          name: socket.user.name,
        });
        if (peers.size === 0) {
          roomPeers.delete(roomCode);
        }
      }
    }
    io.emit('workspace-presence', getActivePeersMap());
  }

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie || '');
      const token =
        socket.handshake.auth?.token || cookies.huddleup_token || null;
      const user = await verifySocketToken(token);
      socket.user = user;
      next();
    } catch {
      next(new Error('Unauthorized socket connection'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user._id.toString();
    if (!userSockets.has(userId)) {
      userSockets.set(userId, new Set());
    }
    userSockets.get(userId).add(socket.id);
    io.emit('online-users', getOnlineUserIds());

    // --- Pre-Join Green Room: Knock on Waiting Room ---
    socket.on('knock-room', async ({ roomCode, mediaState } = {}) => {
      if (!roomCode || typeof roomCode !== 'string') return;
      const normalized = roomCode.toUpperCase();
      try {
        const roomDoc = await Room.findOne({ code: normalized });
        if (!roomDoc) {
          socket.emit('room-join-denied', {
            roomCode: normalized,
            reason: 'Meeting room not found.',
          });
          return;
        }

        const mod = isModerator(roomDoc, userId);
        if (roomDoc.isLocked && !mod) {
          socket.emit('room-join-denied', {
            roomCode: normalized,
            reason: 'This meeting is locked by the host.',
          });
          return;
        }

        const alreadyAdmitted = admittedUsers.get(normalized)?.has(userId);
        if (!roomDoc.waitingRoomEnabled || mod || alreadyAdmitted) {
          socket.emit('waiting-admitted', { roomCode: normalized });
          return;
        }

        if (!waitingQueues.has(normalized)) {
          waitingQueues.set(normalized, new Map());
        }
        waitingQueues.get(normalized).set(socket.id, {
          socketId: socket.id,
          userId,
          name: socket.user.name,
          handle: socket.user.handle,
          title: socket.user.title,
          avatarColor: socket.user.avatarColor,
          micOn: mediaState?.micOn ?? true,
          camOn: mediaState?.camOn ?? true,
          requestedAt: Date.now(),
        });

        socket.emit('waiting-room-pending', {
          roomCode: normalized,
          title: roomDoc.title,
        });
        await emitWaitingQueueToModerators(normalized, roomDoc);
      } catch (err) {
        socket.emit('room-join-denied', {
          roomCode: normalized,
          reason: err.message || 'Unable to check waiting room',
        });
      }
    });

    socket.on('cancel-knock', ({ roomCode } = {}) => {
      if (!roomCode) return;
      const normalized = roomCode.toUpperCase();
      const queue = waitingQueues.get(normalized);
      if (queue && queue.has(socket.id)) {
        queue.delete(socket.id);
        if (queue.size === 0) waitingQueues.delete(normalized);
        Room.findOne({ code: normalized })
          .then((roomDoc) => emitWaitingQueueToModerators(normalized, roomDoc))
          .catch(() => {});
      }
    });

    socket.on('join-room', async ({ roomCode, mediaState } = {}) => {
      if (!roomCode || typeof roomCode !== 'string') return;
      const normalized = roomCode.toUpperCase();

      let roomDoc = null;
      try {
        roomDoc = await Room.findOne({ code: normalized });
        const mod = isModerator(roomDoc, userId);

        if (roomDoc?.isLocked && !mod) {
          socket.emit('room-join-denied', {
            roomCode: normalized,
            reason: 'This room is locked by the host.',
          });
          return;
        }

        const alreadyAdmitted = admittedUsers.get(normalized)?.has(userId);
        if (roomDoc?.waitingRoomEnabled && !mod && !alreadyAdmitted) {
          socket.emit('waiting-required', {
            roomCode: normalized,
            reason: 'Waiting room is enabled. Please request admission.',
          });
          return;
        }
      } catch {
        // continue if room check errors transiently
      }

      // Remove from waiting queue if they were queued
      const queue = waitingQueues.get(normalized);
      if (queue && queue.has(socket.id)) {
        queue.delete(socket.id);
        if (queue.size === 0) waitingQueues.delete(normalized);
      }

      // Leave previous meeting rooms if switching
      for (const [existingCode, peers] of roomPeers.entries()) {
        if (existingCode !== normalized && peers.has(socket.id)) {
          peers.delete(socket.id);
          socket.leave(existingCode);
          socket.to(existingCode).emit('peer-left', {
            socketId: socket.id,
            userId,
            name: socket.user.name,
          });
          if (peers.size === 0) roomPeers.delete(existingCode);
        }
      }

      if (!roomPeers.has(normalized)) {
        roomPeers.set(normalized, new Map());
      }
      const peersMap = roomPeers.get(normalized);

      const isHost = roomDoc?.hostId?.toString() === userId;
      const isCoHost =
        Array.isArray(roomDoc?.coHostIds) &&
        roomDoc.coHostIds.some((id) => id.toString() === userId);

      // Enforce host mic/cam restriction on join for non-moderators
      const canMic =
        isHost || isCoHost || (roomDoc?.hostControls?.allowParticipantMic ?? true);
      const canCam =
        isHost || isCoHost || (roomDoc?.hostControls?.allowParticipantCam ?? true);

      const peerInfo = {
        socketId: socket.id,
        userId,
        name: socket.user.name,
        handle: socket.user.handle,
        title: socket.user.title,
        avatarColor: socket.user.avatarColor,
        ecdhPublicKey: socket.user.ecdhPublicKey || '',
        isHost,
        isCoHost,
        micOn: canMic ? (mediaState?.micOn ?? true) : false,
        camOn: canCam ? (mediaState?.camOn ?? true) : false,
        screenSharing: mediaState?.screenSharing ?? false,
        handRaised: false,
        speaking: false,
        isDemoFeed: mediaState?.isDemoFeed ?? false,
      };

      const existingPeers = Array.from(peersMap.values()).filter(
        (p) => p.socketId !== socket.id
      );

      peersMap.set(socket.id, peerInfo);
      socket.join(normalized);

      // Tell the joiner who is already in the room (the joiner initiates WebRTC offers)
      socket.emit('room-peers', {
        roomCode: normalized,
        selfSocketId: socket.id,
        peers: existingPeers,
      });

      // If moderator, send current waiting room queue right away
      if ((isHost || isCoHost) && roomDoc) {
        socket.emit('waiting-room-updated', {
          roomCode: normalized,
          waiting: getWaitingList(normalized),
        });
      }

      // Notify existing peers
      socket.to(normalized).emit('peer-joined', {
        roomCode: normalized,
        peer: peerInfo,
      });

      if (roomDoc && (isHost || isCoHost)) {
        await emitWaitingQueueToModerators(normalized, roomDoc);
      }

      io.emit('workspace-presence', getActivePeersMap());
    });

    socket.on('leave-room', () => {
      leaveCurrentRooms(socket);
    });

    // --- Host Controls & Moderation Actions ---
    socket.on('host-admit-user', async ({ roomCode, targetSocketId } = {}) => {
      if (!roomCode || !targetSocketId) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const queue = waitingQueues.get(normalized);
      const waitingUser = queue?.get(targetSocketId);
      if (waitingUser) {
        queue.delete(targetSocketId);
        if (queue.size === 0) waitingQueues.delete(normalized);
        if (!admittedUsers.has(normalized)) admittedUsers.set(normalized, new Set());
        admittedUsers.get(normalized).add(waitingUser.userId);
        io.to(targetSocketId).emit('waiting-admitted', {
          roomCode: normalized,
          admittedBy: socket.user.name,
        });
        await emitWaitingQueueToModerators(normalized, roomDoc);
      }
    });

    socket.on('host-admit-all', async ({ roomCode } = {}) => {
      if (!roomCode) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const queue = waitingQueues.get(normalized);
      if (!queue || queue.size === 0) return;

      if (!admittedUsers.has(normalized)) admittedUsers.set(normalized, new Set());
      const admittedSet = admittedUsers.get(normalized);

      for (const [sid, wUser] of queue.entries()) {
        admittedSet.add(wUser.userId);
        io.to(sid).emit('waiting-admitted', {
          roomCode: normalized,
          admittedBy: socket.user.name,
        });
      }
      waitingQueues.delete(normalized);
      await emitWaitingQueueToModerators(normalized, roomDoc);
    });

    socket.on('host-deny-user', async ({ roomCode, targetSocketId } = {}) => {
      if (!roomCode || !targetSocketId) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const queue = waitingQueues.get(normalized);
      if (queue && queue.has(targetSocketId)) {
        queue.delete(targetSocketId);
        if (queue.size === 0) waitingQueues.delete(normalized);
        io.to(targetSocketId).emit('waiting-denied', {
          roomCode: normalized,
          reason: 'The host declined your request to join.',
        });
        await emitWaitingQueueToModerators(normalized, roomDoc);
      }
    });

    socket.on('host-mute-all', async ({ roomCode } = {}) => {
      if (!roomCode) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const peersMap = roomPeers.get(normalized);
      if (!peersMap) return;

      for (const [sid, peer] of peersMap.entries()) {
        if (!isModerator(roomDoc, peer.userId)) {
          peer.micOn = false;
          io.to(sid).emit('force-mute', {
            roomCode: normalized,
            byName: socket.user.name,
          });
          io.to(normalized).emit('peer-media-state', {
            socketId: sid,
            micOn: false,
          });
        }
      }
    });

    socket.on('host-mute-peer', async ({ roomCode, targetSocketId } = {}) => {
      if (!roomCode || !targetSocketId) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const peersMap = roomPeers.get(normalized);
      const targetPeer = peersMap?.get(targetSocketId);
      if (!targetPeer) return;

      targetPeer.micOn = false;
      io.to(targetSocketId).emit('force-mute', {
        roomCode: normalized,
        byName: socket.user.name,
      });
      io.to(normalized).emit('peer-media-state', {
        socketId: targetSocketId,
        micOn: false,
      });
    });

    socket.on('host-stop-cam', async ({ roomCode, targetSocketId } = {}) => {
      if (!roomCode || !targetSocketId) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const peersMap = roomPeers.get(normalized);
      const targetPeer = peersMap?.get(targetSocketId);
      if (!targetPeer) return;

      targetPeer.camOn = false;
      io.to(targetSocketId).emit('force-cam-off', {
        roomCode: normalized,
        byName: socket.user.name,
      });
      io.to(normalized).emit('peer-media-state', {
        socketId: targetSocketId,
        camOn: false,
      });
    });

    socket.on('host-stop-screen', async ({ roomCode, targetSocketId } = {}) => {
      if (!roomCode || !targetSocketId) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const peersMap = roomPeers.get(normalized);
      const targetPeer = peersMap?.get(targetSocketId);
      if (!targetPeer) return;

      targetPeer.screenSharing = false;
      io.to(targetSocketId).emit('force-stop-screen', {
        roomCode: normalized,
        byName: socket.user.name,
      });
      io.to(normalized).emit('peer-media-state', {
        socketId: targetSocketId,
        screenSharing: false,
      });
    });

    socket.on('host-spotlight', async ({ roomCode, targetSocketId, targetUserId } = {}) => {
      if (!roomCode) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      io.to(normalized).emit('host-spotlight-updated', {
        roomCode: normalized,
        targetSocketId: targetSocketId || null,
        targetUserId: targetUserId || null,
        byName: socket.user.name,
      });
    });

    socket.on('host-set-cohost', async ({ roomCode, targetUserId, makeCoHost } = {}) => {
      if (!roomCode || !targetUserId) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      // Only primary host can promote/demote co-hosts
      if (!roomDoc || roomDoc.hostId?.toString() !== userId) return;
      if (targetUserId === roomDoc.hostId.toString()) return;

      const currentSet = new Set((roomDoc.coHostIds || []).map((id) => id.toString()));
      if (makeCoHost) {
        currentSet.add(targetUserId);
      } else {
        currentSet.delete(targetUserId);
      }
      roomDoc.coHostIds = Array.from(currentSet);
      await roomDoc.save();

      const coHostIds = roomDoc.coHostIds.map((id) => id.toString());
      const peersMap = roomPeers.get(normalized);
      if (peersMap) {
        for (const [sid, peer] of peersMap.entries()) {
          if (peer.userId === targetUserId) {
            peer.isCoHost = Boolean(makeCoHost);
            io.to(sid).emit('peer-media-state', {
              socketId: sid,
              isCoHost: peer.isCoHost,
            });
            if (makeCoHost) {
              io.to(sid).emit('waiting-room-updated', {
                roomCode: normalized,
                waiting: getWaitingList(normalized),
              });
            }
          }
        }
      }

      io.to(normalized).emit('room-settings-updated', {
        coHostIds,
      });
    });

    socket.on('host-move-to-waiting', async ({ roomCode, targetSocketId } = {}) => {
      if (!roomCode || !targetSocketId) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const peersMap = roomPeers.get(normalized);
      const targetPeer = peersMap?.get(targetSocketId);
      if (!targetPeer || targetPeer.userId === roomDoc.hostId?.toString()) return;

      // Ensure waiting room is enabled and remove pre-admitted status
      if (!roomDoc.waitingRoomEnabled) {
        roomDoc.waitingRoomEnabled = true;
        await roomDoc.save();
        io.to(normalized).emit('room-settings-updated', {
          waitingRoomEnabled: true,
        });
      }
      admittedUsers.get(normalized)?.delete(targetPeer.userId);

      peersMap.delete(targetSocketId);
      const targetSocket = io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.leave(normalized);
      }

      if (!waitingQueues.has(normalized)) {
        waitingQueues.set(normalized, new Map());
      }
      waitingQueues.get(normalized).set(targetSocketId, {
        socketId: targetSocketId,
        userId: targetPeer.userId,
        name: targetPeer.name,
        handle: targetPeer.handle,
        title: targetPeer.title,
        avatarColor: targetPeer.avatarColor,
        micOn: false,
        camOn: false,
        requestedAt: Date.now(),
      });

      io.to(normalized).emit('peer-left', {
        socketId: targetSocketId,
        userId: targetPeer.userId,
        name: targetPeer.name,
      });
      io.to(targetSocketId).emit('moved-to-waiting', {
        roomCode: normalized,
        byName: socket.user.name,
      });

      await emitWaitingQueueToModerators(normalized, roomDoc);
      io.emit('workspace-presence', getActivePeersMap());
    });

    socket.on('host-remove-peer', async ({ roomCode, targetSocketId } = {}) => {
      if (!roomCode || !targetSocketId) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const peersMap = roomPeers.get(normalized);
      const targetPeer = peersMap?.get(targetSocketId);
      if (!targetPeer || targetPeer.userId === roomDoc.hostId?.toString()) return;

      admittedUsers.get(normalized)?.delete(targetPeer.userId);
      peersMap.delete(targetSocketId);
      const targetSocket = io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.leave(normalized);
      }

      io.to(normalized).emit('peer-left', {
        socketId: targetSocketId,
        userId: targetPeer.userId,
        name: targetPeer.name,
      });
      io.to(targetSocketId).emit('removed-from-room', {
        roomCode: normalized,
        byName: socket.user.name,
      });
      io.emit('workspace-presence', getActivePeersMap());
    });

    socket.on('host-end-meeting', async ({ roomCode } = {}) => {
      if (!roomCode) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;

      const queue = waitingQueues.get(normalized);
      if (queue) {
        for (const sid of queue.keys()) {
          io.to(sid).emit('meeting-ended', {
            roomCode: normalized,
            byName: socket.user.name,
          });
        }
        waitingQueues.delete(normalized);
      }
      admittedUsers.delete(normalized);

      io.to(normalized).emit('meeting-ended', {
        roomCode: normalized,
        byName: socket.user.name,
      });

      const peersMap = roomPeers.get(normalized);
      if (peersMap) {
        for (const sid of Array.from(peersMap.keys())) {
          const s = io.sockets.sockets.get(sid);
          s?.leave(normalized);
        }
        roomPeers.delete(normalized);
      }
      io.emit('workspace-presence', getActivePeersMap());
    });

    socket.on('lower-all-hands', async ({ roomCode } = {}) => {
      if (!roomCode) return;
      const normalized = roomCode.toUpperCase();
      const roomDoc = await Room.findOne({ code: normalized });
      if (!isModerator(roomDoc, userId)) return;
      const peersMap = roomPeers.get(normalized);
      if (!peersMap) return;
      for (const [sid, peer] of peersMap.entries()) {
        if (peer.handRaised) {
          peer.handRaised = false;
          io.to(normalized).emit('peer-media-state', {
            socketId: sid,
            handRaised: false,
          });
        }
      }
      io.to(normalized).emit('force-lower-hand');
    });

    // --- WebRTC Signaling ---
    socket.on('rtc-offer', ({ targetSocketId, sdp, roomCode, streamType }) => {
      if (!targetSocketId || !sdp) return;
      io.to(targetSocketId).emit('rtc-offer', {
        fromSocketId: socket.id,
        roomCode: roomCode?.toUpperCase(),
        sdp,
        streamType: streamType || 'camera',
      });
    });

    socket.on('rtc-answer', ({ targetSocketId, sdp, roomCode }) => {
      if (!targetSocketId || !sdp) return;
      io.to(targetSocketId).emit('rtc-answer', {
        fromSocketId: socket.id,
        roomCode: roomCode?.toUpperCase(),
        sdp,
      });
    });

    socket.on('rtc-ice-candidate', ({ targetSocketId, candidate, roomCode }) => {
      if (!targetSocketId || !candidate) return;
      io.to(targetSocketId).emit('rtc-ice-candidate', {
        fromSocketId: socket.id,
        roomCode: roomCode?.toUpperCase(),
        candidate,
      });
    });

    socket.on('ecdh-key-exchange', ({ targetSocketId, publicKey, roomCode }) => {
      if (!targetSocketId || !publicKey) return;
      io.to(targetSocketId).emit('ecdh-key-exchange', {
        fromSocketId: socket.id,
        fromUserId: userId,
        fromName: socket.user.name,
        publicKey,
        roomCode: roomCode?.toUpperCase(),
      });
    });

    socket.on('media-state', async ({ roomCode, ...state } = {}) => {
      if (!roomCode) return;
      const normalized = roomCode.toUpperCase();
      const peersMap = roomPeers.get(normalized);
      if (!peersMap || !peersMap.has(socket.id)) return;

      // Enforce host permission gates on media state transitions
      try {
        const roomDoc = await Room.findOne({ code: normalized });
        const mod = isModerator(roomDoc, userId);
        if (!mod && roomDoc?.hostControls) {
          if (state.micOn === true && roomDoc.hostControls.allowParticipantMic === false) {
            state.micOn = false;
            socket.emit('force-mute', { roomCode: normalized, byName: 'Host Policy' });
          }
          if (state.camOn === true && roomDoc.hostControls.allowParticipantCam === false) {
            state.camOn = false;
            socket.emit('force-cam-off', { roomCode: normalized, byName: 'Host Policy' });
          }
          if (state.screenSharing === true && roomDoc.hostControls.allowScreenShare === false) {
            state.screenSharing = false;
            socket.emit('force-stop-screen', { roomCode: normalized, byName: 'Host Policy' });
          }
        }
      } catch {
        // ignore transient lookup failure
      }

      const updated = { ...peersMap.get(socket.id), ...state };
      peersMap.set(socket.id, updated);

      socket.to(normalized).emit('peer-media-state', {
        socketId: socket.id,
        ...state,
      });
    });

    // --- Encrypted Real-Time Chat ---
    socket.on('chat-message', async (payload, ack) => {
      try {
        const roomCode = (payload?.roomCode || '').toUpperCase();
        if (!roomCode) return;

        const roomDoc = await Room.findOne({ code: roomCode });
        if (
          roomDoc &&
          roomDoc.hostControls?.allowChat === false &&
          !isModerator(roomDoc, userId)
        ) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: 'Chat is paused by the meeting host' });
          }
          return;
        }

        const isEncrypted = Boolean(payload?.isEncrypted);
        const messageDoc = await Message.create({
          roomCode,
          senderId: socket.user._id,
          senderName: socket.user.name,
          senderHandle: socket.user.handle,
          senderColor: socket.user.avatarColor,
          isEncrypted,
          ciphertext: isEncrypted ? String(payload.ciphertext || '') : '',
          iv: isEncrypted ? String(payload.iv || '') : '',
          keyFingerprint: String(payload.keyFingerprint || ''),
          plaintext: isEncrypted ? '' : String(payload.plaintext || '').slice(0, 4000),
          type: 'text',
        });

        const dto = {
          id: messageDoc._id.toString(),
          roomCode: messageDoc.roomCode,
          senderId: userId,
          senderName: socket.user.name,
          senderHandle: socket.user.handle,
          senderColor: socket.user.avatarColor,
          isEncrypted: messageDoc.isEncrypted,
          ciphertext: messageDoc.ciphertext,
          iv: messageDoc.iv,
          keyFingerprint: messageDoc.keyFingerprint,
          plaintext: messageDoc.plaintext,
          type: messageDoc.type,
          createdAt: messageDoc.createdAt,
        };

        io.to(roomCode).emit('chat-message', dto);
        if (typeof ack === 'function') ack({ ok: true, message: dto });
      } catch (err) {
        if (typeof ack === 'function') ack({ ok: false, error: err.message });
      }
    });

    socket.on('typing', ({ roomCode, isTyping }) => {
      if (!roomCode) return;
      socket.to(roomCode.toUpperCase()).emit('peer-typing', {
        socketId: socket.id,
        userId,
        name: socket.user.name,
        isTyping: Boolean(isTyping),
      });
    });

    // --- Real-Time Collaborative Whiteboard ---
    socket.on('whiteboard-draw-live', ({ roomCode, stroke }) => {
      if (!roomCode || !stroke) return;
      socket.to(roomCode.toUpperCase()).emit('whiteboard-draw-live', {
        socketId: socket.id,
        name: socket.user.name,
        color: socket.user.avatarColor,
        stroke,
      });
    });

    socket.on('whiteboard-cursor', ({ roomCode, x, y }) => {
      if (!roomCode || typeof x !== 'number' || typeof y !== 'number') return;
      socket.to(roomCode.toUpperCase()).emit('whiteboard-cursor', {
        socketId: socket.id,
        name: socket.user.name,
        color: socket.user.avatarColor,
        x,
        y,
      });
    });

    socket.on('whiteboard-commit', async ({ roomCode, element }) => {
      if (!roomCode || !element) return;
      const normalized = roomCode.toUpperCase();
      try {
        const roomDoc = await Room.findOne({ code: normalized });
        if (
          roomDoc &&
          roomDoc.hostControls?.allowWhiteboard === false &&
          !isModerator(roomDoc, userId)
        ) {
          return;
        }
        await WhiteboardDoc.findOneAndUpdate(
          { roomCode: normalized },
          {
            $push: { elements: { $each: [element], $slice: -500 } },
            $set: { updatedBy: socket.user._id },
          },
          { upsert: true }
        );
        socket.to(normalized).emit('whiteboard-element', {
          socketId: socket.id,
          element,
        });
      } catch (err) {
        console.error('[Whiteboard commit error]', err.message);
      }
    });

    socket.on('whiteboard-sync', async ({ roomCode, elements }) => {
      if (!roomCode || !Array.isArray(elements)) return;
      const normalized = roomCode.toUpperCase();
      try {
        const roomDoc = await Room.findOne({ code: normalized });
        if (
          roomDoc &&
          roomDoc.hostControls?.allowWhiteboard === false &&
          !isModerator(roomDoc, userId)
        ) {
          return;
        }
        await WhiteboardDoc.findOneAndUpdate(
          { roomCode: normalized },
          { elements: elements.slice(-500), updatedBy: socket.user._id },
          { upsert: true }
        );
        socket.to(normalized).emit('whiteboard-synced', { elements });
      } catch (err) {
        console.error('[Whiteboard sync error]', err.message);
      }
    });

    socket.on('whiteboard-clear', async ({ roomCode }) => {
      if (!roomCode) return;
      const normalized = roomCode.toUpperCase();
      try {
        const roomDoc = await Room.findOne({ code: normalized });
        if (
          roomDoc &&
          roomDoc.hostControls?.allowWhiteboard === false &&
          !isModerator(roomDoc, userId)
        ) {
          return;
        }
        await WhiteboardDoc.findOneAndUpdate(
          { roomCode: normalized },
          { elements: [], updatedBy: socket.user._id },
          { upsert: true }
        );
        io.to(normalized).emit('whiteboard-cleared');
      } catch (err) {
        console.error('[Whiteboard clear error]', err.message);
      }
    });

    // --- Live Subtitles & Room Settings Broadcast ---
    socket.on('live-caption', ({ roomCode, text }) => {
      if (!roomCode || !text) return;
      io.to(roomCode.toUpperCase()).emit('live-caption', {
        userId,
        name: socket.user.name,
        text: String(text).slice(0, 300),
        timestamp: Date.now(),
      });
    });

    socket.on('room-settings-updated', ({ roomCode, settings, summaryPoints, isLocked }) => {
      if (!roomCode) return;
      socket.to(roomCode.toUpperCase()).emit('room-settings-updated', {
        settings,
        summaryPoints,
        isLocked,
      });
    });

    socket.on('disconnect', () => {
      leaveCurrentRooms(socket);
      const set = userSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          userSockets.delete(userId);
        }
      }
      io.emit('online-users', getOnlineUserIds());
    });
  });

  return { io, getActivePeersMap, getOnlineUserIds };
}
