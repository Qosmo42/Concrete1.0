import { api, request, Version, Session, Reply, Card } from "./access";
import { Palace } from "./Palace";
import { interpret } from "./describe";
import { LockKeyhole, LogOut, Play as PlayIcon, Pause } from "lucide-react";

import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutGrid,
  Users,
  History,
  ScanLine,
  Settings2,
  Plus,
  Download,
  CalendarDays,
  MapPin,
  ChevronDown,
  ChevronRight,
  Sparkles,
  Clock3,
  CheckCircle2,
  AlertTriangle,
  Check,
  Wind,
  PenLine,
  Search,
  UserRoundPlus,
  ShieldCheck,
  Accessibility,
  Printer,
  FileSpreadsheet,
  Upload,
  RotateCcw,
  X,
  Mail,
  RefreshCw,
  ArrowRight,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import jsQR from "jsqr";
import Papa from "papaparse";
import {
  Plan,
  Guest,
  example,
  weddingDemo,
  reserved,
  reservationErrors,
  reservePair,
  planHeat,
  guest,
  unit,
  label,
  active,
  generate,
  reason,
  seats,
  tables,
  solve,
  errors,
  basics,
  uid,
} from "./model";
import {
  Board,
  SectionKey,
  Editor,
  Field,
  Legend,
  Lotus,
  Furniture,
} from "./Board";
import "./style.css";
import "./home.css";
import { routeError } from "./routes";

type Proposal = { p: Plan; note: string };

