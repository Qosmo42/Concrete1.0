const GOOGLE_SCRIPT_URL = process.env.GOOGLE_SCRIPT_URL;
const GOOGLE_SCRIPT_SECRET = process.env.GOOGLE_SCRIPT_SECRET;

// Reusable Google Apps Script API service
async function callGoogleScript(action, data = {}) {
  try {
    if (!GOOGLE_SCRIPT_URL || !GOOGLE_SCRIPT_SECRET) {
      throw new Error("Google Apps Script configuration is missing.");
    }

    const response = await fetch(GOOGLE_SCRIPT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        token: GOOGLE_SCRIPT_SECRET,
        action,
        data,
      }),
    });

    const result = await response.json();

    if (!result.success) {
      throw new Error(result.message || "Google Apps Script request failed.");
    }

    return result.result;
  } catch (error) {
    console.error(`Google Apps Script Error [${action}]:`, error.message);
    throw error;
  }
}

module.exports = { callGoogleScript };
