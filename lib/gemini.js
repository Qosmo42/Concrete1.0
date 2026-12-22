/*
  gemini.js: the one place that talks to Google's Gemini API.
  The API key stays on the server (GEMINI_API_KEY), it is never sent to the browser.
*/

// The model can be changed with the GEMINI_MODEL environment variable
const DEFAULT_MODEL = "gemini-3.8-flash";

async function askGemini(systemPrompt, contents) {
  // The package is loaded when needed, so the rest of the app still starts without a key
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  const response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    contents: contents,
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: "application/json"
    }
  });

  return response.text;
}

// True when Gemini says we are sending too many requests (free keys have limits)
function isRateLimit(error) {
  const text = String(error && (error.status || error.message || error));
  return text.includes("429") || text.includes("RESOURCE_EXHAUSTED");
}

module.exports = { askGemini, isRateLimit };
