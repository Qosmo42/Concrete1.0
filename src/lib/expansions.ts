/**
 * Configurable client-side data & persistence for The Jeridah Experience expansions.
 * Grounded strictly in confirmed real details supplied by the user:
 * - Met at a party.
 * - First caught attention: Jeridah's wonderful energy.
 * - Awesome dance moves that made a lasting impression.
 * - Very open, friendly, and easy to talk to.
 * - Naturally connected and vibed from the first meeting.
 * - Affectionately called "my pretty little girl".
 * - Enjoy teasing each other about romancing each other.
 * - Humour: witty, sarcastic, cheeky, playful, and affectionate.
 * Fictional jokes are clearly playful scenarios — never invented real memories.
 */

export type ExpansionId =
  | 'rewind'
  | 'arcade'
  | 'treasure-hunt'
  | 'photo-booth'
  | 'fortune-cookie'
  | 'time-capsule'
  | 'inside-jokes';

export interface ArcadeOption {
  label: string;
  reaction: string;
  points: number;
}

export interface ArcadeQuestion {
  id: string;
  question: string;
  options: ArcadeOption[];
}

export type ClueSectionId =
  | 'passport'
  | 'memories'
  | 'appreciation'
  | 'secret-messages'
  | 'finale';

export interface TreasureClue {
  id: string;
  sectionId: ClueSectionId;
  sectionLabel: string;
  stageTitle: string;
  caseFile: string;
  title: string;
  hint: string;
  riddleQuestion: string;
  riddleOptions: string[];
  correctOptionIndex: number;
  secretPiece: string;
  discoveryMessage: string;
}

export type FortuneCategory =
  | 'Energy & Vibe'
  | 'Dance Moves'
  | 'First Meeting'
  | 'Her Beauty'
  | 'Romance Dept.'
  | 'Friendship';

export interface FortuneMessage {
  id: string;
  category: FortuneCategory;
  text: string;
}

export interface ExpansionData {
  arcadeQuestions: ArcadeQuestion[];
  arcadeFinalMessage: string;
  treasureClues: TreasureClue[];
  treasureFinalLetter: string;
  magazineTitle: string;
  magazineHeadline: string;
  magazineIssue: string;
  fortuneMessages: FortuneMessage[];
  capsuleTodayMessage: string;
  capsuleWishes: string[];
  capsulePromises: string;
  capsuleFutureLetter: string;
  capsuleUnlockDate: string; // YYYY-MM-DD
}

export interface ExpansionProgress {
  arcadeBestScore: number;
  arcadeCompleted: boolean;
  huntStarted: boolean;
  discoveredClues: string[];
  chestOpened: boolean;
  cookiesCracked: number;
  seenFortunes: string[];
  capsuleVisited: boolean;
}

