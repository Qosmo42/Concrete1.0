const express = require('express');
const {
  getTasks,
  createTask,
  getTaskById,
  updateTask,
  deleteTask,
} = require('../controllers/taskController');
const { protect } = require('../middleware/authMiddleware');
const { createTaskValidator, updateTaskValidator } = require('../validators/taskValidators');
const handleValidationErrors = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect);

router
  .route('/')
  .get(getTasks)
  .post(createTaskValidator, handleValidationErrors, createTask);

router
  .route('/:id')
  .get(getTaskById)
  .put(updateTaskValidator, handleValidationErrors, updateTask)
  .delete(deleteTask);

module.exports = router;
