import { firebaseConfig as cfg } from "../src/firebase-config.js";
const res = await fetch(
  "https://identitytoolkit.googleapis.com/v1/projects?key=" + cfg.apiKey,
);
const data = await res.json();
if (!res.ok || String(data.projectId) !== cfg.messagingSenderId)
  throw Error("Check Firebase browser settings and allowed origins.");
for (const domain of [
  "localhost",
  "127.0.0.1",
  "kimotechnology.net",
  ...process.argv.slice(2),
])
  console.log(
    domain,
    data.authorizedDomains.includes(domain)
      ? "OK"
      : "Add to Firebase Authentication > Settings > Authorized domains",
  );
