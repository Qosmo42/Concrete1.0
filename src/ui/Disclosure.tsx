import type { ReactNode } from "react";
import { ChevronRightIcon } from "./icons.tsx";

type DisclosureProps = {
  /** Goes on the summary, so focus can be sent there. */
  id?: string;
  summary: ReactNode;
  /** Where it starts. The visitor's own choice holds until this changes. */
  open?: boolean;
  onToggle?: (open: boolean) => void;
  children: ReactNode;
};

/** One line that opens to show more. For what most people do not need on most visits. */
export function Disclosure({ id, summary, open = false, onToggle, children }: DisclosureProps) {
  return (
    <details
      className="disclosure"
      open={open}
      onToggle={(event) => onToggle?.(event.currentTarget.open)}
    >
      <summary id={id}>
        <div className="disclosure-summary">{summary}</div>
        <ChevronRightIcon />
      </summary>
      <div className="disclosure-body">{children}</div>
    </details>
  );
}
