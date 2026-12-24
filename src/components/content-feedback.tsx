import { useState } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { saveContentFeedback, remakeStationEdition } from "@/lib/radio-editorial.functions";
import { preparationOptions } from "@/lib/radio-preparation";
import type { FeedbackValue } from "@/lib/radio-editorial";
import type { Episode } from "@/lib/radio";
import { useRadio } from "./radio-context";
const choices: { value: FeedbackValue; label: string }[] = [
  { value: "more", label: "More like this" },
  { value: "less", label: "Less like this" },
  { value: "too_easy", label: "Too easy" },
  { value: "too_hard", label: "Too hard" },
];
export function ContentFeedback({ episode }: { episode: Episode }) {
  const data = useQuery(preparationOptions()).data;
  const qc = useQueryClient(),
    radio = useRadio();
  const save = useServerFn(saveContentFeedback),
    remake = useServerFn(remakeStationEdition);
  const [rewriteId, setRewriteId] = useState<string | null>(null);
  const feedback = useMutation({
    mutationFn: save,
    retry: false,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["radio-preparation"] });
    },
  });
  const rewrite = useMutation({
    mutationFn: remake,
    retry: false,
    onSuccess: () => {
      radio.refresh();
      void qc.invalidateQueries({ queryKey: ["radio-preparation"] });
    },
  });
  return (
    <details className="content-feedback">
      <summary>Shape future editions</summary>
      <p>Your feedback guides future topics, teaching style and difficulty.</p>
      <div className="feedback-choices">
        {choices.map((choice) => (
          <button
            key={choice.value}
            className="button-secondary"
            aria-label={`${choice.label}: ${episode.title}`}
            aria-pressed={data?.feedback.some(
              (f) => f.episode_id === episode.id && f.value === choice.value,
            )}
            disabled={feedback.isPending}
            onClick={() =>
              feedback.mutate({ data: { episodeId: episode.id, value: choice.value } })
            }
          >
            {choice.label}
          </button>
        ))}
      </div>
      <p role="status">
        {feedback.isError
          ? "Feedback couldn't be saved. Try again."
          : feedback.isSuccess
            ? "Feedback saved for future editions."
            : ""}
      </p>
      <button
        className="button-secondary"
        disabled={rewrite.isPending}
        aria-label={`Remake content for ${episode.title}`}
        onClick={() => {
          const id = rewriteId ?? crypto.randomUUID();
          setRewriteId(id);
          rewrite.mutate({ data: { episodeId: episode.id, requestId: id } });
        }}
      >
        {rewrite.isPending ? "Writing a fresh edition…" : "Remake content"}
      </button>
      <small>Creates a separate edition. Your current audio and queue stay unchanged.</small>
      <p role="status">
        {rewrite.isError
          ? "The remake couldn't finish. Its status is on Listen now; retrying here reuses the same request."
          : rewrite.data?.episodeId
            ? "Fresh edition saved; your home PC will record it."
            : (rewrite.data?.reason ?? "")}
      </p>
    </details>
  );
}
