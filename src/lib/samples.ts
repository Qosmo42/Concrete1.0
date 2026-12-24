import morning from "@/assets/morning-audio.asset.json";
import curiosity from "@/assets/curiosity-audio.asset.json";
import brain from "@/assets/brain-audio.asset.json";
import type { Episode } from "./radio";
export const sampleEpisodes: Episode[] = [
  {
    id: "sample-morning",
    stationId: "morning",
    title: "A little clarity before you head out",
    description: "One thoughtful priority. A fresh perspective. Your day starts here.",
    duration: 65,
    audio: morning.url,
    transcript:
      "Welcome to MickeyRadio. This is a sample edition of the Morning Brief. Choose one thing that would make today feel worthwhile. Your calendar and email are not connected yet, so this sample contains no personal appointments, weather, or commitments. Name your priority, think of the smallest next step, and decide when to take it.",
    sample: true,
    privacy: "general",
  },
  {
    id: "sample-curiosity",
    stationId: "curiosity",
    title: "Why your best ideas happen on a walk",
    description: "Make room for a different question, and a little unexpected discovery.",
    duration: 86,
    audio: curiosity.url,
    transcript:
      "This sample explores incubation: working on a problem, stepping away, and returning with a different perspective. Try writing your problem as one sentence, taking a short walk, then asking whether a different question could help. This is a development sample, not a researched episode.",
    sample: true,
    privacy: "general",
  },
  {
    id: "sample-brain",
    stationId: "brain",
    title: "A small workout for a sharper mind",
    description: "Recall, explain, apply, and question. Put an idea to work.",
    duration: 89,
    audio: brain.url,
    transcript:
      "Recall an idea from a recent book, conversation, or podcast. Explain it in one sentence. Think of a specific situation where it could be useful. Ask one question you still have about it. Ripple Recall is not connected and no learning scores have been changed.",
    sample: true,
    privacy: "general",
  },
];
