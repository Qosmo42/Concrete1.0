export function sendData(res, data, message, statusCode = 200) {
  return res.status(statusCode).json({ success: true, message, data });
}

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function toObjectId(id) {
  return mongooseIsValidObjectId(id) ? id : null;
}

// Kept local to avoid importing mongoose in every utility module.
function mongooseIsValidObjectId(id) {
  return /^[a-f\d]{24}$/i.test(String(id || ""));
}

export function formatBdt(amount) {
  return `BDT ${Number(amount || 0).toLocaleString("en-BD")}`;
}
