const express = require("express");
const router = express.Router();

const {
  getAllData,
  createEnquiry,
  updateEnquiry,
  deleteEnquiry,
} = require("../controllers/enquiryController");

// GET ALL ENQUIRIES AND RELATED DATA
router.get("/", getAllData);

// CREATE ENQUIRY
router.post("/", createEnquiry);

// UPDATE ENQUIRY
router.put("/:studentId", updateEnquiry);

// SOFT DELETE ENQUIRY
router.delete("/:studentId", deleteEnquiry);

module.exports = router;
