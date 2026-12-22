/**
 * Editable content schema and defaults for The Jeridah Experience.
 * Strictly avoids inventing personal facts, fake photo stories, or fabricated traits.
 * Personal slots are clearly framed and easy to customize via the Personalize Studio drawer.
 */

export type DestinationId =
  | 'memories'
  | 'appreciation'
  | 'laugh-factory'
  | 'secret-messages'
  | 'surprise-vault'
  | 'finale';

export interface AppreciationCard {
  id: string;
  title: string;
  subtitle: string;
  note: string;
  promptHint: string;
  accent: 'rose' | 'gold' | 'plum' | 'tangerine';
}

export interface SecretEnvelope {
  id: string;
  label: string;
  sealTitle: string;
  message: string;
  signoff: string;
  tone: 'warm' | 'joy' | 'steady';
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  note: string;
}

export interface ExperienceData {
  recipientName: string;
  senderName: string;
  editionLabel: string;
  featuredPhotoId: string | null;
  appreciationItems: AppreciationCard[];
  secretEnvelopes: SecretEnvelope[];
  quizQuestions: QuizQuestion[];
  compliments: string[];
  wishTemplates: string[];
  vaultLetterTitle: string;
  vaultLetterBody: string;
  vaultBlessing: string;
  vaultHiddenMessage: string;
  finaleLetter: string;
}

