/*
  kitchen.js: Pantry Match, the page that uses the Gemini assistant.

  How it works:
    1. the visitor builds a list of ingredients (all checked here first)
    2. "Find recipes" sends the list to our server: POST /api/suggest
    3. the server asks Gemini (with our recipes and the earlier chat turns) and sends back the answer
    4. this page shows the assistant's message and the recipe cards it picked
    5. the follow-up box sends another question in the same conversation, so the assistant remembers
*/
document.addEventListener("DOMContentLoaded", function () {
  const form = document.getElementById("ingredient-form");
  const input = document.getElementById("ingredient-input");
  const errorText = document.getElementById("ingredient-error");
  const pantryList = document.getElementById("pantry-list");
  const quickAdd = document.getElementById("quick-add");
  const timeSelect = document.getElementById("kitchen-time");
  const askButton = document.getElementById("ask-button");
  const status = document.getElementById("assistant-status");
  const conversation = document.getElementById("conversation");
  const results = document.getElementById("match-results");
  const followForm = document.getElementById("follow-form");
  const followInput = document.getElementById("follow-input");
  const followButton = document.getElementById("follow-button");

  const visitorId = getVisitorId();
  let conversationId = newConversationId();
  const pantry = []; // the ingredients typed or clicked by the visitor

  // A new id every time the page opens (or "Start over" is pressed), so each conversation has its own memory
  function newConversationId() {
    return "c-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  // Compares two words and ignores upper and lower case
  function sameWord(first, second) {
    return new RegExp("^" + first + "$", "i").test(second);
  }

  // Does the pantry already contain this word?
  function inPantry(word) {
    const found = pantry.filter(function (item) {
      return sameWord(item, word);
    });
    return found.length > 0;
  }

  // Draws the ingredient chips
  function showPantry() {
    pantryList.textContent = "";
    if (pantry.length === 0) {
      pantryList.appendChild(makeElement("span", "muted", "Nothing added yet."));
      return;
    }
    pantry.forEach(function (name) {
      const chip = makeElement("span", "pantry-chip");
      chip.appendChild(makeElement("span", "", name));
      const remove = makeElement("button", "", "x");
      remove.type = "button";
      remove.title = "Remove " + name;
      remove.dataset.name = name;
      chip.appendChild(remove);
      pantryList.appendChild(chip);
    });
  }

  // Adds one ingredient after checking it
  function addIngredient(text) {
    const name = text.replace(/^\s+|\s+$/g, ""); // remove spaces at both ends

    // Regular expression: 2 to 30 letters or spaces
    if (!/^[a-z ]{2,30}$/i.test(name)) {
      errorText.textContent = "Please type an ingredient using letters only.";
      return;
    }
    if (inPantry(name)) {
      errorText.textContent = name + " is already in your pantry.";
      return;
    }
    if (pantry.length >= 15) {
      errorText.textContent = "That is enough ingredients for now (15 at most).";
      return;
    }
    pantry.push(name);
    errorText.textContent = "";
    input.value = "";
    showPantry();
  }

  // Shows a question and the assistant's answer
  function showAnswer(question, data) {
    if (question !== "") {
      conversation.appendChild(makeElement("p", "you-said", "You: " + question));
    }
    conversation.appendChild(makeElement("div", "assistant-message", data.message));

    results.textContent = "";
    data.picks.forEach(function (pick) {
      results.appendChild(buildRecipeCard(pick.recipe, "../../", { save: false, note: pick.reason }));
    });
    if (data.picks.length === 0) {
      showEmpty(results, "No recipe to show", "Try adding more ingredients or allowing more cooking time.");
    }

    followForm.hidden = false;
    lazyLoad();
  }

  // Sends the ingredients (and an optional follow-up question) to the server
  async function askAssistant(question) {
    if (pantry.length === 0) {
      status.textContent = "Add at least one ingredient first.";
      return;
    }

    status.textContent = "Asking the assistant...";
    askButton.disabled = true;
    followButton.disabled = true;
    try {
      const data = await api(
        "/api/suggest",
        jsonRequest("POST", {
          visitorId: visitorId,
          conversationId: conversationId,
          ingredients: pantry,
          maxMinutes: timeSelect.value,
          question: question
        })
      );
      status.textContent = "";
      showAnswer(question, data);
    } catch (error) {
      status.textContent = error.message;
    }
    askButton.disabled = false;
    followButton.disabled = false;
  }

  // Back to a blank page and a new conversation
  function startOver() {
    pantry.splice(0, pantry.length);
    conversationId = newConversationId();
    conversation.textContent = "";
    results.textContent = "";
    showEmpty(results, "Nothing yet", "Add your ingredients, then press Find recipes.");
    followForm.hidden = true;
    status.textContent = "";
    errorText.textContent = "";
    showPantry();
  }

  // The form is checked in JavaScript, so stop the browser from reloading the page
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    addIngredient(input.value);
  });

  // Event delegation: one listener for all quick-add buttons
  quickAdd.addEventListener("click", function (e) {
    if (e.target.dataset.ingredient === undefined) return;
    addIngredient(e.target.dataset.ingredient);
  });

  // Event delegation: one listener for all remove buttons
  pantryList.addEventListener("click", function (e) {
    if (e.target.dataset.name === undefined) return;
    const position = pantry.indexOf(e.target.dataset.name);
    pantry.splice(position, 1);
    showPantry();
  });

  askButton.addEventListener("click", function () {
    askAssistant("");
  });

  followForm.addEventListener("submit", function (e) {
    e.preventDefault();
    const question = followInput.value.replace(/^\s+|\s+$/g, "");
    if (question.length < 2 || question.length > 200) {
      status.textContent = "Write a question of 2 to 200 characters.";
      return;
    }
    followInput.value = "";
    askAssistant(question);
  });

  document.getElementById("clear-pantry").addEventListener("click", startOver);

  startOver();
});
