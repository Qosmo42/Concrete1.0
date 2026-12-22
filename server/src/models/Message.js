import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    roomCode: { type: String, required: true, index: true, uppercase: true },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderName: { type: String, required: true },
    senderHandle: { type: String, required: true },
    senderColor: { type: String, default: '#2563EB' },
    isEncrypted: { type: Boolean, default: true },
    ciphertext: { type: String, default: '' },
    iv: { type: String, default: '' },
    keyFingerprint: { type: String, default: '' },
    plaintext: { type: String, default: '' },
    type: { type: String, enum: ['text', 'file', 'system'], default: 'text' },
    fileRef: { type: mongoose.Schema.Types.ObjectId, ref: 'SharedFile', default: null },
  },
  { timestamps: true }
);

export const Message = mongoose.model('Message', messageSchema);
