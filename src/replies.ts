import {
  read,
  background,
  title,
  topic,
  question,
  tasks,
  safe,
  type Item,
  type Suggestion,
} from "./engine";
export function cleanReply(raw: string) {
  return raw
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(
          /^[\u200e\u200f]?(?:\[[\d/: .,apm\u202f-]+\]\s*|[\d/: .,apm\u202f-]+ - )[^:\n]{1,80}:\s*/i,
          "",
        )
        .replace(/^(?:\d{1,2}[.)]|[-•*])\s+/, ""),
    )
    .join("\n")
    .trim();
}
// A second sentence often describes how to implement the previous answer.
// Join only complementary evidence within the same message. Competing
// amounts, commitments and tentative answers still require review.
function combineDetails(text: string, parsed: Item[]) {
  const out: Item[] = [];
  for (const row of parsed) {
    const prev = out.at(-1);
    const gap = prev && text.slice(prev.at + prev.quote.length, row.at);
    if (
      !prev ||
      prev.area !== row.area ||
      prev.at + prev.quote.length >= row.at ||
      !gap ||
      !/^[ \t]+$/.test(gap)
    ) {
      out.push(row);
      continue;
    }
    const a = prev.quote,
      b = row.quote;
    const detail =
      (row.area === "Budget" &&
        safe(prev) &&
        /^(?:this|that|it) is (?:the |our )?(?:maximum|fixed|final|absolute) (?:amount|limit|budget)\b/i.test(
          b,
        ) &&
        !/\d|[₹$€£]/.test(b)) ||
      (row.area === "Hosting" &&
        safe(prev) &&
        /\b(?:buy|purchase|arrange|provide|pay for)\b/i.test(a) &&
        /\b(?:domain|hosting)\b/i.test(a) &&
        /\bdeploy\w*\b/i.test(b) &&
        !/\b(?:purchase|buy|domain|hosting)\b/i.test(b)) ||
      (row.area === "Features" &&
        safe(prev) &&
        topic(a) === topic(b) &&
        ((topic(a) === "Bookings" &&
          /\b(?:book now|booking)\b.*\b(?:button|form|open|select)\b/i.test(
            b,
          )) ||
          (topic(a) === "Sign-in" &&
            /\baccount\b/i.test(a) &&
            /\b(?:otp|password|sign in using|log in using)\b/i.test(b)))) ||
      (row.area === "Style" &&
        /^(?:we|i) (?:like|love)\b/i.test(a) &&
        /\b(?:websites?|sites?|designs?|layouts?)\b/i.test(a) &&
        /\b(?:theme|colou?rs?|fonts?)\b/i.test(b));
    if (
      !detail ||
      (!safe(row) && row.area !== "Budget") ||
      /\b(?:not|instead|maybe|might|may|possibly|optional|or|no longer|don't|won't|cannot)\b|\?/i.test(
        b,
      )
    ) {
      out.push(row);
      continue;
    }
    const quote = text.slice(prev.at, row.at + b.length);
    out[out.length - 1] = {
      ...prev,
      quote,
      text: quote,
      status: "Confirmed",
      question: question(prev.area, quote),
    };
  }
  return out;
}
export function analyseReply(
  raw: string,
  items: Item[],
  target = "",
  points: Suggestion[] = [],
) {
  const text = cleanReply(raw);
  const known = items.find((i) => i.id === target);
  const parsed = combineDetails(text, read(text, points, true));
  const seen = new Set<string>();
  const candidates = parsed.filter((i) => {
    const key = i.area + " " + i.quote.toLowerCase().replace(/[.! ]+$/, "");
    if (
      seen.has(key) ||
      /^(yes|no|ok(?:ay)?|sure|agreed|looks good|fine)[. !]*$/i.test(i.quote)
    )
      return false;
    seen.add(key);
    if (
      i.area === "Features" &&
      parsed.some((x) => x.at === i.at && x.area === "Handover")
    )
      return false;
    return !items.some(
      (old) =>
        safe(old) &&
        old.area === i.area &&
        old.quote.toLowerCase().replace(/[.! ]+$/, "") ===
          key.slice(i.area.length + 1),
    );
  });
  const batch = crypto.randomUUID();
  return candidates.map((i, index) => {
    const linked = candidates.length === 1 ? known : undefined;
    if (i.area === "Other" && linked) {
      i.area = linked.area;
      i.title = linked.title;
      i.question = question(i.area, i.quote);
    }
    const options = relatedItems(i, items);
    const existing = linked || (options.length === 1 ? options[0] : undefined);
    return {
      ...i,
      id: "reply-" + batch + "-" + index,
      match: existing?.id || "",
    };
  });
}

