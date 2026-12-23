import React, {
  useState as state,
  useRef,
  useEffect,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CircleDashed,
  CircleAlert,
  ClipboardCheck,
  Copy,
  Download,
  FileCheck2,
  FileText,
  Globe,
  HelpCircle,
  Inbox,
  Layers,
  LayoutList,
  ListChecks,
  LockKeyhole,
  Mail,
  MessageSquareText,
  MessagesSquare,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  StickyNote,
  X,
  CalendarDays,
  Wallet,
  Image,
  PanelsTopLeft,
  Lightbulb,
  Undo2,
  BookOpen,
  Search,
  History,
  FolderOpen,
} from "lucide-react";
import {
  sample,
  read,
  questions,
  tasks,
  warning,
  safe,
  exportBrief,
  audit,
  type Item,
  type Area,
} from "./engine";
import { mask } from "./rules";
import { Bakery } from "./Bakery";
import "./style.css";

import { request } from "./transport";
import {
  analyseReply,
  cleanReply,
  applyAnswers,
  reconcileReply,
  reanalyseSaved,
  refineScope,
} from "./replies";
const tabs = {
  Review: LayoutList,
  "Brief editor": FileText,
  Checklist: ListChecks,
  Questions: MessagesSquare,
  Reply: Inbox,
  "Draft check": FileCheck2,
  History,
};
type Tab = keyof typeof tabs;
const icons = {
  Pages: PanelsTopLeft,
  Features: Layers,
  Content: Image,
  Deadline: CalendarDays,
  Budget: Wallet,
  Hosting: Globe,
  Handover: ClipboardCheck,
  Style: Palette,
  Other: StickyNote,
};
const statuses = ["All", "Confirmed", "Unclear", "Missing"] as const;
type Filter = (typeof statuses)[number];
const statusOf = (i: Item) =>
  i.status === "Missing" ? "Missing" : safe(i) ? "Confirmed" : "Unclear";
function Badge({ item: i }: { item: Item }) {
  const s = statusOf(i),
    I = warning(i)
      ? CircleAlert
      : s === "Confirmed"
        ? CircleCheck
        : s === "Unclear"
          ? CircleHelp
          : CircleDashed;
  return (
    <span className={"badge " + s}>
      <I />
      {warning(i)?.label || s}
    </span>
  );
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <div className="row">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
type Project = {
  name: string;
  source: string;
  mode: string;
  items: Item[];
  pending: Item[];
  omit: string[];
  done: string[];
};
type Session = {
  startTab?: Tab;
  lastQuestions?: string;
  focus?: string;
  id: string;
  client: string;
  revision: number;
  completed: boolean;
  project: Project;
};
function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 34 34" aria-hidden="true">
        <path fill="#e35530" d="M2 6Q2 3 6 3h16l9 9v16q0 3-4 3H6q-4 0-4-4Z" />
        <path fill="#ffbb92" d="M21 3v8q0 2 2 2h8Z" />
        <path
          fill="none"
          stroke="white"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M9 17l5 5 9-9"
        />
      </svg>
      BriefReady
    </div>
  );
}
type Summary = Omit<Session, "project"> & {
  name: string;
  updated: number;
  created: number;
  open: number;
  total: number;
  done: number;
  pending: number;
  sample: boolean;
};
type Version = {
  number: number;
  time: number;
  action: string;
  detail: string;
  value: Project;
  completed: boolean;
};
const date = (n: number) =>
  new Date(n).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
