import { z } from 'zod';
import { Comment } from '../models/Comment';
import { asyncHandler } from '../utils/asyncHandler';
import { emitToProject } from '../sockets/io';
import { enqueueNotification } from '../queues';
import { logActivity } from '../utils/activity';

const commentSchema = z.object({
  text: z.string().trim().min(1, 'Comment cannot be empty').max(1000),
  mentions: z.array(z.string()).max(10).default([]), // user ids picked in the @mention dropdown
});

// GET /api/tasks/:taskId/comments  (viewer+)
export const listComments = asyncHandler(async (req, res) => {
  const comments = await Comment.find({ task: req.task!._id })
    .sort({ createdAt: 1 })
    .limit(200)
    .populate('author', 'name email');
  res.json({ comments });
});

// POST /api/tasks/:taskId/comments  (member+)
export const addComment = asyncHandler(async (req, res) => {
  const { text, mentions } = commentSchema.parse(req.body);
  const task = req.task!;
  const me = req.user!;

  // keep only real workspace members, drop duplicates and yourself
  const memberIds = new Set(req.workspace!.members.map((m) => m.user.toString()));
  const validMentions = [...new Set(mentions)].filter((id) => id !== me.id && memberIds.has(id));

  const comment = await Comment.create({
    task: task._id,
    project: task.project,
    workspace: task.workspace,
    author: me._id,
    text,
    mentions: validMentions,
  });
  await comment.populate('author', 'name email');

  emitToProject(task.project.toString(), 'comment:added', { comment, by: me.id });

  for (const userId of validMentions) {
    enqueueNotification({
      userId,
      type: 'MENTION',
      message: `${me.name} mentioned you on "${task.title}"`,
      projectId: task.project.toString(),
      taskId: task.id,
    });
  }

  logActivity({
    workspace: task.workspace,
    actor: me._id as any,
    action: 'comment.added',
    entityType: 'comment',
    entityId: comment._id as any,
    message: `${me.name} commented on "${task.title}"`,
  });

  res.status(201).json({ comment });
});