import { Loader2 } from "lucide-react";

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <Loader2 className="size-4 animate-spin" />
      {label && <span>{label}</span>}
    </div>
  );
}
