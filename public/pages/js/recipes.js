/*
  recipes.js: the recipe library page.

  - the recipes and the visitor's saved recipes are loaded from the server (MongoDB)
  - filter()  search box, meal category buttons and time limit
  - sort()    four ways to order the recipes
  - event delegation + find()  one click listener on the grid handles every Save button
  - reduce()  totals for the saved recipes
*/
document.addEventListener("DOMContentLoaded", async function () {
  const grid = document.getElementById("recipe-grid");
  const searchBox = document.getElementById("search");
  const timeSelect = document.getElementById("time-filter");
  const sortSelect = document.getElementById("sort-by");
  const categoryButtons = document.getElementById("category-buttons");
  const resultCount = document.getElementById("result-count");
  const saveMessage = document.getElementById("save-message");

  const visitorId = getVisitorId();
  let RECIPES = []; // filled from the server
  let saved = []; // slugs of the recipes this visitor saved
  let category = "all"; // the meal category that is selected right now

  // Load the recipes and the saved list from the server
  try {
    RECIPES = await api("/api/recipes");
    const savedData = await api("/api/saved?visitor=" + visitorId);
    saved = savedData.slugs;
  } catch (error) {
    showEmpty(grid, "Could not load the recipes", error.message);
    resultCount.textContent = "";
    return;
  }

  // Values passed from the home page (for example recipes.html?category=dinner)
  searchBox.value = readQuery("q");
  const startCategory = readQuery("category");
  if (startCategory !== "") {
    category = startCategory;
  }
  const startTime = readQuery("time");
  if (startTime !== "") {
    timeSelect.value = startTime;
  }

  // Does a recipe match every word typed in the search box?
  function matchesSearch(recipe, text) {
    // keep only letters, numbers and spaces so the text is safe inside a RegExp
    const clean = text.replace(/[^a-z0-9 ]/gi, "");
    const words = clean.split(" ").filter(function (word) {
      return word !== "";
    });
    const haystack = recipe.name + " " + recipe.category + " " + recipe.description + " " + recipe.core.join(" ");

    const found = words.filter(function (word) {
      const pattern = new RegExp(word, "i"); // "i" = ignore upper and lower case
      return pattern.test(haystack);
    });
    return found.length === words.length;
  }

  // Compare functions for sort(): negative = a first, positive = b first
  function compareRecipes(a, b) {
    const choice = sortSelect.value;
    if (choice === "time-asc") {
      return a.minutes - b.minutes;
    }
    if (choice === "time-desc") {
      return b.minutes - a.minutes;
    }
    if (choice === "name-desc") {
      if (a.name < b.name) return 1;
      if (a.name > b.name) return -1;
      return 0;
    }
    // default: name A to Z
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  }

  // Updates the "saved recipes" box using reduce()
  function showSummary() {
    const savedRecipes = saved
      .map(function (id) {
        return RECIPES.find(function (recipe) {
          return recipe.id === id;
        });
      })
      .filter(function (recipe) {
        return recipe !== undefined;
      });

    const totalMinutes = savedRecipes.reduce(function (sum, recipe) {
      return sum + recipe.minutes;
    }, 0);

    document.getElementById("saved-count").textContent = savedRecipes.length;
    document.getElementById("saved-minutes").textContent = totalMinutes;
    if (savedRecipes.length === 0) {
      document.getElementById("saved-average").textContent = 0;
      document.getElementById("saved-names").textContent = "Nothing saved yet. Press Save on a recipe.";
    } else {
      document.getElementById("saved-average").textContent = (totalMinutes / savedRecipes.length).toFixed(0);
      const names = savedRecipes.map(function (recipe) {
        return recipe.name;
      });
      document.getElementById("saved-names").textContent = names.join(", ");
    }
  }

  // Filters, sorts and draws the cards
  function render() {
    const visible = RECIPES.filter(function (recipe) {
      const categoryOk = category === "all" || recipe.category === category;
      const timeOk = timeSelect.value === "all" || recipe.minutes <= parseInt(timeSelect.value);
      return categoryOk && timeOk && matchesSearch(recipe, searchBox.value);
    });
    visible.sort(compareRecipes);

    grid.textContent = ""; // remove the old cards
    visible.forEach(function (recipe) {
      const isSaved = saved.indexOf(recipe.id) !== -1;
      grid.appendChild(buildRecipeCard(recipe, "../../", { save: true, saved: isSaved }));
    });

    // Fallback message when nothing matches
    if (visible.length === 0) {
      showEmpty(grid, "No recipes found", "Try another word, a different meal or a longer cooking time.");
    }
    resultCount.textContent = visible.length + " of " + RECIPES.length + " recipes shown";

    // Highlight the selected category button
    const buttons = categoryButtons.querySelectorAll("button");
    buttons.forEach(function (button) {
      if (button.dataset.category === category) {
        button.classList.add("is-selected");
      } else {
        button.classList.remove("is-selected");
      }
    });

    showSummary();
    lazyLoad();
  }

  // Search, time and sort update the list straight away
  searchBox.addEventListener("input", render);
  timeSelect.addEventListener("change", render);
  sortSelect.addEventListener("change", render);

  // Event delegation 1: one listener on the button group
  categoryButtons.addEventListener("click", function (e) {
    if (e.target.dataset.category === undefined) return;
    category = e.target.dataset.category;
    render();
  });

  // Event delegation 2: one listener on the grid instead of one per card.
  // Saving and un-saving is stored in MongoDB through the server.
  grid.addEventListener("click", async function (e) {
    const button = e.target;
    if (button.dataset.action !== "save") return;

    // find() looks up the recipe object that belongs to the clicked button
    const recipe = RECIPES.find(function (item) {
      return item.id === button.dataset.id;
    });

    saveMessage.textContent = "";
    button.disabled = true;
    try {
      const position = saved.indexOf(recipe.id);
      if (position === -1) {
        await api("/api/saved", jsonRequest("POST", { visitorId: visitorId, slug: recipe.id }));
        saved.push(recipe.id);
        button.textContent = "Saved";
        button.classList.add("is-saved");
      } else {
        await api("/api/saved/" + recipe.id + "?visitor=" + visitorId, { method: "DELETE" });
        saved.splice(position, 1);
        button.textContent = "Save";
        button.classList.remove("is-saved");
      }
      showSummary();
    } catch (error) {
      saveMessage.textContent = error.message;
    }
    button.disabled = false;
  });

  document.getElementById("clear-filters").addEventListener("click", function () {
    searchBox.value = "";
    category = "all";
    timeSelect.value = "all";
    sortSelect.value = "name-asc";
    render();
  });

  render();
});