function featureKey(s: string) {
  const type = topic(s);
  if (
    type === "Ordering" &&
    !/\b(order\w*|checkout|cart|whatsapp|menu only|pickup)\b/i.test(s)
  )
    return "Payments";
  if (type) return type;
  const category = s.match(
    /\b(blog|gallery|newsletter|forms?|search|map|chat|dashboard|registration|subscription|reviews?|delivery|store|shop|catalog|integration|filter|languages?)\b/i,
  );
  return category?.[0].toLowerCase().replace(/s$/, "") || "";
}
function relatedItems(candidate: Item, items: Item[]) {
  const same = items.filter(
    (x) =>
      x.area === candidate.area &&
      x.area !== "Other" &&
      !x.id.startsWith("idea-"),
  );
  if (candidate.area !== "Features") return same;
  const key = featureKey(candidate.quote);
  const matches = same.filter((x) => !!key && featureKey(x.quote) === key);
  if (matches.length) return matches;
  return same.filter((x) => x.status === "Missing");
}

export function applyAnswers(
  items: Item[],
  answers: Item[],
  done: string[],
  omit: string[],
) {
  let next = items.slice();
  const replaced = new Set<string>();
  for (const row of answers) {
    const previous = next.find((x) => x.id === row.match);
    const value = { ...row, idea: previous?.idea };
    if (previous) {
      replaced.add(previous.id);
      next = next.map((x) => (x === previous ? value : x));
    } else next.push(value);
  }
  const checks = new Set(done);
  const work = tasks(next);
  const original = tasks(items);
  const progress = work
    .filter(
      (t) =>
        checks.has(t.id) ||
        (t.source.match &&
          original.some(
            (old) =>
              old.source.id === t.source.match &&
              old.text === t.text &&
              checks.has(old.id),
          )),
    )
    .map((t) => t.id);
  return {
    items: next,
    done: progress,
    omit: omit.filter((id) => !replaced.has(id)),
  };
}

// A reply can answer several questions at once. Never guess between competing
// values for the same requirement or overwrite unrelated work in a shared area.
export function reconcileReply(
  rows: Item[],
  items: Item[],
  done: string[],
  omit: string[],
  target = "",
) {
  const applied: Item[] = [],
    pending: Item[] = [];
  for (const row of rows) {
    const previous = items.find((x) => x.id === row.match);
    const explicit = rows.length === 1 && !!target && target === row.match;
    const unique =
      !!previous && rows.filter((x) => x.match === row.match).length === 1;
    const scope =
      !!previous && (explicit || relatedItems(row, items).length === 1);
    const crossTopic = rows.some((x) => x !== row && x.at === row.at);
    const incidentalDate =
      row.area === "Deadline" &&
      /\b(photos?|logos?|text|images?|content|assets?|payment|pay|domain)\b/i.test(
        row.quote,
      ) &&
      !/\b(launch|deadline|go live|live by)\b/i.test(row.quote);
    const partOnly =
      previous &&
      safe(previous) &&
      ((row.area === "Content" &&
        [/\bphotos?\b|\bimages?\b/i, /\btext\b|\bcopy\b/i, /\blogos?\b/i].some(
          (re) => re.test(previous.quote) && !re.test(row.quote),
        )) ||
        (row.area === "Hosting" &&
          [/\bdomain\b/i, /\bhost\w*\b/i].some(
            (re) => re.test(previous.quote) && !re.test(row.quote),
          )) ||
        (row.area === "Pages" &&
          !/\d+ pages?|(?:one|two|three|four|five|six|seven|eight|nine|ten) pages?|only|instead/i.test(
            row.quote,
          )));
    const conflicting =
      /\b(either|or|instead of|not sure|between|up to you|maybe|possibly|undecided|tbc|tbd)\b/i.test(
        row.quote,
      );
    if (
      !partOnly &&
      safe(row) &&
      unique &&
      scope &&
      row.area === previous?.area &&
      !incidentalDate &&
      !conflicting &&
      (!crossTopic || !safe(previous))
    ) {
      applied.push(row);
    } else pending.push(row);
  }
  return { ...applyAnswers(items, applied, done, omit), applied, pending };
}