export const DEFAULT_EXPANSION_DATA: ExpansionData = {
  arcadeQuestions: [
    {
      id: 'arc-1',
      question: 'What was the very first thing about Jeridah that caught attention at that party?',
      options: [
        { label: 'Her wonderful energy', reaction: '100% accurate! Instant room-changer from the very start.', points: 15 },
        { label: 'Her quiet corporate posture', reaction: 'Be serious, Jeridah. Nobody brought a briefcase to that party.', points: 6 },
        { label: 'Standing silently in a corner', reaction: 'HAHA! Alternate universe detected — try again.', points: 6 },
        { label: 'Checking the snack budget', reaction: 'Cheeky guess, zero historical accuracy!', points: 8 },
      ],
    },
    {
      id: 'arc-2',
      question: 'How would unofficial birthday records rate Jeridah’s dance moves that night?',
      options: [
        { label: 'Absolutely unforgettable', reaction: 'Facts! Best Dance-Floor Energy award permanently locked in.', points: 15 },
        { label: 'Slightly shy two-step', reaction: 'Sarcasm score: 10/10. Truth score: 0/10.', points: 6 },
        { label: 'Barely moved an inch', reaction: 'The witnesses are laughing way too loudly at this option.', points: 5 },
        { label: 'Encore-level iconic', reaction: 'Bonus points! Somebody cue the imaginary spotlight.', points: 15 },
      ],
    },
    {
      id: 'arc-3',
      question: 'What made talking to Jeridah for the first time so effortless?',
      options: [
        { label: 'She was open, friendly & easy to talk to', reaction: 'Zero awkward small talk required — just instant good vibes.', points: 15 },
        { label: 'A 12-page icebreaker questionnaire', reaction: 'Imagine handing that out at a party. Hard pass!', points: 7 },
        { label: 'Staring politely in silence', reaction: 'Yeah, definitely not our origin story.', points: 5 },
        { label: 'Pure sarcasm from minute one', reaction: 'Okay, playful bonus for fitting the current vibe!', points: 12 },
      ],
    },
    {
      id: 'arc-4',
      question: 'How long did it take for you two to naturally connect and vibe?',
      options: [
        { label: 'Right from the very first meeting', reaction: 'Effortless connection! Some friendships just click immediately.', points: 15 },
        { label: 'Three business years', reaction: 'Rejected by the Friendship Court for obvious dishonesty.', points: 6 },
        { label: 'After seven committee meetings', reaction: 'Very corporate, zero realism. Love the sarcasm though.', points: 7 },
        { label: 'Pending final approval', reaction: 'Approved already — cake is non-refundable!', points: 12 },
      ],
    },
    {
      id: 'arc-5',
      question: 'Which affectionate nickname belongs exclusively to the birthday VIP?',
      options: [
        { label: '"My pretty little girl"', reaction: 'Certified, protected, and zero appeals accepted.', points: 15 },
        { label: '"Dear Madam Accountant"', reaction: 'Funniest wrong answer of the round.', points: 7 },
        { label: '"Random Party Guest"', reaction: 'Bold lie on your own birthday! Gavel incoming.', points: 5 },
        { label: '"CEO of Being Too Cool"', reaction: 'Close energy, wrong official nickname!', points: 10 },
      ],
    },
    {
      id: 'arc-6',
      question: 'When people hear the two of you teasing each other about romancing each other, what is going on?',
      options: [
        { label: 'Two close friends running elite banter', reaction: 'Official verdict: guilty of suspiciously good comedy.', points: 15 },
        { label: 'Pure silence and serious lectures', reaction: 'HAHA! Even the arcade machine is rolling its eyes.', points: 5 },
        { label: 'An unofficial Romance Department side quest', reaction: 'HR laughed, stamped the folder, and asked for popcorn.', points: 15 },
        { label: 'Strictly professional teasing only', reaction: 'Smooth defence! Extra cheeky points awarded.', points: 13 },
      ],
    },
    {
      id: 'arc-7',
      question: 'Playful comedy scenario: If "my pretty little girl" hits the dance floor again today, what is the official rule?',
      options: [
        { label: 'Clear space — encore required', reaction: 'Security has politely cleared the centre of the room.', points: 15 },
        { label: 'Force her to sit quietly', reaction: 'Illegal under birthday legislation.', points: 6 },
        { label: 'Hand out "Best Dance-Floor Energy" trophy', reaction: 'Unanimous applause! Trophy polished and ready.', points: 15 },
        { label: 'Start teasing her immediately', reaction: 'Affectionate and entirely predictable.', points: 13 },
      ],
    },
    {
      id: 'arc-8',
      question: 'What is the exact humour formula holding this friendship together?',
      options: [
        { label: 'Witty, sarcastic, cheeky, playful & affectionate', reaction: 'Perfection! Not a single boring sentence allowed.', points: 15 },
        { label: 'Dry weather reports', reaction: 'Respectfully terrible guess.', points: 6 },
        { label: 'Polite nodding in silence', reaction: 'Wrong friendship entirely!', points: 5 },
        { label: 'Formal apologies for every joke', reaction: 'Zero apologies issued since day one.', points: 11 },
      ],
    },
    {
      id: 'arc-9',
      question: 'Hypothetical: If someone asks "How did you two become so close?", what is the honest short answer?',
      options: [
        { label: 'One party, awesome energy & we just vibed', reaction: 'Simple, genuine, and still better than a movie script.', points: 15 },
        { label: 'A long awkward introduction', reaction: 'Literally the opposite of what happened!', points: 6 },
        { label: 'Still figuring out how it happened', reaction: 'Honestly? Pretty charming answer.', points: 12 },
        { label: 'Blame the dance moves', reaction: 'Official contributing factor accepted as evidence.', points: 14 },
      ],
    },
    {
      id: 'arc-10',
      question: 'Final Bonus Round: Who deserves the biggest spotlight and encore today?',
      options: [
        { label: 'Jeridah — my pretty little girl!', reaction: 'High score locked! Encore officially demanded.', points: 25 },
        { label: 'Best Dance-Floor Energy herself', reaction: 'Flawless victory! Confetti cleared for launch.', points: 25 },
        { label: 'Obviously Jeridah', reaction: 'No debate, no tie-breaker, pure birthday win.', points: 25 },
        { label: 'All of the above!', reaction: 'Maximum combo! Happy Birthday, Jeridah!', points: 25 },
      ],
    },
  ],
  arcadeFinalMessage:
    'Compatibility verdict calculated! One party, unforgettable energy, awesome dance moves, instant vibe, and endless cheeky teasing later — meeting you remains an elite plot twist. Happy Birthday, my pretty little girl!',
  treasureClues: [
    {
      id: 'clue-1',
      sectionId: 'passport',
      sectionLabel: 'Friendship Passport',
      stageTitle: 'Case 01 · Origin Scene',
      caseFile: 'FILE-PARTY',
      title: 'Where We First Met',
      hint: 'Start at the beginning: trace the first meeting back to the exact setting where this friendship launched.',
      riddleQuestion: 'Where did Operation Jeridah officially begin?',
      riddleOptions: ['At a party', 'Inside a quiet office', 'In a waiting room', 'Online spreadsheet'],
      correctOptionIndex: 0,
      secretPiece: 'V',
      discoveryMessage: 'Case 01 cleared! Origin locked straight to the party.',
    },
    {
      id: 'clue-2',
      sectionId: 'memories',
      sectionLabel: 'Memory Vault',
      stageTitle: 'Case 02 · Dance-Floor Evidence',
      caseFile: 'FILE-DANCE',
      title: 'The Lasting Impression',
      hint: 'Witnesses report wonderful energy and something on the dance floor that proved completely unforgettable.',
      riddleQuestion: 'Which party talent left a lasting impression from day one?',
      riddleOptions: [
        'Her awesome dance moves & energy',
        'Filing paperwork quickly',
        'Hiding behind a plant',
        'Giving silent lectures',
      ],
      correctOptionIndex: 0,
      secretPiece: 'I',
      discoveryMessage: 'Case 02 cleared! Dance-floor energy officially confirmed.',
    },
    {
      id: 'clue-3',
      sectionId: 'appreciation',
      sectionLabel: 'Appreciation Room',
      stageTitle: 'Case 03 · Zero Awkwardness',
      caseFile: 'FILE-VIBE',
      title: 'The Instant Connection',
      hint: 'No awkward introductions, no struggling to find something to say — decode how naturally you clicked.',
      riddleQuestion: 'What made the very first meeting feel so effortless?',
      riddleOptions: [
        'She was open, friendly & we simply vibed',
        'Reading from cue cards',
        'Long awkward silences',
        'A strict timer per sentence',
      ],
      correctOptionIndex: 0,
      secretPiece: 'B',
      discoveryMessage: 'Case 03 cleared! Instant vibe authenticated.',
    },
    {
      id: 'clue-4',
      sectionId: 'secret-messages',
      sectionLabel: 'Secret Messages',
      stageTitle: 'Case 04 · Protected Alias',
      caseFile: 'FILE-ALIAS',
      title: 'The Affectionate Nickname',
      hint: 'Every investigator knows the exact affectionate nickname that shows up without fail.',
      riddleQuestion: 'What is Jeridah’s official affectionate nickname here?',
      riddleOptions: [
        '"My pretty little girl"',
        '"Chief Serious Officer"',
        '"Anonymous Guest"',
        '"No Comment"',
      ],
      correctOptionIndex: 0,
      secretPiece: 'E',
      discoveryMessage: 'Case 04 cleared! Nickname stamped in gold.',
    },
    {
      id: 'clue-5',
      sectionId: 'finale',
      sectionLabel: 'Final Chapter',
      stageTitle: 'Case 05 · Unofficial Department',
      caseFile: 'FILE-ROMANCE',
      title: 'The Romance-Teasing Verdict',
      hint: 'Final clue! Confirm the cheeky running joke that keeps both of you laughing.',
      riddleQuestion: 'What playful joke never gets old between you two?',
      riddleOptions: [
        'Teasing each other about romancing each other',
        'Discussing tax brackets',
        'Complaining about polite greetings',
        'Pretending not to have sarcasm',
      ],
      correctOptionIndex: 0,
      secretPiece: 'S',
      discoveryMessage: 'Operation Jeridah solved! Open the chest for the final message.',
    },
  ],
  treasureFinalLetter:
    'Case closed, my pretty little girl! Every clue led right back to the truth: one party, wonderful energy, unforgettable dance moves, effortless conversation, and an instant connection that never faded. Thank you for the wit, the teasing, and the real warmth you bring. Happy Birthday, Jeridah — encore officially requested!',
  magazineTitle: 'JERIDAH',
  magazineHeadline: 'Best Dance-Floor Energy & Big Birthday Glow',
  magazineIssue: 'It All Started at a Party · Special Edition',
  fortuneMessages: [
    { id: 'f1', category: 'Energy & Vibe', text: 'Warning: your wonderful energy enters rooms five seconds ahead of you.' },
    { id: 'f2', category: 'Dance Moves', text: 'Certified legend status: those dance moves still owe the world an encore.' },
    { id: 'f3', category: 'First Meeting', text: 'No awkward introductions, no forced small talk — just one party and an instant vibe.' },
    { id: 'f4', category: 'Her Beauty', text: 'Confirmed: "my pretty little girl" is not exaggeration, it is simply accurate reporting.' },
    { id: 'f5', category: 'Romance Dept.', text: 'Unofficial HR note: teasing each other about romancing each other remains wildly productive.' },
    { id: 'f6', category: 'Friendship', text: 'Being open, friendly, and effortless to talk to is rarer than people realize. Never lose it.' },
    { id: 'f7', category: 'Dance Moves', text: 'Playful forecast: high probability of stealing the spotlight whenever good music plays.' },
    { id: 'f8', category: 'Energy & Vibe', text: 'If good vibes were currency, your birthday bank account would crash the app.' },
    { id: 'f9', category: 'Her Beauty', text: 'Effortless charm, sharp wit, and birthday glow set firmly to maximum.' },
    { id: 'f10', category: 'Romance Dept.', text: 'Breaking memo: "just teasing" continues to fool absolutely nobody — and still makes us laugh.' },
    { id: 'f11', category: 'First Meeting', text: 'Proof that the best plot twists do not come with rehearsals — they start at a party.' },
    { id: 'f12', category: 'Friendship', text: 'Wishing my pretty little girl a year full of warmth, fearless joy, and zero boring chapters.' },
  ],
  capsuleTodayMessage:
    'Happy Birthday, my pretty little girl! One party brought your wonderful energy, unforgettable dance moves, and effortless warmth into my life — and we simply vibed from day one. Celebrate properly today!',
  capsuleWishes: [
    'Peace that holds steady on busy days and quiet nights.',
    'Opportunities worthy of your warmth, openness, and bright energy.',
    'More reasons to dance, laugh loud, and never dim your light.',
    'Health, rest, and genuine people who appreciate you out loud.',
    'A year that feels like an encore of everything good.',
  ],
  capsulePromises:
    'Here is to more sharp sarcasm, more teasing about our unofficial Romance Department, real friendship that stays easy to talk to, and cheering for every big step ahead.',
  capsuleFutureLetter: `Dear future Jeridah,

I hope when you open this again, you still remember how easily everything clicked from that very first party — your energy, those unforgettable dance moves, and how naturally we vibed with zero awkwardness.

Keep being open, sharp, cheeky, and radiantly yourself. Happy Birthday to my pretty little girl!

(You can edit this letter and choose any future unlock date inside Personalize Studio.)`,
  capsuleUnlockDate: '2027-01-01',
};

