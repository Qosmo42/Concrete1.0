/*
  /api/recipes
    GET /            all recipes
    GET /:slug       one recipe
*/
const express = require("express");
const Recipe = require("../models/Recipe");
const { toPublic } = require("../lib/format");
const { isSlug } = require("../lib/validate");

const router = express.Router();

router.get("/", async function (req, res) {
  try {
    const recipes = await Recipe.find().sort({ name: 1 }).lean();
    res.json(recipes.map(toPublic));
  } catch (error) {
    console.error("recipes failed:", error.message);
    res.status(500).json({ error: "Could not load the recipes." });
  }
});

router.get("/:slug", async function (req, res) {
  if (!isSlug(req.params.slug)) {
    return res.status(404).json({ error: "Recipe not found." });
  }
  try {
    const recipe = await Recipe.findOne({ slug: req.params.slug }).lean();
    if (recipe === null) {
      return res.status(404).json({ error: "Recipe not found." });
    }
    res.json(toPublic(recipe));
  } catch (error) {
    console.error("recipe failed:", error.message);
    res.status(500).json({ error: "Could not load the recipe." });
  }
});

module.exports = router;
