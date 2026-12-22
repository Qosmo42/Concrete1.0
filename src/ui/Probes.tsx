import { useState } from "react";
import { Clock3, Minus, Plus, Play, RotateCcw } from "lucide-react";
import { resolveCount, schedule, type CountInput } from "../domain/calculations";
import type { Clause, Index } from "../domain/model";
import { resolved } from "../domain/bindings";
import { areaGeometry, sampleCoordinates, type Point } from "../domain/area";
import { IconButton } from "./common";

export function Timeline({ clause }: { clause: Clause }) {
  const { counts, interval } = clause.values;
  const [round, setRound] = useState(0);
  const [hit, setHit] = useState(0);
  const data = schedule(counts, interval);
  if (!data) return null;
  const current = Math.min(round, data.length - 1);
  const { hits, end, time } = data[current];
  const selected = Math.min(hit, hits - 1);
  return <section className="timeline" aria-label="相对判定时间" onClick={e => e.stopPropagation()}>
    <div className="row">
      {data.length > 1 && <select aria-label="判定轮次" value={current} onChange={e => { setRound(+e.target.value); setHit(0); }}>
        {data.map((_, i) => <option value={i} key={i}>第 {i + 1} 轮</option>)}
      </select>}
      <span>{hits} 次判定</span><span className="spacer"/><Clock3/>首末相隔 {end} 秒
    </div>
    {hits <= 12 ? <div className="ticks">
      {Array.from({ length: hits }, (_, i) =>
        <button type="button" key={i} className={i === selected ? "hit" : ""} onClick={() => setHit(i)}
          title={`第 ${i + 1} 击 · 相对首次 +${time(i)} 秒`} aria-label={`${time(i)}s · 第 ${i + 1} 击`} aria-pressed={selected === i}>
          <i/><span>{time(i)}s</span>
        </button>)}
    </div> : <label className="scrub">第 {selected + 1} 击 · +{time(selected)} 秒
      <input type="range" min={0} max={hits - 1} value={selected} onChange={e => setHit(+e.target.value)}/></label>}
  </section>;
}

export function CountProbe({ clause, index }: { clause: Clause; index: Index }) {
  const [value, setValue] = useState<CountInput>(1);
  const { compare, threshold, yes, no } = resolved(clause, index);
  const result = resolveCount(compare, threshold, value);
  const n = typeof value === "number" ? value : 0;
  return <div className="probe">
    <div className="row subtitle"><Play/>人数试算<span className="spacer"/><small>独立现场</small></div>
    <div className="row count-controls">
      <IconButton label="减少一人" disabled={value === 0} icon={Minus} onClick={() => setValue(Math.max(0, n - 1))}/>
      <b>{typeof value === "number" ? value + " 人" : "—"}</b>
      <IconButton label="增加一人" icon={Plus} onClick={() => setValue(n + 1)}/>
      <button className={value === "未知" ? "on" : ""} onClick={() => setValue("未知")}>未知</button>
      <button className={value === "未执行" ? "on" : ""} onClick={() => setValue("未执行")}>未执行</button>
    </div>
    <p aria-live="polite">{result === "未知" ? "条件未知，保留可能分支。" : result === "未执行" ? "没有产生名单，不能按 0 人判定。" :
      result ? "成立 · " + (yes || "请填写效果") : "不成立 · " + (no || "跳过本条")}</p>
  </div>;
}

export function AreaSketch({ clause }: { clause: Clause }) {
  const [targets, setTargets] = useState<Point[]>([]);
  const [x, setX] = useState("");
  const [y, setY] = useState("");
  const shape = areaGeometry(clause.values);
  if (!shape) return null;
  const { line, halfAngle, contains } = shape;
  const scale = 50 / Math.max(shape.extent, ...targets.flatMap(p => [Math.abs(p.x), Math.abs(p.y)]));
  const r = shape.radius * scale;
  const w = (shape.halfWidth * scale) * 2;
  if (!Number.isFinite(scale) || !r) return null;
  const dx = r * Math.sin(halfAngle), dy = -r * Math.cos(halfAngle);
  const last = targets.at(-1);
  const input = sampleCoordinates(x, y);
  function add(point: Point) {
    setTargets(previous => [...previous.slice(-7), point]);
  }
  return <div className="probe">
    <div className="row subtitle">范围示意<span className="spacer"/><IconButton label="重置取样点" icon={RotateCcw}
      onClick={() => { setTargets([]); setX(""); setY(""); }}/></div>
    <svg className="sketch" viewBox="-94 -58 188 116" role="img" aria-label="范围图，点击取样或在下方填写坐标" onClick={e => {
      const matrix = e.currentTarget.getScreenCTM();
      if (!matrix) return;
      const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      add({ x: point.x / scale, y: -point.y / scale });
    }}>
      <path stroke="currentColor" opacity=".3" d="M0 -58V58M-94 0H94" strokeDasharray="2 3"/>
      <g stroke="currentColor" fill="currentColor" fillOpacity=".19" strokeWidth=".9">
        {line ? <rect x={-w / 2} y={-r} width={w} height={r}/> : halfAngle < Math.PI ?
          <path d={`M0 0L${-dx} ${dy}A${r} ${r} 0 ${halfAngle > Math.PI/2 ? 1 : 0} 1 ${dx} ${dy}Z`}/> :
          <circle r={r}/>}
        {shape.inner > 0 && <circle r={shape.inner * scale} fill="var(--canvas)" fillOpacity="1"/>}
      </g>
      {targets.map((p, i) => <circle key={i} cx={p.x * scale} cy={-p.y * scale} r="2.4"
        stroke={p === last ? "var(--text)" : "none"} strokeWidth=".75" fill={contains(p) ? "var(--gold)" : "var(--muted)"}/>)}
    </svg>
    <small>点击图中取样，或填坐标。向右、向前为正，单位为米。</small>
    <form className="row point-entry" onSubmit={e => { e.preventDefault(); if (input) add(input); }}>
      <input aria-label="取样点 X 坐标" placeholder="X · 右" value={x} onChange={e => setX(e.target.value)}/>
      <input aria-label="取样点 Y 坐标" placeholder="Y · 前" value={y} onChange={e => setY(e.target.value)}/>
      <button className="outline-button" disabled={!input}>取样</button>
    </form>
    <div className="sample-result" aria-live="polite">
      {last && <p>最近一点 ({+last.x.toFixed(3)}, {+last.y.toFixed(3)}) · <b>{contains(last) ? "范围内" : "范围外"}</b></p>}
      <small>内部 {targets.filter(contains).length} / {targets.length} 点 · 保留最近 8 点 · 示意含边界</small>
    </div>
  </div>;
}
