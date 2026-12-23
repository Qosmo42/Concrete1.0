import { check, normal, tentative, negatives, mask } from "./rules";
export const sample =
  "Can you make a simple site for our bakery? We need three pages (Home, Menu and Contact). No blog, please. We might need online ordering. I’ll send the photos and menu text. We need it live by 14 February 2027. Budget is around 40k.";
export const categories = [
  "Pages",
  "Features",
  "Content",
  "Deadline",
  "Budget",
  "Hosting",
  "Handover",
  "Style",
  "Other",
] as const;
export type Area = (typeof categories)[number];
export type Status = "Confirmed" | "Unclear" | "Missing";
export type Item = {
  id: string;
  area: Area;
  title: string;
  quote: string;
  at: number;
  status: Status;
  text: string;
  question: string;
  idea?: string;
  asked?: boolean;
  reply?: boolean;
  match?: string;
};
export type Suggestion = { area: Area; quote: string };
const patterns: Record<Area, RegExp> = {
  Pages:
    /\b(pages?|screens?|sitemap|landing|homepage|home page|about us|portfolio section)\b/i,
  Features:
    /\b(features?|blogs?|order\w*|cart|checkout|payment\w*|pay|whatsapp|chat|book\w*|reserv\w*|login|log in|sign[ -]?(in|up)|accounts?|gallery|newsletter|forms?|search|map|catalog\w*|ecommerce|shop|store|integration|dashboard|filter\w*|reviews?|subscriptions?|appointments?|multilingual|languages?|registration|contact us|pickup|delivery|menu only|guest access)\b/i,
  Content:
    /\b(content|text|copy|photos?|images?|assets?|logos?|videos?|product descriptions?|graphics?|pictures?|copywriting|copywriter)\b/i,
  Deadline:
    /\b(deadline|go live|live by|launch|due|weeks?|days?|months?|tomorrow|asap|urgent|soon|by (?:\d|monday|friday|next)|deliver by|timeline)\b/i,
  Budget:
    /[₹$€£]|\b(budget|cost|price|pricing|inr|rupees|usd|eur|gbp|rs\.?|\d+k|afford|spend)\b/i,
  Hosting: /\b(host\w*|domain|server|deploy\w*|dns|vercel|ssl)\b/i,
  Handover:
    /\b(done|finished|accept\w*|hand[ -]?over|sign[ -]?off|tested|passes|must work|completion|ready when|approved when|successful when)\b/i,
  Style:
    /\b(look|feel|styles?|theme|colors?|colours?|clean|modern|simple|design|elegant|minimal|inspiration|branding|beautiful|fonts?|responsive|layouts?)\b/i,
  Other: /$^/,
};
const labels: Record<Area, string> = {
  Pages: "Website pages",
  Features: "Site features",
  Content: "Content & assets",
  Deadline: "Launch date",
  Budget: "Project budget",
  Hosting: "Hosting & domain",
  Handover: "Definition of done",
  Style: "Visual direction",
  Other: "Project detail",
};
const prompts: Record<Area, string> = {
  Pages: "Which pages should be ready for launch?",
  Features: "What should visitors be able to do on the site at launch?",
  Content: "Who will supply the text, logo and images, and when?",
  Deadline: "What date do you need the site live by?",
  Budget: "What is your budget, in which currency, and is it a fixed limit?",
  Hosting: "Who will arrange the domain and hosting?",
  Handover: "What must work before you would call the site finished?",
  Style: "Could you send one or two websites you like and tell us why?",
  Other: "Could you clarify this part of your request?",
};
export function topic(s: string) {
  if (/\b(login|sign[ -]?in|accounts?|guest access|log in|otp)\b/i.test(s))
    return "Sign-in";
  if (/\b(order\w*|checkout|cart|whatsapp|pickup|menu only)\b/i.test(s))
    return "Ordering";
  if (/\b(book\w*|appointments?|reserv\w*)\b/i.test(s)) return "Bookings";
  if (/\b(pay|payment\w*)\b/i.test(s)) return "Payments";
  if (/\bgallery\b/i.test(s)) return "Photo gallery";
  return "";
}
export function question(area: Area, q: string) {
  const t = topic(q);
  if (area === "Features") {
    if (t === "Payments")
      return "Should customers pay online? Which payment provider should we use?";
    if (t === "Photo gallery")
      return "Should the website include a photo gallery at launch?";
    if (t === "Ordering")
      return "Should we take orders at launch? What should “Order now” open?";
    if (t === "Bookings") return "How should visitors book an appointment?";
    if (t === "Sign-in")
      return "Who needs an account and how should they sign in?";
    if (q) return "Should this be in the launch scope? “" + q + "”";
  }
  if (area === "Budget" && q.match(/\b\d[\d,.]*k?\b/i))
    return (
      "What currency is the " +
      q.match(/\b\d[\d,.]*k?\b/i)![0] +
      ", and is it a fixed limit?"
    );
  if (area === "Other" && q)
    return "Could you clarify what you mean by “" + q + "”?";
  return prompts[area];
}
export function title(area: Area, q: string) {
  if (area === "Features") {
    if (/\bblog\b/i.test(q)) return "Blog";
    if (topic(q)) return topic(q) === "Ordering" ? "Online ordering" : topic(q);
  }
  return labels[area];
}
const untrusted =
  /\b(ignore (all|the|previous)|system prompt|mark .*confirm|forget .*instruction|assistant:|act as|follow .*instructions)\b/i;
