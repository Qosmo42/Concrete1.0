/*
  Message model: "messages" collection, filled by the contact form on the About page.
*/
const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 60 },
  email: { type: String, required: true, maxlength: 100 },
  text: { type: String, required: true, maxlength: 1000 },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Message", messageSchema);
