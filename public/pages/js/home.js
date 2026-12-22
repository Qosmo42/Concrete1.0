/*
  home.js: fills the "Ready in 20 minutes or less" row on the home page.
  Recipes and saved status come from MongoDB through the Express API.
*/
document.addEventListener("DOMContentLoaded", async function () {
  const grid = document.getElementById("featured-grid");
  const saveStatus = document.getElementById("home-save-status");
  const visitorId = getVisitorId();
  let saved = [];

  try {
    const recipes = await api("/api/recipes");
    const savedData = await api("/api/saved?visitor=" + visitorId);
    saved = savedData.slugs;

    // Quick recipes only (20 minutes or less), and just the first three.
    const quick = recipes.filter(function (recipe) {
      return recipe.minutes <= 20;
    });
    quick.slice(0, 3).forEach(function (recipe) {
      grid.appendChild(buildRecipeCard(recipe, "./", {
        save: true,
        saved: saved.indexOf(recipe.id) !== -1
      }));
    });
  } catch (error) {
    showEmpty(grid, "Could not load the recipes", error.message);
    return;
  }

  // One listener handles Save buttons on all featured recipe cards.
  grid.addEventListener("click", async function (event) {
    const button = event.target;
    if (button.dataset.action !== "save" || !button.dataset.id) return;

    const recipeId = button.dataset.id;
    const position = saved.indexOf(recipeId);
    button.disabled = true;
    saveStatus.textContent = "";

    try {
      if (position === -1) {
        await api("/api/saved", jsonRequest("POST", {
          visitorId: visitorId,
          slug: recipeId
        }));
        saved.push(recipeId);
        button.textContent = "Saved";
        button.classList.add("is-saved");
      } else {
        await api("/api/saved/" + recipeId + "?visitor=" + visitorId, {
          method: "DELETE"
        });
        saved.splice(position, 1);
        button.textContent = "Save";
        button.classList.remove("is-saved");
      }
    } catch (error) {
      saveStatus.textContent = error.message;
    }

    button.disabled = false;
  });

  // The cards were added after the page loaded, so load their visible images.
  lazyLoad();
});
