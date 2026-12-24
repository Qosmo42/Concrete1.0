import { RAW_TABLES, TABLES } from "@/lib/content";
import { ROM_TABLES, romaji } from "@/lib/romaji";

function renderCell(tableId: string, cell: string): string {
  let html = cell;
  if (ROM_TABLES.has(tableId) && !/[A-Za-z]/.test(cell) && /[\u3040-\u309f]/.test(cell)) {
    const clean = cell.replace("★", "").replace(/\s+/g, " ").trim();
    html += `<small class="rom">${romaji(clean)}</small>`;
  }
  return html.replaceAll("★", '<span class="irr">★</span>');
}

export default function Table({ id }: { id: string }) {
  const data = TABLES[id];
  if (!data) return null;
  const head = data.head.split("|");
  const body = data.rows
    .trim()
    .split("\n")
    .map((row) => row.split("|"));

  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  dangerouslySetInnerHTML={{ __html: renderCell(id, cell) }}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RawTable({ id }: { id: string }) {
  const html = RAW_TABLES[id];
  if (!html) return null;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
