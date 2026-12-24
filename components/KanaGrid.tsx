import type { CSSProperties } from "react";
import { KANA_GRIDS } from "@/lib/content";

export default function KanaGrid({ id }: { id: string }) {
  const raw = KANA_GRIDS[id];
  if (!raw) return null;
  const lines = raw
    .trim()
    .split("\n")
    .map((line) => line.split(" "));
  const cols = Math.max(...lines.map((line) => line.length));

  return (
    <div className="scroll">
      <table className="kana" style={{ "--cols": cols } as CSSProperties}>
        <tbody>
          {lines.map((cells, ri) => (
            <tr key={ri}>
              {cells.map((cell, ci) => {
                if (cell === "-") return <td key={ci} className="x" />;
                const [k, ...r] = cell.split(":");
                return (
                  <td key={ci}>
                    {k}
                    <small>{r.join(":")}</small>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
