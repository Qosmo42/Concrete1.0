// ---------------------------------------------------------------------------
// Website settings. Edit this file, then commit and push to publish a change.
// ---------------------------------------------------------------------------
export const CONFIG = {
  appTitle: "D365 F&O Access Control",
  appTitleAr: "نظام التحكم بصلاحيات D365 F&O",
  org: "AL OJAIMI Industrial Group",
  orgAr: "مجموعة العجيمي الصناعية",

  // The PIN that opens the site for everyone.
  // Open the site, go to Lists & Settings > Change the PIN, then press
  // "Make the lines for the new PIN". Paste the two lines here, replacing these.
  // While both are empty, each browser asks to create its own PIN on first use.
  pinSalt: "",
  pinCheck: "",

  // Lock the site after this many minutes without activity.
  autoLockMinutes: 15,

  // Optional: a shared records file, encrypted with the PIN, that loads when a
  // browser has no records yet. Example: "data/records.d365"
  // Leave it empty to keep records only in each browser.
  // Read "Sharing the records" in README.md before you use it.
  sharedDataFile: "",
};
