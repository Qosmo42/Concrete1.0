// Do not send the unredacted message across the browser boundary.
export function mask(s: string) {
  return s
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi, "[email]")
    .replace(
      /(?:https?:\/\/|www\.)[^\s<>"']+|\b(?:[\w-]+\.)+[a-z]{2,}(?:\/[^\s<>"]*)?/gi,
      (m) => "[link]" + (m.match(/[.,;!?)]+$/)?.[0] || ""),
    )
    .replace(/(?<!\w)(?:\+?\d|\(\d)(?:[(). -]*\d){6,}(?!\w)/g, (m) =>
      /^\d{4}-\d\d-\d\d$/.test(m) ? m : "[phone]",
    );
}
const counts =
  "zero one two three four five six seven eight nine ten eleven twelve".split(
    " ",
  );
export function normal(s: string) {
  return s
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, "$1")
    .replace(/\b(\d+)k\b/g, (_, n) => String(+n * 1000))
    .replace(/₹|\brs\.?|\brupees\b/g, " inr ")
    .replace(/\$/g, " usd ")
    .replace(/\bcan't\b/g, "cannot")
    .replace(/\bwon't\b/g, "will not")
    .replace(/n't\b/g, " not")
    .replace(/'ll\b/g, " will")
    .replace(/\b(?:please|a|the|an)\b/g, " ")
    .replace(/[.,!?;:](?!\d)|["“”()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => (counts.includes(w) ? String(counts.indexOf(w)) : w))
    .join(" ");
}
export const tentative =
  /\b(might|may(?!\s+\d)|maybe|possibly|could|perhaps|consider(?:ing)?|probably|optional(?:ly)?|unsure|undecided|not sure|if possible|if needed|ideally|around|about(?= \d)|roughly|approximately|approx|tbd|later|eventually|hope|prefer|thinking|potentially|depends|not decided|or)\b/i;
export const negatives =
  /\b(no|not|never|cannot|exclude[sd]?|without|avoid|except|don['’]t|won['’]t|isn['’]t|can['’]t)\b/i;
const units =
  /\b(pages?|screens?|days?|months?|weeks?|years?|hours?|sections?|products?|images?|posts?|items?|languages?|inr|usd|eur|gbp|jan\w*|feb\w*|march|apr\w*|may|june?|july?|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\b/gi;
const features =
  /\b(blogs?|checkout|payment\w*|ordering|orders?|carts?|shop|contact|menu|home|about|book\w*|accounts?|sign[ -]?in|login|whatsapp|galler\w*|reviews?|photos?|copy|content|hosting|domain|logo|text|mobile|only|before|after|by|until|at least|up to|fixed|maximum|minimum)\b/gi;
const actor = /\b(i|we|you|our|your|client|developer|team|they)\b/gi;
const tokens = (s: string, re: RegExp) => (s.match(re) || []).join("|");
export function check(source: string, draft: string) {
  const a = normal(source),
    b = normal(draft);
  if (a === b && source.includes("?") === draft.includes("?")) return null;
  const lost = a
    .replace(/\bmay\s+(?=\d)/g, "")
    .split(" ")
    .find((w) => tentative.test(w) && !b.split(" ").includes(w));
  let reason = "";
  if (!b) reason = "The requirement is empty.";
  else if (lost)
    reason = "Removing “" + lost + "” can turn a possibility into a promise.";
  else if (
    negatives.test(a) !== negatives.test(b) ||
    tokens(a, /\b(no|not|never|cannot|without)\b/g) !==
      tokens(b, /\b(no|not|never|cannot|without)\b/g)
  )
    reason = "The exclusion changed.";
  else if (tokens(a, /\d+(?:\.\d+)?/g) !== tokens(b, /\d+(?:\.\d+)?/g))
    reason = "A quantity, price or date changed.";
  else if (tokens(a, units) !== tokens(b, units))
    reason = "The unit, currency or date changed.";
  else if (tokens(a, actor) !== tokens(b, actor))
    reason = "Check who is responsible.";
  else if (tokens(a, features) !== tokens(b, features))
    reason = "The requested scope or a limit changed.";
  else if (
    tentative.test(a) !== tentative.test(b) ||
    source.includes("?") !== draft.includes("?")
  )
    reason = "The level of certainty changed.";
  return reason
    ? { label: "Needs review", reason }
    : {
        label: "Check this",
        reason:
          "This wording differs from the client’s. Check it against the source.",
      };
}
