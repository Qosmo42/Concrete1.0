/*
  seed.js: replaces the recipes in MongoDB with the ones in data/recipes.js.
  Run it with:  npm run seed
  (The server also seeds an empty database by itself, so this is only needed after you edit data/recipes.js.)
*/
require("dotenv").config();
const mongoose = require("mongoose");
const Recipe = require("../models/Recipe");
const startingRecipes = require("../data/recipes");

async function run() {
  await mongoose.connect(process.env.MONGODB_URI);
  await Recipe.deleteMany({});
  await Recipe.insertMany(startingRecipes);
  console.log("Saved " + startingRecipes.length + " recipes to the database.");
  await mongoose.disconnect();
}

run().catch(function (error) {
  console.error("Seeding failed:", error.message);
  process.exit(1);
});
