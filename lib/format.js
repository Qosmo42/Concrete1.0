/*
  format.js: turns a recipe document from MongoDB into the object the web pages use.
  The database stores the short id as "slug"; the pages call it "id".
  MongoDB's own _id and __v fields are left out.
*/
function toPublic(recipe) {
  return {
    id: recipe.slug,
    name: recipe.name,
    category: recipe.category,
    minutes: recipe.minutes,
    difficulty: recipe.difficulty,
    servings: recipe.servings,
    image: recipe.image,
    alt: recipe.alt,
    description: recipe.description,
    core: recipe.core,
    ingredients: recipe.ingredients,
    steps: recipe.steps
  };
}

module.exports = { toPublic };
