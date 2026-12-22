/*
  ui.js: small helpers used by several pages.
  Most functions here only create elements; the page scripts decide where they go.
  At the bottom are getVisitorId() and api(), which talk to our server.
*/

// Creates an element with an optional class name and text
function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

// Reads one value from the address bar, for example ?id=tomato-pasta
function readQuery(key) {
  const query = window.location.search.slice(1); // remove the "?"
  const pairs = query.split("&");
  const match = pairs.find(function (pair) {
    return pair.split("=")[0] === key;
  });
  if (match === undefined) {
    return "";
  }
  // forms send spaces as "+" or "%20"
  return match.split("=")[1].replace(/\+|%20/g, " ");
}

/*
  Builds one recipe card.
  root    = path back to the site root
  options = { save: true/false, saved: true/false, note: "extra line" }
*/
function buildRecipeCard(recipe, root, options) {
  const detailsLink = root + "pages/html/recipe.html?id=" + recipe.id;

  const card = makeElement("article", "recipe-card");

  // Picture (lazy loaded: data-src is copied into src by lazyLoad())
  const pictureLink = makeElement("a", "card-picture");
  pictureLink.href = detailsLink;
  const image = makeElement("img", "lazy");
  image.dataset.src = root + "assets/images/" + recipe.image;
  image.alt = recipe.alt;
  image.width = 452;
  image.height = 330;
  pictureLink.appendChild(image);

  // Text
  const body = makeElement("div", "card-body");
  const title = makeElement("h3");
  const titleLink = makeElement("a", "", recipe.name);
  titleLink.href = detailsLink;
  title.appendChild(titleLink);
  const description = makeElement("p", "card-description", recipe.description);
  const facts = makeElement("p", "card-facts", recipe.minutes + " min  |  " + recipe.difficulty + "  |  serves " + recipe.servings);

  body.appendChild(title);
  body.appendChild(description);
  body.appendChild(facts);

  if (options.note) {
    body.appendChild(makeElement("p", "card-note", options.note));
  }

  // Buttons
  const actions = makeElement("div", "card-actions");
  const viewLink = makeElement("a", "button button-small", "View recipe");
  viewLink.href = detailsLink;
  actions.appendChild(viewLink);

  if (options.save) {
    // data-action and data-id are read by the parent's click listener (event delegation)
    const saveButton = makeElement("button", "button button-small button-outline", "Save");
    saveButton.type = "button";
    saveButton.dataset.action = "save";
    saveButton.dataset.id = recipe.id;
    if (options.saved) {
      saveButton.textContent = "Saved";
      saveButton.classList.add("is-saved");
    }
    actions.appendChild(saveButton);
  }
  body.appendChild(actions);

  card.appendChild(pictureLink);
  card.appendChild(body);
  return card;
}

// Message shown when a list has nothing to display
function showEmpty(parent, title, text) {
  const box = makeElement("div", "empty-message");
  box.appendChild(makeElement("h3", "", title));
  box.appendChild(makeElement("p", "", text));
  parent.appendChild(box);
}

/*
  The two helpers below are used by every page that talks to the server.
*/

// An anonymous id for this browser, kept in localStorage.
// The server uses it to remember which recipes this visitor saved.
function getVisitorId() {
  let id = localStorage.getItem("pantrypal-visitor");
  if (id === null) {
    id = "v-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem("pantrypal-visitor", id);
  }
  return id;
}

// Calls one of our /api routes and returns the JSON answer.
// If the server answers with an error, it throws an Error that holds the server's message.
async function api(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }

  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    throw new Error("The server sent an unexpected answer.");
  }

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong.");
  }
  return data;
}

// Options for sending JSON with fetch
function jsonRequest(method, body) {
  return {
    method: method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
}
