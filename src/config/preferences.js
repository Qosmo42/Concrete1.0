export const preferenceStoragePrefix = "noqta-pos:preferences:";

export const preferenceOptions = Object.freeze({
  language: ["en", "ar"],
  theme: ["system", "light", "dark"],
  invoiceLayout: ["a4", "receipt"],
});

export const defaultPreferences = Object.freeze({
  language: "en",
  theme: "system",
  invoiceLayout: "a4",
});
