const { body } = require('express-validator');
const Task = require('../models/Task');

const createTaskValidator = [
  body('title')
    .trim()
    .notEmpty()
    .withMessage('Task title is required')
    .isLength({ min: 2, max: 120 })
    .withMessage('Task title must be between 2 and 120 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Description cannot exceed 1000 characters'),
  body('status')
    .optional()
    .isIn(Task.STATUSES)
    .withMessage(`Status must be one of: ${Task.STATUSES.join(', ')}`),
  body('priority')
    .optional()
    .isIn(Task.PRIORITIES)
    .withMessage(`Priority must be one of: ${Task.PRIORITIES.join(', ')}`),
  body('dueDate')
    .notEmpty()
    .withMessage('Due date is required')
    .isISO8601()
    .withMessage('Due date must be a valid date'),
  body('projectId')
    .notEmpty()
    .withMessage('Project is required')
    .isMongoId()
    .withMessage('Invalid project ID'),
];

const updateTaskValidator = [
  body('title')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Task title cannot be empty')
    .isLength({ min: 2, max: 120 })
    .withMessage('Task title must be between 2 and 120 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Description cannot exceed 1000 characters'),
  body('status')
    .optional()
    .isIn(Task.STATUSES)
    .withMessage(`Status must be one of: ${Task.STATUSES.join(', ')}`),
  body('priority')
    .optional()
    .isIn(Task.PRIORITIES)
    .withMessage(`Priority must be one of: ${Task.PRIORITIES.join(', ')}`),
  body('dueDate')
    .optional()
    .isISO8601()
    .withMessage('Due date must be a valid date'),
  body('projectId')
    .optional()
    .isMongoId()
    .withMessage('Invalid project ID'),
];

module.exports = { createTaskValidator, updateTaskValidator };
