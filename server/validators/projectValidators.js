const { body } = require('express-validator');
const Project = require('../models/Project');

const createProjectValidator = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Project name is required')
    .isLength({ min: 2, max: 100 })
    .withMessage('Project name must be between 2 and 100 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Description cannot exceed 1000 characters'),
  body('startDate')
    .notEmpty()
    .withMessage('Start date is required')
    .isISO8601()
    .withMessage('Start date must be a valid date'),
  body('deadline')
    .notEmpty()
    .withMessage('Deadline is required')
    .isISO8601()
    .withMessage('Deadline must be a valid date')
    .custom((value, { req }) => {
      if (req.body.startDate && new Date(value) < new Date(req.body.startDate)) {
        throw new Error('Deadline cannot be earlier than the start date');
      }
      return true;
    }),
  body('status')
    .optional()
    .isIn(Project.STATUSES)
    .withMessage(`Status must be one of: ${Project.STATUSES.join(', ')}`),
  body('priority')
    .optional()
    .isIn(Project.PRIORITIES)
    .withMessage(`Priority must be one of: ${Project.PRIORITIES.join(', ')}`),
];

const updateProjectValidator = [
  body('name')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Project name cannot be empty')
    .isLength({ min: 2, max: 100 })
    .withMessage('Project name must be between 2 and 100 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 1000 })
    .withMessage('Description cannot exceed 1000 characters'),
  body('startDate')
    .optional()
    .isISO8601()
    .withMessage('Start date must be a valid date'),
  body('deadline')
    .optional()
    .isISO8601()
    .withMessage('Deadline must be a valid date'),
  body('status')
    .optional()
    .isIn(Project.STATUSES)
    .withMessage(`Status must be one of: ${Project.STATUSES.join(', ')}`),
  body('priority')
    .optional()
    .isIn(Project.PRIORITIES)
    .withMessage(`Priority must be one of: ${Project.PRIORITIES.join(', ')}`),
];

module.exports = { createProjectValidator, updateProjectValidator };
