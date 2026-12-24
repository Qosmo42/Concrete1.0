const mongoose = require('mongoose');

const PROJECT_STATUSES = ['Planning', 'Active', 'Completed', 'On Hold'];
const PROJECT_PRIORITIES = ['Low', 'Medium', 'High'];

const projectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Project name is required'],
      trim: true,
      minlength: [2, 'Project name must be at least 2 characters'],
      maxlength: [100, 'Project name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      default: '',
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    deadline: {
      type: Date,
      required: [true, 'Deadline is required'],
    },
    status: {
      type: String,
      enum: {
        values: PROJECT_STATUSES,
        message: 'Status must be one of: Planning, Active, Completed, On Hold',
      },
      default: 'Planning',
    },
    priority: {
      type: String,
      enum: {
        values: PROJECT_PRIORITIES,
        message: 'Priority must be one of: Low, Medium, High',
      },
      default: 'Medium',
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

projectSchema.index({ userId: 1, status: 1 });
projectSchema.index({ userId: 1, deadline: 1 });

projectSchema.statics.STATUSES = PROJECT_STATUSES;
projectSchema.statics.PRIORITIES = PROJECT_PRIORITIES;

module.exports = mongoose.model('Project', projectSchema);