const tabs = ["Seating plan", "Guests", "Check-in", "History"];
const tabIcons = [LayoutGrid, Users, ScanLine, History];
const fmt = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const count = (p: Plan) => p.guests.filter((g) => g.seat).length;
function saveFile(data: string, name: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  let a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function summary(a: Plan, b: Plan) {
  const before = new Map(a.guests.map((g) => [g.id, g]));
  const moved = b.guests.filter(
    (g) =>
      g.seat && before.get(g.id)?.seat && g.seat !== before.get(g.id)?.seat,
  );
  const same = b.guests.filter(
    (g) => g.seat && g.seat === before.get(g.id)?.seat,
  );
  const added = b.guests.filter((g) => g.seat && !before.get(g.id)?.seat);
  const lost = a.guests.filter(
    (g) => g.seat && !b.guests.find((o) => o.id === g.id)?.seat,
  );
  const left = b.guests.filter((g) => active(g) && !g.seat);
  return {
    moved,
    same,
    added,
    lost,
    left,
    before,
    stability: Math.round(
      (100 * same.length) /
        Math.max(
          1,
          same.length +
            moved.length +
            lost.filter((g) => left.some((o) => o.id === g.id)).length,
        ),
    ),
  };
}
function preferences(p: Plan) {
  let n = 0,
    yes = 0;
  const all = seats(p),
    gs = p.guests.filter((g) => g.seat);
  for (const g of gs) {
    const s = all.find((s) => s.id === g.seat)!;
    if (g.near) {
      n++;
      if (s.walk <= Math.hypot(p.width, p.height) * 0.33) yes++;
    }
    const family = gs.filter((o) => o !== g && o.group && o.group === g.group);
    if (family.length) {
      n++;
      if (family.some((o) => unit(o.seat) === unit(g.seat))) yes++;
    }
  }
  return n ? Math.round((100 * yes) / n) + "%" : "—";
}
function Dialog({ title, close, children, wide = false }: any) {
  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className={"dialog " + (wide ? "wide" : "")}
        role="dialog"
        aria-label={title}
        aria-modal
      >
        <div className="bar">
          <h2>{title}</h2>
          <button title="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        <div className="content">{children}</div>
      </section>
    </div>
  );
}
function PrivateReservations({
  p,
  review,
}: {
  p: Plan;
  review: (note: string, mutate: (a: Plan) => void) => void;
}) {
  const live = p.guests.filter((o) => o.status !== "Declined");
  const [first, A] = useState(""),
    [second, B] = useState(""),
    [count, N] = useState(p.seniorHolds ?? 0);
  const a = live.find((g) => g.id === first),
    b = live.find((g) => g.id === second);
  const places = seats(p);
  const seniors = live.filter((o) => o.senior);
  const named = live.filter((o) => o.reserve);
  return (
    <div className="stack">
      <div className="privacyNote">
        <LockKeyhole />
        Only organizers with the event passcode see these rules. Guests receive
        a regular seat number.
      </div>
      <div className="stack privateBlock">
        <h3>Senior citizens</h3>
        <small>
          {seniors.length} marked · {places.filter((s) => s.senior).length} warm
          places protected. Mark a guest as a senior in Edit guest. Pending
          seniors count too.
        </small>
        <Field
          label="Minimum senior seats"
          value={count}
          on={N}
          min={0}
          step={1}
        />
        <button
          className="tint"
          disabled={count === (p.seniorHolds ?? 0)}
          onClick={() =>
            review("Senior reservations", (q) => {
              q.seniorHolds = count;
            })
          }
        >
          Review senior seats
        </button>
      </div>
      <div className="stack privateBlock">
        <h3>Seat two guests apart</h3>
        <small>
          Reserve two distant seats at different tables. The planner prefers
          available places and keeps checked-in guests in place.
        </small>
        {[first, second].map((v, i) => (
          <label key={i}>
            {i ? "Second guest" : "First guest"}
            <select
              aria-label={i ? "Second guest" : "First guest"}
              value={v}
              onChange={(e) => (i ? B : A)(e.target.value)}
            >
              <option value="">Choose a guest</option>
              {live.map((g) => (
                <option
                  key={g.id}
                  value={g.id}
                  disabled={g.id === (i ? first : second)}
                >
                  {g.name} · {g.id}
                  {g.seat ? " · " + g.seat : ""}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button
          className="primary"
          disabled={!a || !b || a === b}
          onClick={() =>
            review("Private reservations", (q) => {
              reservePair(q, first, second);
            })
          }
        >
          Reserve separate seats
        </button>
      </div>
      {named.length > 0 && (
        <>
          <h3>Personal reservations</h3>
          {named.map((g) => (
            <div className="line" key={g.id}>
              <div className="grow">
                <b>{g.name}</b>
                <br />
                <small>
                  {label(g.reserve)} · {g.status}
                </small>
              </div>
              <button
                onClick={() =>
                  review("Release reservation · " + g.name, (q) => {
                    delete q.guests.find((o) => o.id === g.id)!.reserve;
                  })
                }
              >
                Release
              </button>
            </div>
          ))}
          <small>
            Releasing a reservation keeps the separate-table rule. To remove
            that rule, edit the guest who has it.
          </small>
        </>
      )}
    </div>
  );
}

function GuestForm({
  p,
  initial,
  submit,
  walk,
  remove,
}: {
  p: Plan;
  initial?: Guest;
  submit: (g: Guest) => void;
  walk: boolean;
  remove: () => void;
}) {
  const [g, set] = useState(initial || guest()),
    [query, Q] = useState("");
  const occupied = new Set(
    p.guests.filter((o) => o.id !== g.id && o.seat).map((o) => o.seat),
  );
  const spots = seats(p).filter(
    (s) =>
      (!s.owner || s.owner === g.id) &&
      (!(g.warm || g.senior) || !s.cold) &&
      (!g.wheel || s.access) &&
      (!s.senior || g.senior || s.owner === g.id) &&
      (!s.hold || s.hold === g.cat || !p.strict) &&
      !occupied.has(s.id),
  );
  const patch = (x: Partial<Guest>) => set({ ...g, ...x });
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (g.name.trim())
          submit({
            ...g,
            name: g.name.trim(),
            here: walk || (!!g.here && active(g)),
          });
      }}
    >
      <Field
        label="Full name"
        value={g.name}
        type="text"
        on={(name) => patch({ name })}
      />
      <div className="pair">
        <Field
          label="Family or group"
          value={g.group}
          type="text"
          on={(group) => patch({ group })}
        />
        <Field
          label="Category"
          options={p.categories}
          value={g.cat}
          on={(cat) => patch({ cat })}
        />
      </div>
      {!walk && (
        <Field
          label="RSVP"
          value={g.status}
          options={["Pending", "Confirmed", "Declined"]}
          on={(status) => patch({ status })}
        />
      )}
      {(["warm", "wheel", "near"] as const).map((k, i) => (
        <label className="check" key={k}>
          <input
            type="checkbox"
            checked={g[k]}
            onChange={() => patch({ [k]: !g[k] })}
          />
          {
            [
              "Keep away from draughts",
              "Needs a wheelchair place",
              "Prefer a seat near the entrance",
            ][i]
          }
        </label>
      ))}
      <div className="privateBlock stack">
        <label className="check">
          <input
            type="checkbox"
            checked={!!g.senior}
            onChange={(e) => patch({ senior: e.target.checked })}
          />
          Senior citizen · reserve a warm seat
        </label>
        <label>
          Private seat reservation
          <select
            aria-label="Private seat reservation"
            value={g.reserve || ""}
            onChange={(e) => patch({ reserve: e.target.value || undefined })}
          >
            <option value="">Automatic assignment</option>
            {g.reserve && !spots.some((s) => s.id === g.reserve) && (
              <option value={g.reserve}>
                {label(g.reserve)} · Check rules
              </option>
            )}
            {spots.map((s) => (
              <option value={s.id} key={s.id}>
                {label(s.id)}
                {s.id === g.seat ? " · Current" : ""}
                {s.access ? " · Accessible" : ""}
                {s.cold ? " · Cold" : " · Warm"}
              </option>
            ))}
          </select>
        </label>
        <small>
          Organizer only. Holds a specific place even before confirmation.
          Declining releases it.
        </small>
      </div>
      <label>
        Keep at separate tables
        <input
          placeholder="Find another guest"
          value={query}
          onChange={(e) => Q(e.target.value)}
        />
      </label>
      {query &&
        p.guests
          .filter(
            (o) =>
              o.id !== g.id &&
              !g.apart.includes(o.id) &&
              o.name.toLowerCase().includes(query.toLowerCase()),
          )
          .slice(0, 4)
          .map((o) => (
            <button
              type="button"
              key={o.id}
              onClick={() => {
                patch({ apart: [...g.apart, o.id] });
                Q("");
              }}
            >
              {o.name} · {o.id}
            </button>
          ))}
      {g.apart.map((id) => (
        <button
          type="button"
          key={id}
          onClick={() => patch({ apart: g.apart.filter((v) => v !== id) })}
        >
          {p.guests.find((o) => o.id === id)?.name} <X />
        </button>
      ))}
      <div className="line">
        {initial && (
          <button type="button" onClick={remove}>
            Remove guest
          </button>
        )}
        <div className="grow" />
        <button className="primary" disabled={!g.name.trim()}>
          Review changes <ArrowRight />
        </button>
      </div>
    </form>
  );
}
function Setup({
  initial,
  save,
  fresh,
}: {
  initial: Plan;
  save: (p: Plan) => void;
  fresh: boolean;
}) {
  const [p, set] = useState<Plan>(() => {
      let q = structuredClone(initial);
      if (fresh) {
        q = example();
        q.guests = [];
        q.title = "";
        q.venue = "";
        q.holds = {};
        q.targets = {};
      }
      return q;
    }),
    [step, S] = useState(0),
    [newCat, N] = useState("");
  const patch = (x: Partial<Plan>) => set({ ...p, ...x });
  return (
    <div className="stack">
      <small>STEP {step + 1} OF 3</small>
      {step === 0 ? (
        <>
          <h3>What are you planning?</h3>
          <Field
            label="Event name"
            value={p.title}
            type="text"
            on={(title) => patch({ title })}
          />
          <Field
            label="Venue"
            value={p.venue}
            type="text"
            on={(venue) => patch({ venue })}
          />
          <div className="pair">
            <Field
              label="Event date"
              type="date"
              value={p.date}
              on={(date) => patch({ date })}
            />
            <Field
              label="Event type"
              value={p.event}
              options={[
                "Wedding",
                "Reception",
                "Sangeet",
                "Conference",
                "Other",
              ]}
              on={(event) => patch({ event })}
            />
            <Field
              label="Expected guests"
              step={1}
              value={p.count}
              on={(count) => patch({ count })}
            />
            <Field
              label="Attendance"
              options={["RSVP", "Walk-in", "Hybrid"]}
              value={p.mode}
              on={(mode) => patch({ mode })}
            />
          </div>
          <small>
            {p.mode === "Walk-in"
              ? "Ushers register arrivals at the door."
              : p.mode === "Hybrid"
                ? "Accept advance confirmations and walk-ins."
                : "Confirm invited guests in the guest list."}
          </small>
        </>
      ) : step === 1 ? (
        <>
          <h3>Who needs priority seating?</h3>
          <small>
            Estimates are optional. Holds protect front seats until released.
          </small>
          <Field
            label="Minimum senior seats"
            value={p.seniorHolds ?? 0}
            min={0}
            step={1}
            on={(seniorHolds) => patch({ seniorHolds })}
          />
          <small>
            Warm seats stay protected for seniors through the event. Mark senior
            guests in the guest list.
          </small>
          {p.categories.map((c) => (
            <div key={c} className="line">
              <b className="grow">{c}</b>
              <Field
                label="Expected"
                step={1}
                min={0}
                value={p.targets[c] || 0}
                on={(v) => patch({ targets: { ...p.targets, [c]: v } })}
              />
              <Field
                label="Hold seats"
                min={0}
                step={1}
                value={p.holds[c] || 0}
                on={(v) => patch({ holds: { ...p.holds, [c]: v } })}
              />
            </div>
          ))}
          <div className="line">
            <input
              placeholder="New category"
              value={newCat}
              onChange={(e) => N(e.target.value)}
            />
            <button
              disabled={!newCat.trim() || p.categories.includes(newCat.trim())}
              onClick={() => {
                patch({ categories: [...p.categories, newCat.trim()] });
                N("");
              }}
            >
              <Plus />
              Add
            </button>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={p.strict}
              onChange={() => patch({ strict: !p.strict })}
            />
            Keep holds exclusive to their category
          </label>
          <Field
            label="Release hours before event day (IST) · −1 keeps holds"
            min={-1}
            step={1}
            value={p.release}
            on={(release) => patch({ release })}
          />
        </>
      ) : (
        <>
          <h3>How should we arrange the venue?</h3>
          <div className="pair">
            {fresh && (
              <>
                <Field
                  label="Width (m)"
                  min={6}
                  max={160}
                  value={p.width}
                  on={(width) => patch({ width })}
                />
                <Field
                  label="Depth (m)"
                  min={6}
                  max={160}
                  value={p.height}
                  on={(height) => patch({ height })}
                />
              </>
            )}
          </div>
          <Furniture p={p} patch={patch} />
          <small>
            {fresh
              ? "Next, set the passcode for this event."
              : "Changing seating or stock regenerates unlocked furniture for review."}{" "}
            Set individual needs and separation in Guests.
          </small>
        </>
      )}
      <div className="line">
        {step > 0 && <button onClick={() => S(step - 1)}>Back</button>}
        <div className="grow" />
        <button
          className="primary"
          disabled={!p.title.trim() || !p.date || !p.venue.trim()}
          onClick={() => {
            if (step < 2) S(step + 1);
            else {
              if (fresh) {
                basics(p);
                generate(p);
              } else {
                if (
                  JSON.stringify([
                    p.shape,
                    p.specs,
                    p.kinds,
                    p.direction,
                    p.chairStock,
                    p.aisle,
                    p.access,
                  ]) !==
                  JSON.stringify([
                    initial.shape,
                    initial.specs,
                    initial.kinds,
                    initial.direction,
                    initial.chairStock,
                    initial.aisle,
                    initial.access,
                  ])
                )
                  generate(p);
                else planHeat(p);
              }
              save(p);
            }
          }}
        >
          {step === 2 ? (fresh ? "Set passcode" : "Review plan") : "Continue"}
          <ArrowRight />
        </button>
      </div>
    </div>
  );
}
function Scanner({ found }: { found: (id: string) => void }) {
  const video = useRef<HTMLVideoElement>(null),
    [msg, M] = useState("Allow camera access, then point it at a guest pass.");
  useEffect(() => {
    let stopped = false,
      stream: MediaStream | undefined;
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = video.current!,
          c = document.createElement("canvas"),
          ctx = c.getContext("2d", { willReadFrequently: true })!;
        v.srcObject = stream;
        await v.play();
        function frame() {
          if (stopped) return;
          if (v.videoWidth) {
            c.width = 480;
            c.height = (v.videoHeight * 480) / v.videoWidth;
            ctx.drawImage(v, 0, 0, c.width, c.height);
            const qr = jsQR(
              ctx.getImageData(0, 0, c.width, c.height).data,
              c.width,
              c.height,
            );
            if (qr) {
              found(qr.data);
              return;
            }
          }
          setTimeout(frame, 180);
        }
        frame();
      } catch {
        M(
          "Camera unavailable. Close this window and search by guest name or ID.",
        );
      }
    }
    start();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <>
      <video ref={video} muted playsInline width="100%" />
      <p>{msg}</p>
    </>
  );
}
function Home({ enter }: { enter: (s: Session) => void }) {
  const [cards, C] = useState<Card[]>([]),
    [query, Q] = useState(""),
    [card, Choose] = useState<Card>(),
    [modal, M] = useState(""),
    [err, Err] = useState(""),
    [busy, W] = useState(false),
    [code, Code] = useState(""),
    [draft, D] = useState<Plan>(),
    [name, N] = useState(""),
    [yes, Y] = useState(true),
    [wheel, Wheel] = useState(false),
    [warm, Warm] = useState(false);
  function show(m: string, c?: Card) {
    M(m);
    Choose(c);
    Err("");
    Code("");
    N("");
    Y(true);
    Wheel(false);
    Warm(false);
  }
  const refresh = () =>
    request("events")
      .then(C)
      .catch((e) => Err(String(e)));
  useEffect(() => {
    refresh();
    const f = () => {
      refresh();
    };
    window.addEventListener("focus", f);
    return () => window.removeEventListener("focus", f);
  }, []);
  async function run(f: () => Promise<void>) {
    W(true);
    Err("");
    try {
      await f();
    } catch (e) {
      Err(String(e));
    } finally {
      W(false);
    }
  }
  const match = (v: string) =>
    query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((k) => v.toLowerCase().includes(k));
  const list = cards
    .filter((c) => match(c.title + " " + c.venue + " " + c.event))
    .sort((a, b) => a.date.localeCompare(b.date));
  const samples = ["Aanya & Kabir", "The Sangeet", "Meera’s Reception"];
  const venues = [
    "Gulab Mahal, Jaipur",
    "Lake Pavilion, Udaipur",
    "Rose Courtyard, Delhi",
  ];
  function sandbox(i: number) {
    const p = i === -1 ? weddingDemo() : example();
    if (i > 0) {
      p.title = samples[i];
      p.venue = venues[i];
      p.event = i === 1 ? "Sangeet" : "Reception";
      p.guests = [];
      p.holds = {};
      p.count = i === 1 ? 120 : 180;
      p.shape = i === 1 ? "Row" : "Mixed";
      p.kinds = ["Rectangle", "Round", "Row"];
      generate(p);
    }
    enter({
      id: "sample",
      code: "",
      versions: [
        { p, v: 1, time: new Date().toISOString(), note: "Example layout" },
      ],
      inbox: [],
      demo: true,
      tour: i === -1,
    });
  }
  return (
    <div className="home">
      <header>
        <div className="head">
          <button className="brand" onClick={() => Q("")}>
            <Lotus />
            Baithak
          </button>
          <button className="primary" onClick={() => show("Create event")}>
            <Plus />
            Create event
          </button>
        </div>
      </header>
      <main>
        <section className="hero">
          <div className="festo">
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i}>✦</span>
            ))}
          </div>
          <div className="crest">
            <Lotus />
          </div>
          <h1>Find your occasion</h1>
          <p>
            Search for your invitation and let your host know you’re coming.
          </p>
          <div className="finder">
            <Search />
            <input
              aria-label="Search occasions"
              placeholder="Search by event name or venue"
              value={query}
              onChange={(e) => Q(e.target.value)}
            />
            {query && (
              <button
                className="icon"
                title="Clear search"
                onClick={() => Q("")}
              >
                <X />
              </button>
            )}
          </div>
          <button className="launchDemo" onClick={() => sandbox(-1)}>
            <PlayIcon fill="currentColor" />
            Run 400-guest demo
          </button>
        </section>
        {err && !modal && <p className="warn">{err}</p>}
        <div className="line sectionName">
          <h2>{query ? "Search results" : "Occasions"}</h2>
          <span className="pill neutral">{list.length}</span>
          <div className="grow" />
          <button
            title="Refresh events"
            className="icon"
            onClick={() => refresh()}
          >
            <RefreshCw />
          </button>
        </div>
        {!list.length ? (
          <div className="emptyEvent">
            <CalendarDays />
            <div>
              <b>{query ? "No matching occasions" : "No events here yet"}</b>
              <small>
                {query
                  ? "Check the spelling or try a venue name."
                  : api
                    ? "Create your first event to start collecting RSVPs."
                    : "Events and RSVPs in this offline copy stay in this browser."}
              </small>
            </div>
            <div className="grow" />
            <button
              className="text"
              onClick={() => (query ? Q("") : show("Create event"))}
            >
              {query ? "Clear search" : "Create event"} <ArrowRight />
            </button>
          </div>
        ) : (
          <div className="feed">
            {list.map((c, i) => (
              <article className="panel invitation" key={c.id}>
                <div className="art">
                  <Palace variant={i % 3} />
                  <span>{c.event}</span>
                </div>
                <div className="stack">
                  <h3>{c.title}</h3>
                  <div className="line">
                    <CalendarDays />
                    {fmt(c.date)}
                  </div>
                  <div className="line">
                    <MapPin />
                    {c.venue}
                  </div>
                  <div className="line actions">
                    {c.mode === "Walk-in" ? (
                      <small>Walk-in event</small>
                    ) : (
                      <button
                        className="primary"
                        onClick={() => show("RSVP", c)}
                      >
                        RSVP <ArrowRight />
                      </button>
                    )}
                    <button onClick={() => show("Manage event", c)}>
                      <LockKeyhole />
                      Manage
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
        {!query && (
          <>
            <div className="line sectionName">
              <h2>Explore seating layouts</h2>
              <div className="grow" />
              <small>Practice examples</small>
            </div>
            <div className="feed">
              {samples.map((s, i) => (
                <button
                  key={s}
                  className="panel sample"
                  onClick={() => sandbox(i)}
                >
                  <div className="art">
                    <Palace variant={i} />
                  </div>
                  <div className="line">
                    <div>
                      <b>
                        {["Round tables", "Chair rows", "Mixed seating"][i]}
                      </b>
                      <small>
                        {[400, 120, 180][i]} places · {venues[i]}
                      </small>
                    </div>
                    <div className="grow" />
                    <ChevronRight />
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </main>
      {modal && (
        <Dialog title={modal} close={() => !busy && show("")}>
          {card && (
            <div className="selectedEvent">
              <h3>{card.title}</h3>
              <small>
                {fmt(card.date)} · {card.venue}
              </small>
            </div>
          )}
          {modal === "Create event" && (
            <Setup
              initial={example()}
              fresh
              save={(a) => {
                const bad = errors(a)[0] || routeError(a);
                if (bad) {
                  Err(bad);
                  return;
                }
                D(a);
                show("Set event passcode");
              }}
            />
          )}
          {(modal === "Manage event" || modal === "Set event passcode") && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  const session = card
                    ? await request("versions", { id: card.id, code })
                    : await request("create", { p: draft, code });
                  enter({ ...session, code });
                });
              }}
            >
              {!card && draft && (
                <>
                  <h3>{draft.title}</h3>
                  <small>
                    {seats(draft).length} places for {draft.count} people at{" "}
                    {draft.venue}. The name, venue, date and event type will
                    appear in search.
                  </small>
                  <SectionKey p={draft} />
                  {seats(draft).length < draft.count && (
                    <div className="warn">
                      Capacity is short by {draft.count - seats(draft).length}.
                      Adjust the layout after creating the event.
                    </div>
                  )}
                </>
              )}
              <label>
                Event passcode
                <input
                  autoFocus
                  type="password"
                  minLength={8}
                  maxLength={128}
                  value={code}
                  onChange={(e) => Code(e.target.value)}
                  autoComplete={card ? "current-password" : "new-password"}
                  required
                />
              </label>
              <small>
                {card
                  ? "Enter the organizer’s passcode to view guests and edit seating."
                  : "Use at least 8 characters. Save this passcode. Anyone you share it with can manage the event, and it cannot be recovered."}
              </small>
              <button
                className="primary"
                disabled={busy || code.trim().length < 8}
              >
                {busy
                  ? "Please wait…"
                  : card
                    ? "Unlock event"
                    : "Create and open event"}
              </button>
            </form>
          )}
          {modal === "RSVP" && card && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  await request("rsvp", {
                    id: card.id,
                    name: name.trim(),
                    status: yes ? "Confirmed" : "Declined",
                    wheel: yes && wheel,
                    warm: yes && warm,
                  });
                  show("RSVP received", card);
                });
              }}
            >
              <label>
                Your full name
                <input
                  autoFocus
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => N(e.target.value)}
                />
              </label>
              <div className="pair">
                <button
                  type="button"
                  className={yes ? "on" : ""}
                  onClick={() => Y(true)}
                >
                  I’ll attend
                </button>
                <button
                  type="button"
                  className={!yes ? "on" : ""}
                  onClick={() => Y(false)}
                >
                  Can’t attend
                </button>
              </div>
              {yes && (
                <>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={wheel}
                      onChange={(e) => Wheel(e.target.checked)}
                    />
                    I need a wheelchair place
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={warm}
                      onChange={(e) => Warm(e.target.checked)}
                    />
                    Please seat me away from draughts
                  </label>
                </>
              )}
              <small>
                One response per guest. Only event managers can review your
                request.
                {!api ? " This copy saves responses in this browser only." : ""}
              </small>
              <button className="primary" disabled={!name.trim() || busy}>
                Send RSVP
              </button>
            </form>
          )}
          {modal === "RSVP received" && (
            <div className="stack">
              <div className="status">
                <CheckCircle2 />
                Your response is ready for the organizer to review.
              </div>
              <button onClick={() => show("")}>Done</button>
            </div>
          )}
          {err && (
            <p role="alert" className="warn">
              {err}
            </p>
          )}
        </Dialog>
      )}
    </div>
  );
}
function Root() {
  const [session, enter] = useState<Session>();
  return session ? (
    <App session={session} leave={() => enter(undefined)} />
  ) : (
    <Home enter={enter} />
  );
}

