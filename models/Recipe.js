/*
  Recipe model: one document per recipe in the "recipes" collection.
*/
const mongoose = require("mongoose");

const recipeSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true }, // short id used in links, e.g. tomato-pasta
  name: { type: String, required: true },
  category: { type: String, required: true, enum: ["breakfast", "lunch", "dinner", "dessert"] },
  minutes: { type: Number, required: true },
  difficulty: { type: String, required: true },
  servings: { type: Number, required: true },
  image: { type: String, required: true }, // file name inside public/assets/images
  alt: { type: String, required: true },
  description: { type: String, required: true },
  core: [String], // main ingredients, used by the assistant
  ingredients: [String],
  steps: [String]
});

module.exports = mongoose.model("Recipe", recipeSchema);
