import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";

type EventName = "PageView" | "ViewContent" | "Lead" | "InitiateCheckout" | "Purchase";
type EventLog = { id: string; name: EventName; at: string; mode: "test" | "live"; status: "sent" | "error" | "queued"; detail?: string };

const PIXEL_ID = "29042030148811943";
const STORAGE_KEY = "meta-monitor-events-v1";
const TOKEN_KEY = "meta-capi-token-session";
const GRAPH_VERSION = "v26.0";
const EVENT_NAMES: EventName[] = ["PageView", "ViewContent", "Lead", "InitiateCheckout", "Purchase"];

function readLogs(): EventLog[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]") as EventLog[]; } catch { return []; }
}

function installPixel() {
  if (document.getElementById("meta-pixel-script")) return;
  const script = document.createElement("script");
  script.id = "meta-pixel-script";
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  const w = window as Window & { fbq?: (...args: unknown[]) => void; _fbq?: unknown };
  if (!w.fbq) {
    const fbq = ((...args: unknown[]) => { (fbq as unknown as { queue: unknown[][] }).queue.push(args); }) as ((...args: unknown[]) => void) & { queue: unknown[][]; loaded?: boolean; version?: string; callMethod?: (...args: unknown[]) => void };
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    w.fbq = fbq;
    w._fbq = fbq;
  }
  w.fbq?.("init", PIXEL_ID);
  w.fbq?.("track", "PageView");
}

export const Route = createFileRoute("/meta")({ component: MetaDashboard });