export const DEFAULT_EXPANSION_PROGRESS: ExpansionProgress = {
  arcadeBestScore: 0,
  arcadeCompleted: false,
  huntStarted: false,
  discoveredClues: [],
  chestOpened: false,
  cookiesCracked: 0,
  seenFortunes: [],
  capsuleVisited: false,
};

export const STORAGE_KEY_EXPANSION_DATA = 'jeridah_expansions_data_v3';
export const STORAGE_KEY_EXPANSION_PROGRESS = 'jeridah_expansions_progress_v3';

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function loadExpansionData(): ExpansionData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EXPANSION_DATA);
    if (!raw) return DEFAULT_EXPANSION_DATA;
    const rawParsed: unknown = JSON.parse(raw);
    if (!isPlainObject(rawParsed)) return DEFAULT_EXPANSION_DATA;
    const parsed = rawParsed as Partial<ExpansionData>;
    return {
      ...DEFAULT_EXPANSION_DATA,
      ...parsed,
      arcadeQuestions: Array.isArray(parsed.arcadeQuestions) && parsed.arcadeQuestions.length
        ? parsed.arcadeQuestions
        : DEFAULT_EXPANSION_DATA.arcadeQuestions,
      treasureClues: Array.isArray(parsed.treasureClues) && parsed.treasureClues.length
        ? parsed.treasureClues
        : DEFAULT_EXPANSION_DATA.treasureClues,
      fortuneMessages: Array.isArray(parsed.fortuneMessages) && parsed.fortuneMessages.length
        ? parsed.fortuneMessages
        : DEFAULT_EXPANSION_DATA.fortuneMessages,
      capsuleWishes: Array.isArray(parsed.capsuleWishes) && parsed.capsuleWishes.length
        ? parsed.capsuleWishes
        : DEFAULT_EXPANSION_DATA.capsuleWishes,
    };
  } catch {
    return DEFAULT_EXPANSION_DATA;
  }
}

export function saveExpansionData(data: ExpansionData) {
  try {
    localStorage.setItem(STORAGE_KEY_EXPANSION_DATA, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

export function loadExpansionProgress(): ExpansionProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_EXPANSION_PROGRESS);
    if (!raw) return DEFAULT_EXPANSION_PROGRESS;
    const rawParsed: unknown = JSON.parse(raw);
    if (!isPlainObject(rawParsed)) return DEFAULT_EXPANSION_PROGRESS;
    return { ...DEFAULT_EXPANSION_PROGRESS, ...(rawParsed as Partial<ExpansionProgress>) };
  } catch {
    return DEFAULT_EXPANSION_PROGRESS;
  }
}

export function saveExpansionProgress(progress: ExpansionProgress) {
  try {
    localStorage.setItem(STORAGE_KEY_EXPANSION_PROGRESS, JSON.stringify(progress));
  } catch {
    // Ignore storage errors
  }
}