export const DEFAULT_EXPERIENCE_DATA: ExperienceData = {
  recipientName: 'Jeridah',
  senderName: 'Your Best Friend',
  editionLabel: 'Private Birthday Edition',
  featuredPhotoId: null,
  appreciationItems: [
    {
      id: 'app-1',
      title: 'Your Personality',
      subtitle: 'The unmistakable energy you carry',
      note: 'There are people who fill a room with noise, and people who fill a room with warmth. Add a specific note here about what makes Jeridah’s personality unforgettable to you.',
      promptHint: 'Editable note — open Personalize to add your own words.',
      accent: 'rose',
    },
    {
      id: 'app-2',
      title: 'Your Kindness',
      subtitle: 'The quiet grace you give away',
      note: 'The world moves quickly, yet genuine kindness leaves a mark long after a moment passes. Share a real moment here where Jeridah’s kindness stayed with you.',
      promptHint: 'Editable note — open Personalize to add your own words.',
      accent: 'gold',
    },
    {
      id: 'app-3',
      title: 'Your Sense of Humour',
      subtitle: 'The laughs that stay with us',
      note: 'Good laughter turns ordinary afternoons into stories worth retelling. Drop in your favourite joke, expression, or laughing memory right here.',
      promptHint: 'Editable note — open Personalize to add your own words.',
      accent: 'tangerine',
    },
    {
      id: 'app-4',
      title: 'Your Loyalty',
      subtitle: 'Showing up when it counts',
      note: 'Real loyalty is rare and priceless. Use this card to tell Jeridah what her steadiness and trust have meant to your friendship.',
      promptHint: 'Editable note — open Personalize to add your own words.',
      accent: 'plum',
    },
    {
      id: 'app-5',
      title: 'Your Friendship',
      subtitle: 'A chapter worth celebrating',
      note: 'You are not just another person in my life. You are one of the people who make life more beautiful, and today, everything is about celebrating you.',
      promptHint: 'Editable note — open Personalize to add your own words.',
      accent: 'rose',
    },
    {
      id: 'app-6',
      title: 'Making Ordinary Days Special',
      subtitle: 'Turning simple moments bright',
      note: 'Some people make ordinary moments unforgettable simply by being part of them. Add a small everyday moment with Jeridah that always makes you smile.',
      promptHint: 'Editable note — open Personalize to add your own words.',
      accent: 'gold',
    },
    {
      id: 'app-7',
      title: 'The Little Things',
      subtitle: 'All the details uniquely you',
      note: 'It is always the small habits, phrases, and thoughtful gestures that make someone irreplaceable. Personalize this note with the little things you notice most.',
      promptHint: 'Editable note — open Personalize to add your own words.',
      accent: 'plum',
    },
  ],
  secretEnvelopes: [
    {
      id: 'env-laugh',
      label: 'Open when you need a good laugh',
      sealTitle: 'Laughter Reserve',
      message: 'Consider this your official reminder not to take today too seriously. Take a breath, remember the funniest moment we still cannot talk about with a straight face, and let yourself laugh until your shoulders shake.',
      signoff: 'Always rooting for your biggest laugh',
      tone: 'joy',
    },
    {
      id: 'env-encourage',
      label: 'Open when you need encouragement',
      sealTitle: 'Steady Ground',
      message: 'If today feels heavier than usual, pause for a second. You do not have to carry everything at once, and you do not have to figure out every next step before morning. You are stronger and far more capable than a hard day lets you feel.',
      signoff: 'In your corner, every single time',
      tone: 'steady',
    },
    {
      id: 'env-amazing',
      label: 'Open when you need a reminder of how amazing you are',
      sealTitle: 'Quiet Truth',
      message: 'Just in case you forgot lately: you matter deeply to the people lucky enough to know you. Your presence changes days for the better, and you deserve kindness, rest, and celebration that matches what you give to others.',
      signoff: 'With so much love and respect',
      tone: 'warm',
    },
    {
      id: 'env-miss',
      label: 'Open when you miss our friendship moments',
      sealTitle: 'Our Corner',
      message: 'No matter how busy the calendar gets or how many days sit between conversations, good friendship never loses its place. Think of our favourite moments, send a message if you want to, and know I am always glad we are friends.',
      signoff: 'Until our next proper catch-up',
      tone: 'warm',
    },
    {
      id: 'env-motivation',
      label: 'Open when you need a little motivation',
      sealTitle: 'Forward Motion',
      message: 'Start with the smallest honest step in front of you. You do not need permission to dream bigger or to begin again. Keep going at your own pace — the right doors respond to patience, heart, and showing up.',
      signoff: 'Cheering loudly for your next chapter',
      tone: 'steady',
    },
    {
      id: 'env-smile',
      label: 'Open whenever you want to smile',
      sealTitle: 'Pocket Sunshine',
      message: 'Surprise: someone out there is genuinely grateful that you exist. Take ten quiet seconds right now, relax your shoulders, smile just a little, and remind yourself that good things are still finding their way to you.',
      signoff: 'Happy Birthday, Jeridah',
      tone: 'joy',
    },
  ],
  quizQuestions: [
    {
      id: 'q1',
      question: 'According to birthday tradition, what should you do right after blowing out your candles?',
      options: [
        'Check your phone immediately',
        'Keep your wish a secret so it comes true',
        'Clean up the cake plate first',
        'Go straight back to sleep',
      ],
      correctIndex: 1,
      note: 'A birthday wish stays safest when it is kept close to the heart. (You can customize all quiz questions in Personalize.)',
    },
    {
      id: 'q2',
      question: 'What is the single non-negotiable rule of celebrating your birthday?',
      options: [
        'Treat today like an ordinary Tuesday',
        'Answer every email by noon',
        'Let yourself be properly celebrated',
        'Only eat plain toast',
      ],
      correctIndex: 2,
      note: 'Correct answer: today belongs completely to you.',
    },
    {
      id: 'q3',
      question: 'Which ingredient makes any birthday celebration ten times better?',
      options: [
        'Genuine people and easy laughter',
        'Long traffic jams',
        'Surprise chores',
        'Cold soup',
      ],
      correctIndex: 0,
      note: 'Good company turns any day into a celebration worth remembering.',
    },
    {
      id: 'q4',
      question: 'Customizable Question: Click Personalize to add a fun fact about Jeridah or our friendship.',
      options: [
        'Option A — edit me in Personalize',
        'Option B — edit me in Personalize',
        'Option C — the winning answer',
        'Option D — edit me in Personalize',
      ],
      correctIndex: 2,
      note: 'Swap this question with a real inside joke or favourite memory in the Personalize drawer.',
    },
  ],
  compliments: [
    'Certified sunshine distributor.',
    'Officially too fabulous to be ordinary.',
    'Your presence deserves its own celebration.',
    'Warning: Excessive levels of awesomeness detected.',
    'Effortlessly turning regular days into good memories.',
    'Rare combination of warmth, style, and real heart.',
    'Main character energy, zero effort required.',
    'Proof that the best people make life brighter.',
    '100% genuine, zero imitation possible.',
    'The calendar literally improves once a year because of you.',
    'Someone who leaves every room better than she found it.',
    'Unmatched aura, certified friend of the year.',
  ],
  wishTemplates: [
    'May this new year bring you quiet mornings, bold opportunities, unexpected joy, and the kind of laughter that makes time stand still.',
    'Wishing you good health, fearless beginnings, doors that open smoothly, and people who celebrate you as generously as you deserve.',
    'May every dream you have been carrying gently find its season, and may ordinary days surprise you with warmth and sweetness.',
    'Here is to a chapter filled with peace of mind, honest smiles, unforgettable trips, and moments you will want to keep forever.',
    'May your year ahead be colourful without chaos, ambitious without exhaustion, and rich with genuine love and friendship.',
    'Wishing you answered prayers, lighter worries, brighter rooms, and countless reasons to look back on this year with pride.',
  ],
  vaultLetterTitle: 'A Private Note Inside Your Vault',
  vaultLetterBody:
    'If you made it inside this vault, pause for a breath and let this sink in: you are deeply valued, genuinely appreciated, and celebrated not just today, but in all the ordinary days in between. Replace or expand this note anytime in the Personalize drawer to make it unmistakably yours.',
  vaultBlessing:
    'May grace go ahead of you in every new room you enter, may peace guard your heart, and may this year unfold with blessings far greater than you asked for.',
  vaultHiddenMessage:
    'Secret P.S. — No matter how many birthdays come and go, I am truly grateful that our paths crossed. Keep shining in your own unforgettable way.',
  finaleLetter: `Jeridah,

There are some people you meet in life who quietly become part of the way you measure good days. You are one of those rare people.

Today is not just another mark on the calendar. It is a chance to pause, look at everything you are, and remind you that you do not go unnoticed. The warmth you bring, the honesty of your friendship, and the way ordinary moments feel lighter around you are things I never want to take for granted.

Edit this letter in the Personalize drawer to add our own stories, inside jokes, and everything else you want Jeridah to read on her special day.

Happy Birthday, Jeridah!

May this new chapter bring you beautiful opportunities, unexpected happiness, unforgettable memories and countless reasons to smile.

Keep being wonderfully YOU. The world is better with you in it.`,
};