function MetaDashboard() {
  const [logs, setLogs] = useState<EventLog[]>([]);
  const [testCode, setTestCode] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [mode, setMode] = useState<"test" | "live">("test");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("A aguardar eventos.");
  const [apiStatus, setApiStatus] = useState("Token não informado");

  useEffect(() => {
    setLogs(readLogs());
    installPixel();
    const savedToken = sessionStorage.getItem(TOKEN_KEY) || "";
    setAccessToken(savedToken);
    setApiStatus(savedToken ? "Token disponível nesta sessão" : "Token não informado");
  }, []);

  const counts = useMemo(() => EVENT_NAMES.map((name) => ({ name, count: logs.filter((x) => x.name === name).length })), [logs]);

  const sendEvent = useCallback(async (name: EventName) => {
    if (!accessToken.trim()) {
      setNotice("Insere primeiro o Access Token da Meta.");
      return;
    }
    setBusy(true);
    setNotice("A enviar " + name + " diretamente para a Meta…");
    const eventId = crypto.randomUUID();
    const w = window as Window & { fbq?: (...args: unknown[]) => void };
    try {
      if (name === "Purchase" && mode === "live") {
        throw new Error("Purchase em produção só deve ser enviado após confirmação real de pagamento.");
      }
      const cookies = document.cookie.split(";").map((x) => x.trim());
      const fbp = cookies.find((x) => x.startsWith("_fbp="))?.slice(5);
      const fbc = cookies.find((x) => x.startsWith("_fbc="))?.slice(5);
      const event: Record<string, unknown> = {
        event_name: name,
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId,
        action_source: "website",
        event_source_url: location.href,
        user_data: {
          client_user_agent: navigator.userAgent,
          ...(fbp ? { fbp } : {}),
          ...(fbc ? { fbc } : {}),
        },
        custom_data: {
          currency: "AOA",
          ...(name === "Purchase" ? { value: 4500, content_name: "Evento de demonstração", content_type: "product" } : {}),
        },
      };
      const endpoint = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${PIXEL_ID}/events`);
      endpoint.searchParams.set("access_token", accessToken.trim());
      const payload: Record<string, unknown> = { data: [event] };
      if (mode === "test") {
        if (!testCode.trim()) throw new Error("Insere o código test_event_code do Gestor de Eventos.");
        payload["test_event_code"] = testCode.trim();
      }
      const response = await fetch(endpoint.toString(), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({})) as {
        events_received?: number;
        messages?: string[];
        error?: { message?: string; type?: string; code?: number; error_subcode?: number; error_user_title?: string; error_user_msg?: string; fbtrace_id?: string };
      };
      if (!response.ok || result.error) {
        const metaError = result.error;
        const diagnostic = [
          metaError?.error_user_title,
          metaError?.error_user_msg,
          metaError?.message,
          metaError?.type ? "Tipo: " + metaError.type : "",
          typeof metaError?.code === "number" ? "Código: " + metaError.code : "",
          typeof metaError?.error_subcode === "number" ? "Subcódigo: " + metaError.error_subcode : "",
          metaError?.fbtrace_id ? "FBTrace: " + metaError.fbtrace_id : "",
          "HTTP: " + response.status,
        ].filter(Boolean).join(" | ");
        throw new Error(diagnostic || "A Meta rejeitou o evento (HTTP " + response.status + ").");
      }
      if (mode === "live") w.fbq?.("track", name, {}, { eventID: eventId });
      const entry: EventLog = {
        id: eventId,
        name,
        at: new Date().toISOString(),
        mode,
        status: "sent",
        detail: "Meta confirmou " + (result.events_received ?? 1) + " evento(s) recebidos",
      };
      const next = [entry, ...readLogs()].slice(0, 100);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setLogs(next);
      setNotice(name + " recebido pela Meta. Confirma também no Gestor de Eventos.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro desconhecido";
      const entry: EventLog = { id: eventId, name, at: new Date().toISOString(), mode, status: "error", detail: message };
      const next = [entry, ...readLogs()].slice(0, 100);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setLogs(next);
      setNotice(message);
    } finally { setBusy(false); }
  }, [mode, testCode, accessToken]);

  return (
    <main className="min-h-screen bg-[#080d18] text-slate-100">
      <div className="mx-auto max-w-7xl px-5 py-8 md:px-8">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-xs font-semibold uppercase tracking-[.25em] text-blue-400">Subway • Integrações</p><h1 className="mt-2 text-3xl font-bold tracking-tight">Meta Events Monitor</h1><p className="mt-2 text-sm text-slate-400">Painel independente para monitorizar Pixel e Conversions API.</p></div>
          <a href="/" className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800">Voltar ao projeto</a>
        </header>
        <section className="mb-6 grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-[#111a2a] p-5"><p className="text-sm text-slate-400">Pixel ID</p><p className="mt-2 text-xl font-semibold">{PIXEL_ID}</p><p className="mt-1 text-xs text-emerald-400">Identificador configurado</p></div>
          <div className="rounded-2xl border border-slate-800 bg-[#111a2a] p-5"><p className="text-sm text-slate-400">Eventos registados neste navegador</p><p className="mt-2 text-3xl font-bold">{logs.length}</p><p className="mt-1 text-xs text-slate-500">Histórico local de até 100 eventos</p></div>
          <div className="rounded-2xl border border-slate-800 bg-[#111a2a] p-5"><p className="text-sm text-slate-400">Estado da ligação</p><p className="mt-2 text-base font-semibold">{apiStatus}</p><p className="mt-1 text-xs text-slate-500">Envio direto do navegador</p></div>
        </section>
        <section className="mb-6 rounded-2xl border border-slate-800 bg-[#111a2a] p-5 md:p-6">
          <div className="mb-5"><h2 className="text-lg font-semibold">Credenciais da Meta</h2><p className="mt-1 text-sm text-slate-400">O token é utilizado diretamente neste navegador e guardado apenas durante esta sessão.</p><div className="mt-3 flex flex-col gap-2 sm:flex-row"><input type={showToken ? "text" : "password"} value={accessToken} onChange={(e) => { setAccessToken(e.target.value); setApiStatus(e.target.value ? "Token inserido — ainda não validado" : "Token não informado"); }} placeholder="Cola aqui o Meta Access Token" autoComplete="off" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-[#0b1322] p-3 text-sm outline-none focus:border-blue-500" /><button type="button" onClick={() => setShowToken(!showToken)} className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800">{showToken ? "Ocultar" : "Mostrar"}</button><button type="button" onClick={() => { if (!accessToken.trim()) { setNotice("Insere um token antes de conectar."); return; } sessionStorage.setItem(TOKEN_KEY, accessToken.trim()); setApiStatus("Token guardado nesta sessão — pronto para testar"); setNotice("Token guardado apenas nesta sessão do navegador."); }} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold hover:bg-emerald-500">Guardar nesta sessão</button><button type="button" onClick={() => { sessionStorage.removeItem(TOKEN_KEY); setAccessToken(""); setApiStatus("Token removido"); setNotice("Token removido desta sessão."); }} className="rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800">Limpar</button></div><p className="mt-2 text-xs text-amber-300">Atenção: o token fica acessível no navegador enquanto for utilizado. Não partilhes o acesso a esta página.</p></div>
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Enviar evento de teste</h2><p className="mt-1 text-sm text-slate-400">Os testes usam o código do Gestor de Eventos e não devem contaminar conversões reais.</p></div><span className="rounded-full bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">Modo de teste recomendado</span></div>
          <div className="mt-5 grid gap-4 md:grid-cols-[180px_1fr]">
            <label className="text-sm text-slate-300">Modo<select value={mode} onChange={(e) => setMode(e.target.value as "test" | "live")} className="mt-2 w-full rounded-lg border border-slate-700 bg-[#0b1322] p-3 text-sm"><option value="test">Teste</option><option value="live">Produção</option></select></label>
            <label className="text-sm text-slate-300">Código de teste (test_event_code)<input value={testCode} onChange={(e) => setTestCode(e.target.value)} placeholder="Ex.: TEST12345" className="mt-2 w-full rounded-lg border border-slate-700 bg-[#0b1322] p-3 text-sm outline-none focus:border-blue-500" /></label>
          </div>
          <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{EVENT_NAMES.map((name) => <button key={name} disabled={busy || (mode === "test" && !testCode.trim())} onClick={() => void sendEvent(name)} className="rounded-xl bg-blue-600 px-3 py-3 text-sm font-semibold transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40">{busy ? "A enviar…" : name}</button>)}</div>
          <p role="status" className="mt-4 text-sm text-slate-300">{notice}</p>
          {mode === "test" && <p className="mt-2 text-xs text-amber-300">Purchase aqui é apenas um evento de demonstração enviado para o ambiente de teste da Meta, não representa uma venda real.</p>}
        </section>
        <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{counts.map(({ name, count }) => <div key={name} className="rounded-xl border border-slate-800 bg-[#111a2a] p-4"><p className="text-xs text-slate-400">{name}</p><p className="mt-2 text-2xl font-bold">{count}</p></div>)}</section>
        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111a2a]">
          <div className="flex items-center justify-between border-b border-slate-800 p-5"><div><h2 className="font-semibold">Histórico de eventos</h2><p className="mt-1 text-xs text-slate-400">Registos guardados neste navegador.</p></div><button onClick={() => { localStorage.removeItem(STORAGE_KEY); setLogs([]); setNotice("Histórico local limpo."); }} className="rounded-lg border border-slate-700 px-3 py-2 text-xs hover:bg-slate-800">Limpar histórico</button></div>
          {logs.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">Ainda não existem eventos registados.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-slate-900/70 text-xs uppercase text-slate-400"><tr><th className="px-5 py-3">Evento</th><th className="px-5 py-3">Data/hora</th><th className="px-5 py-3">Modo</th><th className="px-5 py-3">Estado</th><th className="px-5 py-3">Detalhe</th></tr></thead><tbody>{logs.map((item) => <tr key={item.id} className="border-t border-slate-800"><td className="px-5 py-3 font-medium">{item.name}</td><td className="px-5 py-3 text-slate-400">{new Date(item.at).toLocaleString("pt-PT")}</td><td className="px-5 py-3">{item.mode}</td><td className="px-5 py-3"><span className={item.status === "sent" ? "text-emerald-400" : "text-rose-400"}>{item.status}</span></td><td className="max-w-sm px-5 py-3 text-slate-400">{item.detail}</td></tr>)}</tbody></table></div>}
        </section>
        <p className="mt-6 text-center text-xs text-slate-600">Meta Pixel: {PIXEL_ID} • CAPI enviada diretamente do navegador para a Meta.</p>
      </div>
    </main>
  );
}
