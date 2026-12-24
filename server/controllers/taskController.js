const mongoose = require('mongoose');
const Task = require('../models/Task');
const Project = require('../models/Project');
const AppError = require('../utils/appError');
const asyncHandler = require('../utils/asyncHandler');

// @desc    Get all tasks for logged-in user (with search, filters, sorting, pagination)
// @route   GET /api/tasks
// @access  Private
const getTasks = asyncHandler(async (req, res) => {
  const {
    search,
    status,
    priority,
    projectId,
    sort = 'dueDate',
    page = 1,
    limit = 50,
  } = req.query;

  const query = { userId: req.user._id };

  if (search && search.trim()) {
    query.title = { $regex: search.trim(), $options: 'i' };
  }
  if (status && Task.STATUSES.includes(status)) {
    query.status = status;
  }
  if (priority && Task.PRIORITIES.includes(priority)) {
    query.priority = priority;
  }
  if (projectId) {
    if (!mongoose.Types.ObjectId.isValid(projectId)) {
      throw new AppError('Invalid project ID filter.', 400);
    }
    query.projectId = projectId;
  }

  const allowedSorts = {
    dueDate: { dueDate: 1 },
    '-dueDate': { dueDate: -1 },
    createdAt: { createdAt: 1 },
    '-createdAt': { createdAt: -1 },
    title: { title: 1 },
    '-title': { title: -1 },
  };
  const sortOrder = allowedSorts[sort] || { dueDate: 1 };

  const pageNum = Math.max(parseInt(page, 10) || 1, 1);
  const limitNum = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 100);
  const skip = (pageNum - 1) * limitNum;

  const [tasks, total] = await Promise.all([
    Task.find(query)
      .populate('projectId', 'name status priority')
      .sort(sortOrder)
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Task.countDocuments(query),
  ]);

  res.status(200).json({
    success: true,
    count: tasks.length,
    total,
    page: pageNum,
    pages: Math.ceil(total / limitNum) || 1,
    tasks,
  });
});

// @desc    Create a new task
// @route   POST /api/tasks
// @access  Private
const createTask = asyncHandler(async (req, res) => {
  const { title, description, status, priority, dueDate, projectId } = req.body;

  const project = await Project.findOne({ _id: projectId, userId: req.user._id });
  if (!project) {
    throw new AppError('Selected project was not found or does not belong to you.', 404);
  }

  const task = await Task.create({
    title,
    description: description || '',
    status: status || 'To Do',
    priority: priority || 'Medium',
    dueDate,
    projectId: project._id,
    userId: req.user._id,
  });

  await task.populate('projectId', 'name status priority');

  res.status(201).json({
    success: true,
    message: 'Task created successfully.',
    task,
  });
});

// @desc    Get single task by ID
// @route   GET /api/tasks/:id
// @access  Private
const getTaskById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid task ID.', 400);
  }

  const task = await Task.findOne({ _id: id, userId: req.user._id })
    .populate('projectId', 'name status priority')
    .lean();

  if (!task) {
    throw new AppError('Task not found.', 404);
  }

  res.status(200).json({
    success: true,
    task,
  });
});

// @desc    Update a task
// @route   PUT /api/tasks/:id
// @access  Private
const updateTask = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid task ID.', 400);
  }

  const task = await Task.findOne({ _id: id, userId: req.user._id });
  if (!task) {
    throw new AppError('Task not found.', 404);
  }

  if (req.body.projectId !== undefined) {
    const project = await Project.findOne({
      _id: req.body.projectId,
      userId: req.user._id,
    });
    if (!project) {
      throw new AppError('Selected project was not found or does not belong to you.', 404);
    }
    task.projectId = project._id;
  }

  const allowedFields = ['title', 'description', 'status', 'priority', 'dueDate'];
  allowedFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      task[field] = req.body[field];
    }
  });

  await task.save();
  await task.populate('projectId', 'name status priority');

  res.status(200).json({
    success: true,
    message: 'Task updated successfully.',
    task,
  });
});

// @desc    Delete a task
// @route   DELETE /api/tasks/:id
// @access  Private
const deleteTask = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid task ID.', 400);
  }

  const task = await Task.findOne({ _id: id, userId: req.user._id });
  if (!task) {
    throw new AppError('Task not found.', 404);
  }

  await task.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Task deleted successfully.',
  });
});

module.exports = {
  getTasks,
  createTask,
  getTaskById,
  updateTask,
  deleteTask,
};