// Older projects can contain a single ID for multiple features, or a second
// content row for "photo gallery". Repair only parser-created lines, keeping
// IDs on accepted replies, edits, ideas and custom questions.
export function refineScope(source: string, items: Item[]) {
  const intake = read(source);
  const byId = new Map(intake.map((x) => [x.id, x]));
  const parts = intake.filter((x) => x.area === "Features" && x.at >= 0);
  const next: Item[] = [];
  for (const item of items) {
    const untouched = item.quote === item.text && !item.asked && !item.idea;
    if (!untouched) {
      next.push(item);
      continue;
    }
    if (item.reply) {
      if (
        item.area === "Features" &&
        item.title === "Online ordering" &&
        topic(item.quote) === "Payments"
      ) {
        next.push({
          ...item,
          title: title(item.area, item.quote),
          question: question(item.area, item.quote),
        });
      } else next.push(item);
      continue;
    }
    if (
      item.area === "Other" &&
      !byId.has(item.id) &&
      (background(item.quote) ||
        /^(?:we|i) (?:haven['’]t|have not) decided(?: yet)?[.!]*$/i.test(
          item.quote,
        ))
    )
      continue;
    if (
      item.area === "Content" &&
      /\bphoto gallery\b/i.test(item.quote) &&
      !byId.has(item.id)
    )
      continue;
    const fresh = byId.get(item.id);
    if (
      item.area === "Features" &&
      fresh &&
      fresh.quote !== item.quote &&
      item.quote.startsWith(fresh.quote)
    ) {
      next.push(fresh);
      continue;
    }
    next.push(item);
  }
  for (const feature of parts) {
    const key = featureKey(feature.quote);
    if (
      !key ||
      next.some(
        (x) =>
          x.id === feature.id ||
          (x.area === "Features" && featureKey(x.quote) === key),
      )
    )
      continue;
    const origin =
      items.some(
        (x) =>
          !x.reply &&
          x.at >= 0 &&
          x.at <= feature.at &&
          x.at + x.quote.length >= feature.at + feature.quote.length &&
          (x.quote.includes(" and ") || /\bgallery\b/i.test(x.quote)),
      ) || items.some((x) => x.reply && x.match === "Features-" + feature.at);
    if (origin) next.push(feature);
  }
  return next;
}
export function reanalyseSaved(
  source: string,
  items: Item[],
  raw: string,
  done: string[],
  omit: string[],
  skipped: string[] = [],
) {
  const scope = refineScope(source, items);
  const rows = analyseReply(raw, scope).filter(
    (row) => !skipped.some((q) => q && row.quote.includes(q)),
  );
  // An older reply must never replace a freelancer's later manual revision.
  const editable = rows.filter((row) => {
    const old = scope.find((x) => x.id === row.match);
    return (
      !old ||
      (old.quote === old.text && (!old.reply || row.quote.includes(old.quote)))
    );
  });
  const result = reconcileReply(editable, scope, done, omit);
  result.pending.push(...rows.filter((row) => !editable.includes(row)));
  return result;
}
