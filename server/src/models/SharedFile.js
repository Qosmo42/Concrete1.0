import mongoose from 'mongoose';

const sharedFileSchema = new mongoose.Schema(
  {
    roomCode: { type: String, required: true, index: true, uppercase: true },
    uploaderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    uploaderName: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, default: 'application/octet-stream' },
    size: { type: Number, required: true },
    storedName: { type: String, required: true },
    isEncrypted: { type: Boolean, default: true },
    iv: { type: String, default: '' },
    keyFingerprint: { type: String, default: '' },
    sha256: { type: String, required: true },
  },
  { timestamps: true }
);

export const SharedFile = mongoose.model('SharedFile', sharedFileSchema);
