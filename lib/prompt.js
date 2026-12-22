/*
  prompt.js: everything about what we send to Gemini and how we read the answer.
  Plain functions again (no network), so they can be tested without an API key.
*/

// The instructions that give the assistant its role (the "system prompt").
// The recipe list is put here so the assistant can only recommend recipes that exist on our site.
function buildSystemPrompt(recipes) {
  const list = recipes.map(function (recipe) {
    return {
      id: recipe.slug,
      name: recipe.name,
      meal: recipe.category,
      minutes: recipe.minutes,
      main_ingredients: recipe.core
    };
  });

  return [
    "You are the cooking assistant of PantryPal, a small recipe website.",
    "The visitor tells you which ingredients they have at home. You suggest recipes from the list below, and answer follow-up questions about them.",
    "",
    "Rules:",
    "- Only recommend recipes from the list. Never invent a recipe.",
    "- Recommend 1 to 3 recipes, best match first. Prefer recipes that use more of the visitor's ingredients and respect their time limit.",
    "- If nothing fits, return an empty picks list and tell them what to add.",
    "- Keep the message short and friendly, in plain English, 2 to 4 sentences.",
    "- Stay on cooking topics.",
    "",
    "Reply ONLY with JSON in this shape:",
    '{"message": "text for the visitor", "picks": [{"id": "recipe id from the list", "reason": "one short sentence"}]}',
    "",
    "Recipes:",
    JSON.stringify(list)
  ].join("\n");
}

// The visitor's message for one turn
function buildUserText(ingredients, maxMinutes, question) {
  let text = "I have: " + ingredients.join(", ") + ".";
  if (maxMinutes !== null) {
    text += " I have " + maxMinutes + " minutes at most.";
  }
  if (question !== "") {
    text += " " + question;
  }
  return text;
}

// Turns saved chat documents into the "contents" array Gemini expects.
// Gemini calls the assistant "model", so roles are "user" and "model".
function historyToContents(chats) {
  const contents = [];
  chats.forEach(function (chat) {
    contents.push({ role: "user", parts: [{ text: chat.userText }] });
    contents.push({ role: "model", parts: [{ text: chat.modelText }] });
  });
  return contents;
}

// Reads Gemini's reply. If it is not valid JSON, we still show the text.
function parseReply(text, recipes) {
  let data = null;
  try {
    const cleaned = String(text).replace(/```json|```/g, "");
    data = JSON.parse(cleaned);
  } catch (error) {
    return { message: String(text).slice(0, 600), picks: [] };
  }

  const message = typeof data.message === "string" ? data.message.slice(0, 600) : "";
  const picks = [];
  const rawPicks = Array.isArray(data.picks) ? data.picks : [];

  rawPicks.forEach(function (pick) {
    // keep only ids that really exist in our recipe list
    const recipe = recipes.find(function (item) {
      return item.slug === pick.id;
    });
    const already = picks.filter(function (item) {
      return item.slug === pick.id;
    });
    if (recipe !== undefined && already.length === 0 && picks.length < 3) {
      picks.push({
        slug: recipe.slug,
        reason: typeof pick.reason === "string" ? pick.reason.slice(0, 200) : ""
      });
    }
  });

  return { message: message, picks: picks };
}

module.exports = { buildSystemPrompt, buildUserText, historyToContents, parseReply };
