/*
  /api/suggest: Pantry Match, the Gemini assistant
    POST /   body { visitorId, conversationId, ingredients, maxMinutes, question }

  Steps:
    1. check the data from the browser
    2. load the recipes from MongoDB (they go into the system prompt)
    3. load the earlier turns of this conversation from MongoDB (the assistant's memory)
    4. ask Gemini
    5. save the new turn in MongoDB and send the answer back
*/
const express = require("express");
const Recipe = require("../models/Recipe");
const Chat = require("../models/Chat");
const { toPublic } = require("../lib/format");
const { isId, cleanIngredients, cleanMinutes, cleanQuestion } = require("../lib/validate");
const { buildSystemPrompt, buildUserText, historyToContents, parseReply } = require("../lib/prompt");
const { askGemini, isRateLimit } = require("../lib/gemini");

const router = express.Router();

router.post("/", async function (req, res) {
  const body = req.body || {};

  // 1. check the data
  if (!isId(body.visitorId) || !isId(body.conversationId)) {
    return res.status(400).json({ error: "Missing visitor or conversation id." });
  }
  const ingredients = cleanIngredients(body.ingredients);
  if (ingredients.length === 0) {
    return res.status(400).json({ error: "Add at least one ingredient first." });
  }
  const maxMinutes = cleanMinutes(body.maxMinutes);
  const question = cleanQuestion(body.question);

  try {
    // A simple limit so nobody can use up our free Gemini quota: 8 questions a minute per visitor
    const recent = await Chat.countDocuments({
      visitorId: body.visitorId,
      createdAt: { $gt: new Date(Date.now() - 60 * 1000) }
    });
    if (recent >= 8) {
      return res.status(429).json({ error: "Too many questions. Please wait a minute." });
    }

    // 2. recipes
    const recipes = await Recipe.find().lean();

    // 3. memory: the last 6 turns of this conversation, oldest first
    const past = await Chat.find({ visitorId: body.visitorId, conversationId: body.conversationId })
      .sort({ createdAt: -1 })
      .limit(6)
      .lean();
    past.reverse();
    const contents = historyToContents(past);

    // 4. ask Gemini: earlier turns + the new message
    const userText = buildUserText(ingredients, maxMinutes, question);
    contents.push({ role: "user", parts: [{ text: userText }] });
    const raw = await askGemini(buildSystemPrompt(recipes), contents);
    const reply = parseReply(raw, recipes);

    const message = reply.message !== "" ? reply.message : "Here is what I found in our recipes.";
    const picked = reply.picks.map(function (pick) {
      return recipes.find(function (recipe) {
        return recipe.slug === pick.slug;
      });
    });

    // 5. save this turn. The saved answer also names the recipes, so the next turn remembers them.
    const names = picked.map(function (recipe) {
      return recipe.name;
    });
    const modelText = names.length > 0 ? message + " Suggested: " + names.join(", ") + "." : message;
    await Chat.create({
      visitorId: body.visitorId,
      conversationId: body.conversationId,
      userText: userText,
      modelText: modelText,
      picks: reply.picks.map(function (pick) {
        return pick.slug;
      })
    });

    res.json({
      message: message,
      picks: reply.picks.map(function (pick, index) {
        return { reason: pick.reason, recipe: toPublic(picked[index]) };
      })
    });
  } catch (error) {
    console.error("suggest failed:", error.message);
    if (isRateLimit(error)) {
      return res.status(429).json({ error: "The assistant is busy right now. Please try again in a minute." });
    }
    res.status(502).json({ error: "The assistant could not answer. Please try again." });
  }
});

module.exports = router;
