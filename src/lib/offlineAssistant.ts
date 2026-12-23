import { FAQS, PHONE_DISPLAY } from '../data/siteData';

const CONTACT_LINE = `Call or WhatsApp ${PHONE_DISPLAY} to book a pickup in Sharjah.`;

function faqAnswer(questionStartsWith: string): string {
  return FAQS.find(([question]) => question.toLowerCase().startsWith(questionStartsWith.toLowerCase()))?.[1] ?? '';
}

interface OfflineRule {
  pattern: RegExp;
  answer: () => string;
}

const RULES: OfflineRule[] = [
  {
    pattern: /leak|leaking|drip|puddle|flood|tapk|ris raha|راشح|تسريب/i,
    answer: () =>
      `${faqAnswer('What should I do if my washer is leaking?')} Our technicians trace the leak to the hose, door seal, pump, or connections and explain what needs fixing.`,
  },
  {
    pattern: /drain|draining|spin|spinning|soak|wet clothes|water (stays|left)|nakas|پانی|نکاس/i,
    answer: () =>
      'If clothes come out soaked or water stays in the drum, we check the filter, drain hose, pump, and spin system. Note whether the spin starts and which cycle is affected so the technician can help on the first visit.',
  },
  {
    pattern: /noise|noisy|vibrat|bang|grind|shake|shaking|awaz|shor|آواز/i,
    answer: () =>
      'If the drum bangs, grinds, or shakes, we check the bearings, supports, and other moving parts before recommending a repair. Note when in the cycle the sound happens.',
  },
  {
    pattern: /error|code|won'?t start|not starting|stop(s|ped)?|stuck|mid.?cycle|dead|switch off/i,
    answer: () =>
      "We inspect front-load and top-load automatic washers that won't start, stop mid-cycle, or show an error code. Write down the exact error code or which lights come on when you try to start a cycle.",
  },
  {
    pattern: /pickup|pick up|pick-up|collect|return|deliver|bringing|transport/i,
    answer: () => faqAnswer('Do you collect and return washers in Sharjah?'),
  },
  {
    pattern: /price|cost|quote|charge|fee|how much|kitna|qemat|قیمت/i,
    answer: () => `${faqAnswer('Will I get a quote before the repair?')} We never start work without your approval.`,
  },
  {
    pattern: /how long|duration|days|hours|kitne din|time.*(repair|take)/i,
    answer: () => faqAnswer('How long does a repair take?'),
  },
  {
    pattern: /pay|payment|invoice|cash|card|handover/i,
    answer: () => faqAnswer('When do I pay?'),
  },
  {
    pattern: /brand|panasonic|samsung|lg\b|bosch|whirlpool|siemens|haier|hisense|toshiba|hitachi|electrolux|indesit|beko|miele|sharp|ariston|hotpoint|kenwood|daewoo|westpoint|blomberg|baumat|philips/i,
    answer: () =>
      'We service most major washing machine brands in Sharjah, including Panasonic, Samsung, LG, Bosch, Whirlpool, Siemens, Haier, Hisense, Toshiba, Hitachi, Electrolux, Indesit, and Beko. Tell us your brand and model when you book.',
  },
  {
    pattern: /front.?load|top.?load|washer.?dryer|combo|washer type/i,
    answer: () =>
      'We repair front-load washers, top-load washers, and washer-dryer combos. Tell us which type you have along with the brand and the fault you noticed.',
  },
  {
    pattern: /safety|safe|electric|shock|دھچکا/i,
    answer: () =>
      "If water is leaking, stop using the machine. Turn off the water supply only if you can do so safely from a dry area, and don't touch the plug or controls if the area is wet.",
  },
];

const GREETING_PATTERN = /^(hi|hello|hey|salam|assalam|aslam|namaste|adaab)\b/i;

const INTRO_LINE =
  'I can help with washer faults (not draining, leaks, noise, or error codes), pickup and return in Sharjah, quotes, and payment.';

const DEFAULT_REPLY = `${INTRO_LINE} Tell me what your washer is doing, or call or WhatsApp ${PHONE_DISPLAY}.`;

export function getOfflineReply(message: string): string {
  const text = message.trim();
  if (!text) {
    return DEFAULT_REPLY;
  }

  const answers = Array.from(
    new Set(
      RULES.filter((rule) => rule.pattern.test(text))
        .slice(0, 2)
        .map((rule) => rule.answer())
        .filter(Boolean)
    )
  );

  if (answers.length > 0) {
    return `${answers.join(' ')} ${CONTACT_LINE}`;
  }
  if (GREETING_PATTERN.test(text)) {
    return `${INTRO_LINE} Tell me what your washer is doing.`;
  }
  return DEFAULT_REPLY;
}
