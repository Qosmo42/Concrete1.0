/*
  Saved model: "saved" collection.
  One document means "this visitor saved this recipe".
  The visitor is an anonymous id that the browser creates and keeps in localStorage.
*/
const mongoose = require("mongoose");

const savedSchema = new mongoose.Schema({
  visitorId: { type: String, required: true, index: true },
  slug: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

// A visitor can save the same recipe only once
savedSchema.index({ visitorId: 1, slug: 1 }, { unique: true });

module.exports = mongoose.model("Saved", savedSchema);
