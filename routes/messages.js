/*
  /api/messages
    POST /     body { name, email, text }   stores a contact-form message
*/
const express = require("express");
const Message = require("../models/Message");
const { checkMessage } = require("../lib/validate");

const router = express.Router();

router.post("/", async function (req, res) {
  const result = checkMessage(req.body || {});
  if (result.errors.length > 0) {
    return res.status(400).json({ error: result.errors.join(" ") });
  }
  try {
    await Message.create(result.clean);
    res.status(201).json({ sent: true });
  } catch (error) {
    console.error("message failed:", error.message);
    res.status(500).json({ error: "Could not send your message." });
  }
});

module.exports = router;