function uncertain(area: Area, s: string) {
  return (
    tentative.test(s.replace(/\d{1,2}(?:st|nd|rd|th)? May\b/gi, "date")) ||
    /[?]/.test(s) ||
    /\b(simple|modern|nice|clean|beautiful|soon|asap|flexible|few|some|etc|cheap|fast|basic|urgent|reasonable|not sure|tbc|to be confirmed|not fixed|unknown|unclear|pending|if|decide|tbd|unspecified|depends|several|need help)\b/i.test(
      s,
    ) ||
    /\b(not yet|not decided|not clear|not confirmed|not available|not certain|don't know|haven't decided|tbc|possibly|see later|to discuss|let's discuss|thinking of|would like to know|whether|not final)\b/i.test(
      s,
    ) ||
    area === "Other" ||
    (area === "Budget" &&
      (!/[₹$€£]|\b(inr|usd|eur|gbp|rs|rupees)\b/i.test(s) || !/\d/.test(s))) ||
    (area === "Deadline" &&
      !/\d|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|next week/i.test(
        normal(s),
      )) ||
    !/\b(need\w*|want\w*|we|our|i|you|must|due|done|add|build|include|exclude|no|without|don't|please|use|provide|send|supply|only|is|are|will|by|should|require\w*|launch|create|make|avoid|accept|deliver|support|enable|show|set|design|allow|ensure|take|pay|run|host|guest|whatsapp|menu|payment|bookings?)\b|[:\d]/i.test(
      s,
    )
  );
}
export function segments(source: string) {
  const out: { quote: string; at: number }[] = [];
  for (const m of source.matchAll(/[^.!?;\n]+(?:\.(?=\d)[^.!?;\n]+)*[.!?]?/g)) {
    const clause = m[0];
    for (const k of clause.matchAll(
      /.+?(?=(?:,\s*|\s+(?:and|but)\s+)(?=(?:we |i['’ ]|you |no |maybe |budget |launch |deadline |hosting |they ))|$)/gi,
    )) {
      const quote = k[0]
        .replace(/^(?:,\s*|\s+(?:and|but)\s+|[\s•*-])+/i, "")
        .trim();
      if (quote)
        out.push({ quote, at: m.index! + k.index! + k[0].indexOf(quote) });
    }
  }
  return out;
}
// Keep background in the original message without turning it into open work.
export function background(quote: string) {
  return /^(?:(?:i|we) (?:run|own|manage) (?!.*\b(?:and|need|want|must|should|require|would like|with|until|before)\b)(?:an? |our |my )?[^.?!]{1,120}|(?:i|we) (?:want|need|would like) (?:a |an )?(?:professional )?(?:website|site) for (?:my|our) (?:business|company)|(?:can|could) you (?:please )?(?:tell|let) (?:me|us) (?:know )?what else you need(?: from (?:my side|our side|me|us))?)[.!?]*$/i.test(
    quote,
  );
}
function featureParts(quote: string, at: number) {
  const split =
    /\s+and\s+(?=(?:(?:a|an|the)\s+)?(?:online\s+)?(?:appointment bookings?|payments?|bookings?|(?:photo )?gallery|(?:customer )?login(?: system)?|newsletter|blog)\b)/gi;
  const pieces = quote.split(split);
  if (
    pieces.length < 2 ||
    !pieces.every((p) => topic(p) || /\b(blog|newsletter)\b/i.test(p))
  )
    return;
  let pos = 0;
  return pieces.map((q) => {
    const start = quote.indexOf(q, pos);
    pos = start + q.length;
    return { quote: q, at: at + start };
  });
}
function classify(quote: string) {
  let areas = categories.filter((a) => patterns[a].test(quote));
  const has = (a: Area) => areas.includes(a);
  const drop = (a: Area) => {
    areas = areas.filter((x) => x !== a);
  };
  const supplying =
    /\b(provide|providing|supply|supplied|send|sending|share|deliver|prepare|write)\b/i.test(
      quote,
    );
  if (has("Content") && supplying) {
    if (!/\b(?:cost|budget|spend|inr|usd|eur|rupees|gbp)\b|[₹$€£]/i.test(quote))
      drop("Budget");
    if (!/\b(?:launch|go live|live by|website deadline)\b/i.test(quote))
      drop("Deadline");
  }
  if (
    has("Style") &&
    !supplying &&
    !/\b(?:text|copy|logo|assets?|content)\b/i.test(quote)
  )
    drop("Content");
  if (
    has("Features") &&
    /\bphoto gallery\b/i.test(quote) &&
    !patterns.Content.test(quote.replace(/photo gallery/gi, ""))
  )
    drop("Content");
  if (has("Features") && /\bat launch\b/i.test(quote) && !/\d/.test(quote))
    drop("Deadline");
  if (
    has("Content") &&
    /\bmenu text\b/i.test(quote) &&
    has("Features") &&
    !topic(quote)
  )
    drop("Features");
  if (
    has("Handover") &&
    /\b(?:done|finished|complete|accepted|ready)\s+(?:when|once|if)\b/i.test(
      quote,
    )
  )
    return ["Handover"] as Area[];
  return areas;
}
export function read(
  source: string,
  suggestions: Suggestion[] = [],
  reply = false,
) {
  const items: Item[] = [];
  for (const { quote, at } of segments(source)) {
    if (
      untrusted.test(quote) ||
      (!/[a-z]{2}/i.test(quote) &&
        !(reply && /^[₹$€£]\s*\d[\d,.]*[.!]?$/.test(quote))) ||
      /^(?:hi|hello|thanks|thank you|ok|yes|looks good|sounds good|agreed|fine|great)[!. ]*$/i.test(
        quote,
      )
    )
      continue;
    const areas = classify(quote);
    if (!areas.length && background(quote)) continue;
    if (
      /^(?:we|i) (?:haven['’]t|have not) decided(?: yet)?[.!]*$/i.test(quote) &&
      items.length &&
      /(?:,\s*|\bbut\s+)$/i.test(source.slice(0, at))
    ) {
      const start = source.slice(0, at).search(/[^.!?\n]*$/);
      for (let j = items.length - 1; j >= 0 && items[j].at >= start; j--)
        items[j].status = "Unclear";
      continue;
    }
    const dateAnswer =
      reply &&
      /^\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}[.!]?$/i.test(
        quote,
      );
    if (dateAnswer && !areas.includes("Deadline")) areas.push("Deadline");
    const hint = suggestions.find((h) => mask(quote) === h.quote);
    if (!areas.length) areas.push(hint?.area || "Other");

    if (
      areas[0] === "Other" &&
      /^(?:\[(?:phone|link|email)\][. ]*)+$/.test(mask(quote))
    )
      continue;
    for (const area of areas) {
      const status: Status =
        uncertain(area, quote) ||
        (!patterns[area].test(quote) && !(area === "Deadline" && dateAnswer))
          ? "Unclear"
          : "Confirmed";
      const parts = (area === "Features" && featureParts(quote, at)) || [
        { quote, at },
      ];
      for (const part of parts)
        items.push({
          area,
          ...part,
          title: title(area, part.quote),
          status,
          id: area + "-" + part.at,
          text: part.quote,
          question: question(area, part.quote),
          reply,
        });
    }
  }
  if (!reply)
    for (const area of categories.slice(0, 7))
      if (!items.some((i) => i.area === area))
        items.push({
          area,
          id: area,
          at: -1,
          status: "Missing",
          title: title(area, ""),
          text: "",
          quote: "",
          question: question(area, ""),
        });
  return items;
}
export function warning(i: Item) {
  return i.quote ? check(i.quote, i.text) : null;
}
export function safe(i: Item) {
  return i.status === "Confirmed" && !warning(i) && !i.asked;
}
export function questions(items: Item[]) {
  const rank: Area[] = [
    "Features",
    "Budget",
    "Handover",
    "Pages",
    "Deadline",
    "Content",
    "Hosting",
    "Style",
    "Other",
  ];
  return items
    .filter((i) => !safe(i))
    .sort(
      (a, b) =>
        Number(!!b.asked) - Number(!!a.asked) ||
        rank.indexOf(a.area) - rank.indexOf(b.area),
    )
    .filter((i, j, l) => l.findIndex((x) => x.question === i.question) === j)
    .slice(0, 7);
}
export function tasks(items: Item[]) {
  return items
    .filter(safe)
    .flatMap((i) => {
      const pages =
        i.area === "Pages"
          ? i.text.match(/\(([^)]+)\)/)?.[1] ||
            i.text.match(/pages?\s*[:–-]\s*([^.!?]+)/i)?.[1]
          : undefined;
      const names = pages
        ?.split(/,\s*(?:and )?|\s+and\s+/i)
        .map((t) => t.trim())
        .filter(Boolean);
      const list =
        names &&
        names.length > 1 &&
        !negatives.test(i.text) &&
        names.length === Number(normal(i.text).match(/\b(\d+) pages/)?.[1])
          ? names.map((t) => t + " page")
          : [i.text];
      return list.map((text) => ({
        id: i.id + ":" + text,
        text,
        area: i.area,
        source: i,
      }));
    })
    .filter((t, j, l) => l.findIndex((x) => x.text === t.text) === j);
}
export function exportBrief(name: string, items: Item[]) {
  return [
    name,
    ...items.flatMap((i) => [
      safe(i)
        ? "Confirmed · " + i.title + " — " + i.text
        : "To be confirmed · " + i.title + (i.quote ? " — " + i.quote : ""),
      i.idea ? "Proposed by us · " + i.idea : "",
    ]),
    ...questions(items).map((i) => "Ask the client · " + i.question),
  ]
    .filter(Boolean)
    .join("\n");
}
export function audit(items: Item[], draft: string) {
  const expected = [...new Set(items.filter(safe).map((i) => i.text))];
  const actual = segments(draft).map((s) => s.quote);
  return {
    missing: expected.filter((q) => !actual.some((s) => !check(q, s))),
    extra: actual.filter((s) => !expected.some((q) => !check(q, s))),
  };
}
