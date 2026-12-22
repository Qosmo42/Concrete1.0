const express = require('express');
const { EmployeeController } = require('../controllers');
const { authMiddleware } = require('../../../utils/authMiddleware');

const router = express.Router();

const documents = require('multer')({
  limits: { files: 3, fields: 15, fileSize: 5 * 1024 * 1024, fieldSize: 4096 },
}).fields(['aadhar_front', 'aadhar_back', 'pan_front'].map(name => ({ name, maxCount: 1 })));
router.post('/register', authMiddleware(['admin']), documents, EmployeeController.register);
router.post('/login', EmployeeController.login);

router.get('/me', authMiddleware(['admin', 'manager', 'executive', 'staff']), EmployeeController.getProfile);
router.get('/:employeeId', authMiddleware(['admin','manager', 'executive']), EmployeeController.getOne);
router.get('/', authMiddleware(['admin']), EmployeeController.getAll);
router.put('/:employeeId', authMiddleware(['admin']), EmployeeController.update);
router.delete('/:employeeId', authMiddleware(['admin']), EmployeeController.delete);

module.exports = router;