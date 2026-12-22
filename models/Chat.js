/*
  Chat model: "chats" collection.
  One document is one turn of a conversation: what the visitor asked and what Gemini answered.
  conversationId is created by the page each time Pantry Match is opened, so a new visit starts a fresh conversation.
*/
const mongoose = require("mongoose");

const chatSchema = new mongoose.Schema({
  visitorId: { type: String, required: true },
  conversationId: { type: String, required: true, index: true },
  userText: { type: String, required: true },
  modelText: { type: String, required: true },
  picks: [String], // slugs of the recipes that were suggested
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Chat", chatSchema);
