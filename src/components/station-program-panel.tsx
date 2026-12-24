import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { buildStationProgram } from "@/lib/station-programs.functions";
import { useRadio } from "./radio-context";

const copy = {
  technology: { title: "Today's Technology Watch", text: "Several technology stories explained with useful context, not just headlines. A fuller show, prepared automatically each morning." },
  brain: { title: "Today's Brain Gym", text: "Your due Ripple Recall prompts first (answers after a pause; nothing is graded), then three fresh challenges. Prepared automatically each morning." },
  people: { title: "Today's People Brief", text: "Who you're meeting today from your calendars, with context only for confidently matched people in MickeyNotes. Prepared automatically each morning." },
  curiosity: { title: "Today's Curiosity Radio", text: "Questions you've sent in the last three days (voice notes or Telegram messages ending with a question mark) come first; your Settings interests fill the gaps. Prepared automatically each morning." },
  spanish: { title: "Today's Spanish Radio", text: "A review drill, a short story, repeat-after-me practice, conversation questions and everyday phrases, all at the Spanish level you pick in Settings. Prepared automatically each morning." },
} as const;

export function StationProgramPanel({ station }: { station: "brain" | "curiosity" | "spanish" | "people" | "technology" }) {
  const r = useRadio();
  const build = useServerFn(buildStationProgram);
  const mutation = useMutation({ mutationFn: build, retry: false, onSuccess: () => r.refresh() });
  return <section className="source-draft-section" aria-label={copy[station].title}>
    <h2>{copy[station].title}</h2>
    <p>{copy[station].text}</p>
    <button className="button-primary" disabled={mutation.isPending} onClick={() => mutation.mutate({ data: { station } })}>
      {mutation.isPending ? "Preparing…" : "Prepare today's edition"}
    </button>
    <p role="status">{mutation.data ? (mutation.data.episodeId ? "Ready below — your home PC is making the audio." : mutation.data.reason) : ""}</p>
  </section>;
}
