import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { Room } from '../models/Room.js';
import { Message } from '../models/Message.js';
import { WhiteboardDoc } from '../models/WhiteboardDoc.js';
import { encryptAtRest } from './crypto.js';

export async function seedInitialData() {
  const existingCount = await User.countDocuments();
  if (existingCount > 0) return;

  console.log('[Seed] Populating initial HuddleUp workspace demo data...');
  const passwordHash = await bcrypt.hash('HuddleUp@2026', 12);

  const users = await User.insertMany([
    {
      name: 'Maya Lin',
      handle: 'maya',
      email: 'maya@huddleup.app',
      passwordHash,
      role: 'admin',
      title: 'Creative Director',
      avatarColor: '#2563EB',
    },
    {
      name: 'Floyd Vance',
      handle: 'floyd',
      email: 'floyd@huddleup.app',
      passwordHash,
      role: 'member',
      title: 'Staff Product Designer',
      avatarColor: '#0F172A',
    },
    {
      name: 'Cara Carr',
      handle: 'cara',
      email: 'cara@huddleup.app',
      passwordHash,
      role: 'member',
      title: 'Brand Strategist',
      avatarColor: '#7C3AED',
    },
    {
      name: 'Martina Solis',
      handle: 'martina',
      email: 'martina@huddleup.app',
      passwordHash,
      role: 'member',
      title: 'Security Architect',
      avatarColor: '#059669',
    },
    {
      name: 'Tony Ware',
      handle: 'tonyware',
      email: 'tony@huddleup.app',
      passwordHash,
      role: 'member',
      title: 'Engineering Lead',
      avatarColor: '#EA580C',
    },
  ]);

  const [maya, floyd, cara, martina] = users;

  const rebrandingSummary = encryptAtRest(
    JSON.stringify([
      'Discussed changing the communication tone',
      'Visual inspiration examples: Apple, Figma',
      'Design phase budget approved',
    ])
  );

  const securitySummary = encryptAtRest(
    JSON.stringify([
      'Verified AES-256-GCM payload encryption for chat and file shares',
      'Confirmed WebRTC DTLS-SRTP media stream enforcement across mesh peers',
      'Scheduled key rotation audit for Q4 workspace channels',
    ])
  );

  await Room.insertMany([
    {
      code: 'REBRAND-01',
      title: 'Rebranding',
      category: 'meeting',
      hostId: maya._id,
      encryptionMode: 'e2ee-aes-gcm',
      passphraseHint: 'Try demo key: huddleup-e2ee (or unlock in Security tab)',
      isLocked: false,
      settings: {
        noiseSuppression: true,
        videoStabilization: true,
        autoSubtitles: true,
        e2eeEnforced: true,
      },
      summaryEncrypted: rebrandingSummary,
      scheduledLabel: '09:50 AM · Brand & Product Studio',
    },
    {
      code: 'DESIGN-SYNC',
      title: 'Design System Critique',
      category: 'meeting',
      hostId: floyd._id,
      encryptionMode: 'e2ee-aes-gcm',
      isLocked: false,
      settings: {
        noiseSuppression: true,
        videoStabilization: true,
        autoSubtitles: false,
        e2eeEnforced: true,
      },
      summaryEncrypted: securitySummary,
      scheduledLabel: '02:00 PM · Multi-user Video + Whiteboard',
    },
    {
      code: 'PRODUCT-GENERAL',
      title: '# product-general',
      category: 'team-chat',
      hostId: maya._id,
      encryptionMode: 'e2ee-aes-gcm',
      isLocked: false,
      scheduledLabel: 'Team Channel',
    },
    {
      code: 'SECURITY-OPS',
      title: '# security-e2ee',
      category: 'team-chat',
      hostId: martina._id,
      encryptionMode: 'e2ee-aes-gcm',
      isLocked: false,
      scheduledLabel: 'Security & Key Audit',
    },
  ]);

  await Message.insertMany([
    {
      roomCode: 'REBRAND-01',
      senderId: floyd._id,
      senderName: floyd.name,
      senderHandle: floyd.handle,
      senderColor: floyd.avatarColor,
      isEncrypted: false,
      plaintext: 'Uploaded the updated typography and light-surface palette moodboard.',
      type: 'text',
    },
    {
      roomCode: 'REBRAND-01',
      senderId: cara._id,
      senderName: cara.name,
      senderHandle: cara.handle,
      senderColor: cara.avatarColor,
      isEncrypted: false,
      plaintext: 'Love the dot-matrix metric cards and high-contrast cobalt accents.',
      type: 'text',
    },
    {
      roomCode: 'PRODUCT-GENERAL',
      senderId: maya._id,
      senderName: maya.name,
      senderHandle: maya.handle,
      senderColor: maya.avatarColor,
      isEncrypted: false,
      plaintext: 'Welcome to HuddleUp Studio! Every meeting supports WebRTC video, screen share, whiteboard, and AES-256-GCM encryption.',
      type: 'text',
    },
    {
      roomCode: 'SECURITY-OPS',
      senderId: martina._id,
      senderName: martina.name,
      senderHandle: martina.handle,
      senderColor: martina.avatarColor,
      isEncrypted: false,
      plaintext: 'Client-side Web Crypto AES-256-GCM + ECDH P-256 key exchange is active. Server only sees ciphertext when a room key is set.',
      type: 'text',
    },
  ]);

  await WhiteboardDoc.create({
    roomCode: 'REBRAND-01',
    updatedBy: maya._id,
    elements: [
      {
        id: 'seed-rect-1',
        type: 'rect',
        x: 70,
        y: 65,
        w: 250,
        h: 120,
        color: '#2563EB',
        strokeWidth: 2.5,
        isEncrypted: false,
      },
      {
        id: 'seed-text-1',
        type: 'text',
        x: 92,
        y: 112,
        text: 'HuddleUp Studio v2',
        color: '#0F172A',
        fontSize: 20,
        isEncrypted: false,
      },
      {
        id: 'seed-text-2',
        type: 'text',
        x: 92,
        y: 145,
        text: 'WebRTC + E2EE Whiteboard',
        color: '#475569',
        fontSize: 14,
        isEncrypted: false,
      },
      {
        id: 'seed-arrow-1',
        type: 'line',
        x1: 325,
        y1: 125,
        x2: 430,
        y2: 125,
        color: '#059669',
        strokeWidth: 3,
        isEncrypted: false,
      },
      {
        id: 'seed-circle-1',
        type: 'circle',
        x: 445,
        y: 75,
        w: 168,
        h: 100,
        color: '#7C3AED',
        strokeWidth: 2.5,
        isEncrypted: false,
      },
      {
        id: 'seed-text-3',
        type: 'text',
        x: 472,
        y: 116,
        text: 'AES-256-GCM',
        color: '#5B21B6',
        fontSize: 15,
        isEncrypted: false,
      },
    ],
  });
}
