const mongoose = require('mongoose');
const Project = require('../models/Project');
const Task = require('../models/Task');
const AppError = require('../utils/appError');
const asyncHandler = require('../utils/asyncHandler');

// @desc    Get all projects for the logged-in user
// @route   GET /api/projects
// @access  Private
const getProjects = asyncHandler(async (req, res) => {
  const { status, priority, search, sort = '-createdAt', page = 1, limit = 50 } = req.query;

  const query = { userId: req.user._id };

  if (status && Project.STATUSES.includes(status)) {
    query.status = status;
  }
  if (priority && Project.PRIORITIES.includes(priority)) {
    query.priority = priority;
  }
  if (search && search.trim()) {
    query.name = { $regex: search.trim(), $options: 'i' };
  }

  const allowedSorts = {
    createdAt: { createdAt: 1 },
    '-createdAt': { createdAt: -1 },
    deadline: { deadline: 1 },
    '-deadline': { deadline: -1 },
    name: { name: 1 },
    '-name': { name: -1 },
  };
  const sortOrder = allowedSorts[sort] || { createdAt: -1 };

  const pageNum = Math.max(parseInt(page, 10) || 1, 1);
  const limitNum = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
  const skip = (pageNum - 1) * limitNum;

  const [projects, total] = await Promise.all([
    Project.find(query).sort(sortOrder).skip(skip).limit(limitNum).lean(),
    Project.countDocuments(query),
  ]);

  // Aggregate task counts per project for richer UI cards
  const projectIds = projects.map((p) => p._id);
  const taskCounts = await Task.aggregate([
    { $match: { userId: req.user._id, projectId: { $in: projectIds } } },
    {
      $group: {
        _id: '$projectId',
        totalTasks: { $sum: 1 },
        completedTasks: {
          $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
        },
      },
    },
  ]);

  const countMap = new Map(taskCounts.map((c) => [c._id.toString(), c]));
  const enrichedProjects = projects.map((project) => {
    const stats = countMap.get(project._id.toString()) || { totalTasks: 0, completedTasks: 0 };
    return {
      ...project,
      taskCount: stats.totalTasks,
      completedTaskCount: stats.completedTasks,
    };
  });

  res.status(200).json({
    success: true,
    count: enrichedProjects.length,
    total,
    page: pageNum,
    pages: Math.ceil(total / limitNum) || 1,
    projects: enrichedProjects,
  });
});

// @desc    Create a new project
// @route   POST /api/projects
// @access  Private
const createProject = asyncHandler(async (req, res) => {
  const { name, description, startDate, deadline, status, priority } = req.body;

  const project = await Project.create({
    name,
    description: description || '',
    startDate,
    deadline,
    status: status || 'Planning',
    priority: priority || 'Medium',
    userId: req.user._id,
  });

  res.status(201).json({
    success: true,
    message: 'Project created successfully.',
    project,
  });
});

// @desc    Get single project by ID (with its tasks)
// @route   GET /api/projects/:id
// @access  Private
const getProjectById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid project ID.', 400);
  }

  const project = await Project.findOne({ _id: id, userId: req.user._id }).lean();
  if (!project) {
    throw new AppError('Project not found.', 404);
  }

  const tasks = await Task.find({ projectId: project._id, userId: req.user._id })
    .sort({ dueDate: 1 })
    .lean();

  const completedTasks = tasks.filter((t) => t.status === 'Completed').length;

  res.status(200).json({
    success: true,
    project: {
      ...project,
      taskCount: tasks.length,
      completedTaskCount: completedTasks,
    },
    tasks,
  });
});

// @desc    Update a project
// @route   PUT /api/projects/:id
// @access  Private
const updateProject = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid project ID.', 400);
  }

  const project = await Project.findOne({ _id: id, userId: req.user._id });
  if (!project) {
    throw new AppError('Project not found.', 404);
  }

  const nextStart = req.body.startDate ? new Date(req.body.startDate) : project.startDate;
  const nextDeadline = req.body.deadline ? new Date(req.body.deadline) : project.deadline;
  if (nextDeadline < nextStart) {
    throw new AppError('Deadline cannot be earlier than the start date.', 400);
  }

  const allowedFields = ['name', 'description', 'startDate', 'deadline', 'status', 'priority'];
  allowedFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      project[field] = req.body[field];
    }
  });

  await project.save();

  res.status(200).json({
    success: true,
    message: 'Project updated successfully.',
    project,
  });
});

// @desc    Delete a project and its associated tasks
// @route   DELETE /api/projects/:id
// @access  Private
const deleteProject = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid project ID.', 400);
  }

  const project = await Project.findOne({ _id: id, userId: req.user._id });
  if (!project) {
    throw new AppError('Project not found.', 404);
  }

  const deletedTasksResult = await Task.deleteMany({
    projectId: project._id,
    userId: req.user._id,
  });
  await project.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Project and its associated tasks deleted successfully.',
    deletedTasksCount: deletedTasksResult.deletedCount,
  });
});

module.exports = {
  getProjects,
  createProject,
  getProjectById,
  updateProject,
  deleteProject,
};
