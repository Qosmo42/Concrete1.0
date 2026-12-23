import type { ReactNode } from "react";
import { Plus } from "./icons";

export default function Faq({ items }: { items: { q: string; a: ReactNode }[] }) {
  return (
    <div className="faq">
      {items.map((it) => (
        <details key={it.q}>
          <summary>
            {it.q}
            <Plus size={20} className="plus" />
          </summary>
          <div className="answer">{it.a}</div>
        </details>
      ))}
    </div>
  );
}
