import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    handle: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 40,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['admin', 'member'], default: 'member' },
    title: { type: String, default: 'Workspace Member', trim: true },
    avatarColor: { type: String, default: '#2563EB' },
    ecdhPublicKey: { type: String, default: '' },
    lastSeen: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    handle: this.handle,
    email: this.email,
    role: this.role,
    title: this.title,
    avatarColor: this.avatarColor,
    ecdhPublicKey: this.ecdhPublicKey,
    lastSeen: this.lastSeen,
  };
};

export const User = mongoose.model('User', userSchema);
