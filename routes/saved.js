/*
  /api/saved: the recipes a visitor saved
    GET    /?visitor=ID          list of saved slugs
    POST   /                     body { visitorId, slug }   save one
    DELETE /:slug?visitor=ID     remove one
*/
const express = require("express");
const Recipe = require("../models/Recipe");
const Saved = require("../models/Saved");
const { isId, isSlug } = require("../lib/validate");

const router = express.Router();

router.get("/", async function (req, res) {
  if (!isId(req.query.visitor)) {
    return res.status(400).json({ error: "Missing visitor id." });
  }
  try {
    const items = await Saved.find({ visitorId: req.query.visitor }).sort({ createdAt: 1 }).lean();
    res.json({
      slugs: items.map(function (item) {
        return item.slug;
      })
    });
  } catch (error) {
    console.error("saved list failed:", error.message);
    res.status(500).json({ error: "Could not load your saved recipes." });
  }
});

router.post("/", async function (req, res) {
  const body = req.body || {};
  if (!isId(body.visitorId) || !isSlug(body.slug)) {
    return res.status(400).json({ error: "Invalid request." });
  }
  try {
    const exists = await Recipe.exists({ slug: body.slug });
    if (!exists) {
      return res.status(404).json({ error: "Recipe not found." });
    }
    // upsert = create it if it is not there yet, so saving twice does nothing bad
    await Saved.updateOne(
      { visitorId: body.visitorId, slug: body.slug },
      { $setOnInsert: { createdAt: new Date() } },
      { upsert: true }
    );
    res.status(201).json({ saved: true });
  } catch (error) {
    console.error("save failed:", error.message);
    res.status(500).json({ error: "Could not save the recipe." });
  }
});

router.delete("/:slug", async function (req, res) {
  if (!isId(req.query.visitor) || !isSlug(req.params.slug)) {
    return res.status(400).json({ error: "Invalid request." });
  }
  try {
    await Saved.deleteOne({ visitorId: req.query.visitor, slug: req.params.slug });
    res.json({ saved: false });
  } catch (error) {
    console.error("unsave failed:", error.message);
    res.status(500).json({ error: "Could not remove the recipe." });
  }
});

module.exports = router;
