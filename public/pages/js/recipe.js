/*
  recipe.js: one page that shows any recipe.
  The recipe is selected by its URL, for example recipe.html?id=tomato-pasta.
  Recipe details and saved status are loaded from MongoDB through the server.
*/
document.addEventListener("DOMContentLoaded", async function () {
  const mount = document.getElementById("recipe-detail");
  const id = readQuery("id");
  const visitorId = getVisitorId();

  let recipe;
  try {
    recipe = await api("/api/recipes/" + id);
  } catch (error) {
    showEmpty(mount, "Recipe not found", "Go back to the recipe library and pick one from the list.");
    return;
  }

  let saved = [];
  let savedAvailable = true;
  try {
    const savedData = await api("/api/saved?visitor=" + visitorId);
    saved = savedData.slugs;
  } catch (error) {
    savedAvailable = false;
  }

  document.title = recipe.name + " | PantryPal";
  document.getElementById("crumb-title").textContent = recipe.name;

  // Top part: picture and basic facts.
  const top = makeElement("div", "recipe-top");

  const image = makeElement("img", "lazy");
  image.dataset.src = "../../assets/images/" + recipe.image;
  image.alt = recipe.alt;
  image.width = 452;
  image.height = 330;

  const intro = makeElement("div", "recipe-intro");
  intro.appendChild(makeElement("h1", "", recipe.name));
  intro.appendChild(makeElement("p", "lead", recipe.description));
  intro.appendChild(makeElement("p", "recipe-facts", recipe.minutes + " minutes  |  " + recipe.difficulty + "  |  serves " + recipe.servings));

  const links = makeElement("div", "button-row");
  const save = makeElement(
    "button",
    "button button-outline" + (saved.indexOf(recipe.id) !== -1 ? " is-saved" : ""),
    saved.indexOf(recipe.id) !== -1 ? "Saved" : "Save recipe"
  );
  save.type = "button";
  save.disabled = !savedAvailable;
  const back = makeElement("a", "button", "Back to recipes");
  back.href = "recipes.html";
  const match = makeElement("a", "button button-outline", "Try Pantry Match");
  match.href = "ai-kitchen.html";
  links.appendChild(save);
  links.appendChild(back);
  links.appendChild(match);
  intro.appendChild(links);

  const saveStatus = makeElement("p", "muted", savedAvailable ? "" : "Saved recipes are unavailable right now.");
  saveStatus.setAttribute("aria-live", "polite");
  intro.appendChild(saveStatus);

  top.appendChild(image);
  top.appendChild(intro);

  // Ingredient checklist.
  const ingredientBox = makeElement("section", "box");
  ingredientBox.appendChild(makeElement("h2", "", "Ingredients"));
  ingredientBox.appendChild(makeElement("p", "muted", "Tick the ones you already have."));
  const checklist = makeElement("ul", "checklist");
  recipe.ingredients.forEach(function (text) {
    const item = makeElement("li");
    const label = makeElement("label");
    const checkbox = makeElement("input");
    checkbox.type = "checkbox";
    label.appendChild(checkbox);
    label.appendChild(makeElement("span", "", text));
    item.appendChild(label);
    checklist.appendChild(item);
  });
  ingredientBox.appendChild(checklist);
  const progress = makeElement("p", "progress", "0 of " + recipe.ingredients.length + " ingredients ticked");
  ingredientBox.appendChild(progress);

  // Method.
  const stepsBox = makeElement("section", "box");
  stepsBox.appendChild(makeElement("h2", "", "Method"));
  const steps = makeElement("ol", "steps");
  recipe.steps.forEach(function (text) {
    steps.appendChild(makeElement("li", "", text));
  });
  stepsBox.appendChild(steps);

  const bottom = makeElement("div", "recipe-bottom");
  bottom.appendChild(ingredientBox);
  bottom.appendChild(stepsBox);

  mount.appendChild(top);
  mount.appendChild(bottom);

  // Save or remove this recipe in MongoDB, just like on the recipe listing page.
  save.addEventListener("click", async function () {
    if (!savedAvailable) return;
    save.disabled = true;
    saveStatus.textContent = "";

    try {
      if (saved.indexOf(recipe.id) === -1) {
        await api("/api/saved", jsonRequest("POST", {
          visitorId: visitorId,
          slug: recipe.id
        }));
        saved.push(recipe.id);
        save.textContent = "Saved";
        save.classList.add("is-saved");
      } else {
        await api("/api/saved/" + recipe.id + "?visitor=" + visitorId, {
          method: "DELETE"
        });
        saved = saved.filter(function (slug) { return slug !== recipe.id; });
        save.textContent = "Save recipe";
        save.classList.remove("is-saved");
      }
    } catch (error) {
      saveStatus.textContent = error.message;
    }

    save.disabled = false;
  });

  // Count the ticked boxes each time one changes.
  checklist.addEventListener("change", function () {
    let ticked = 0;
    const boxes = checklist.querySelectorAll("input");
    boxes.forEach(function (box) {
      if (box.checked) ticked++;
    });
    progress.textContent = ticked + " of " + recipe.ingredients.length + " ingredients ticked";
  });

  lazyLoad();
});
