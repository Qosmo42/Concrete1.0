import { z } from 'zod';
import { Project } from '../models/Project';
import { Task } from '../models/Task';
import { asyncHandler } from '../utils/asyncHandler';
import { logActivity } from '../utils/activity';
import { invalidate, analyticsKey } from '../utils/cache';

const projectSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(80),
  description: z.string().max(500).optional(),
});

// POST /api/workspaces/:id/projects  (admin+)
export const createProject = asyncHandler(async (req, res) => {
  const data = projectSchema.parse(req.body);
  const project = await Project.create({
    ...data,
    workspace: req.workspace!._id,
    createdBy: req.user!._id,
  });

  logActivity({
    workspace: req.workspace!._id,
    actor: req.user!._id as any,
    action: 'project.created',
    entityType: 'project',
    entityId: project._id as any,
    message: `${req.user!.name} created project "${project.name}"`,
  });

  res.status(201).json({ project });
});

// GET /api/workspaces/:id/projects  (viewer+)
export const listProjects = asyncHandler(async (req, res) => {
  const projects = await Project.find({ workspace: req.workspace!._id }).sort({ createdAt: -1 });
  res.json({ projects });
});

// GET /api/projects/:projectId  (viewer+)
export const getProject = asyncHandler(async (req, res) => {
  res.json({ project: req.project, myRole: req.memberRole });
});

// PATCH /api/projects/:projectId  (admin+)
export const updateProject = asyncHandler(async (req, res) => {
  const data = projectSchema.partial().parse(req.body);
  const project = req.project!;
  if (data.name !== undefined) project.name = data.name;
  if (data.description !== undefined) project.description = data.description;
  await project.save();
  res.json({ project });
});

// DELETE /api/projects/:projectId  (admin+)
export const deleteProject = asyncHandler(async (req, res) => {
  logActivity({
    workspace: req.workspace!._id,
    actor: req.user!._id as any,
    action: 'project.deleted',
    entityType: 'project',
    entityId: req.project!._id as any,
    message: `${req.user!.name} deleted project "${req.project!.name}"`,
  });

  await Task.deleteMany({ project: req.project!._id });
  await req.project!.deleteOne();
  invalidate(analyticsKey(req.project!.id));

  res.json({ message: 'Project deleted' });
});