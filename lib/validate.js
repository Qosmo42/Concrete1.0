/*
  validate.js: checks and cleans everything that comes from the browser.
  The server never trusts the data it receives, even though the page also checks it.
  These are plain functions with no database or network code, so they are easy to test.
*/

// Ids made by the browser: letters, numbers and hyphens, 8 to 64 characters
const ID_PATTERN = /^[a-z0-9-]{8,64}$/i;

// A recipe slug such as tomato-pasta
const SLUG_PATTERN = /^[a-z0-9-]{2,60}$/;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isId(value) {
  return typeof value === "string" && ID_PATTERN.test(value);
}

function isSlug(value) {
  return typeof value === "string" && SLUG_PATTERN.test(value);
}

// One ingredient: 2 to 30 letters or spaces. Returns "" when it is not valid.
function cleanIngredient(value) {
  if (typeof value !== "string") return "";
  const text = value.replace(/^\s+|\s+$/g, "");
  return /^[a-z ]{2,30}$/i.test(text) ? text : "";
}

// A list of ingredients: valid ones only, no repeats, at most 15
function cleanIngredients(list) {
  if (!Array.isArray(list)) return [];
  const result = [];
  list.forEach(function (item) {
    const text = cleanIngredient(item);
    const lower = text.toLowerCase();
    const repeated = result.filter(function (known) {
      return known.toLowerCase() === lower;
    });
    if (text !== "" && repeated.length === 0 && result.length < 15) {
      result.push(text);
    }
  });
  return result;
}

// Maximum cooking time: a whole number from 5 to 240, or null for "any time"
function cleanMinutes(value) {
  const number = parseInt(value);
  if (isNaN(number) || number < 5 || number > 240) return null;
  return number;
}

// A follow-up question: plain text, at most 200 characters
function cleanQuestion(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f]/g, " ").replace(/^\s+|\s+$/g, "").slice(0, 200);
}

// The contact form. Returns { errors: [...], clean: {...} }
function checkMessage(body) {
  const errors = [];
  const name = typeof body.name === "string" ? body.name.replace(/^\s+|\s+$/g, "") : "";
  const email = typeof body.email === "string" ? body.email.replace(/^\s+|\s+$/g, "") : "";
  const text = typeof body.text === "string" ? body.text.replace(/^\s+|\s+$/g, "") : "";

  if (name.length < 2 || name.length > 60) errors.push("Name must be 2 to 60 characters.");
  if (!EMAIL_PATTERN.test(email) || email.length > 100) errors.push("Enter a valid email address.");
  if (text.length < 5 || text.length > 1000) errors.push("Message must be 5 to 1000 characters.");

  return { errors: errors, clean: { name: name, email: email, text: text } };
}

module.exports = {
  isId,
  isSlug,
  cleanIngredient,
  cleanIngredients,
  cleanMinutes,
  cleanQuestion,
  checkMessage
};
