import mongoose from 'mongoose';

const whiteboardDocSchema = new mongoose.Schema(
  {
    roomCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
    },
    elements: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const WhiteboardDoc = mongoose.model('WhiteboardDoc', whiteboardDocSchema);
