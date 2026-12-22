import { useState } from "react";
import { Check, FlaskConical, Minus, Plus, Trash2 } from "lucide-react";
import type { CountInput } from "../domain/calculations";
import { locate, unavailableCounts, type CountCase } from "../domain/model";
import { compareCase, groups, runCase } from "../domain/cases";
import type { Editor } from "../useEditor";
import { IconButton, Modal } from "./common";

const summary = (value: CountInput) => typeof value === "number" ? value + " 人" : value;

export function CaseLab({ edit }: { edit: Editor }) {
  const { mechanic: m, index } = edit;
  const all = groups(m!, index);
  const [chosen, setChosen] = useState(Math.max(0, all.findIndex(g => g.rules.includes(edit.focus.clause))));
  const [value, setValue] = useState<CountInput>(m!.cases.find(t => compareCase(m!, t, index).length)?.input ?? m!.cases[0]?.input ?? 1);
  const g = all[chosen];
  const rows = g ? runCase(g, value, index) : [];
  const existing = m!.cases.findIndex(t => t.source === g?.source && t.scope === g?.scope && t.input === value);
  const valid = !!g && !edit.issues.some(i => i.level === "阻塞" && (g.rules.includes(i.focus.clause ?? "") || g.source === i.focus.clause));
  function save() {
    const test: CountCase = {
      source: g.source, scope: g.scope, input: value,
      expected: rows.map(({ clause, result }) => ({ clause, result })),
    };
    edit.change((p, f) => {
      const list = locate(p, f).mechanic!.cases;
      if (existing === -1) list.push(test);
      else list[existing] = test;
    });
  }
  const n = typeof value === "number" ? value : 0;
  return <Modal title={"人数试算 · " + m!.title} mark={FlaskConical} close={() => edit.open(null)}>
    <div className="dialog-body form-stack lab">
      <small>用同一次名单分别检查各条条件，保存预期后会随编辑重新比对。仅比较分支，不模拟命中或扣血。</small>
      {g ? <>
        <label className="field">名单与发生范围<select value={chosen} onChange={e => setChosen(+e.target.value)}>
          {all.map((o, i) => <option key={i} value={i}>{index.get(o.source)!.c.values.alias} · {o.scope}</option>)}
        </select></label>
        <div className="row count-controls">
          <IconButton label="减少一人" icon={Minus} disabled={value === 0} onClick={() => setValue(Math.max(0, n - 1))}/>
          <input aria-label="试算人数" inputMode="numeric" value={typeof value === "number" ? value : ""} placeholder="—"
            onChange={e => { const s = e.target.value; if (s === "") setValue("未知"); else if (/^\d+$/.test(s) && Number.isSafeInteger(+s)) setValue(+s); }}/> 人
          <IconButton label="增加一人" icon={Plus} disabled={n >= Number.MAX_SAFE_INTEGER} onClick={() => setValue(n + 1)}/>
          <span className="spacer"/>
          {unavailableCounts.map(s => <button key={s} className={value === s ? "on" : ""} onClick={() => setValue(s)}>{s}</button>)}
        </div>
        <div aria-live="polite">
          {rows.map(row => {
            const source = index.get(row.clause)!;
            return <div key={row.clause} className="case-result">
              <button className="link" onClick={() => edit.select(source.focus, true)}>{source.number} {source.c.name}</button>
              <span className={row.result === "成立" ? "good" : "muted"}>{row.result}</span>
              <p>{row.body}</p>
            </div>;
          })}
        </div>
        <button className="accent" disabled={!valid || (existing !== -1 && !compareCase(m!, m!.cases[existing], index).length)}
          onClick={() => existing < 0 ? save() : edit.confirm({ title: "更新判例预期？",
            detail: "请确认规则变化符合资料依据。修改可撤销。", accept: save })}>
          <Check/>{existing === -1 ? "保存为人数判例" : "更新此判例的预期"}</button>
        {!valid && <small className="gold">先修正关联条款的阻塞项。</small>}
      </> : <p>先添加「人数判定」，并绑定已命名的名单。</p>}
      <h3>已保存的判例 · {m!.cases.length}</h3>
      {m!.cases.map((test, i) => {
        const j = all.findIndex(group => group.source === test.source && group.scope === test.scope);
        const errors = compareCase(m!, test, index);
        return <div key={i} className="row case-row">
          <button disabled={j < 0} onClick={() => { setChosen(j); setValue(test.input); }}>
            {index.get(test.source)?.c.values.alias || "失效名单"} · {test.scope} · {summary(test.input)}
            <small className={errors.length ? "gold" : "good"}>{errors.join("，") || "符合预期"}</small>
          </button>
          <IconButton label="删除人数判例" icon={Trash2} onClick={() => edit.change((p, f) => { locate(p, f).mechanic!.cases.splice(i, 1); })}/>
        </div>;
      })}
    </div>
  </Modal>;
}
