export type Exercise = {
  id: string
  title: string
  duration: string
  icon: string
  why: string
  steps: string[]
  say: string[]
}

export const EXERCISES: Exercise[] = [
  {
    id: 'mirror',
    title: 'Mirror & Mouth-Watch Read-Aloud',
    duration: '2–3 min',
    icon: 'read',
    why: 'Ski sees how Mama’s mouth moves, then copies the same clear English sounds. Watching first makes the word easier to say.',
    steps: [
      'Sit face to face at Ski’s eye level, with a small mirror between you or just beside Mama’s mouth.',
      'Choose one short phrase from today’s cards, such as “Water, please.”',
      'Mama says the phrase slowly, with a big, clear mouth. Pause so Ski can watch the lips, teeth, and tongue.',
      'Invite Ski to say the same phrase while looking at her own mouth in the mirror.',
      'If a sound is unclear, Mama models it once more. Ski tries again. Stop while it still feels like a game.',
    ],
    say: [
      '“Watch Mama’s mouth. Now you try.”',
      '“Water. Www-ah-ter. Your turn.”',
      '“I heard you. Let’s say it one more time, slow and clear.”',
    ],
  },
  {
    id: 'syllables',
    title: 'Slow-Motion Syllable Tapping',
    duration: '2 min',
    icon: 'happy',
    why: 'Tapping each beat slows “bulol” speech and helps Ski finish every part of a word, including the ending.',
    steps: [
      'Pick 4 or 5 words Ski uses every day: water, Mama, please, happy, school.',
      'Mama says the word in slow motion and taps the table once for each syllable: wa-ter, Ma-ma, hap-py.',
      'Ski taps with Mama, then says the word at the same slow speed.',
      'After two slow tries, say the word at a normal talking speed together.',
      'Keep the pace calm. If Ski rushes, go back to tapping.',
    ],
    say: [
      '“Tap with Mama. Wa… ter.”',
      '“Slow mouth. Clear mouth.”',
      '“Now the same word, talking speed.”',
    ],
  },
  {
    id: 'oralmotor',
    title: 'Playful Oral-Motor & Breath Warm-Ups',
    duration: '2 min',
    icon: 'breathe',
    why: 'Bubbles, straw blowing, and silly mirror faces wake up breath, lips, and tongue before talking practice. Keep it playful, never a drill.',
    steps: [
      'Blow bubbles together. Mama models a long, gentle breath out.',
      'Blow a cotton ball or tissue across the table with a straw. Take turns.',
      'In the mirror, make three faces: big smile, fish lips, tongue to the nose or chin.',
      'End with one easy phrase, such as “Pop!” or “I did it!” so the warm-up leads into speech.',
    ],
    say: [
      '“Big breath in. Soft blow out.”',
      '“Fish lips. Now a big smile.”',
      '“Warm-up is done. Let’s talk.”',
    ],
  },
  {
    id: 'wait',
    title: '5-Second Wait + Recast Conversation Habit',
    duration: 'All day',
    icon: 'wait',
    why: 'Ski needs time to plan her words. Waiting, then recasting the clear English sentence, teaches more than correcting her.',
    steps: [
      'Ask one simple question, then close your mouth and wait a full 5 seconds.',
      'Look at Ski’s face. Stay quiet. Do not fill the silence right away.',
      'When she answers, even if it is unclear, respond to the meaning first.',
      'Then recast: say the same idea back in clear, slightly fuller English.',
      'Never say “Mali.” Model the clear sentence and keep the conversation going.',
    ],
    say: [
      'Ski: “Wa-wa.” Mama: “You want water. Water, please.”',
      'Ski: “Mama hep.” Mama: “You need help. I need help, please.”',
      '“I am listening. Take your time.”',
    ],
  },
  {
    id: 'choice',
    title: 'Choice-Making & +1 Word Sentence Stretching',
    duration: 'Meals & play',
    icon: 'eat',
    why: 'Choices give Ski a reason to talk. Adding one extra word stretches her sentence without overwhelming her.',
    steps: [
      'Offer two real choices: “Milk or water?” “Blocks or puzzle?”',
      'Wait for Ski’s answer. Accept a word, a point, or a short phrase.',
      'Recast with one extra word: Ski says “Water.” Mama says “Water, please.”',
      'Next time, invite the longer sentence: “Can you say, Water, please?”',
      'Use this at meals, dressing, and play, not only during sit-down practice.',
    ],
    say: [
      '“Milk or water?”',
      '“You chose water. Water, please.”',
      '“Your turn: Water, please.”',
    ],
  },
  {
    id: 'treasure',
    title: 'Ending-Sound & Target-Sound Treasure Hunt',
    duration: '3 min',
    icon: 'puzzle',
    why: 'Hunting for a target sound, especially the last sound in a word, helps Ski finish words clearly.',
    steps: [
      'Choose this week’s target sound or ending, such as /s/, /t/, or /p/.',
      'Hide 4 picture cards or small toys around the room.',
      'When Ski finds one, Mama names it slowly and stretches the target sound: “caaaT,” “buSSS.”',
      'Ski says the word. Celebrate the try, then hunt for the next treasure.',
      'Use the therapist’s target words when you have them.',
    ],
    say: [
      '“Find a word that ends with t.”',
      '“Cat. Listen: ca-T. Your turn.”',
      '“You finished the ending. Gold star!”',
    ],
  },
  {
    id: 'story',
    title: 'Bedtime 3-Sentence Story Recap',
    duration: '3 min',
    icon: 'story',
    why: 'A short recap at bedtime practices clear sentences when Ski is calm, and it builds memory for the day.',
    steps: [
      'After Story Time, Mama says one short sentence about the day: “Today we walked.”',
      'Ski repeats that sentence, or as much as she can.',
      'Mama adds a second sentence, then a third. Keep each sentence short and true.',
      'If a word is unclear, recast it inside the sentence. Do not restart the whole story.',
      'End with a hug and “Good night, Ski.”',
    ],
    say: [
      '“Today we walked. Your turn.”',
      '“Then we ate dinner.”',
      '“Last one: I brushed my teeth.”',
    ],
  },
]
