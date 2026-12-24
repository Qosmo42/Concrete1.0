import type { Rubric } from "../types.js";

export const RUBRICS: Rubric[] = [
  {
    id: "argumentative-standard",
    title: "Argumentative Essay Standard",
    course: "First-year writing",
    summary:
      "A classroom rubric for a five-paragraph argument: a clear claim, evidence, reasoning, a fair counterargument, and readable conventions.",
    maxScore: 100,
    criteria: [
      {
        id: "claim",
        name: "Claim",
        weight: 20,
        prompt: "The essay states an arguable claim a reader could disagree with.",
        bands: [
          { label: "Excellent", min: 18, max: 20, descriptor: "The claim is specific, arguable, and carried through the essay." },
          { label: "Proficient", min: 14, max: 17, descriptor: "The claim is clear, though some sentences drift into summary." },
          { label: "Developing", min: 8, max: 13, descriptor: "A topic is named, but the claim is vague or only implied." },
          { label: "Beginning", min: 0, max: 7, descriptor: "No stable claim is stated." },
        ],
      },
      {
        id: "evidence",
        name: "Evidence",
        weight: 30,
        prompt: "Claims are supported with specific facts, examples, or cited findings.",
        bands: [
          { label: "Excellent", min: 27, max: 30, descriptor: "Evidence is specific, relevant, and explained." },
          { label: "Proficient", min: 21, max: 26, descriptor: "Evidence is present, with some explanation." },
          { label: "Developing", min: 12, max: 20, descriptor: "Evidence is thin, general, or only loosely tied to the claim." },
          { label: "Beginning", min: 0, max: 11, descriptor: "Assertions stand without support." },
        ],
      },
      {
        id: "reasoning",
        name: "Reasoning",
        weight: 20,
        prompt: "The writer explains how the evidence supports the claim.",
        bands: [
          { label: "Excellent", min: 18, max: 20, descriptor: "Warrants are explicit and the logic holds." },
          { label: "Proficient", min: 14, max: 17, descriptor: "Reasoning is present, with a few jumps." },
          { label: "Developing", min: 8, max: 13, descriptor: "Evidence is listed more often than explained." },
          { label: "Beginning", min: 0, max: 7, descriptor: "The essay does not connect evidence to the claim." },
        ],
      },
      {
        id: "counterargument",
        name: "Counterargument",
        weight: 15,
        prompt: "The essay names a reasonable objection and answers it.",
        bands: [
          { label: "Excellent", min: 14, max: 15, descriptor: "The objection is stated fairly and answered with evidence." },
          { label: "Proficient", min: 10, max: 13, descriptor: "An objection appears and receives a reply." },
          { label: "Developing", min: 5, max: 9, descriptor: "An objection is mentioned but not answered." },
          { label: "Beginning", min: 0, max: 4, descriptor: "No counterargument is considered." },
        ],
      },
      {
        id: "conventions",
        name: "Conventions",
        weight: 15,
        prompt: "Organization, sentence control, and mechanics support the argument.",
        bands: [
          { label: "Excellent", min: 14, max: 15, descriptor: "Paragraphs are ordered and sentences are controlled." },
          { label: "Proficient", min: 10, max: 13, descriptor: "The essay is readable, with minor lapses." },
          { label: "Developing", min: 5, max: 9, descriptor: "Organization or mechanics distract from the argument." },
          { label: "Beginning", min: 0, max: 4, descriptor: "Errors make the argument hard to follow." },
        ],
      },
    ],
  },
  {
    id: "ap-literature-strict",
    title: "AP Literature Strict",
    course: "AP Literature",
    summary:
      "A stricter literary-argument rubric. It rewards a defensible interpretation, precise textual evidence, and commentary on how the language works. Summary and general social claims score poorly.",
    maxScore: 100,
    criteria: [
      {
        id: "thesis",
        name: "Thesis",
        weight: 20,
        prompt: "The essay advances a defensible interpretation, not a plot summary or a general opinion.",
        bands: [
          { label: "Excellent", min: 18, max: 20, descriptor: "The thesis names an interpretation a reader could contest with the text." },
          { label: "Proficient", min: 14, max: 17, descriptor: "The thesis is defensible but partly descriptive." },
          { label: "Developing", min: 8, max: 13, descriptor: "The thesis restates the topic or a broad social claim." },
          { label: "Beginning", min: 0, max: 7, descriptor: "No interpretive thesis is present." },
        ],
      },
      {
        id: "textual-evidence",
        name: "Textual evidence",
        weight: 25,
        prompt: "Evidence is quoted or closely paraphrased from a literary text, with line or passage reference.",
        bands: [
          { label: "Excellent", min: 23, max: 25, descriptor: "Quotations are precise and chosen for the interpretive point." },
          { label: "Proficient", min: 17, max: 22, descriptor: "Textual references support the claim, with some generality." },
          { label: "Developing", min: 9, max: 16, descriptor: "Evidence is mostly summary, anecdote, or outside fact." },
          { label: "Beginning", min: 0, max: 8, descriptor: "The essay does not use the literary text as evidence." },
        ],
      },
      {
        id: "commentary",
        name: "Commentary",
        weight: 25,
        prompt: "The writer explains how word choice, structure, or image supports the interpretation.",
        bands: [
          { label: "Excellent", min: 23, max: 25, descriptor: "Commentary ties specific language to the thesis." },
          { label: "Proficient", min: 17, max: 22, descriptor: "Commentary explains evidence, with occasional summary." },
          { label: "Developing", min: 9, max: 16, descriptor: "The essay explains the topic more than the language." },
          { label: "Beginning", min: 0, max: 8, descriptor: "Evidence is dropped in without commentary." },
        ],
      },
      {
        id: "sophistication",
        name: "Sophistication",
        weight: 15,
        prompt: "The essay handles tension, ambiguity, or an alternative reading.",
        bands: [
          { label: "Excellent", min: 14, max: 15, descriptor: "A complication in the text is examined, not smoothed over." },
          { label: "Proficient", min: 10, max: 13, descriptor: "The essay notes a tension or alternate reading." },
          { label: "Developing", min: 5, max: 9, descriptor: "The argument stays one-sided." },
          { label: "Beginning", min: 0, max: 4, descriptor: "No complexity is acknowledged." },
        ],
      },
      {
        id: "literary-conventions",
        name: "Conventions",
        weight: 15,
        prompt: "The prose is controlled enough for a timed literary argument.",
        bands: [
          { label: "Excellent", min: 14, max: 15, descriptor: "Sentences are precise and the essay is easy to follow." },
          { label: "Proficient", min: 10, max: 13, descriptor: "Control is adequate, with minor lapses." },
          { label: "Developing", min: 5, max: 9, descriptor: "Lapses in control interfere with the reading." },
          { label: "Beginning", min: 0, max: 4, descriptor: "Errors obscure the argument." },
        ],
      },
    ],
  },
  {
    id: "technical-writing",
    title: "Technical Writing Rubric",
    course: "Technical communication",
    summary:
      "A rubric for a short technical explanation: purpose, accurate detail, usable structure, audience fit, and clean conventions.",
    maxScore: 100,
    criteria: [
      {
        id: "purpose",
        name: "Purpose",
        weight: 20,
        prompt: "The document states what the reader should understand or be able to do.",
        bands: [
          { label: "Excellent", min: 18, max: 20, descriptor: "Purpose and scope are explicit in the opening." },
          { label: "Proficient", min: 14, max: 17, descriptor: "Purpose is clear, though scope is loose." },
          { label: "Developing", min: 8, max: 13, descriptor: "Purpose must be inferred." },
          { label: "Beginning", min: 0, max: 7, descriptor: "The document has no usable purpose." },
        ],
      },
      {
        id: "accuracy",
        name: "Accuracy",
        weight: 25,
        prompt: "Facts, figures, and steps are specific and checkable.",
        bands: [
          { label: "Excellent", min: 23, max: 25, descriptor: "Details are specific and internally consistent." },
          { label: "Proficient", min: 17, max: 22, descriptor: "Most details are specific." },
          { label: "Developing", min: 9, max: 16, descriptor: "Details are general or incomplete." },
          { label: "Beginning", min: 0, max: 8, descriptor: "Claims are unsupported or contradictory." },
        ],
      },
      {
        id: "structure",
        name: "Structure",
        weight: 20,
        prompt: "Sections, order, and transitions help a reader use the document.",
        bands: [
          { label: "Excellent", min: 18, max: 20, descriptor: "Order matches the reader's task." },
          { label: "Proficient", min: 14, max: 17, descriptor: "Structure is usable, with minor detours." },
          { label: "Developing", min: 8, max: 13, descriptor: "Order is hard to follow." },
          { label: "Beginning", min: 0, max: 7, descriptor: "No workable structure." },
        ],
      },
      {
        id: "audience",
        name: "Audience",
        weight: 20,
        prompt: "Terms, examples, and tone fit the intended reader.",
        bands: [
          { label: "Excellent", min: 18, max: 20, descriptor: "The writer defines terms and anticipates the reader." },
          { label: "Proficient", min: 14, max: 17, descriptor: "Audience fit is mostly consistent." },
          { label: "Developing", min: 8, max: 13, descriptor: "Tone or vocabulary misses the reader." },
          { label: "Beginning", min: 0, max: 7, descriptor: "The document ignores its reader." },
        ],
      },
      {
        id: "technical-conventions",
        name: "Conventions",
        weight: 15,
        prompt: "Mechanics, headings, and sentence control stay out of the reader's way.",
        bands: [
          { label: "Excellent", min: 14, max: 15, descriptor: "The document is clean and consistent." },
          { label: "Proficient", min: 10, max: 13, descriptor: "Minor lapses only." },
          { label: "Developing", min: 5, max: 9, descriptor: "Errors distract." },
          { label: "Beginning", min: 0, max: 4, descriptor: "Errors block use." },
        ],
      },
    ],
  },
];

export function getRubric(rubricId: string): Rubric | undefined {
  return RUBRICS.find((rubric) => rubric.id === rubricId);
}

export function listRubricSummaries() {
  return RUBRICS.map((rubric) => ({
    id: rubric.id,
    title: rubric.title,
    course: rubric.course,
    summary: rubric.summary,
    maxScore: rubric.maxScore,
    criteria: rubric.criteria.map((criterion) => ({
      id: criterion.id,
      name: criterion.name,
      weight: criterion.weight,
    })),
  }));
}
