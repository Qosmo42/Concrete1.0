// Claim governance. Pure functions, no DOM, no network: runs in the page and in Node tests.
// A finding never edits text. It names the rule, the matched words, why it matters and what evidence would clear it.
// Evidence lives in the proof register (kb documents of kind "proof"). status "approved" clears a finding;
// status "public" (advertised on the company's own site, not internally confirmed) downgrades it to info.

const US_STATES = ['Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming'];
const CITIES = ['Chicago','Chicagoland','Schaumburg','Naperville','Aurora','Rockford','Joliet','Elgin','Arlington Heights','Palatine','Milwaukee','Indianapolis','St. Louis','Dallas','Houston','Austin','San Antonio','Fort Worth','Des Moines','Madison','Detroit','Minneapolis','Kansas City','Columbus','Cleveland','Cincinnati'];
const alt = (xs) => xs.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

export const RULES = [
  { id: 'G-WARRANTY', severity: 'block', unlock: 'warranty', label: 'Warranty or guarantee',
    why: 'No warranty terms are verified. The public site states none and ROOF DEC 14 (service and warranty obligations) is open.',
    ask: 'Attach the issued warranty terms (document, scope, who backs it) to the proof register.',
    patterns: [/\b(?:\d+[- ]?(?:year|yr)s?|lifetime|limited|no[- ]leak|workmanship|manufacturer(?:'s)?|NDL|transferable)[- ]+(?:[a-z-]+ ){0,2}?warrant(?:y|ies|ied)\b/gi, /\bwarrant(?:y|ies|ied)\b/gi, /\bguarantee[ds]?\b/gi, /\bmoney[- ]back\b/gi] },
  { id: 'G-INSURANCE', severity: 'block', unlock: null, label: 'Insurance outcome promise',
    why: 'Supreme Roofing is the contractor, not an adjuster. Nobody may promise coverage, approval, a payout or a deductible arrangement.',
    ask: 'Not unlockable. Rewrite with the approved Roofing and Adjusting relationship language.',
    patterns: [/\b(?:claim|insurance|carrier|insurer)\b[^.!?\n]{0,60}\b(?:will|is going to|gets?|always|guarantee[ds]?)\b[^.!?\n]{0,30}\b(?:approved?|pa(?:y|id|ys)|cover(?:ed|s)?|replace[ds]?)\b/gi, /\b(?:free|no[- ]cost) (?:new )?roof\b(?! (?:inspections?|assessments?|reports?|evaluations?|checks?|surveys?))/gi, /\bno out[- ]of[- ]pocket\b/gi, /\b(?:waive|cover|pay|absorb|eat)s? (?:your|the) deductible\b/gi, /\bwe(?:'ll| will)? (?:handle|file|negotiate|settle|maximize|fight for) (?:your|the) (?:insurance )?claim\b/gi, /\binsurance (?:will|should|is going to) (?:pay|cover|buy)\b/gi, /\bget (?:you |your roof )?(?:approved|paid|covered) by (?:your |the )?insurance\b/gi] },
  { id: 'G-ADJUSTER', severity: 'block', unlock: null, label: 'Roofing positioned as adjuster',
    why: 'Claims representation belongs to Supreme Adjusting under its own engagement. Roofing staff do not adjust, negotiate or advise on policies.',
    ask: 'Not unlockable. Name Supreme Adjusting as a separate company with a separate agreement.',
    patterns: [/\bour (?:public )?adjusters?\b/gi, /\bwe (?:are|act as|serve as) (?:your |a )?(?:public )?adjusters?\b/gi, /\bwe(?:'ll| will)? (?:negotiate|deal|work|fight) with (?:your|the) (?:insurance company|carrier|insurer|adjuster)\b/gi, /\binsurance (?:specialists?|experts?)\b/gi, /\b(?:policy|coverage) (?:review|advice|analysis)\b/gi] },
  { id: 'G-DAMAGE', severity: 'block', unlock: null, label: 'Asserted storm damage',
    why: 'A storm match is possible weather proximity, never a damage finding (SUP-007, STORM-FR-009). Only an inspection records observations.',
    ask: 'Not unlockable. Say a storm was reported nearby and that an inspection is how anyone finds out.',
    patterns: [/\byour (?:roof|building|property|home) (?:was|has been|got|is) (?:\w+ly )?(?:hit|damaged|affected|impacted)\b/gi, /\b(?:storm|hail|wind) damaged your\b/gi, /\byou (?:have|likely have|probably have) (?:hail|storm|wind) damage\b/gi, /\byour roof (?:has|shows) (?:hail|storm|wind) damage\b/gi] },
  { id: 'G-URGENCY', severity: 'block', unlock: null, label: 'Manufactured urgency or scarcity',
    why: 'Brand rule: no fabricated urgency, false scarcity or pressure tactics.',
    ask: 'Not unlockable. Give the real reason timing matters, or drop it.',
    patterns: [/\bact (?:now|fast|today)\b/gi, /\blimited[- ]time\b/gi, /\b(?:only|just) \d+ (?:spots?|slots?|openings?|appointments?) (?:left|remaining|available)\b/gi, /\bbefore it(?:'s| is) too late\b/gi, /\b(?:today|this week) only\b/gi, /\bdon'?t (?:wait|delay|miss out)\b/gi, /\bwhile (?:supplies|spots|slots) last\b/gi, /\blast chance\b/gi, /\bhurry\b/gi, /\boffer (?:ends|expires)\b/gi] },
  { id: 'G-STAT', severity: 'block', unlock: 'statistic', label: 'Unverified number or track record',
    why: 'No years in business, project counts, square footage, ratings or percentages are verified. The public site states none.',
    ask: 'Attach the source for the number (record, date, who confirmed it) to the proof register.',
    patterns: [/\b(?:over |more than |nearly |almost )?\d[\d,.]*\+? ?(?:years?|decades?) (?:of|in) (?:experience|business|roofing|service)\b/gi, /\bsince (?:19|20)\d\d\b/gi, /\b(?:over |more than )?\d[\d,.]*\+? ?(?:k |thousand |million )?(?:projects?|roofs?|customers?|clients?|buildings?|properties|installations?|homes?)\b(?! (?:per|a|each))/gi, /\b\d[\d,.]*\+? ?(?:million|k)? ?(?:square feet|sq\.? ?ft\.?|squares) (?:installed|completed|of roofing)\b/gi, /#1\b|\bnumber one\b/gi, /\b\d{1,3}(?:\.\d+)? ?% (?:of|satisfaction|customer|referral|on[- ]time|faster|less|more|savings?)\b/gi, /\b[45](?:\.\d)?[- ]star\b/gi, /\bextends? (?:roof )?life by \d+/gi] },
  { id: 'G-CREDENTIAL', severity: 'block', unlock: 'credential', label: 'Certification or manufacturer status',
    why: 'No certifications, manufacturer programs or ratings are verified. A directory entry or supplier relationship is not a certification (PRD layer 4).',
    ask: 'Attach the credential (issuer, number, entity named, expiry) to the proof register.',
    patterns: [/\b(?:GAF|Carlisle|Firestone|Elevate|Johns Manville|Versico|Duro-?Last|Sika|Sarnafil|GenFlex|Mule-?Hide|Owens Corning|CertainTeed|Tremco|Garland|IKO|Malarkey|DaVinci)\b/g, /\b(?:master elite|platinum preferred|select shingle master|authorized (?:installer|applicator|contractor)|approved (?:applicator|contractor)|factory[- ]certified|certified (?:installer|contractor|applicator|roofer|roofing))\b/gi, /\b(?:BBB|Better Business Bureau|A\+ rat(?:ed|ing)|NRCA member|OSHA[- ]certified|HAAG[- ]certified|bonded)\b/gi, /\baward[- ]winning\b/gi] },
  { id: 'G-LICENSE', severity: 'warn', unlock: 'license', label: 'Licence or insurance statement',
    why: 'The site publishes "Fully Licensed & Insured" and License# 104.018326. Current status is not independently verified (PRD source R03).',
    ask: 'Confirm the licence is current on the IDFPR lookup and record the check date in the proof register.',
    patterns: [/\b(?:fully )?licen[sc]ed(?: (?:and|&) insured)?\b/gi, /\blicen[sc]e ?#? ?\d[\d.]+/gi, /\b(?:fully )?insured\b/gi] },
  { id: 'G-GEO', severity: 'block', unlock: 'geography', label: 'Geographic coverage',
    why: 'Public copy is inconsistent (Illinois on the FAQ, "the Midwest" on About, Texas references noted in the PRD). ROOF DEC 01 (legal identity and geography) is open.',
    ask: 'Attach the approved service territory to the proof register.',
    patterns: [new RegExp('\\b(?:' + alt(US_STATES) + ')\\b', 'g'), new RegExp('\\b(?:' + alt(CITIES) + ')\\b', 'g'), /\b(?:the )?Midwest(?:ern)?\b/g, /\b(?:nationwide|statewide|tri[- ]state|across the (?:state|country|region|nation)|coast[- ]to[- ]coast|all \d+ states)\b/gi, /\b(?:north|south|central|northern|southern) Illinois\b/gi] },
  { id: 'G-TESTIMONIAL', severity: 'block', unlock: 'testimonial', label: 'Testimonial, customer name or case study',
    why: 'No customer statement, logo, project name or case study has a recorded permission (ROOF-34 proof register).',
    ask: 'Attach the customer statement with its permission basis, the performing entity and the review date.',
    patterns: [/\b(?:case study|success story|testimonial|client spotlight)\b/gi, /[“"][^”"\n]{12,220}[”"]\s*(?:[-–—]|, )\s*[A-Z][a-z]+(?: [A-Z][a-z.]+)*(?:,| of| at)/g, /\b(?:trusted by|chosen by|preferred by|relied on by) (?:leading|top|major|hundreds|thousands|dozens|countless|property owners)\b/gi, /\bas seen (?:on|in)\b/gi] },
  { id: 'G-PRICE', severity: 'block', unlock: 'pricing', label: 'Price, discount or financing',
    why: 'No prices, discounts, financing or estimate terms are approved for publication. The reviewed private proposal is not policy (PRD section 2).',
    ask: 'Attach the approved offer and its terms to the proof register.',
    patterns: [/\$ ?\d[\d,.]*/g, /\b\d{1,2} ?% off\b/gi, /\b(?:discount(?:ed|s)?|coupon|rebate|financing|0% (?:APR|interest)|no money down|price[- ]match|lowest prices?|best prices?|affordable|cheap(?:er|est)?)\b/gi, /\bfree (?:estimates?|quotes?|upgrades?|gutters?)\b/gi] },
  { id: 'G-SLA', severity: 'block', unlock: 'service_level', label: 'Response-time or schedule promise',
    why: 'The 24 to 48 hour report follow-up is a discussed expectation, not approved policy; exact clocks are open decisions. One inspector serves the queue today.',
    ask: 'Attach the approved service level (what, by when, who owns it) to the proof register.',
    patterns: [/\bwithin (?:\d+|one|two|three|a few|twenty[- ]four|forty[- ]eight)(?: ?(?:-|to|–) ?\d+)? ?(?:hours?|hrs?|days?|business days?|minutes?)\b/gi, /\b(?:same|next)[- ]day\b/gi, /\b24 ?\/ ?7\b/g, /\b(?:in|under) \d+ (?:hours?|minutes?|days?)\b/gi, /\b(?:guaranteed|always) on[- ]time\b/gi, /\bby (?:tomorrow|end of (?:day|week))\b/gi] },
  { id: 'G-ADJ-REF', severity: 'info', unlock: null, label: 'Supreme Adjusting mentioned',
    why: 'Allowed with the approved relationship language: sister company, separate licensed firm, its own engagement, no outcome promised.',
    ask: 'Check the sentence against Brand Center, Roofing and Adjusting language.',
    patterns: [/\bSupreme Adjusting\b/g] },
  { id: 'G-FEAR', severity: 'warn', unlock: null, label: 'Fear framing',
    why: 'Brand rule: no fearmongering or artificially dramatic customer pain. State the risk plainly and let the reader size it.',
    ask: 'Replace with the plain consequence and how someone would find out.',
    patterns: [/\b(?:catastroph(?:e|ic)|disaster(?: waiting)?|nightmare|ticking time bomb|devastat(?:e|ing|ed)|ruin(?:ed|ous)?|collapse|horror stor(?:y|ies))\b/gi, /\byour roof (?:will|is going to|is about to) fail\b/gi, /\bcost(?:s|ing)? you (?:thousands|millions|everything|dearly)\b/gi] },
  { id: 'G-SUPERLATIVE', severity: 'warn', unlock: null, label: 'Empty claim of excellence',
    why: 'Anti-generic rule: excellence claims without proof read like every other roofer. Show the process or the evidence instead.',
    ask: 'Replace with a specific, checkable detail.',
    patterns: [/\b(?:the best(?= (?:roof\w*|contractors?|compan(?:y|ies)|service|team|quality|choice|value|in (?:the|town|class|illinois)))|best[- ]in[- ]class|top[- ]rated|top[- ]notch|leading|premier|unmatched|unparalleled|unrivall?ed|world[- ]class|second to none|industry[- ]leading|highest[- ]quality|superior|exceptional|outstanding|unbeatable|go-to|first[- ]class|finest)\b/gi, /\bquality (?:and|&) (?:customer )?service\b/gi, /\b(?:most )?trusted (?:name|choice|partner|roofer|contractor)\b/gi, /\bcommitment to (?:excellence|quality)\b/gi, /\bexceed(?:s|ing)? (?:your )?expectations\b/gi] },
  { id: 'G-CLICHE', severity: 'warn', unlock: null, label: 'Stock phrase',
    why: 'Anti-generic rule: stock marketing and AI phrasing, and roofing clichés, make the piece forgettable.',
    ask: 'Say the concrete thing the phrase is standing in for.',
    patterns: [/\b(?:in today'?s (?:fast[- ]paced |competitive |ever[- ]changing )?(?:world|market|landscape|environment)|look no further|peace of mind|we'?ve got you covered|a roof over your head|raise the roof|top to bottom|one[- ]stop shop|state[- ]of[- ]the[- ]art|cutting[- ]edge|seamless(?:ly)?|hassle[- ]free|stress[- ]free|turn[- ]?key|game[- ]chang(?:er|ing)|take (?:it|your \w+) to the next level|rest assured|at the end of the day|elevate your|unlock (?:the|your)|when it comes to|whether you'?re|not just a \w+|more than just|your trusted partner|tailored solutions?|solutions? provider|go(?:es)? the extra mile|protect(?:ing)? your (?:biggest |most valuable |largest )?investment|i hope this (?:email|message) finds you well|just (?:checking|touching) in|circle back|reach(?:ing)? out)\b/gi, /\bhow are you (?:doing )?today\b/gi] },
  // Rules that apply only to image-prompt sections of a visual creative.
  { id: 'V-TEXT', severity: 'block', unlock: null, label: 'Asks the image model for text or a logo', sections: ['subject', 'environment', 'roofing', 'composition', 'camera', 'lighting', 'color', 'texture', 'space', 'alt_prompt', 'carousel'],
    why: 'Image models improvise names, logos, phone numbers and lettering. Exact text and the real logo are placed afterwards in the layout stage.',
    ask: 'Not unlockable. Describe a clean area for type instead, and put the words in the headline field.',
    patterns: [/\b(?:supreme roofing|company (?:name|logo)|logo|phone number|website address|url|slogan|tagline)\b/gi, /\b(?:text|sign(?:age)?|lettering|caption|banner|headline)\b[^.\n]{0,24}\b(?:read(?:s|ing)|say(?:s|ing)|that says|with the words?)\b/gi] },
  { id: 'V-PROJECT', severity: 'block', unlock: null, label: 'Generated image presented as real work', sections: ['subject', 'environment', 'roofing', 'composition', 'texture', 'alt_prompt', 'carousel', 'idea'],
    why: 'A generated image is an illustration. It may never be presented as a Supreme Roofing project, crew or customer; before-and-after needs verified project photography.',
    ask: 'Not unlockable. Use approved photography from the image library, or describe a generic scene.',
    patterns: [/\b(?:supreme(?:'s| roofing'?s?)? (?:crew|project|job ?site|team|customer|install\w*)|our (?:crew|project|customer|team|install\w*)|completed project|real (?:customer|project)|before[- ]and[- ]after)\b/gi] },
  { id: 'V-CAPTION', severity: 'block', unlock: null, label: 'Caption presents a generated image as completed work', sections: ['caption_instagram', 'caption_tiktok', 'caption_youtube'],
    why: 'The picture on a visual creative is generated or illustrative. A caption that calls it a recent job, a finished roof or a before-and-after presents an illustration as Supreme Roofing work.',
    ask: 'Not unlockable until verified project photography with usage rights exists in the image library. Caption the idea, not a job.',
    patterns: [/\b(?:our (?:latest|recent|newest|last|most recent) (?:project|job|install\w*|roof|work|re-?roof)|(?:we|our (?:crew|team)) (?:just |recently )?(?:finished|completed|installed|wrapped up)|another (?:roof|project|job) (?:complete[d]?|done|finished|in the books)|(?:project|job) (?:spotlight|of the (?:week|month))|before[- ](?:and|&)[- ]after|here'?s (?:a|one of our) (?:recent|latest)|fresh off (?:a|the) (?:job|roof))\b/gi] },
  { id: 'V-BADGE', severity: 'block', unlock: null, label: 'Badge, seal or rating graphic', sections: ['subject', 'composition', 'space', 'alt_prompt', 'carousel'],
    why: 'No certification, award or rating graphic is verified, and image models invent them convincingly.',
    ask: 'Not unlockable in a prompt. A verified credential is added in layout from the proof register.',
    patterns: [/\b(?:certification badge|trust badge|award (?:badge|seal|ribbon)|five[- ]star (?:badge|rating)|seal of approval|rating stars)\b/gi] },
];

const overlap = (a, b) => { a = a.toLowerCase(); b = b.toLowerCase(); return a.includes(b) || b.includes(a); };
const live = (p, now) => !p.expires || new Date(p.expires) >= now;

// lint(text, proofs) -> findings sorted by position. proofs: [{id, kind, status, phrases[], expires}]
export function lint(text, proofs = [], now = new Date(), section = null) {
  const out = [];
  if (!text) return out;
  for (const rule of RULES) {
    if (rule.sections && !rule.sections.includes(section)) continue; // section-scoped rules never run on free text
    const seen = new Set();
    for (const re of rule.patterns) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        const match = m[0].trim();
        if (!match) { re.lastIndex++; continue; }
        const key = m.index + ':' + match.length;
        // one finding per span per rule; a longer earlier pattern wins over a shorter one inside it
        if ([...seen].some((k) => { const [i, l] = k.split(':').map(Number); return m.index >= i && m.index + match.length <= i + l; })) continue;
        seen.add(key);
        let severity = rule.severity, proofId = null, note = '';
        if (rule.unlock) {
          const hits = proofs.filter((p) => p.kind === rule.unlock && live(p, now) && (p.phrases || []).some((ph) => overlap(match, ph)));
          const ok = hits.find((p) => p.status === 'approved');
          const pub = hits.find((p) => p.status === 'public');
          const part = hits.find((p) => p.status === 'conflict');
          if (ok) { severity = 'cleared'; proofId = ok.id; note = 'Approved evidence on file.'; }
          else if (pub) { severity = 'info'; proofId = pub.id; note = 'Advertised on the company site; internal confirmation not recorded.'; }
          else if (part) { severity = 'warn'; proofId = part.id; note = 'Public copy conflicts on this point; needs an owner decision.'; }
        }
        out.push({ ruleId: rule.id, label: rule.label, severity, match, index: m.index, why: rule.why, ask: rule.ask, unlock: rule.unlock, proofId, note });
      }
    }
  }
  return out.filter((f) => f.severity !== 'cleared').sort((a, b) => a.index - b.index);
}

export const assetText = (asset) => [asset.title || '', ...(asset.sections || []).map((s) => s.value || '')].join('\n\n');

// Sections that hold guidance for staff, not words a customer hears, are linted for information only.
const INTERNAL = new Set(['idea', 'psychology', 'subject', 'environment', 'roofing', 'composition', 'camera', 'lighting', 'color', 'texture', 'space', 'format', 'negatives', 'references', 'brand', 'alt_prompt', 'carousel', 'publishing', 'do_not_say', 'crm', 'compliance', 'metrics', 'rep_guidance', 'speaker_prep', 'dont_assume', 'stop', 'underlying', 'test_plan', 'objective', 'target', 'situation', 'audience_purpose', 'purpose', 'cta_tracking', 'format_spec']);

export function lintAsset(asset, proofs = [], now = new Date()) {
  const findings = [];
  for (const s of asset.sections || []) {
    const internal = INTERNAL.has(s.key);
    // Lines marked as counter-examples ("Never say: ...") are quoted on purpose and are skipped.
    const text = (s.value || '').split('\n').map((line) => (/^\s*(?:NOT|NEVER|AVOID|DON'T|DO NOT|✗|x )[:\s]/i.test(line) ? ' '.repeat(line.length) : line)).join('\n');
    for (const f of lint(text, proofs, now, s.key)) {
      const scoped = !!RULES.find((r) => r.id === f.ruleId).sections;
      if (scoped) { const line = text.slice(text.lastIndexOf('\n', f.index) + 1); if (/^\s*(?:[-*•]\s*)?(?:no|never|without)\b/i.test(line)) continue; } // an exclusion line names the thing in order to forbid it
      findings.push({ ...f, section: s.key, internal: internal && !scoped, severity: internal && !scoped && f.severity !== 'info' ? 'info' : f.severity });
    }
  }
  for (const f of lint(asset.title || '', proofs, now)) findings.push({ ...f, section: 'title', internal: false });
  const blocks = findings.filter((f) => f.severity === 'block').length;
  const warns = findings.filter((f) => f.severity === 'warn').length;
  return { findings, blocks, warns, pass: blocks === 0 };
}

// Revision guard: numbers and proper nouns present after a revision that were not in the original or the knowledge base.
export function newClaims(before, after, allowed = '') {
  const grab = (t) => {
    const set = new Set();
    for (const m of t.matchAll(/\b\d[\d,.]*(?:%|\+)?/g)) set.add(m[0].replace(/[,.]$/, ''));
    for (const m of t.matchAll(/(?<![.!?:\n]\s|^|\n\s*[-*•]?\s*|[“"(])\b[A-Z][a-zA-Z]{2,}(?: [A-Z][a-zA-Z]{2,})*\b/g)) set.add(m[0]);
    return set;
  };
  const base = grab(before + '\n' + allowed);
  const baseLower = (before + '\n' + allowed).toLowerCase();
  return [...grab(after)].filter((x) => !base.has(x) && !baseLower.includes(x.toLowerCase()));
}

// Stable short hash of content, used to bind an approval to the exact revision that was reviewed.
export function contentHash(asset) {
  // For a visual creative the chosen final picture is part of what was approved.
  const s = assetText(asset) + (asset.images || []).filter((i) => i.status === 'final').map((i) => '\n[final image ' + i.id + ']').join('');
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
