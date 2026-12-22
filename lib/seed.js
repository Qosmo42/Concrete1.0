/*
  seed.js: puts the starting recipes into MongoDB.
  seedIfEmpty() only does something when the recipes collection has no documents,
  so it is safe to call every time the server connects.
*/
const Recipe = require("../models/Recipe");
const startingRecipes = require("../data/recipes");

async function seedIfEmpty() {
  const count = await Recipe.countDocuments();
  if (count === 0) {
    await Recipe.insertMany(startingRecipes);
    console.log("Seeded " + startingRecipes.length + " recipes");
  }
}

module.exports = { seedIfEmpty };
