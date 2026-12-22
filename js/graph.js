// The career graph: a weighted directed graph.
//   stream:PCM ──► step:btech_cse ──► career:software
// Each node carries a "cost of entering it" (years, ₹ lakh, exam). Edges are built from every career's routes.
import { CAREERS, STEPS, STREAMS } from "./data.js";

const mid = ([lo, hi]) => (lo + hi) / 2;

export function streamCanEnter(stream, step) {
  if (!step.needs) return false;
  if (step.needs.includes("ALL")) return true;
  if (stream === "PCMB") return step.needs.includes("PCM") || step.needs.includes("PCB");
  return step.needs.includes(stream);
}

export function buildGraph(careers = CAREERS, steps = STEPS) {
  const nodes = new Map();
  const adj = new Map();
  const addNode = (id, data) => { if (!nodes.has(id)) { nodes.set(id, data); adj.set(id, new Set()); } };
  const addEdge = (a, b) => adj.get(a).add(b);

  for (const s of Object.keys(STREAMS)) addNode(`stream:${s}`, { kind: "stream", id: s, name: STREAMS[s], years: 0, cost: [0, 0], exam: null });
  for (const [id, st] of Object.entries(steps)) addNode(`step:${id}`, { kind: "step", id, ...st });
  for (const c of careers) addNode(`career:${c.id}`, { kind: "career", id: c.id, name: c.name, years: 0, cost: [0, 0], exam: null });

  for (const c of careers) {
    for (const route of c.routes) {
      const first = steps[route[0]];
      if (!first) throw new Error(`Unknown step ${route[0]} in ${c.id}`);
      for (const s of Object.keys(STREAMS)) if (streamCanEnter(s, first)) addEdge(`stream:${s}`, `step:${route[0]}`);
      for (let i = 1; i < route.length; i++) {
        if (!steps[route[i]]) throw new Error(`Unknown step ${route[i]} in ${c.id}`);
        addEdge(`step:${route[i - 1]}`, `step:${route[i]}`);
      }
      addEdge(`step:${route[route.length - 1]}`, `career:${c.id}`);
    }
  }
  return { nodes, adj };
}

// Dijkstra's shortest path. metric "cost" minimises total ₹ (mid of each range), "years" minimises time.
// The other metric breaks ties. `blocked` is a Set of exam names to avoid (used by Plan B).
export function shortestPath(graph, from, to, metric = "cost", blocked = new Set()) {
  const weight = (n) => {
    const cost = mid(n.cost), years = n.years;
    return metric === "cost" ? cost + years * 1e-3 : years + cost * 1e-4;
  };
  const dist = new Map([[from, 0]]);
  const prev = new Map();
  const done = new Set();
  const queue = [[0, from]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, u] = queue.shift();
    if (done.has(u)) continue;
    done.add(u);
    if (u === to) break;
    for (const v of graph.adj.get(u) || []) {
      const node = graph.nodes.get(v);
      if (node.exam && blocked.has(node.exam)) continue;
      const nd = d + weight(node);
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); queue.push([nd, v]); }
    }
  }
  if (!done.has(to)) return null;
  const ids = [to];
  while (ids[0] !== from) ids.unshift(prev.get(ids[0]));
  const nodes = ids.map((id) => graph.nodes.get(id));
  const steps = nodes.filter((n) => n.kind === "step");
  return {
    ids,
    nodes,
    steps,
    years: steps.reduce((s, n) => s + n.years, 0),
    cost: [steps.reduce((s, n) => s + n.cost[0], 0), steps.reduce((s, n) => s + n.cost[1], 0)],
    exams: steps.map((n) => n.exam).filter(Boolean),
  };
}

// Best path to a career from any of the given streams (Class 10 students haven't picked a stream yet).
export function bestPath(graph, streams, careerId, metric = "cost", blocked = new Set()) {
  let best = null;
  for (const s of streams) {
    const p = shortestPath(graph, `stream:${s}`, `career:${careerId}`, metric, blocked);
    if (!p) continue;
    const key = metric === "cost" ? p.cost[0] + p.cost[1] : p.years;
    const bestKey = best && (metric === "cost" ? best.cost[0] + best.cost[1] : best.years);
    if (!best || key < bestKey) best = { ...p, stream: s };
  }
  return best;
}

// Breadth-first search: every career reachable from `start` without passing a blocked exam.
export function reachableCareers(graph, start, blocked = new Set()) {
  const seen = new Set([start]);
  const queue = [start];
  const careers = [];
  while (queue.length) {
    const u = queue.shift();
    for (const v of graph.adj.get(u) || []) {
      if (seen.has(v)) continue;
      const node = graph.nodes.get(v);
      if (node.exam && blocked.has(node.exam)) continue;
      seen.add(v);
      if (node.kind === "career") careers.push(node.id);
      else queue.push(v);
    }
  }
  return careers;
}