async function suggestions(message: string, consent: boolean) {
  if (consent)
    try {
      const res = await request("review", {
        message: mask(message),
        consent: true,
      });
      if (res.ok) return (await res.json()).points || [];
    } catch {}
  return [];
}
function OptIn({
  text,
  ai,
  allow,
}: {
  text: string;
  ai: boolean;
  allow: (b: boolean) => void;
}) {
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={ai}
          onChange={(e) => allow(e.target.checked)}
        />
        Allow Groq to review a masked copy
      </label>
      {ai ? (
        <div className="notice">
          Remove any sensitive details still visible before sending.
          <p className="pre">{mask(text)}</p>
        </div>
      ) : (
        <small>Analysis runs locally. No message is sent to Groq.</small>
      )}
    </>
  );
}
function Entry() {
  const [current, open] = state<Session | null>(null),
    [rows, fill] = state<Summary[]>([]),
    [loading, wait] = state(true),
    [error, fail] = state("");
  const [query, search] = state(""),
    [filter, choose] = state("All"),
    [client, select] = state("");
  const [creating, show] = state(false),
    [customer, setCustomer] = state(""),
    [name, rename] = state(""),
    [msg, paste] = state(""),
    [ai, allow] = state(false);
  const clients = [...new Set(rows.map((x) => x.client))].sort();
  async function load(id = "", startTab: Tab = "Review") {
    wait(true);
    fail("");
    try {
      const res = await request(id ? "open" : "list", { id });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (id) open({ ...data, startTab });
      else {
        fill(data);
        open(null);
      }
    } catch {
      fail(
        "Could not open the project library. Check that BriefReady is running and retry.",
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    load();
  }, []);
  async function create() {
    if (loading || !customer.trim() || !name.trim() || msg.trim().length < 3)
      return;
    wait(true);
    fail("");
    try {
      const source = msg.trim(),
        points = await suggestions(source, ai);
      const res = await request("create", {
        client: customer.trim(),
        value: {
          name: name.trim(),
          source,
          mode: points.length ? "AI assisted" : "Limited review",
          items: read(source, points),
          pending: [],
          omit: [],
          done: [],
        },
      });
      if (!res.ok) throw Error();
      open(await res.json());
      show(false);
      choose("All");
      search("");
      select("");
    } catch {
      fail("Project could not be saved. Check that BriefReady is running.");
    } finally {
      wait(false);
    }
  }
  if (current)
    return (
      <>
        <App
          key={current.id}
          initial={current}
          back={() => {
            window.scrollTo(0, 0);
            open(null);
            load();
          }}
        />
      </>
    );
  const matches = rows.filter(
    (x) =>
      (!client || client === x.client) &&
      (x.name + " " + x.client)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const by = (f: string) =>
    matches.filter((x) => f === "All" || (f === "Completed") === x.completed);
  const visible = by(filter),
    recent = visible.find((x) => !x.completed);
  return (
    <>
      <header>
        <div className="frame top solo">
          <Brand />
          <span className="muted">
            <ShieldCheck />
            Encrypted on this computer
          </span>
        </div>
      </header>
      <main className="frame library">
        <div className="row homeTitle">
          <div>
            <h1>My projects</h1>
            <p>
              {rows.length} {rows.length === 1 ? "project" : "projects"} across{" "}
              {clients.length} {clients.length === 1 ? "client" : "clients"}
            </p>
          </div>
          <button
            className="dark"
            disabled={loading}
            onClick={() => {
              setCustomer(client);
              rename("");
              paste("");
              allow(false);
              fail("");
              show(true);
            }}
          >
            <Plus />
            New project
          </button>
        </div>
        {recent && !query && !client && filter === "All" && (
          <section className="resume">
            <div>
              <small>LAST UPDATED · {recent.client}</small>
              <h2>{recent.name}</h2>
              <div className="actions">
                <button
                  disabled={loading}
                  className="outline"
                  onClick={() => load(recent.id)}
                >
                  Open project <ArrowRight />
                </button>
                <button
                  disabled={loading}
                  className="link"
                  onClick={() => load(recent.id, "Reply")}
                >
                  <MessagesSquare />
                  {recent.pending ? "Review changes" : "Paste reply"}
                </button>
              </div>
            </div>
            {recent.sample ? (
              <Bakery />
            ) : (
              <div className="nextUp">
                <small>
                  {recent.pending
                    ? "AWAITING REVIEW"
                    : recent.focus
                      ? "NEXT QUESTION"
                      : "CHECKLIST"}
                </small>
                <p>
                  {recent.pending
                    ? recent.pending + " proposed changes to review"
                    : recent.focus ||
                      recent.done + " of " + recent.total + " tasks complete"}
                </p>
              </div>
            )}
          </section>
        )}
        <div className="tools">
          <div className="filters">
            {["All", "Active", "Completed"].map((f) => (
              <button
                key={f}
                aria-pressed={filter === f}
                onClick={() => choose(f)}
              >
                {f} <span>{by(f).length}</span>
              </button>
            ))}
          </div>
          <div className="find">
            <label>
              <Search />
              <input
                type="search"
                aria-label="Search projects"
                placeholder="Search projects or clients"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <select
              aria-label="Filter by client"
              value={client}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">All clients</option>
              {clients.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>
        {error && !creating && (
          <div className="warn row" role="alert">
            {error}
            <button onClick={() => load()}>Retry</button>
          </div>
        )}
        <section className="card records">
          <div className="record labels">
            <span>Project / Client</span>
            <span>Status</span>
            <span>Checklist</span>
            <span>Last updated</span>
            <span />
          </div>
          {visible.map((x) => (
            <button
              className="record"
              key={x.id}
              disabled={loading}
              onClick={() => load(x.id)}
            >
              <span className="projectName">
                <span className="monogram">
                  {x.client
                    .split(/\s+/)
                    .filter((w) => /\p{L}/u.test(w))
                    .map((w) => w[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase() || "•"}
                </span>
                <span>
                  <b>{x.name}</b>
                  <small>
                    {x.client}
                    {x.sample ? " · Sample" : ""}
                  </small>
                </span>
              </span>
              <span className="rowStatus">
                <b className={x.completed ? "finished" : ""}>
                  {x.completed ? "Completed" : "Active"}
                </b>
                <small>
                  {x.pending
                    ? x.pending + " changes to review"
                    : x.open
                      ? x.open + " open questions"
                      : "No open questions"}
                </small>
              </span>
              <span className="progressCell">
                <progress max={x.total || 1} value={x.done} />
                <small>
                  {x.done} of {x.total} tasks
                </small>
              </span>
              <span className="timestamp">
                {date(x.updated)}
                <small>
                  {x.revision} {x.revision === 1 ? "version" : "versions"}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
          {!visible.length && (
            <p className="intro">
              {loading
                ? "Opening projects…"
                : "No matching projects. Try another search or filter."}
            </p>
          )}
        </section>
      </main>
      {creating && (
        <Modal title="New project" close={() => !loading && show(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              create();
            }}
          >
            <label>
              Client name
              <input
                required
                autoFocus
                maxLength={90}
                list="clients"
                placeholder="Choose or enter a client"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
              />
              <datalist id="clients">
                {clients.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
            <label>
              Project name
              <input
                required
                maxLength={70}
                placeholder="e.g. Membership website"
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <label>
              Original request
              <textarea
                rows={6}
                required
                minLength={3}
                maxLength={6000}
                placeholder="Paste the client’s message here"
                value={msg}
                onChange={(e) => paste(e.target.value)}
              />
            </label>
            <div className="row compact">
              <button
                type="button"
                className="link"
                onClick={() => {
                  setCustomer("Crumb & Co.");
                  rename("Bakery website");
                  paste(sample);
                }}
              >
                Use bakery sample
              </button>
              <small>{msg.length} / 6000</small>
            </div>
            <OptIn ai={ai} allow={allow} text={msg} />
            {error && (
              <p className="warn" role="alert">
                {error}
              </p>
            )}
            <div className="bar">
              <button
                type="button"
                disabled={loading}
                onClick={() => show(false)}
              >
                Cancel
              </button>
              <button
                className="dark"
                disabled={
                  loading ||
                  !customer.trim() ||
                  !name.trim() ||
                  msg.trim().length < 3
                }
              >
                {loading ? "Analysing…" : "Analyse request"}
                <ArrowRight />
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

function App({ initial, back }: { initial: Session; back: () => void }) {
  const seed = initial.project,
    source = seed.source,
    mode = seed.mode;
  const [name, setName] = state(seed.name),
    [items, set] = state(seed.items);
  const [tab, go] = state<Tab>(initial.startTab || "Review"),
    [filter, filterBy] = state<Filter>("All");

  const [selected, select] = state(
      seed.items.find((i) => i.area === "Pages")?.id || seed.items[0]?.id || "",
    ),
    [editing, edit] = state(""),
    [draft, write] = state(""),
    [modal, show] = state("");
  const [project, rename] = state(""),
    [ai, allow] = state(false),
    [busy, wait] = state(false);
  const [toast, notify] = state(""),
    [manual, manualSet] = state(""),
    [done, tick] = state<string[]>(seed.done),
    [omit, skip] = state<string[]>(seed.omit);
  const [pending, queue] = state<Item[]>(seed.pending),
    [reply, typeReply] = state(""),
    [outside, typeOutside] = state(""),
    [compared, compare] = state(false);
  const [asked, askId] = state(""),
    [questionText, askText] = state(""),
    [idea, propose] = state(""),
    [ideaFor, ideaId] = state("");
  const chosen = items.find((i) => i.id === selected),
    work = tasks(items),
    qs = questions(items),
    included = qs.filter((i) => !omit.includes(i.id));
  const brief = exportBrief(name, items),
    checklist = [
      name + " • Checklist",
      ...work.map((t) => (done.includes(t.id) ? "[x] " : "[ ] ") + t.text),
    ].join("\n");
  const questionList = included
    .map((q, j) => j + 1 + ". " + q.question)
    .join("\n");
  const update = (i: Item, p: Partial<Item>) =>
    set((list) => list.map((x) => (x.id === i.id ? { ...x, ...p } : x)));
  useEffect(() => {
    const m = document.querySelector<HTMLElement>(".original mark");
    if (m && m.parentElement) {
      const el = m.parentElement;
      el.scrollTop +=
        m.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        el.clientHeight / 3;
    }
  }, [selected, tab, source]);
  const close = () => {
    if (!busy) show("");
  };
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => notify(""), 3300);
    return () => clearTimeout(t);
  }, [toast]);
  async function copy(text: string, action = "") {
    try {
      await navigator.clipboard.writeText(text);
      if (action) logEvent(action, text);
      show("");
      notify("Copied to clipboard");
    } catch {
      manualSet(text);
      show("Copy manually");
    }
  }
  function download(text: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    a.download =
      (name.replace(/[^a-z0-9]+/gi, "-") || "project") + "-brief.txt";
    a.click();
    logEvent("Exported brief", text);
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    close();
    notify("Download started");
  }
  function navigate(t: Tab) {
    go(t);
    edit("");
    filterBy("All");
    show("");
    window.scrollTo(0, 0);
  }
  function openEdit(i: Item) {
    select(i.id);
    edit(i.id);
    write(i.text || i.idea || "");
  }
  function openQuestion(i: Item) {
    askText(i.question);
    askId(i.id);
    show("Ask the client");
  }
  function makeIdea(i?: Item) {
    ideaId(i?.id || "");
    propose(i ? (editing === i.id ? draft : i.idea || i.text) : "");
    show("My idea");
  }
  function sourcePanel() {
    const mark = chosen && chosen.at >= 0 && !chosen.reply ? chosen : null;
    return (
      <aside className="card source">
        <div className="row">
          <h2>
            <MessageSquareText />
            Client request
          </h2>
          <span className="muted small">
            <LockKeyhole />
            Locked
          </span>
        </div>
        {source === sample && <Bakery />}
        <div className="original">
          {mark ? (
            <>
              {source.slice(0, mark.at)}
              <mark>{mark.quote}</mark>
              {source.slice(mark.at + mark.quote.length)}
            </>
          ) : (
            source
          )}
        </div>
        {chosen?.reply && (
          <p className="notice">
            Client reply
            <br />
            <mark>{chosen.quote}</mark>
          </p>
        )}
        {chosen?.status === "Missing" && (
          <p className="notice">
            {chosen.title} is missing from the original request.
          </p>
        )}
        <div className="foot">
          <ShieldCheck />{" "}
          {mode === "Limited review"
            ? "Local review · Encrypted history"
            : "Contact details masked for AI"}
        </div>
      </aside>
    );
  }
  function editor(i: Item) {
    const change = warning({ ...i, text: draft });
    return (
      <div className="edit">
        {i.quote && <small>Client’s words · {i.quote}</small>}
        <textarea
          autoFocus
          aria-label="Edit requirement"
          value={draft}
          maxLength={1200}
          onChange={(e) => write(e.target.value)}
        />
        {change && (
          <p role="alert" className="warn">
            <CircleAlert />
            <strong>{change.label}</strong> {change.reason}
          </p>
        )}
        {!change && i.status !== "Confirmed" && (
          <p className="small">This stays open until the client confirms it.</p>
        )}
        <div className="actions">
          <button
            onClick={() => {
              write(i.quote);
              update(i, { text: i.quote, asked: false });
              edit("");
              notify("Restored the original wording");
            }}
          >
            <Undo2 />
            Undo
          </button>
          <button onClick={() => openQuestion(i)}>Ask</button>
          <button disabled={!draft.trim()} onClick={() => makeIdea(i)}>
            Keep as our idea
          </button>
          <button onClick={() => edit("")}>Cancel</button>
          {i.quote && (
            <button
              disabled={!draft.trim()}
              className="dark"
              onClick={() => {
                update(i, { text: draft.trim() });
                edit("");
                filterBy("All");
                notify(change ? "Saved for review" : "Edit saved");
              }}
            >
              Save edit
            </button>
          )}
        </div>
      </div>
    );
  }
  function review() {
    const list = items.filter(
      (i) => filter === "All" || statusOf(i) === filter,
    );
    return (
      <div className="columns">
        {sourcePanel()}
        <section className="card review">
          <div className="row">
            <h2>
              {tab === "Review" ? "Requirements" : "Brief editor"}{" "}
              <span className="number">{items.length}</span>
            </h2>

            <button className="link" onClick={() => makeIdea()}>
              <Plus />
              Add idea
            </button>
          </div>
          {tab === "Review" ? (
            <div className="filters">
              {statuses.map((s) => (
                <button
                  key={s}
                  aria-pressed={filter === s}
                  onClick={() => {
                    filterBy(s);
                    edit("");
                    select(
                      items.find((i) => s === "All" || statusOf(i) === s)?.id ||
                        "",
                    );
                  }}
                >
                  {s !== "All" && <i className={s} />} {s}{" "}
                  <span>
                    {s === "All"
                      ? items.length
                      : items.filter((i) => statusOf(i) === s).length}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="intro">
              Select a line to edit it. Only supported wording reaches the
              checklist.
            </p>
          )}
          {list.map((i) => {
            const I = icons[i.area],
              active = selected === i.id;
            return (
              <div key={i.id} className={"item " + (active ? "active" : "")}>
                <div className="line">
                  <button
                    className="pick"
                    aria-pressed={active}
                    onClick={() => {
                      select(i.id);
                      if (tab === "Brief editor") openEdit(i);
                      else edit("");
                    }}
                  >
                    <span className="icon">
                      <I />
                    </span>
                    <span className="detail">
                      <b>{i.title}</b>
                      <span>{i.text || "To be confirmed"}</span>
                    </span>
                    <Badge item={i} />
                  </button>
                  {
                    <button
                      aria-label={"Edit " + i.title}
                      className="pencil"
                      onClick={() => openEdit(i)}
                    >
                      <Pencil />
                    </button>
                  }
                </div>
                {active && i.quote && (
                  <div className="mobileEvidence">Source · {i.quote}</div>
                )}
                {i.idea && (
                  <div className="idea">
                    <Lightbulb /> My idea · {i.idea}
                    {
                      <>
                        <button onClick={() => makeIdea(i)}>Edit idea</button>
                        <button
                          onClick={() => {
                            if (i.id.startsWith("idea-"))
                              set(items.filter((x) => x !== i));
                            else update(i, { idea: undefined });
                          }}
                        >
                          Remove
                        </button>
                      </>
                    }
                  </div>
                )}
                {active && editing !== i.id && i.status === "Missing" && (
                  <button className="link ask" onClick={() => openQuestion(i)}>
                    Ask about {i.title.toLowerCase()} <ArrowRight />
                  </button>
                )}
                {active && editing !== i.id && warning(i) && (
                  <p className="notice">{warning(i)?.reason}</p>
                )}
                {editing === i.id && editor(i)}
              </div>
            );
          })}
          {!list.length && (
            <p className="intro">No requirements in this group.</p>
          )}
          <div className="bar">
            <button
              onClick={() =>
                navigate(tab === "Review" ? "Brief editor" : "Checklist")
              }
              className="dark"
            >
              {tab === "Review" ? "Edit brief" : "Open checklist"}
              <ArrowRight />
            </button>
          </div>
        </section>
      </div>
    );
  }
  const [lastQuestions, showQuestions] = state(initial.lastQuestions || "");
  const [completed, finish] = state(initial.completed);
  const [sync, setSync] = state("Saved"),
    [issue, setIssue] = state(""),
    [retry, setRetry] = state(0);
  const [event, log] = state<{ action: string; detail: string } | null>(null);
  const [versions, history] = state<Version[]>([]),
    [version, chooseVersion] = state(0),
    [historyError, setHistoryError] = state(false);
  const rev = useRef(initial.revision),
    saving = useRef(false);
  const view = { name, source, mode, items, pending, omit, done };
  const snap = JSON.stringify({ value: view, completed });
  const last = useRef(snap),
    lastEvent = useRef(event);
  const changes = useRef<any[]>([]);
  function logEvent(action: string, detail: string) {
    if (action === "Copied questions") showQuestions(detail);
    log({ action, detail });
  }
  async function flush() {
    if (saving.current || !changes.current.length) return;
    saving.current = true;
    setSync("Saving…");
    setIssue("");
    try {
      while (changes.current.length) {
        const res = await request("save", {
          id: initial.id,
          revision: rev.current,
          ...changes.current[0],
        });
        if (res.status === 409) {
          setIssue(
            "This project changed in another tab. Copy unsaved edits before reloading.",
          );
          setSync("Unsaved");
          return;
        }
        if (!res.ok) throw Error();
        rev.current = (await res.json()).revision;
        changes.current.shift();
      }
      setSync("Saved");
    } catch {
      setIssue("Changes could not be saved. Keep this tab open and retry.");
      setSync("Unsaved");
    } finally {
      saving.current = false;
    }
  }
  useEffect(() => {
    if (last.current !== snap || lastEvent.current !== event) {
      changes.current.push({
        ...JSON.parse(snap),
        event: event === lastEvent.current ? null : event,
      });
      last.current = snap;
      lastEvent.current = event;
    }
    if (!issue) flush();
  }, [snap, event, retry]);
  useEffect(() => {
    function guard(e: BeforeUnloadEvent) {
      if (changes.current.length) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);
  useEffect(() => {
    if (tab !== "History" || sync !== "Saved" || changes.current.length) return;
    let live = true;
    setHistoryError(false);
    request("history", { id: initial.id })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const rows = await r.json();
        if (live) history(rows);
      })
      .catch(() => {
        if (live) setHistoryError(true);
      });
    return () => {
      live = false;
    };
  }, [tab, sync, retry, completed]);
  function historyView() {
    const e = versions.find((v) => v.number === version) || versions[0];
    if (historyError)
      return <button onClick={() => setRetry(retry + 1)}>Retry history</button>;
    if (!e) return <p className="intro">{issue || "Loading history…"}</p>;
    const v = e.value;
    return (
      <div className="columns timeline">
        <section className="card">
          <div className="row">
            <h2>
              <History />
              Project history
            </h2>
            <small>{versions.length} versions</small>
          </div>
          <div className="entries">
            {versions.map((r) => (
              <button
                key={r.number}
                aria-pressed={e === r}
                onClick={() => chooseVersion(r.number)}
              >
                <small>
                  V{r.number} · {date(r.time)}
                </small>
                <b>{r.action}</b>
              </button>
            ))}
          </div>
        </section>
        <section className="card">
          <div className="row">
            <h2>{v.name}</h2>
            <small>
              Version {e.number} · {e.completed ? "Completed" : "Active"}
            </small>
          </div>
          <div className="inside">
            <b>{e.action}</b>
            {e.detail && <blockquote className="pre">{e.detail}</blockquote>}
            {v.pending.length > 0 && (
              <details open>
                <summary>{v.pending.length} proposed changes</summary>
                {v.pending.map((p) => (
                  <p key={p.id}>
                    {p.title} · {p.quote}
                  </p>
                ))}
              </details>
            )}
            <details open>
              <summary>Brief at this point</summary>
              <p className="pre">{exportBrief(v.name, v.items)}</p>
            </details>
            <details>
              <summary>Checklist</summary>
              {tasks(v.items).map((t) => (
                <p key={t.id}>
                  {v.done.includes(t.id) ? "✓" : "○"} {t.text}
                </p>
              ))}
            </details>
            <details>
              <summary>Selected questions</summary>
              {questions(v.items)
                .filter((q) => !v.omit.includes(q.id))
                .map((q) => (
                  <p key={q.id}>{q.question}</p>
                ))}
            </details>
            <details>
              <summary>Original request</summary>
              <p className="pre">{v.source}</p>
            </details>
            <button
              className="outline"
              onClick={() => copy(exportBrief(v.name, v.items))}
            >
              <Copy />
              Copy this version
            </button>
          </div>
        </section>
      </div>
    );
  }
  const [batch, remember] = state<{
    before: Project;
    after: Project;
    applied: Item[];
    raw: string;
    selected: string;
  } | null>(null);
  function install(
    result: Pick<Project, "items" | "done" | "pending" | "omit">,
  ) {
    set(result.items);
    queue(result.pending);
    skip(result.omit);
    tick(result.done);
    chooseVersion(0);
  }
  function undoReply() {
    if (!batch || JSON.stringify(view) !== JSON.stringify(batch.after)) return;
    install(batch.before);
    select(batch.selected);
    typeReply(batch.before.pending.length ? "" : batch.raw);
    remember(null);
    record(false);
    logEvent("Undid reply analysis", batch.raw);
    notify("Previous brief restored");
  }
  function applyAnalysis(
    raw: string,
    result: ReturnType<typeof reconcileReply>,
    reason: string,
    notice = "",
  ) {
    const { applied, pending: remaining } = result;
    const next = {
      ...view,
      items: result.items,
      done: result.done,
      omit: result.omit,
      pending: remaining,
    };
    remember({ before: view, after: next, applied, raw, selected });
    install(next);
    if (applied.length) select(applied[0].id);
    record(true);
    aim("");
    typeReply("");
    allow(false);
    const summary =
      applied.length + " updated · " + remaining.length + " to review";
    logEvent(reason + " · " + summary, raw);
    notify(notice + summary);
  }
  async function analyse() {
    if (!reply.trim() || pending.length || busy) return;
    wait(true);
    try {
      const points = await suggestions(cleanReply(reply), ai);
      const scope = refineScope(source, items);
      const rows = analyseReply(reply, scope, target, points);
      applyAnalysis(
        reply,
        reconcileReply(rows, scope, done, omit, target),
        "Analysed reply",
        ai && !points.length ? "AI unavailable. Local analysis. " : "",
      );
    } finally {
      wait(false);
    }
  }
  async function recheck() {
    if (busy || sync !== "Saved" || changes.current.length || reply.trim())
      return;
    wait(true);
    try {
      const res = await request("history", { id: initial.id });
      if (!res.ok) throw Error();
      const entries: Version[] = await res.json();
      if (entries[0]?.number !== rev.current) {
        notify("Reload this project to see its latest version.");
        return;
      }
      // Walk backwards past any undone analyses to recover the answer that
      // produced the current batch, even after a restart.
      let undone = 0;
      const index = entries.findIndex((e) => {
        if (e.action === "Undid reply analysis") {
          undone++;
          return false;
        }
        if (!/^(?:Reanalysed|Analysed) (?:WhatsApp )?reply ·/.test(e.action))
          return false;
        if (undone) {
          undone--;
          return false;
        }
        return true;
      });
      const saved = entries[index];
      if (!saved?.detail) {
        notify("No saved reply found. Paste the answer to analyse it.");
        return;
      }
      const skipped = entries
        .slice(0, index)
        .filter((e) => e.action.startsWith("Skipped change"))
        .map((e) => e.detail);
      const result = reanalyseSaved(
        source,
        items,
        saved.detail,
        done,
        omit,
        skipped,
      );
      applyAnalysis(saved.detail, result, "Reanalysed reply");
    } catch {
      notify("Could not load this project’s reply. Try again.");
    } finally {
      wait(false);
    }
  }
  const [target, aim] = state("");
  const [reviewed, record] = state(false);
  const complete = work.filter((t) => done.includes(t.id)).length;
  const proposals = items.filter((i) => i.idea);
  function checklistView() {
    return (
      <div className="columns">
        <aside className="card">
          <div className="row">
            <h2>
              <ClipboardCheck />
              Handoff progress
            </h2>
          </div>
          <div className="inside">
            <strong className="score">
              {complete} / {work.length}
            </strong>
            <p>Confirmed items checked</p>
            <progress max={work.length || 1} value={complete} />
            <p>
              {items.filter((i) => !safe(i)).length} open items remain outside
              this checklist.
            </p>
            <button className="link" onClick={() => navigate("Review")}>
              Review scope
              <ArrowRight />
            </button>
          </div>
          {!!proposals.length && (
            <div className="notice">
              <b>My idea</b>
              {proposals.map((i) => (
                <p key={i.id}>{i.idea}</p>
              ))}
            </div>
          )}
        </aside>
        <section className="card">
          <div className="row">
            <h2>
              <ListChecks />
              Build checklist
            </h2>
            <button
              className="outline"
              disabled={!work.length}
              onClick={() => copy(checklist)}
            >
              <Copy />
              Copy checklist
            </button>
          </div>
          <p className="intro">
            Check off delivery tasks, exclusions and client commitments as you
            verify them.
          </p>
          {work.map((t) => (
            <div className="block row" key={t.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={done.includes(t.id)}
                  onChange={() =>
                    tick(
                      done.includes(t.id)
                        ? done.filter((x) => x !== t.id)
                        : [...done, t.id],
                    )
                  }
                />
                <span className={done.includes(t.id) ? "strike" : ""}>
                  {t.text}
                </span>
              </label>
              <button
                className="link"
                onClick={() => {
                  select(t.source.id);
                  navigate("Review");
                }}
              >
                Source
                <ChevronRight />
              </button>
            </div>
          ))}
          {!work.length && (
            <p className="notice">
              No confirmed work yet. Review the client’s answers first.
            </p>
          )}
          <div className="bar">
            <button disabled={!complete} onClick={() => tick([])}>
              <RotateCcw />
              Reset checks
            </button>
            <button className="dark" onClick={() => navigate("Draft check")}>
              Check a draft
              <ArrowRight />
            </button>
          </div>
        </section>
      </div>
    );
  }
  function questionsView() {
    return (
      <div className="columns">
        <aside className="card">
          <div className="row">
            <h2>
              <Send />
              Message preview
            </h2>
          </div>
          <div className="inside">
            <p className="pre">
              {questionList || "Choose questions to include in your message."}
            </p>
            <button
              className="dark"
              disabled={!included.length}
              onClick={() => copy(questionList, "Copied questions")}
            >
              <Copy />
              Copy questions
            </button>
          </div>
        </aside>
        <section className="card">
          <div className="row">
            <h2>Questions for the client</h2>
            <small>{included.length} selected</small>
          </div>
          <p className="intro">
            Up to seven open questions, ordered by how much they could change
            the quote. Use Ask on a requirement to put it first.
          </p>
          {qs.map((i) => (
            <div className="block row" key={i.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!omit.includes(i.id)}
                  onChange={() =>
                    skip(
                      omit.includes(i.id)
                        ? omit.filter((x) => x !== i.id)
                        : [...omit, i.id],
                    )
                  }
                />
                {i.question}
              </label>
              <button
                aria-label={"Edit question for " + i.title}
                onClick={() => openQuestion(i)}
              >
                <Pencil />
              </button>
            </div>
          ))}
          {!qs.length && <p className="notice">There are no open questions.</p>}
          <div className="bar">
            <small>Send these to your client, then paste their reply.</small>
            <button className="dark" onClick={() => navigate("Reply")}>
              Paste reply <ArrowRight />
            </button>
          </div>
        </section>
      </div>
    );
  }
  function repliesView() {
    const justApplied =
      batch?.applied.filter((row) => items.some((x) => x.id === row.id)) || [];
    const canUndo =
      batch && JSON.stringify(view) === JSON.stringify(batch.after);
    const legacy =
      items.some((x) => x.reply) &&
      JSON.stringify(refineScope(source, items)) !== JSON.stringify(items);
    const p = pending[0],
      open = items.filter((i) => !safe(i));
    const match = p?.match;
    const related = items.find((i) => i.id === match);
    const approve = () => {
      const next = { ...p, idea: related?.idea };
      logEvent("Applied reply · " + next.title, next.quote);
      install({
        ...applyAnswers(items, [next], done, omit),
        pending: pending.slice(1),
      });
      select(next.id);
      notify(safe(next) ? "Added to the brief" : "Added as an open point");
    };
    return (
      <div className="columns">
        <section className="card">
          <div className="row">
            <h2>
              <Mail />
              Reply
            </h2>
          </div>
          <div className="inside">
            <p>
              Paste the reply from <b>{initial.client}</b>. You can paste
              multiple messages together.
            </p>
            {(p || legacy) && (
              <div className="reference">
                <p>
                  Check the last saved answer against this project again. The
                  original reply stays in History.
                </p>
                <button
                  type="button"
                  className="outline"
                  disabled={
                    busy || sync !== "Saved" || !!reply.trim() || !!issue
                  }
                  onClick={recheck}
                >
                  <RotateCcw />
                  Reanalyse saved reply
                </button>
              </div>
            )}
            {lastQuestions && (
              <details className="reference" open>
                <summary>Last copied questions</summary>
                <p className="pre">{lastQuestions}</p>
              </details>
            )}
            <textarea
              rows={6}
              disabled={busy}
              value={reply}
              onChange={(e) => {
                typeReply(e.target.value);
                record(false);
              }}
              aria-label="Paste reply"
              placeholder="The fixed budget is INR 60000. We need online ordering."
            />
            {reply.length > 6000 && (
              <p className="warn">
                Paste up to 6,000 characters at a time. Split this conversation
                into shorter messages.
              </p>
            )}
            <label>
              Related question (single answer)
              <select value={target} onChange={(e) => aim(e.target.value)}>
                <option value="">Match by topic</option>
                {open.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title}
                  </option>
                ))}
              </select>
            </label>
            <OptIn ai={ai} allow={allow} text={cleanReply(reply)} />
            {p && (
              <small>
                Review the remaining changes or reanalyse the saved reply before
                pasting another answer.
              </small>
            )}
            <button
              className="dark"
              disabled={
                !reply.trim() || !!p || busy || !!issue || reply.length > 6000
              }
              onClick={analyse}
            >
              {busy ? "Analysing…" : "Analyse reply"}
              <ArrowRight />
            </button>
          </div>
        </section>
        <section className="card">
          <div className="row">
            <h2>Analysis results</h2>
            <small>{pending.length} pending</small>
          </div>
          {!!justApplied.length && (
            <>
              <div className="row block">
                <h2>
                  <CircleCheck />
                  Updated automatically
                </h2>
                {canUndo && (
                  <button
                    className="outline"
                    disabled={busy || !!issue}
                    onClick={undoReply}
                  >
                    <Undo2 />
                    Undo updates
                  </button>
                )}
              </div>
              {justApplied.map((row) => (
                <div className="block" key={row.id}>
                  <b>{row.title}</b>
                  <p>{row.quote}</p>
                  {batch?.before.items.find((x) => x.id === row.match)
                    ?.text && (
                    <small>
                      Previously ·{" "}
                      {
                        batch?.before.items.find((x) => x.id === row.match)
                          ?.text
                      }
                    </small>
                  )}
                </div>
              ))}
            </>
          )}
          {p ? (
            <div className="inside">
              <p>
                <b>Needs review</b> · Check this answer and where it belongs.
              </p>
              <blockquote>{p.quote}</blockquote>
              <div className="row">
                <b>{p.title}</b>
                <Badge item={p} />
              </div>
              <label>
                Apply to
                <select
                  disabled={busy}
                  value={related?.id || ""}
                  onChange={(e) =>
                    queue([
                      Object.assign({}, p, { match: e.target.value }),
                      ...pending.slice(1),
                    ])
                  }
                >
                  <option value="">Add as a separate item</option>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.title} · {i.quote || "Missing"}
                    </option>
                  ))}
                </select>
              </label>
              {related && (
                <p>
                  Replaces “{related.quote || related.title}” in the working
                  brief. The original request stays locked.
                </p>
              )}
              {!safe(p) && (
                <p>
                  This wording is still unclear and will stay off the checklist.
                </p>
              )}
              <div className="actions">
                <button
                  onClick={() => {
                    if (busy) return;
                    logEvent("Skipped change · " + p.title, p.quote);
                    queue(pending.slice(1));
                  }}
                >
                  Skip
                </button>
                <button className="dark" disabled={busy} onClick={approve}>
                  <Check />
                  {safe(p) ? "Approve change" : "Keep open"}
                </button>
              </div>
            </div>
          ) : (
            <p className="intro">
              {justApplied.length
                ? "The brief, questions and checklist now reflect these answers."
                : reviewed
                  ? "No further changes. Vague or repeated answers leave the brief unchanged."
                  : "Clear matches update the brief, questions and checklist automatically. You can review anything uncertain or new here."}
            </p>
          )}
          {!p && qs.length === 1 && (
            <p className="intro">
              <b>Still open</b> · {qs[0].question}
            </p>
          )}
          <div className="intro">
            {items.filter(safe).length} confirmed ·{" "}
            {items.filter((i) => !safe(i)).length} unresolved · {work.length}{" "}
            checklist tasks
          </div>
          <div className="bar">
            <button onClick={() => navigate("Questions")}>
              {qs.length} open {qs.length === 1 ? "question" : "questions"}
            </button>
            <button className="link" onClick={() => navigate("Review")}>
              Back to review <ArrowRight />
            </button>
          </div>
        </section>
      </div>
    );
  }
  function draftView() {
    const result = compared ? audit(items, outside) : null;
    return (
      <div className="columns">
        <section className="card">
          <div className="row">
            <h2>
              <FileText />
              Outgoing draft
            </h2>
          </div>
          <div className="inside">
            <p>
              Paste a plain-text draft. Put one statement per line or sentence.
            </p>
            <textarea
              aria-label="Outside draft"
              rows={9}
              value={outside}
              maxLength={9000}
              onChange={(e) => {
                typeOutside(e.target.value);
                compare(false);
              }}
            />
            <div className="actions">
              <button
                onClick={() => {
                  typeOutside("");
                  compare(false);
                }}
              >
                Clear
              </button>
              <button
                className="dark"
                disabled={!outside.trim()}
                onClick={() => {
                  compare(true);
                  logEvent("Checked outgoing draft", outside);
                }}
              >
                Compare draft
                <ArrowRight />
              </button>
            </div>
          </div>
        </section>
        <section className="card">
          <div className="row">
            <h2>Differences</h2>
          </div>
          <p className="intro">
            Checks wording against confirmed lines. A rewrite can appear as both
            an omission and an addition.
          </p>
          {result && (
            <>
              {!result.missing.length && !result.extra.length ? (
                <p className="notice">All confirmed lines match.</p>
              ) : (
                <>
                  <div className="block">
                    <b>Added or changed · {result.extra.length}</b>
                    {result.extra.map((s, n) => (
                      <p key={n} className="warn">
                        {s}
                      </p>
                    ))}
                  </div>
                  <div className="block">
                    <b>Missing or rewritten · {result.missing.length}</b>
                    {result.missing.map((s, n) => (
                      <p key={n} className="notice">
                        {s}
                      </p>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
          <div className="bar">
            <button onClick={() => navigate("Review")}>
              Review scope
              <ArrowRight />
            </button>
          </div>
        </section>
      </div>
    );
  }
  function content() {
    if (tab === "History") return historyView();
    switch (tab) {
      case "Checklist":
        return checklistView();
      case "Questions":
        return questionsView();
      case "Reply":
        return repliesView();
      case "Draft check":
        return draftView();
      default:
        return review();
    }
  }
  const activeQ = items.find((i) => i.id === asked);

  return (
    <>
      <header>
        <div className="frame top solo">
          <Brand />
          <div className="actions">
            <small className="muted">
              <ShieldCheck />
              {sync}
            </small>
            <button
              aria-label="How it works"
              onClick={() => show("How it works")}
            >
              <HelpCircle />
            </button>
            <button
              className="outline"
              disabled={sync !== "Saved" || busy}
              onClick={back}
            >
              <FolderOpen />
              Projects
            </button>
          </div>
        </div>
      </header>
      <main className="frame">
        {issue && (
          <div className="warn row" role="alert">
            {issue}
            <button onClick={() => location.reload()}>Reload</button>
            {issue.includes("could not") && (
              <button
                onClick={() => {
                  setIssue("");
                  setRetry(retry + 1);
                }}
              >
                Retry
              </button>
            )}
          </div>
        )}
        <div className="clientLine">
          <div className="projectPath">
            <button
              type="button"
              className="backProjects"
              disabled={sync !== "Saved" || busy}
              onClick={back}
            >
              <ArrowLeft aria-hidden="true" /> Back to projects
            </button>
            <span>{initial.client}</span>
          </div>
          <button
            onClick={() => {
              finish(!completed);
              chooseVersion(0);
            }}
            disabled={busy || !!issue}
          >
            {completed ? (
              <>
                <RotateCcw />
                Reopen project
              </>
            ) : (
              <>
                <CircleCheck />
                Mark complete
              </>
            )}
          </button>
        </div>{" "}
        <div className="hero row">
          <div className="heading">
            <h1>{name}</h1>
            {completed && <span className="demo">Completed</span>}
            {
              <button
                aria-label="Rename project"
                onClick={() => {
                  rename(name);
                  show("Rename project");
                }}
              >
                <Pencil />
              </button>
            }
            {(source === sample || source === "sample") && (
              <span className="demo">Sample project</span>
            )}
          </div>
          {
            <div className="actions">
              <button className="mode" onClick={() => show("Review mode")}>
                <span className="dot" />
                {mode}
              </button>
              <button className="outline" onClick={() => show("Export brief")}>
                <Download />
                Export <ChevronDown />
              </button>
            </div>
          }
        </div>
        {
          <nav className="tabs" aria-label="Project">
            {(Object.keys(tabs) as Tab[]).map((t) => {
              const I = tabs[t];
              return (
                <button
                  key={t}
                  disabled={busy}
                  aria-pressed={tab === t}
                  onClick={() => navigate(t)}
                >
                  <I />
                  {t}
                  {t === "Reply" && pending.length > 0 && (
                    <span className="number">{pending.length}</span>
                  )}
                  {t === "Questions" && (
                    <span className="number">{qs.length}</span>
                  )}
                </button>
              );
            })}
          </nav>
        }
        {content()}
      </main>
      {toast && (
        <div className="toast" role="status">
          <CheckCheck />
          {toast}
        </div>
      )}
      {modal && (
        <Modal title={modal} close={close}>
          {modal === "Rename project" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setName(project.trim());
                close();
              }}
            >
              <label>
                Project name
                <input
                  autoFocus
                  required
                  value={project}
                  maxLength={70}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <button className="dark" disabled={!project.trim()}>
                Save name
              </button>
            </form>
          )}
          {modal === "My idea" && (
            <>
              <p>
                Ideas stay separate from confirmed work, including in the
                exported brief.
              </p>
              <label>
                Suggestion
                <textarea
                  autoFocus
                  value={idea}
                  maxLength={1200}
                  onChange={(e) => propose(e.target.value)}
                />
              </label>
              <button
                className="dark"
                disabled={!idea.trim()}
                onClick={() => {
                  const i = items.find((x) => x.id === ideaFor);
                  if (i)
                    update(i, {
                      idea: idea.trim(),
                      text: i.quote,
                      ...(i.id.startsWith("idea-")
                        ? {
                            question:
                              "Would you like us to include this suggestion? “" +
                              idea.trim() +
                              "”",
                          }
                        : {}),
                    });
                  else
                    set([
                      {
                        area: "Other",
                        title: "My suggestion",
                        text: "",
                        quote: "",
                        at: -1,
                        question:
                          "Would you like us to include this suggestion? “" +
                          idea.trim() +
                          "”",
                        status: "Missing",
                        idea: idea.trim(),
                        id: "idea-" + Date.now(),
                      },
                      ...items,
                    ]);
                  edit("");
                  filterBy("All");
                  close();
                  notify("Saved as a proposal");
                }}
              >
                Save idea
              </button>
            </>
          )}
          {modal === "Ask the client" && activeQ && (
            <>
              <p>
                This will put the item in your question list and keep it off the
                checklist.
              </p>
              <label>
                Question
                <textarea
                  value={questionText}
                  onChange={(e) => askText(e.target.value)}
                />
              </label>
              <button
                className="dark"
                disabled={!questionText.trim()}
                onClick={() => {
                  update(activeQ, {
                    asked: true,
                    question: questionText.trim(),
                  });
                  skip(omit.filter((x) => x !== asked));
                  navigate("Questions");
                }}
              >
                Add to questions
              </button>
            </>
          )}
          {modal === "Export brief" && (
            <>
              <p>
                Review the plain text before sharing. Unresolved items and
                suggestions keep their labels.
              </p>
              <textarea
                aria-label="Brief preview"
                readOnly
                rows={12}
                value={brief}
              />
              <div className="actions">
                <button className="outline" onClick={() => download(brief)}>
                  <Download />
                  Download .txt
                </button>
                <button
                  className="dark"
                  onClick={() => copy(brief, "Copied brief")}
                >
                  <Copy />
                  Copy brief
                </button>
              </div>
            </>
          )}
          {modal === "Copy manually" && (
            <>
              <p>
                Clipboard access is unavailable. Select the text and copy it
                with Ctrl+C.
              </p>
              <textarea
                aria-label="Copy text"
                autoFocus
                readOnly
                onFocus={(e) => e.target.select()}
                rows={10}
                value={manual}
              />
            </>
          )}
          {modal === "Review mode" && (
            <>
              <p>
                {mode === "Limited review"
                  ? "Local rules checked the message. AI analysis was skipped or unavailable. Some wording may be missed."
                  : "Groq suggested source passages. Local checks decided which ones are supported."}
              </p>

              <p>
                Project history is encrypted on this computer. Anyone who can
                open this running app can view all projects.
              </p>
            </>
          )}
          {modal === "How it works" && (
            <>
              <p>
                Select a requirement to see the client’s words. Edit the brief
                and tick off confirmed tasks in Checklist.
              </p>
              <p>
                Send the selected questions to your client. Paste their answer
                in Reply and choose Analyse reply. Clear matches update
                automatically. Review any remaining changes.
              </p>
              <p>
                History saves each version, including pasted answers and
                completed work. Return to Projects to switch clients.
              </p>
              <button className="dark" onClick={close}>
                Got it
              </button>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Entry />);
