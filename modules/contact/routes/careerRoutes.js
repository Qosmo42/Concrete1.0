const router = require('express').Router();
const multer = require('multer');
const Joi = require('joi');
const pool = require('../../../config/db');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fields: 5, fieldSize: 1024, fileSize: 5 * 1024 * 1024 },
}).single('resume');

const application = Joi.object({
  job: Joi.string().trim().max(150).required(),
  full_name: Joi.string().trim().min(2).max(150).required(),
  phone_number: Joi.string().pattern(/^\d{10}$/).required(),
  email: Joi.string().trim().email().required(),
  referral_source: Joi.string().trim().max(100).required(),
});

router.post('/', (req, res) => {
  upload(req, res, async uploadError => {
    const { error, value } = application.validate(req.body || {});
    if (uploadError || !req.file?.size || !/\.(pdf|docx?)$/i.test(req.file.originalname)) {
      return res.status(400).json({ success: false, message: 'Attach a PDF, DOC or DOCX resume up to 5 MB.' });
    }
    if (error) return res.status(400).json({ success: false, message: error.message });
    try {
      const { job, full_name, email, phone_number, referral_source } = value;
      const result = await pool.query(
        'INSERT INTO job_applications (job, full_name, email, phone_number, referral_source, resume_name, resume) ' +
        'VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [job, full_name, email, phone_number, referral_source, req.file.originalname, req.file.buffer]
      );
      res.status(201).json({ success: true, data: result.rows[0] });
    } catch (err) {
      console.error('Application storage failed', err.code);
      res.status(500).json({ success: false, message: 'Unable to save your application. Please retry.' });
    }
  });
});

module.exports = router;
