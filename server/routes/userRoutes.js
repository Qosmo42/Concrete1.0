const express = require('express');
const { getProfile, updateProfile, changePassword } = require('../controllers/userController');
const { protect } = require('../middleware/authMiddleware');
const {
  updateProfileValidator,
  changePasswordValidator,
} = require('../validators/userValidators');
const handleValidationErrors = require('../middleware/validateMiddleware');

const router = express.Router();

router.use(protect);

router
  .route('/profile')
  .get(getProfile)
  .put(updateProfileValidator, handleValidationErrors, updateProfile);

router.put('/change-password', changePasswordValidator, handleValidationErrors, changePassword);

module.exports = router;
