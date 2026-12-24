import type { SampleEssay } from "../types.js";

const DRAFT_V1 = `Later start times would help high school students learn more.

Many students are tired in first period. Teachers can see this when people put their heads down or ask to repeat directions. A tired class moves slowly, and the lesson has to be restarted. If school started later, students would arrive more awake and the first class would not be wasted.

Sleep matters for memory. When people do not sleep enough, they forget what they studied the night before. Some articles say teenagers have a later body clock, so an early bell works against them. I have felt this myself on mornings after finishing homework near midnight. The next day the notes look familiar, but the details are gone.

Some parents say a later start would make sports and jobs harder. That concern is real, because practice already ends late. Schools could still keep afternoon activities and move only the first bell by forty minutes. A small shift would not erase every conflict, but it would give students a better chance in the morning classes that set up the rest of the day.

Starting later is a practical change. Students who are awake can follow the lesson, ask better questions, and remember more of what the teacher said.`;

const DRAFT_V2 = `High schools should start no earlier than 8:30 a.m., because the current 7:20 bell cuts into the sleep teenagers need for memory and attention.

The American Academy of Pediatrics recommends that middle and high schools start at 8:30 a.m. or later. In our district the first bell is 7:20, and buses for some routes leave before 6:30. A student who finishes homework at 11:00 and falls asleep at 11:40 has fewer than seven hours before that bus. The lost hour is not a preference. It is time the schedule takes from sleep.

Sleep loss shows up in first period. In a 2019 study of Seattle high schools, students at a school that moved its start from 7:50 to 8:45 gained about 34 minutes of sleep and raised median grades. The gain was not only attendance. Students were present and more able to hold a multi-step problem through the end of the hour. That is the classroom effect a later bell is meant to buy.

Critics argue that a later start collides with jobs, sibling care, and afternoon sports. Those conflicts are real. A district can answer them without keeping a 7:20 bell: shift practice by the same forty minutes, keep a supervised early room for students whose buses cannot move, and publish the new times a semester ahead so families can adjust work schedules. The objection limits how the change is rolled out. It does not show that the current hour of sleep is free.

An 8:30 start is a schedule decision with a measurable academic return. Students who sleep closer to the recommended range can follow first period, and the rest of the day is built on that hour rather than spent recovering it.`;

export const SAMPLE_ESSAYS: SampleEssay[] = [
  {
    id: "essay-later-start-v1",
    draft: "v1",
    title: "Later Start Times",
    student: "Mara Ellison",
    assignment: "Argumentative essay, draft 1",
    text: DRAFT_V1,
  },
  {
    id: "essay-later-start-v2",
    draft: "v2",
    title: "Later Start Times",
    student: "Mara Ellison",
    assignment: "Argumentative essay, draft 2",
    text: DRAFT_V2,
  },
];

export function getSampleEssay(id: string): SampleEssay | undefined {
  return SAMPLE_ESSAYS.find((essay) => essay.id === id);
}

export const PAIRED_DRAFT: Record<string, string> = {
  "essay-later-start-v1": "essay-later-start-v2",
  "essay-later-start-v2": "essay-later-start-v1",
};