export const STORAGE_KEY_DATA = 'jeridah_experience_data_v1';
export const STORAGE_KEY_PROGRESS = 'jeridah_experience_progress_v1';

export interface ProgressState {
  entered: boolean;
  visited: DestinationId[];
  openedEnvelopes: string[];
  openedAppreciations: string[];
  vaultOpened: boolean;
  candlesBlown: boolean;
  moodSelected: string | null;
}

export const DEFAULT_PROGRESS: ProgressState = {
  entered: false,
  visited: [],
  openedEnvelopes: [],
  openedAppreciations: [],
  vaultOpened: false,
  candlesBlown: false,
  moodSelected: null,
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function loadExperienceData(): ExperienceData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DATA);
    if (!raw) return DEFAULT_EXPERIENCE_DATA;
    const rawParsed: unknown = JSON.parse(raw);
    if (!isPlainObject(rawParsed)) return DEFAULT_EXPERIENCE_DATA;
    const parsed = rawParsed as Partial<ExperienceData>;
    return {
      ...DEFAULT_EXPERIENCE_DATA,
      ...parsed,
      appreciationItems: Array.isArray(parsed.appreciationItems) && parsed.appreciationItems.length
        ? parsed.appreciationItems
        : DEFAULT_EXPERIENCE_DATA.appreciationItems,
      secretEnvelopes: Array.isArray(parsed.secretEnvelopes) && parsed.secretEnvelopes.length
        ? parsed.secretEnvelopes
        : DEFAULT_EXPERIENCE_DATA.secretEnvelopes,
      quizQuestions: Array.isArray(parsed.quizQuestions) && parsed.quizQuestions.length
        ? parsed.quizQuestions
        : DEFAULT_EXPERIENCE_DATA.quizQuestions,
      compliments: Array.isArray(parsed.compliments) && parsed.compliments.length
        ? parsed.compliments
        : DEFAULT_EXPERIENCE_DATA.compliments,
      wishTemplates: Array.isArray(parsed.wishTemplates) && parsed.wishTemplates.length
        ? parsed.wishTemplates
        : DEFAULT_EXPERIENCE_DATA.wishTemplates,
    };
  } catch {
    return DEFAULT_EXPERIENCE_DATA;
  }
}

export function saveExperienceData(data: ExperienceData) {
  try {
    localStorage.setItem(STORAGE_KEY_DATA, JSON.stringify(data));
  } catch {
    // Ignore quota issues silently
  }
}

export function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROGRESS);
    if (!raw) return DEFAULT_PROGRESS;
    const rawParsed: unknown = JSON.parse(raw);
    if (!isPlainObject(rawParsed)) return DEFAULT_PROGRESS;
    return { ...DEFAULT_PROGRESS, ...(rawParsed as Partial<ProgressState>) };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

export function saveProgress(progress: ProgressState) {
  try {
    localStorage.setItem(STORAGE_KEY_PROGRESS, JSON.stringify(progress));
  } catch {
    // Ignore
  }
}
