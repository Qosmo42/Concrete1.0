"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Bullets } from "./ui";
import { Plus } from "./icons";

/** One block per page for the qualifiers: open on tablets and up, closed on phones. */
export default function GoodToKnow({
  items,
  summary = "Good to know",
  className = "",
}: {
  items: ReactNode[];
  summary?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.open = window.matchMedia("(min-width: 640px)").matches;
  }, []);

  return (
    <details ref={ref} className={`faq panel-flat mt-8 px-5 py-1 ${className}`} open>
      <summary>
        {summary}
        <Plus size={20} className="plus" />
      </summary>
      <div className="answer fine pb-4">
        <Bullets items={items} className="!space-y-2" />
      </div>
    </details>
  );
}
