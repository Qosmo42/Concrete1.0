import mongoose from 'mongoose';

const roomSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    category: {
      type: String,
      enum: ['meeting', 'team-chat'],
      default: 'meeting',
    },
    hostId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    coHostIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    encryptionMode: {
      type: String,
      enum: ['e2ee-aes-gcm', 'transport-tls'],
      default: 'e2ee-aes-gcm',
    },
    keyFingerprint: { type: String, default: '' },
    passphraseHint: { type: String, default: '' },
    isLocked: { type: Boolean, default: false },
    waitingRoomEnabled: { type: Boolean, default: false },
    hostControls: {
      allowParticipantMic: { type: Boolean, default: true },
      allowParticipantCam: { type: Boolean, default: true },
      allowScreenShare: { type: Boolean, default: true },
      allowWhiteboard: { type: Boolean, default: true },
      allowChat: { type: Boolean, default: true },
    },
    settings: {
      noiseSuppression: { type: Boolean, default: true },
      videoStabilization: { type: Boolean, default: true },
      autoSubtitles: { type: Boolean, default: true },
      e2eeEnforced: { type: Boolean, default: true },
    },
    summaryEncrypted: {
      ciphertext: { type: String, default: '' },
      iv: { type: String, default: '' },
      tag: { type: String, default: '' },
    },
    scheduledLabel: { type: String, default: 'Live Studio Session' },
  },
  { timestamps: true }
);

export const Room = mongoose.model('Room', roomSchema);
