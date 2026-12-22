const storageKey = "grand-theft-gta.local-browser.v1";
const visitorIdPattern = /^[a-f\d]{32}$/;

function visitorId() {
  const generated = Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (value) => value.toString(16).padStart(2, "0"),
  ).join("");
  try {
    const previous = localStorage.getItem(storageKey);
    if (visitorIdPattern.test(previous)) return previous;
    localStorage.setItem(storageKey, generated);
  } catch {
    // Use this session's identifier if browser storage is unavailable.
  }
  return generated;
}

export async function showRevealCount() {
  const counter = document.getElementById("visitor-count");
  try {
    const response = await fetch("/api/reveal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId: visitorId() }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return;
    const { total } = await response.json();
    if (!Number.isSafeInteger(total) || total < 1) return;
    document.getElementById("visitor-total").textContent =
      new Intl.NumberFormat("en-US").format(total);
    counter.hidden = false;
  } catch {
    // A media session can finish even when the local count service is unavailable.
  }
}
