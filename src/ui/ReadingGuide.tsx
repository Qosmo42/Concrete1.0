import type { Reading } from "../examples/review";
import type { Clause } from "../domain/model";

type Props = { rows: Reading[]; matched?: Reading[]; clauses: Clause[]; choose?: (step: number) => void };

export function ReadingGuide({ rows, matched, clauses, choose }: Props) {
  if (!rows.length) return null;
  const active = matched?.length ? matched : rows;
  return <details className="reading-guide" key={matched ? "matched" : "all"} open={!!matched}>
    <summary>{matched ? "匹配原句" : "原句拆解"} · {active.length} 处</summary>
    <small>{matched ? "原句中的名称或数值可能不同，请按当前资料核对。" : "仅供对照。请按当前资料选择实体和数值。"}</small>
    {active.map(r => <article key={r.code}>
      <small>{r.code}　{r.label}</small>
      <p>{r.text}</p>
      <b>{r.operation}</b>
      {r.parameters && <small>可调　{r.parameters}</small>}
      {choose && r.step !== undefined && <button className="link" type="button"
        aria-label={"从原句 " + r.code + " 只选「" + clauses[r.step].name + "」并带上来源"} onClick={event => {
          const guide = event.currentTarget.closest("details")!;
          guide.open = false;
          choose(r.step!);
          guide.parentElement?.querySelectorAll<HTMLInputElement>('input[name="rule-selection"]')[r.step!]?.focus();
        }}>只选「{clauses[r.step].name}」并带上来源</button>}
    </article>)}
  </details>;
}
