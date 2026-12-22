"use client";

import { useEffect, useRef, useState } from "react";
import { emitPulse } from "./pulse";
import { getJSON, loadSnapshot, snapshotStore, WS_URL, type Summary, type Txn } from "./api";

const MAX = 200;

/** Live transaction stream over WebSocket + summary polling, with auto-reconnect. */
export function useLive(paused = false) {
  const [txns, setTxns] = useState<Txn[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [status, setStatus] = useState<"connecting" | "live" | "snapshot" | "offline">("connecting");
  const [risks, setRisks] = useState<{ risk: number; decision: Txn["decision"] }[]>([]);
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout>;
    let ping: ReturnType<typeof setInterval>;
    let alive = true;
    let live = false;

    // If the stream is not up within a few seconds the server is asleep: show the recording.
    const fallback = setTimeout(async () => {
      if (live) return;
      try {
        const [rows, sum] = await Promise.all([loadSnapshot<Txn[]>("recent.json"), loadSnapshot<Summary>("summary.json")]);
        if (!alive || live) return;
        setTxns(rows);
        setRisks([...rows].reverse().map((t) => ({ risk: t.risk, decision: t.decision })).slice(-80));
        setSummary((cur) => cur ?? sum);
        setStatus("snapshot");
        getJSON("/api/live/summary").catch(() => {});   // flips the shared snapshot flag on
      } catch { /* no recording deployed: stay offline */ }
    }, 5000);

    const connect = () => {
      setStatus("connecting");
      ws = new WebSocket(WS_URL);
      ws.onopen = () => {
        live = true;
        setStatus("live");
        ping = setInterval(() => ws?.readyState === 1 && ws.send("ping"), 20_000);
      };
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        const incoming: Txn[] = msg.type === "hello" ? msg.recent : [...msg.data].reverse();
        if (msg.type === "hello" && msg.summary) setSummary(msg.summary);
        if (msg.type === "hello") {           // the live buffer replaces any recording outright
          setTxns(incoming.slice(0, MAX));
          setRisks([...incoming].reverse().map((t) => ({ risk: t.risk, decision: t.decision })).slice(-80));
          return;
        }
        emitPulse(incoming.map((t) => ({ decision: t.decision, risk: t.risk })));
        setRisks((r) => [...r, ...[...incoming].reverse().map((t) => ({ risk: t.risk, decision: t.decision }))].slice(-80));
        if (!pausedRef.current) setTxns((prev) => {
          const seen = new Set(incoming.map((t) => t.txn_id));
          return [...incoming, ...prev.filter((t) => !seen.has(t.txn_id))].slice(0, MAX);
        });
      };
      ws.onclose = () => {
        clearInterval(ping);
        if (!alive) return;
        live = false;
        setStatus((st) => (st === "snapshot" || snapshotStore.get() ? "snapshot" : "offline"));
        retry = setTimeout(connect, 2500);
      };
      ws.onerror = () => ws?.close();
    };
    connect();

    let polling = false;      // a sleeping server holds each request for seconds: never stack them
    const pollOnce = () => {
      if (polling) return;
      polling = true;
      getJSON<Summary>("/api/live/summary").then((x) => alive && setSummary(x)).catch(() => {}).finally(() => { polling = false; });
    };
    const poll = setInterval(pollOnce, 2000);
    pollOnce();

    return () => {
      alive = false;
      clearTimeout(fallback);
      clearTimeout(retry);
      clearInterval(ping);
      clearInterval(poll);
      ws?.close();
    };
  }, []);

  return { txns, summary, status, risks };
}