function App({ session, leave }: { session: Session; leave: () => void }) {
  const [versions, V] = useState(session.versions),
    [inbox, Inbox] = useState(session.inbox);
  const current = versions.at(-1)!,
    p = current.p,
    server = !!api && !session.demo;
  const pendingReplies = inbox.filter((r) => !p.processed?.includes(r.id));
  const [tab, Tab] = useState(0),
    [modal, M] = useState(""),
    [gid, G] = useState(""),
    [tid, T] = useState(""),
    [editor, E] = useState(false),
    [proposal, B] = useState<Proposal>(),
    [busy, W] = useState(false),
    [toast, Msg] = useState(""),
    [q, Q] = useState(""),
    [filter, F] = useState("All"),
    [climate, C] = useState(p.roof === "Roofless"),
    [selected, Sel] = useState<string[]>([]),
    [focus, H] = useState(""),
    [catFilter, Cat] = useState("All categories");
  const toastId = useRef<any>(null);
  function tell(s: string) {
    Msg(s);
    clearTimeout(toastId.current);
    toastId.current = setTimeout(() => Msg(""), 4800);
  }
  function call(path: string, data: any = {}) {
    return request(path, { ...data, id: session.id, code: session.code });
  }
  async function load() {
    W(true);
    try {
      const value = await call("versions");
      V(value.versions);
      Inbox(value.inbox);
      close();
      tell("Latest plan loaded");
    } catch (e) {
      tell(String(e));
    } finally {
      W(false);
    }
  }
  async function responses() {
    M("Update RSVPs");
    if (session.demo) return;
    try {
      Inbox(await call("inbox"));
    } catch (e) {
      tell(String(e));
    }
  }
  function reviewReply(r: Reply, existing?: Guest, ignore = false) {
    review((ignore ? "Dismiss" : "RSVP") + " · " + r.name, (a) => {
      a.processed = [...(a.processed || []), r.id];
      if (ignore) return;
      const o = existing
        ? a.guests.find((g) => g.id === existing.id)!
        : guest(r.name);
      if (!existing) a.guests.push(o);
      o.status = r.status;
      o.warm = o.warm || r.warm;
      o.wheel = o.wheel || r.wheel;
      if (!active(o)) o.here = false;
    });
  }
  const all = seats(p),
    assigned = count(p),
    confirmed = p.guests.filter(active),
    pending = p.guests.filter((g) => g.status === "Pending"),
    used = new Map(p.guests.filter((g) => g.seat).map((g) => [g.seat, g])),
    held = all.filter((s) => reserved(s) && !used.has(s.id)).length;
  const left = confirmed.filter((g) => !g.seat),
    free = all.length - assigned - held;
  const issues = (a: Plan) => {
    const inventory = seats(a);
    const messages = a.guests
      .filter((g) => active(g) && !g.seat)
      .map(
        (g) =>
          g.name +
          " · " +
          (g.wheel
            ? "Add a reachable wheelchair spot."
            : g.warm || g.senior
              ? "Add heat or sheltered seats away from draughts."
              : "Add seats or release a hold. Check separation rules."),
      );
    const seniorNeed = Math.max(
        a.seniorHolds ?? 0,
        a.guests.filter((g) => g.senior && g.status !== "Declined").length,
      ),
      protectedCount = inventory.filter((s) => s.senior && !s.cold).length;
    if (protectedCount < seniorNeed)
      messages.unshift(
        "Short by " +
          (seniorNeed - protectedCount) +
          " warm senior seats. Check heaters, access and holds.",
      );
    if (inventory.length < a.count)
      messages.push(
        "Add " +
          (a.count - inventory.length) +
          " seats to meet expected attendance.",
      );
    if (inventory.filter((s) => s.access).length < a.access)
      messages.push("Mark more wheelchair places in Edit venue.");
    if (
      a.release < 0 ||
      Date.now() < Date.parse(a.date + "T00:00:00+05:30") - a.release * 3600000
    )
      for (const c of a.categories)
        if (inventory.filter((s) => s.hold === c).length < (a.holds[c] || 0))
          messages.push("Insufficient seats for " + c + " holds.");
    return messages;
  };
  const warnings = issues(p);
  const g = p.guests.find((o) => o.id === gid),
    s = all.find((o) => o.id === g?.seat),
    t = p.items.find((o) => o.id === tid);
  function close() {
    M("");
    B(undefined);
  }
  function nav(i: number) {
    Tab(i);
    Q("");
    F("All");
    Cat("All categories");
    Sel([]);
    H("");
    close();
    E(false);
  }
  async function review(
    note: string,
    mutate: (a: Plan) => void = () => {},
    base = p,
  ) {
    if (busy) return;
    W(true);
    try {
      const a = structuredClone(base);
      mutate(a);
      if (
        !Array.isArray(a.guests) ||
        !Array.isArray(a.items) ||
        !Array.isArray(a.categories) ||
        !Array.isArray(a.border) ||
        !a.title ||
        !a.venue ||
        !a.holds ||
        !a.targets ||
        !a.date ||
        a.guests.some(
          (g) =>
            !g.name || !Array.isArray(g.apart) || !a.categories.includes(g.cat),
        ) ||
        (a.photo && !a.photo.startsWith("data:image/"))
      )
        throw Error("Load a valid Baithak plan.");
      for (const g of a.guests) if (g.status === "Declined") delete g.reserve;
      const err = errors(a);
      if (err.length) throw Error(err[0]);
      const problem = reservationErrors(a)[0];
      if (problem) throw Error(problem);
      if (!server) {
        const route = routeError(a);
        if (route) throw Error(route);
      }
      if (
        new Set(a.guests.map((o) => o.id)).size !== a.guests.length ||
        a.guests.length > 1000
      )
        throw Error("Use at most 1,000 guests with unique IDs.");
      const result: Plan = server
        ? await call("preview", {
            v: current.v,
            p: a,
            hint: Object.fromEntries(
              solve(structuredClone(a))
                .guests.filter((g) => g.seat)
                .map((g) => [g.id, g.seat]),
            ),
          })
        : solve(a);
      if (
        result.guests.some(
          (o) =>
            o.here &&
            o.seat &&
            p.guests.some(
              (old) => old.here && old.id === o.id && old.seat !== o.seat,
            ),
        )
      )
        throw Error("An occupied seat would move. Undo that arrival first.");
      if (
        result.guests.some(
          (o) => active(o) && o.reserve && o.seat !== o.reserve,
        )
      )
        throw Error(
          "A personal reservation conflicts with another rule. Choose a different seat.",
        );
      if (result.guests.some((o) => o.here && !o.seat))
        throw Error(
          "An arriving guest has no suitable seat. Add capacity or adjust the rules first.",
        );
      B({ p: result, note });
      M("Review changes");
    } catch (e) {
      tell(String(e));
    } finally {
      W(false);
    }
  }
  async function approve() {
    if (!proposal || busy) return;
    W(true);
    try {
      let next: Version = {
        ...proposal,
        v: current.v + 1,
        time: new Date().toISOString(),
      };
      if (!session.demo)
        next = await call("commit", { ...proposal, v: current.v });
      V([...versions, next]);
      if (p.roof !== next.p.roof) C(next.p.roof === "Roofless");
      if (session.tour) {
        Play(false);
        Scene(-1);
      }
      if (editor || proposal.note === "New event") nav(0);
      Sel([]);
      close();
      tell("Plan saved · Version " + next.v);
    } catch (e) {
      tell(String(e));
    } finally {
      W(false);
    }
  }
  function showGuest(id: string) {
    G(id);
    M("Guest details");
  }
  function guests(list: Guest[], status = "Confirmed", note = "RSVP update") {
    const ids = new Set(list.map((o) => o.id));
    review(note, (a) => {
      for (const o of a.guests)
        if (ids.has(o.id)) {
          o.status = status;
          if (!active(o)) o.here = false;
        }
    });
  }
  function check(o: Guest) {
    review((o.here ? "Undo arrival · " : "Check in · ") + o.name, (a) => {
      const b = a.guests.find((b) => b.id === o.id)!;
      b.here = !b.here;
      b.status = "Confirmed";
    });
  }
  function csv() {
    saveFile(
      Papa.unparse(
        p.guests.map((g) => ({
          ID: g.id,
          Name: g.name,
          Family: g.group,
          Category: g.cat,
          Status: g.status,
          Seat: g.seat || "",
          Wheelchair: +g.wheel,
          Warm: +g.warm,
          Near: +g.near,
          Separate: g.apart.join("|"),
          Senior: +!!g.senior,
          Reserve: g.reserve ?? "",
          Arrived: +!!g.here,
        })),
        { escapeFormulae: true },
      ),
      "guests.csv",
      "text/csv",
    );
  }
  async function importCSV(file: File) {
    const rows = Papa.parse<any>(await file.text(), {
      header: true,
      skipEmptyLines: "greedy",
    });
    if (
      rows.errors.length ||
      !rows.data.length ||
      rows.data.some((r) => !r.Name?.trim())
    )
      return tell("Use the sample CSV format with a Name column.");
    const list = rows.data.map((r) => ({
      ...guest(
        r.Name,
        r.Family || "",
        p.categories.includes(r.Category) ? r.Category : "General",
      ),
      id: r.ID || uid(),
      status: ["Confirmed", "Pending", "Declined"].includes(r.Status)
        ? r.Status
        : "Pending",
      wheel: r.Wheelchair === "1",
      warm: r.Warm === "1",
      near: r.Near === "1",
      apart: r.Separate?.split("|").filter(Boolean) || [],
      senior: r.Senior === "1",
      reserve: r.Reserve?.trim() || undefined,
    }));
    review("Import " + list.length + " guests", (a) => a.guests.push(...list));
  }
  const result = proposal?.p,
    diff = result && summary(p, result);
  const filtered = p.guests.filter(
    (o) =>
      (tab !== 2 || o.status !== "Declined") &&
      (catFilter === "All categories" || o.cat === catFilter) &&
      (filter === "All" ||
        (filter === "Unseated"
          ? active(o) && !o.seat
          : filter === "Arrived"
            ? o.here
            : o.status === filter)) &&
      [o.name, o.group, o.id, o.seat, o.cat]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const late = pending.filter((o) => o.cat === "VVIP"),
    family = pending.filter((o) => o.group === "Kapoor family");
  const site = session.demo
    ? "Practice · changes reset on exit"
    : api
      ? api === "/api"
        ? "Local · CP-SAT"
        : "AWS · CP-SAT"
      : "On this device";
  const actions = [
    ["Confirm VVIPs", late],
    ["Kapoor family", family],
    ["Wheelchair RSVP", pending.filter((o) => o.wheel)],
    ["Confirm remaining", pending],
  ] as const;
  const [playing, Play] = useState(!!session.tour);
  const [scene, Scene] = useState(0);
  const [moves, Moves] = useState(0);
  // Only the isolated practice session can apply batches without approval.
  function advance(finish = false) {
    if (!session.tour || scene >= 4 || scene < 0 || modal || busy || editor)
      return;
    const next = [...versions];
    let changed = moves;
    let step = scene;
    do {
      const base = next.at(-1)!.p;
      const draft = structuredClone(base);
      const n = [110, 116, 117, 400][step];
      for (const g of draft.guests.slice(0, n)) g.status = "Confirmed";
      solve(draft);
      const diff = summary(base, draft);
      changed += diff.moved.length;
      next.push({
        p: draft,
        v: next.length + 1,
        time: new Date().toISOString(),
        note: actions[step][0],
      });
      step++;
    } while (finish && step < 4);
    V(next);
    Moves(changed);
    Scene(step);
    C(false);
    if (step === 4) Play(false);
  }
  useEffect(() => {
    if (!session.tour || !playing) return;
    if (tab || modal || editor || busy) {
      Play(false);
      return;
    }
    const timer = setTimeout(() => advance(), 5000);
    return () => clearTimeout(timer);
  }, [playing, scene, tab, modal, editor, busy]);
  const featured =
    session.tour && scene >= 0 && scene < 4
      ? [
          ...new Set(
            p.guests
              .slice([0, 100, 110, 116][scene], [4, 110, 116, 117][scene])
              .map((g) => unit(g.seat))
              .filter((id): id is string => !!id),
          ),
        ]
      : [];
  const narration = [
    `Senior seats at ${featured[0]} · Private reservations at ${featured.slice(1).join(" and ")}`,
    `10 VVIPs take their reserved seats at ${featured.join(", ")}`,
    `All six Kapoors sit together at ${featured[0]} after a late RSVP`,
    `A late wheelchair RSVP gets an accessible place at ${featured[0]}`,
    `All RSVPs processed · ${left.length} unseated`,
  ];
  const tour = session.tour && tab === 0 && (
    <section className="tour">
      <div className="tourStory" aria-live="polite">
        <div>
          <b>Wedding demo</b> · {assigned} seated · {moves} moved
        </div>
        <strong>
          {scene < 0 ? "Exploring a custom plan" : narration[scene]}
        </strong>
      </div>
      <div className="tourButtons">
        {scene >= 0 && scene < 4 && (
          <>
            <button onClick={() => Play(!playing)}>
              {playing ? <Pause /> : <PlayIcon />}
              {playing ? "Pause" : "Play"}
            </button>
            <button
              onClick={() => {
                Play(false);
                advance();
              }}
            >
              Next
              <ChevronRight />
            </button>
            <button onClick={() => advance(true)}>Seat all 400</button>
          </>
        )}
        <button
          title="Restart wedding demo"
          aria-label="Restart wedding demo"
          onClick={() => {
            V(session.versions);
            Play(true);
            C(true);
            Scene(0);
            Moves(0);
            H("");
            Sel([]);
          }}
        >
          <RotateCcw />
          {scene === 4 || scene < 0 ? "Replay" : ""}
        </button>
      </div>
      <div
        className="tourProgress"
        style={{ width: Math.max(0, (scene + 1) * 20) + "%" }}
      />
    </section>
  );

  function add(walk = false) {
    G("");
    M(walk ? "Register walk-in" : "Add guest");
  }
  const card = (o: Guest) => (
    <button className="rowlink" key={o.id} onClick={() => showGuest(o.id)}>
      <b>{o.name}</b>
      <small>{o.seat ? label(o.seat) : o.status}</small>
      <ChevronRight />
    </button>
  );
  return (
    <>
      <header>
        <div className="head">
          <button className="brand" title="Back to occasions" onClick={leave}>
            <Lotus />
            Baithak
          </button>
          <nav>
            {tabs.map((k, i) => {
              const Icon = tabIcons[i];
              return (
                <button
                  key={k}
                  className={tab === i ? "active" : ""}
                  onClick={() => nav(i)}
                >
                  <Icon />
                  {k}
                </button>
              );
            })}
          </nav>
          <div className="user">
            <button
              className="icon exit"
              title="Lock and return home"
              aria-label="Lock and return home"
              onClick={leave}
            >
              <LogOut />
            </button>
            <button
              className="icon"
              title="Event settings"
              onClick={() => M("Event settings")}
            >
              <Settings2 />
            </button>
            <button
              className="avatar"
              aria-label="Organizer"
              title="Organizer"
              onClick={() => M("Organizer")}
            >
              A
            </button>
          </div>
        </div>
      </header>
      <main>
        {editor ? (
          <Editor
            initial={structuredClone(p)}
            describe={
              server && api !== "/api"
                ? async (prompt) => {
                    const data = await call("describe", { prompt });
                    return data.local ? interpret(prompt) : data.commands;
                  }
                : undefined
            }
            cancel={() => E(false)}
            review={(a) => review("Venue layout", undefined, a)}
          />
        ) : (
          <>
            <div className="title">
              <div>
                <button className="titlebtn" onClick={() => M("Organizer")}>
                  <h1>{p.title}</h1>
                  <ChevronDown />
                </button>
                <div className="meta">
                  <span>
                    <CalendarDays />
                    {fmt(p.date)}
                  </span>
                  <span>
                    <MapPin />
                    {p.venue}
                  </span>
                </div>
              </div>
              <div className="line">
                {tab === 0 ? (
                  <>
                    <button onClick={() => M("Export plan")}>
                      <Download />
                      Export
                    </button>
                    <button
                      className="primary"
                      onClick={() => review("Optimize seating")}
                    >
                      <Sparkles />
                      Optimize seating
                    </button>
                  </>
                ) : tab === 1 ? (
                  <>
                    <button onClick={() => M("Import guests")}>
                      <Upload />
                      Import
                    </button>
                    <button className="primary" onClick={() => add()}>
                      <Plus />
                      Add guest
                    </button>
                  </>
                ) : tab === 2 ? (
                  <>
                    <button onClick={() => M("Scan guest pass")}>
                      <ScanLine />
                      Scan QR
                    </button>
                    {p.mode !== "RSVP" && (
                      <button className="primary" onClick={() => add(true)}>
                        <UserRoundPlus />
                        Walk-in
                      </button>
                    )}
                  </>
                ) : (
                  !session.demo && (
                    <button onClick={load}>
                      <RefreshCw />
                      Refresh
                    </button>
                  )
                )}
              </div>
            </div>
            {tour}
            {tab === 0 ? (
              <div className="layout">
                <section className="panel canvas">
                  <div className="bar">
                    <div className="line">
                      <h2>Venue layout</h2>
                      <span className="pill neutral">
                        {tables(p).length}{" "}
                        {tables(p).some((t) => t.kind === "Row")
                          ? "units"
                          : "tables"}
                      </span>
                    </div>
                    <div className="line">
                      <button
                        className={"small " + (climate ? "on" : "")}
                        onClick={() => C(!climate)}
                        title="Show draughts, heating and sheltered seats"
                      >
                        <Wind />
                        Climate
                      </button>
                      <button className="small" onClick={() => E(true)}>
                        <PenLine />
                        Edit venue
                      </button>
                    </div>
                  </div>
                  <SectionKey p={p} />
                  <Board
                    p={p}
                    select={(o) => {
                      T(o.id);
                      M("Table details");
                    }}
                    climate={climate}
                    highlight={focus}
                    featured={featured}
                  />

                  <div className="bar bottom">
                    {climate && p.roof === "Roofless" ? (
                      <small>
                        Blue · Cold &nbsp; Gold · Warm &nbsp; Dark dot · Seated
                        &nbsp; Rings · Estimated heat
                      </small>
                    ) : climate ? (
                      <small>
                        Blue · Draught &nbsp; Green · Sheltered &nbsp; Gold ·
                        Heated / sun
                      </small>
                    ) : (
                      <Legend />
                    )}
                    <small className="size">
                      {p.width} × {p.height} m
                    </small>
                  </div>
                </section>
                <aside>
                  <section className="panel card stats">
                    <div className="line">
                      <h2>Seating overview</h2>
                      <div className="grow" />
                      <span className="pill good">
                        <span className="pulse" />
                        Saved
                      </span>
                    </div>
                    <div className="amount">
                      <strong>{assigned}</strong>
                      <span> / {all.length} seats</span>
                      <b>{Math.round((100 * assigned) / (all.length || 1))}%</b>
                    </div>
                    <div className="track">
                      <div
                        style={{
                          width: (100 * assigned) / (all.length || 1) + "%",
                        }}
                      />
                      <div
                        style={{
                          width: (100 * held) / (all.length || 1) + "%",
                        }}
                      />
                    </div>
                    {["Seated", "Reserved", "Available"].map((v, i) => (
                      <div className="stat" key={v}>
                        <i className={"dot c" + [0, 2, 1][i]} />
                        {v}
                        <strong>{[assigned, held, free][i]}</strong>
                      </div>
                    ))}
                    <button
                      className="pending"
                      onClick={() => {
                        nav(1);
                        F("Pending");
                      }}
                    >
                      <Clock3 />
                      {pending.length} pending RSVPs <ChevronRight />
                    </button>
                  </section>
                  <section className="panel card">
                    <div className="line">
                      <h2>Seating rules</h2>
                      <div className="grow" />
                      <button
                        className="text"
                        onClick={() => M("Seating rules")}
                      >
                        Manage
                      </button>
                    </div>
                    <button
                      className="rule"
                      onClick={() => M("Private reservations")}
                    >
                      <LockKeyhole />
                      Private reservations
                      <div className="grow" />
                      <ChevronRight />
                    </button>
                    {[
                      ["Draught protection", confirmed.filter((o) => o.warm)],
                      ["Wheelchair access", confirmed.filter((o) => o.wheel)],
                      [
                        "Separate guests",
                        confirmed.filter(
                          (o) =>
                            o.apart.length ||
                            confirmed.some((b) => b.apart.includes(o.id)),
                        ),
                      ],
                    ].map(([v, list]: any, i) => {
                      const Icon = [Wind, Accessibility, Users][i];
                      return (
                        <button
                          key={v}
                          className="rule"
                          onClick={() => M("Seating rules")}
                        >
                          <Icon />
                          {v}
                          <div className="grow" />
                          {list.some((o: Guest) => !o.seat) ? (
                            <AlertTriangle />
                          ) : (
                            <CheckCircle2 className="green" />
                          )}
                        </button>
                      );
                    })}
                    <button
                      className={"status " + (warnings.length ? "warn" : "")}
                      onClick={() => M("Conflict center")}
                    >
                      {warnings.length ? <AlertTriangle /> : <ShieldCheck />}
                      {warnings.length
                        ? warnings.length + " issues to review"
                        : "No seating conflicts"}
                      <ChevronRight />
                    </button>
                  </section>
                  <button className="primary rsvp" onClick={responses}>
                    <UserRoundPlus />
                    Update RSVPs {pendingReplies.length || ""}
                    <ArrowRight />
                  </button>
                </aside>
              </div>
            ) : tab === 3 ? (
              <section className="panel">
                <div className="bar">
                  <h2>Plan history</h2>
                  <small>{site}</small>
                </div>
                {[...versions].reverse().map((v, i) => (
                  <div className="record" key={v.v}>
                    <History />
                    <div>
                      <b>{v.note}</b>
                      <small>
                        Version {v.v} · {new Date(v.time).toLocaleString()} ·{" "}
                        {count(v.p)} seated · {v.p.title}
                      </small>
                    </div>
                    <div className="grow" />
                    {!i ? (
                      <span className="pill good">Current</span>
                    ) : (
                      <button
                        onClick={() =>
                          review("Restore v" + v.v, undefined, v.p)
                        }
                      >
                        <RotateCcw />
                        Compare & restore
                      </button>
                    )}
                  </div>
                ))}
              </section>
            ) : (
              <section className="panel">
                <div className="bar wrap">
                  <h2>
                    {tab === 1 ? "Guest list" : "Guest check-in"} ·{" "}
                    {filtered.length}
                  </h2>
                  <div className="grow" />
                  {tab === 2 ? (
                    <small>
                      {p.guests.filter((o) => o.here).length} arrived · {free}{" "}
                      open · {held} reserved
                    </small>
                  ) : (
                    <button className="text" onClick={csv}>
                      Organizer CSV
                    </button>
                  )}
                </div>
                <div className="bar wrap filters">
                  <div className="search">
                    <Search />
                    <input
                      placeholder="Search name, family, table or ID"
                      value={q}
                      onChange={(e) => Q(e.target.value)}
                    />
                  </div>
                  <select
                    aria-label="Category"
                    value={catFilter}
                    onChange={(e) => Cat(e.target.value)}
                  >
                    {["All categories", ...p.categories].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  <select
                    aria-label="RSVP filter"
                    value={filter}
                    onChange={(e) => F(e.target.value)}
                  >
                    {[
                      "All",
                      "Confirmed",
                      "Pending",
                      "Unseated",
                      "Arrived",
                      ...(tab === 1 ? ["Declined"] : []),
                    ].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  {!!selected.length && (
                    <>
                      <button
                        onClick={() =>
                          guests(
                            p.guests.filter((o) => selected.includes(o.id)),
                            "Declined",
                            "Cancel RSVPs",
                          )
                        }
                      >
                        Decline
                      </button>
                      <button
                        className="tint"
                        onClick={() =>
                          guests(
                            p.guests.filter((o) => selected.includes(o.id)),
                          )
                        }
                      >
                        Confirm {selected.length}
                      </button>
                    </>
                  )}
                </div>
                <div className="scroller">
                  <table>
                    <thead>
                      <tr>
                        {tab === 1 && (
                          <th>
                            <input
                              type="checkbox"
                              aria-label="Select filtered guests"
                              checked={
                                !!filtered.length &&
                                filtered.every((o) => selected.includes(o.id))
                              }
                              onChange={(e) =>
                                Sel(
                                  e.target.checked
                                    ? filtered.map((o) => o.id)
                                    : [],
                                )
                              }
                            />
                          </th>
                        )}
                        <th>Guest</th>
                        <th>Group</th>
                        <th>Category</th>
                        <th>Status</th>
                        <th>Seat</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((o) => (
                        <tr key={o.id}>
                          {tab === 1 && (
                            <td>
                              <input
                                type="checkbox"
                                aria-label={"Select " + o.name}
                                checked={selected.includes(o.id)}
                                onChange={(e) =>
                                  Sel(
                                    e.target.checked
                                      ? [...selected, o.id]
                                      : selected.filter((id) => id !== o.id),
                                  )
                                }
                              />
                            </td>
                          )}
                          <td>
                            <button
                              className="text"
                              onClick={() => showGuest(o.id)}
                            >
                              {o.name}
                              {o.wheel && <Accessibility />}
                              {o.warm && <Wind />}
                            </button>
                            <small>{o.id}</small>
                          </td>
                          <td>{o.group || "—"}</td>
                          <td>{o.cat}</td>
                          <td>
                            <span
                              className={
                                "pill " + (active(o) ? "good" : "neutral")
                              }
                            >
                              {o.here ? "Arrived" : o.status}
                            </span>
                          </td>
                          <td>
                            {o.seat
                              ? label(o.seat)
                              : active(o)
                                ? "Unseated"
                                : "—"}
                          </td>
                          <td>
                            {tab === 2 ? (
                              <button onClick={() => check(o)}>
                                {o.here ? "Undo arrival" : "Check in"}
                              </button>
                            ) : (
                              <button
                                className="small"
                                onClick={() => {
                                  G(o.id);
                                  M("Edit guest");
                                }}
                              >
                                Edit
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!filtered.length && (
                  <p className="empty">No matching guests</p>
                )}
              </section>
            )}
          </>
        )}
      </main>
      {modal && (
        <Dialog
          title={modal === "Table details" ? tid + " · " + t?.kind : modal}
          close={close}
          wide={!!result}
        >
          {modal === "Organizer" && (
            <div className="stack">
              <h3>{p.title}</h3>
              <small>
                {site} · Version {current.v} · {p.mode}
              </small>
              <button onClick={() => M("Event settings")}>
                Event settings
              </button>
              <button onClick={leave}>Lock and return home</button>
              {!session.demo && (
                <button onClick={load}>Sync latest plan</button>
              )}
            </div>
          )}
          {["Event settings", "New event"].includes(modal) && (
            <Setup
              initial={p}
              fresh={modal === "New event"}
              save={(a) => review(modal, undefined, a)}
            />
          )}
          {modal === "Update RSVPs" && (
            <div className="stack">
              {!session.demo && (
                <>
                  <h3>Guest responses · {pendingReplies.length}</h3>
                  {pendingReplies.length === 0 && (
                    <small>
                      New RSVPs from the home page will appear here.
                    </small>
                  )}
                  {pendingReplies.map((r) => (
                    <div key={r.id} className="sizing stack">
                      <b>
                        {r.name} · {r.status}
                      </b>
                      <small>
                        {[
                          r.wheel ? "Wheelchair" : "",
                          r.warm ? "Away from draughts" : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                      {p.guests
                        .filter(
                          (g) =>
                            g.name.trim().toLowerCase() ===
                            r.name.toLowerCase(),
                        )
                        .map((g) => (
                          <button key={g.id} onClick={() => reviewReply(r, g)}>
                            Update existing guest · {g.id}
                          </button>
                        ))}
                      <div className="line">
                        <button className="tint" onClick={() => reviewReply(r)}>
                          Add as new guest
                        </button>
                        <button onClick={() => reviewReply(r, undefined, true)}>
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </>
              )}
              <small>Review each batch before approving seat changes.</small>
              {actions
                .filter(([, list]) => list.length)
                .map(([k, list]) => (
                  <button
                    key={k}
                    className="rowlink"
                    onClick={() => guests(list, "Confirmed", k)}
                  >
                    {k}
                    <span className="pill neutral">{list.length}</span>
                    <div className="grow" />
                    <ChevronRight />
                  </button>
                ))}
              <button onClick={() => nav(1)}>Select individual guests</button>
              <button className="primary" onClick={() => add()}>
                <Plus />
                Add guest
              </button>
            </div>
          )}
          {modal === "Table details" && t && (
            <div className="stack">
              <small>
                {p.roof === "Roofless"
                  ? all.filter((o) => o.t === t && !o.cold).length +
                    " warm seats"
                  : all.find((o) => o.t === t)?.cold
                    ? "Draught zone"
                    : "Sheltered"}{" "}
                · {t.accessible ? "Wheelchair place · " : ""}
                {p.guests.filter((o) => unit(o.seat) === t.id).length} of{" "}
                {t.cap} seated
              </small>
              {all
                .filter((o) => o.t === t)
                .map((o) =>
                  used.has(o.id) ? (
                    card(used.get(o.id)!)
                  ) : (
                    <div className="line" key={o.id}>
                      {label(o.id)}
                      <div className="grow" />
                      <small>
                        {p.roof === "Roofless"
                          ? o.cold
                            ? "Cold · "
                            : "Warm · "
                          : ""}
                        {o.access ? "Accessible · " : ""}
                        {o.owner
                          ? "Reserved privately"
                          : o.senior
                            ? "Senior reservation"
                            : o.hold
                              ? "Reserved · " + o.hold
                              : "Available"}
                      </small>
                    </div>
                  ),
                )}
              <button
                onClick={() => {
                  close();
                  E(true);
                }}
              >
                Edit venue
              </button>
            </div>
          )}
          {modal === "Private reservations" && (
            <PrivateReservations p={p} review={review} />
          )}
          {modal === "Seating rules" && (
            <div className="stack">
              <small>
                Click a guest to edit constraints. Mark wheelchair places in
                Edit venue and change priority holds in Event settings.
              </small>
              <button
                className="tint"
                onClick={() => M("Private reservations")}
              >
                <LockKeyhole />
                Private reservations
              </button>
              {p.guests
                .filter(
                  (o) =>
                    o.wheel ||
                    o.warm ||
                    o.near ||
                    o.apart.length ||
                    o.senior ||
                    o.reserve,
                )
                .map((o) => (
                  <div key={o.id}>
                    {card(o)}
                    <small>
                      {[
                        o.senior ? "Senior citizen" : "",
                        o.reserve ? "Reserved " + label(o.reserve) : "",
                        o.warm ? "Away from draughts" : "",
                        o.wheel ? "Wheelchair" : "",
                        o.near ? "Near entrance" : "",
                        ...o.apart.map(
                          (id) =>
                            "Separate from " +
                            (p.guests.find((b) => b.id === id)?.name || id),
                        ),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </div>
                ))}
              <button onClick={() => nav(1)}>Manage guest rules</button>
              <button onClick={() => M("Event settings")}>
                Priority holds
              </button>
            </div>
          )}
          {modal === "Conflict center" && (
            <div className="stack">
              {warnings.length ? (
                warnings.map((a, i) => (
                  <div key={i} className="warn">
                    {a}
                  </div>
                ))
              ) : (
                <b>All confirmed guests have compatible seats.</b>
              )}
              <small>
                Seat assignments and modelled constraints only. Check aisle
                widths, exits and accessible routes at the venue.
              </small>
              <button
                onClick={() => {
                  close();
                  E(true);
                }}
              >
                Edit venue
              </button>
              <button onClick={() => nav(1)}>Manage guests</button>
            </div>
          )}
          {modal === "Guest details" && g && (
            <div className="stack">
              <h3>
                {g.name} · {g.cat}
              </h3>
              <div>
                {g.status} · {label(g.seat)}
              </div>
              <small>{active(g) ? reason(g, s) : g.group}</small>
              {g.seat && (
                <>
                  <div className="pass">
                    <QRCodeSVG value={"BAITHAK:" + g.id} size={132} />
                    <small>{g.id}</small>
                  </div>
                  <button
                    onClick={() => {
                      nav(0);
                      H(unit(g.seat)!);
                    }}
                  >
                    Locate on plan
                  </button>
                  <a
                    className="btn"
                    href={
                      "mailto:?subject=" +
                      encodeURIComponent(p.title + " · Your seat") +
                      "&body=" +
                      encodeURIComponent(
                        "Dear " +
                          g.name +
                          ",\n\nYour seat for " +
                          p.title +
                          " at " +
                          p.venue +
                          " on " +
                          fmt(p.date) +
                          " is " +
                          label(g.seat) +
                          ". Your guest code is " +
                          g.id +
                          ".",
                      )
                    }
                  >
                    {" "}
                    <Mail />
                    Draft seating email
                  </a>
                  <button onClick={() => window.print()}>
                    <Printer />
                    Print pass
                  </button>
                </>
              )}
              <div className="line">
                <button onClick={() => M("Edit guest")}>Edit guest</button>
                <button className="primary" onClick={() => check(g)}>
                  {g.here ? "Undo arrival" : "Check in"}
                </button>
              </div>
            </div>
          )}
          {["Add guest", "Edit guest", "Register walk-in"].includes(modal) && (
            <GuestForm
              p={p}
              initial={g}
              walk={modal === "Register walk-in"}
              remove={() =>
                review("Remove " + g!.name, (a) => {
                  a.guests = a.guests.filter((o) => o.id !== gid);
                  a.guests.forEach(
                    (o) => (o.apart = o.apart.filter((id) => id !== gid)),
                  );
                })
              }
              submit={(o) =>
                review(modal + " · " + o.name, (a) => {
                  if (g) a.guests[a.guests.findIndex((b) => b.id === gid)] = o;
                  else a.guests.unshift(o);
                })
              }
            />
          )}
          {modal === "Scan guest pass" && (
            <Scanner
              found={(id) => {
                const o = p.guests.find((o) => "BAITHAK:" + o.id === id);
                if (o) showGuest(o.id);
                else {
                  close();
                  tell("Unknown guest pass.");
                }
              }}
            />
          )}
          {modal === "Export plan" && (
            <div className="stack">
              <button
                onClick={() => {
                  close();
                  setTimeout(() => window.print(), 150);
                }}
              >
                <Printer />
                Print layout & seating list
              </button>
              <button
                onClick={() =>
                  saveFile(
                    Papa.unparse(
                      p.guests
                        .filter((g) => g.seat)
                        .map((g) => ({ Name: g.name, Seat: g.seat })),
                      { escapeFormulae: true },
                    ),
                    "seating-list.csv",
                    "text/csv",
                  )
                }
              >
                <FileSpreadsheet />
                Public seating list
              </button>
              <small>
                Organizer CSV and plan JSON contain private guest details. Keep
                these files private.
              </small>
              <button onClick={csv}>
                <FileSpreadsheet />
                Organizer CSV
              </button>
              <button
                onClick={() =>
                  saveFile(JSON.stringify(p), "venue.json", "application/json")
                }
              >
                <Download />
                Save plan JSON
              </button>
              <label className="btn">
                <Upload />
                Load plan JSON
                <input
                  hidden
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    try {
                      const file = e.target.files?.[0];
                      if (file)
                        await review(
                          "Load saved plan",
                          undefined,
                          JSON.parse(await file.text()),
                        );
                    } catch {
                      tell("Invalid plan file.");
                    }
                  }}
                />
              </label>
            </div>
          )}
          {modal === "Import guests" && (
            <div className="stack">
              <small>
                Append CSV guests. Name is required. Use 1 for active needs and
                separate guest IDs with | in Separate. Use Senior for senior
                citizens and Reserve for an exact seat ID such as T04.2.
              </small>
              <button
                onClick={() =>
                  saveFile(
                    "ID,Name,Family,Category,Status,Wheelchair,Warm,Near,Separate,Senior,Reserve\r\nA1,Sanya Gill,Gill,Family,Confirmed,0,1,0,A2,1,\r\nA2,Kunal Gill,Gill,Family,Pending,0,0,1,,0,",
                    "template.csv",
                    "text/csv",
                  )
                }
              >
                Sample CSV
              </button>
              <label className="btn">
                <Upload />
                Choose CSV
                <input
                  hidden
                  type="file"
                  accept=".csv"
                  onChange={(e) =>
                    e.target.files?.[0] && importCSV(e.target.files[0])
                  }
                />
              </label>
            </div>
          )}
          {result && diff && (
            <div className="stack">
              <h3>{proposal?.note}</h3>
              {proposal?.note === "Private reservations" && (
                <small>
                  The assigned guests see only their own place. The
                  separate-table rule stays active if a seat is released.
                </small>
              )}
              {proposal?.note === "Senior reservations" && (
                <div className="status">
                  {seats(result).filter((s) => s.senior).length} protected
                  senior seats
                </div>
              )}
              {result.guests
                .filter(
                  (g) =>
                    g.reserve && g.reserve !== diff.before.get(g.id)?.reserve,
                )
                .map((g) => (
                  <div className="line" key={g.id}>
                    <LockKeyhole />
                    {g.name}
                    <div className="grow" />
                    {label(g.reserve)}
                  </div>
                ))}
              <div className="comparison">
                <div>
                  Current<b>{assigned} seated</b>
                </div>
                <ArrowRight />
                <div>
                  Proposed<b>{count(result)} seated</b>
                </div>
              </div>
              <div className="metrics">
                {[
                  [diff.added.length, "New seats"],
                  [diff.moved.length, "Moved"],
                  [diff.lost.length, "Released"],
                  [diff.left.length, "Unseated"],
                ].map(([v, k]) => (
                  <div key={k}>
                    <strong>{v}</strong>
                    {k}
                  </div>
                ))}
              </div>
              {proposal?.note === "Venue layout" && (
                <div className="status">
                  Layout changed. Stability compares seat IDs. Check physical
                  positions in the venue editor.
                </div>
              )}
              <small>
                {assigned ? diff.stability + "% stable · " : ""}
                {preferences(result)} preferences met ·{" "}
                {Math.round(
                  (count(result) * 100) / (seats(result).length || 1),
                )}
                % utilized · {site}
              </small>
              {!!issues(result).length && (
                <div className="warn">
                  {issues(result).slice(0, 3).join(" ")}{" "}
                  {issues(result).length > 3
                    ? " + " + (issues(result).length - 3) + " more"
                    : ""}
                </div>
              )}
              <div className="changes">
                {[...diff.moved, ...diff.lost, ...diff.added].map((o) => (
                  <div className="line" key={o.id}>
                    {o.name}
                    <div className="grow" />
                    <small>
                      {diff.before.get(o.id)?.seat || "—"} →{" "}
                      {result.guests.find((x) => x.id === o.id)?.seat || "—"}
                    </small>
                  </div>
                ))}
              </div>
              {!diff.moved.length && !diff.lost.length && (
                <div className="status">
                  <ShieldCheck />
                  {diff.same.length} existing assignments unchanged
                </div>
              )}
              <div className="line">
                <button onClick={close}>Cancel</button>
                <div className="grow" />
                <button className="primary" disabled={busy} onClick={approve}>
                  <Check />
                  {diff.left.length
                    ? "Approve with unseated guests"
                    : "Approve plan"}
                </button>
              </div>
            </div>
          )}
        </Dialog>
      )}
      {busy && (
        <div className="veil">
          <div className="loading">Checking plan…</div>
        </div>
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
      <div className="print">
        {modal === "Guest details" && g ? (
          <>
            <h1>{p.title}</h1>
            <h2>
              {g.name} · {label(g.seat)}
            </h2>
            <p>
              {fmt(p.date)} · {p.venue}
            </p>
            <QRCodeSVG value={"BAITHAK:" + g.id} />
            <p>{g.id}</p>
          </>
        ) : (
          <>
            <h1>{p.title}</h1>
            <p>
              {fmt(p.date)} · {p.venue}
            </p>
            <Board publicPlan p={p} select={() => {}} />
            <div className="directory">
              {tables(p).map((t) => (
                <div key={t.id}>
                  <h3>{t.id}</h3>
                  {p.guests
                    .filter((o) => unit(o.seat) === t.id)
                    .map((o) => (
                      <div key={o.id}>
                        {o.seat} · {o.name}
                      </div>
                    ))}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Root />);
