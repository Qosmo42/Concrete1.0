export type PracticePair = {
  topic: string
  doThis: string
  dontThis: string
}

export const SPEECH_PRACTICES: PracticePair[] = [
  {
    topic: 'When speech is unclear',
    doThis: 'Recast the clear English sentence: “You want water. Water, please.”',
    dontThis: 'Do not say “Mali,” “What?” over and over, or make Ski repeat until she is upset.',
  },
  {
    topic: 'Where to talk',
    doThis: 'Get down to Ski’s eye level. Face her. Let her see your mouth.',
    dontThis: 'Do not call instructions from another room or talk while looking at your phone.',
  },
  {
    topic: 'Pace',
    doThis: 'Speak a little slower than usual. Pause between phrases. Give her 5 seconds to answer.',
    dontThis: 'Do not rush, stack many questions, or finish her sentences too quickly.',
  },
  {
    topic: 'English first',
    doThis: 'Say the English phrase first, then a gentle Tagalog pair if it helps: “Water. Tubig.”',
    dontThis: 'Do not switch languages in the middle of a word, or quiz her on both at once.',
  },
  {
    topic: 'Praise',
    doThis: 'Praise the effort: “You tried a clear mouth. I heard please.”',
    dontThis: 'Do not praise only perfect speech, and do not ignore a brave try.',
  },
]

export const DISCIPLINE_PRACTICES: PracticePair[] = [
  {
    topic: 'Tone',
    doThis: 'Stay firm and calm. One short sentence. Same rule every time.',
    dontThis: 'Do not baby-talk a safety rule, and do not shout to “make it stick.”',
  },
  {
    topic: 'Hands',
    doThis: 'Block hitting. Hold the boundary. Teach the words: “I am angry. I need a break.”',
    dontThis: 'No palo. Hitting back teaches hitting.',
  },
  {
    topic: 'Follow-through',
    doThis: 'Say the next step once, then help her start: “First bath, then tablet.”',
    dontThis: 'Do not bargain for ten minutes or drop the routine because she cries.',
  },
  {
    topic: 'Repair',
    doThis: 'After the hard moment, reconnect: hug, water, then the next card.',
    dontThis: 'Do not keep lecturing after the limit is already done.',
  },
]

export const DISCIPLINE_SCRIPTS = [
  {
    situation: 'Ski hits or throws',
    script:
      '“I will not let you hit. Hitting hurts. Hands are for helping. You can say, I am angry.” Then move her to a safe spot and stay close.',
  },
  {
    situation: 'Ski refuses the next routine card',
    script:
      '“First bath, then play. I will help you start.” Offer one choice inside the step: “Soap first, or wash hair first?” Then follow through.',
  },
  {
    situation: 'Tablet time is over',
    script:
      '“Tablet is done. All done.” Hold out your hand. If she protests: “You can be sad. Tablet is still done. Next is dinner.”',
  },
  {
    situation: 'A tantrum starts',
    script:
      'Use fewer words. “I am here. You are safe.” Wait. When her body is calmer: “Do you want a hug or the calm corner?”',
  },
  {
    situation: 'Ski uses baby talk to get out of a hard step',
    script:
      'Stay warm, keep the grown-up rule: “I hear you. You can say, Help me, please. Then we put on shoes.” Do not drop the step because the voice got smaller.',
  },
  {
    situation: 'Ski says a word unclearly during a limit',
    script:
      'Handle the behavior first, speech second. After she is calm: “You wanted more time. Say, More time, please.” Recast. Do not correct speech in the middle of a meltdown.',
  },
]

export const OT_PROMPTS = [
  'Which daily living steps should Ski do more independently this week: dressing, bath, or potty?',
  'What sensory supports help her start a hard transition, such as leaving play or ending tablet time?',
  'Are there fine-motor skills we should practice at home for buttons, zippers, or utensils?',
  'What should we do if she seeks too much movement or shuts down during a routine?',
  'Which visual supports from this app match what you use in therapy?',
]

export const SPEECH_PROMPTS = [
  'Which 5 target words should we practice this week?',
  'Which sounds are still unclear, especially ending sounds?',
  'Should we keep working on short sentences, or stay with single clear words for now?',
  'How should we recast at home when her speech is bulol or rushed?',
  'What home practice is most useful between our two sessions this week?',
]
