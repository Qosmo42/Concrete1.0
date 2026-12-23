const express = require("express");
const router = express.Router();

const {
  addFollowUp,
  updateFollowUpStatus,
} = require("../controllers/followUpController");

// ADD FOLLOW-UP
router.post("/", addFollowUp);

// UPDATE FOLLOW-UP STATUS
router.put("/:followUpId/status", updateFollowUpStatus);

module.exports = router;
