const express = require('express');
const {
  getProjects,
  createProject,
  getProjectById,
  updateProject,
  deleteProject,
} = require('../controllers/projectController');
const { protect } = require('../middleware/authMiddleware');
const {
  createProjectValidator,
  updateProjectValidator,
} = require('../validators/projectValidators');
const handleValidationErrors = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect);

router
  .route('/')
  .get(getProjects)
  .post(createProjectValidator, handleValidationErrors, createProject);

router
  .route('/:id')
  .get(getProjectById)
  .put(updateProjectValidator, handleValidationErrors, updateProject)
  .delete(deleteProject);

module.exports = router;
