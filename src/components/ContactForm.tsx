"use client";

import { useId, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EMAIL } from "@/lib/links";
import { A } from "./ui";
import { Check } from "./icons";

const TYPES = ["Other / not sure", "Essential website", "Retail & online shop", "Trades & home services", "Hair & beauty", "Pet businesses", "Food & hospitality", "Luxury & premium", "Professional services"];
const WANTS = ["Free 15-minute walkthrough", "Written quotation", "Request a callback", "Ask a question", "Existing website migration", "Growth and capacity discussion"];
const INTEREST: Record<string, string> = { walkthrough: WANTS[0], migration: WANTS[4], growth: WANTS[5] };
const LOCATIONS = ["Not sure / not relevant", "1", "2–5", "6–20", "21+"];
const CATALOGUE = ["Not sure / not relevant", "Under 200", "200–1,000", "1,001–10,000", "Over 10,000"];
const VOLUME = ["Not sure / not relevant", "Under 100", "100–1,000", "1,001–10,000", "Over 10,000"];

type Errors = Partial<Record<"business" | "name" | "email" | "consent", string>>;

export default function ContactForm() {
  const params = useSearchParams();
  const id = useId();
  const reduce = useReducedMotion();
  const [want, setWant] = useState(() => INTEREST[params.get("interest") ?? ""] ?? WANTS[0]);
  const [errors, setErrors] = useState<Errors>({});
  const [draft, setDraft] = useState<{ subject: string; body: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const draftRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  const growth = want === WANTS[5] || want === WANTS[4];

  function prepare(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("website_url_confirm")) return; // honeypot
    const v = (k: string) => String(f.get(k) ?? "").trim();
    const errs: Errors = {};
    if (!v("business")) errs.business = "Enter your business name.";
    if (!v("name")) errs.name = "Enter your name so Gary knows who to reply to.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) errs.email = "Enter an email address like name@example.com.";
    if (!f.get("consent")) errs.consent = "Tick the box to confirm how your information is used.";
    setErrors(errs);
    if (Object.keys(errs).length) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    const lines = [
      `Business name: ${v("business")}`,
      `Name: ${v("name")}`,
      `Email: ${v("email")}`,
      `Business type: ${v("type")}`,
      `Request: ${v("want")}`,
      growth ? `Locations: ${v("locations")}` : "",
      growth ? `Product catalogue: ${v("catalogue")}` : "",
      growth ? `Orders or bookings per month: ${v("volume")}` : "",
      v("time") ? `Preferred time: ${v("time")}` : "",
      v("site") ? `Current website: ${v("site")}` : "",
      v("phone") ? `Callback number: ${v("phone")}` : "",
      "",
      v("message") || "(No further details)",
    ].filter((l, i, a) => l !== "" || a[i - 1] !== "");
    setDraft({ subject: `${v("want")} — ${v("business")}`, body: lines.join("\n") });
    setCopied(false);
    requestAnimationFrame(() => draftRef.current?.focus());
  }

  const mailto = draft
    ? `mailto:${EMAIL}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`
    : "#";

  const err = (k: keyof Errors) =>
    errors[k] ? (
      <p id={`${id}-${k}-err`} className="mt-1.5 text-sm font-medium text-[#b42318]">
        {errors[k]}
      </p>
    ) : null;
  const described = (k: keyof Errors) => (errors[k] ? `${id}-${k}-err` : undefined);

  return (
    <div>
      <form onSubmit={prepare} noValidate className="panel space-y-5 p-6 sm:p-8">
        <p className="rounded-xl border border-iron bg-ground px-4 py-3 text-sm text-ink-2">
          Online enquiries are being checked. You can always prepare an email draft instead.
        </p>

        {Object.keys(errors).length > 0 && (
          <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-xl border border-[#f1b5ae] bg-[#fff5f4] p-4 text-sm">
            <p className="font-semibold">Please check {Object.keys(errors).length === 1 ? "one field" : `${Object.keys(errors).length} fields`}:</p>
            <ul className="mt-1 list-inside list-disc">
              {Object.entries(errors).map(([k, m]) => (
                <li key={k}>
                  <a href={`#${id}-${k}`} className="underline">
                    {m}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="field">
            <label htmlFor={`${id}-business`}>Business name</label>
            <input id={`${id}-business`} name="business" autoComplete="organization" aria-invalid={!!errors.business} aria-describedby={described("business")} />
            {err("business")}
          </div>
          <div className="field">
            <label htmlFor={`${id}-name`}>Your name</label>
            <input id={`${id}-name`} name="name" autoComplete="name" aria-invalid={!!errors.name} aria-describedby={described("name")} />
            {err("name")}
          </div>
          <div className="field">
            <label htmlFor={`${id}-email`}>Your email</label>
            <input id={`${id}-email`} name="email" type="email" autoComplete="email" inputMode="email" aria-invalid={!!errors.email} aria-describedby={described("email")} />
            {err("email")}
          </div>
          <div className="field">
            <label htmlFor={`${id}-type`}>Business type</label>
            <select id={`${id}-type`} name="type" defaultValue={TYPES[0]}>
              {TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 font-semibold">What would you like?</legend>
          <div className="seg">
            {WANTS.map((w) => (
              <label key={w} className="cursor-pointer">
                <input type="radio" name="want" value={w} checked={want === w} onChange={() => setWant(w)} className="peer sr-only" />
                <span className="inline-flex min-h-11 items-center rounded-full border border-iron bg-panel px-4 text-[0.92rem] font-semibold text-ink-2 transition-colors peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue hover:border-iron-strong">
                  {w}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <AnimatePresence initial={false}>
          {growth && (
            <motion.fieldset
              initial={reduce ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={reduce ? undefined : { opacity: 0, height: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              <legend className="font-semibold">Optional growth details</legend>
              <p className="mb-3 text-sm text-ink-3">Approximate business figures only — no customer records.</p>
              <div className="grid gap-5 sm:grid-cols-3">
                {[
                  ["locations", "Number of locations", LOCATIONS],
                  ["catalogue", "Approximate product catalogue", CATALOGUE],
                  ["volume", "Approximate orders or bookings per month", VOLUME],
                ].map(([n, l, opts]) => (
                  <div key={n as string} className="field">
                    <label htmlFor={`${id}-${n}`}>{l as string}</label>
                    <select id={`${id}-${n}`} name={n as string}>
                      {(opts as string[]).map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </motion.fieldset>
          )}
        </AnimatePresence>

        <div className="grid gap-5 sm:grid-cols-3">
          <div className="field sm:col-span-1">
            <label htmlFor={`${id}-time`}>Preferred time for a walkthrough or callback (optional)</label>
            <input id={`${id}-time`} name="time" />
            <p className="hint">A time request only; Gary will confirm availability.</p>
          </div>
          <div className="field">
            <label htmlFor={`${id}-site`}>Current website (optional)</label>
            <input id={`${id}-site`} name="site" type="url" inputMode="url" autoComplete="url" placeholder="https://" />
          </div>
          <div className="field">
            <label htmlFor={`${id}-phone`}>Callback number (optional)</label>
            <input id={`${id}-phone`} name="phone" type="tel" autoComplete="tel" />
          </div>
        </div>

        <div className="field">
          <label htmlFor={`${id}-message`}>Tell us about your requirements</label>
          <textarea id={`${id}-message`} name="message" rows={5} />
        </div>

        <div className="sr-only" aria-hidden>
          <label htmlFor={`${id}-hp`}>Leave blank</label>
          <input id={`${id}-hp`} name="website_url_confirm" tabIndex={-1} autoComplete="off" />
        </div>

        <div>
          <label className="flex cursor-pointer items-start gap-3">
            <input
              id={`${id}-consent`}
              name="consent"
              type="checkbox"
              className="mt-1 h-5 w-5 flex-none accent-[#101826]"
              aria-invalid={!!errors.consent}
              aria-describedby={described("consent")}
            />
            <span>I understand that BDS uses the information I choose to send to respond to my enquiry.</span>
          </label>
          {err("consent")}
          <p className="mt-2 text-sm text-ink-3">
            Please don&apos;t include passwords, payment details or customer records.{" "}
            <A to="/privacy" className="textlink">
              Privacy information
            </A>
          </p>
        </div>

        <button type="submit" className="btn btn-primary">
          Prepare enquiry
        </button>
      </form>

      <AnimatePresence>
        {draft && (
          <motion.div
            ref={draftRef}
            tabIndex={-1}
            initial={reduce ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="panel mt-6 p-6 sm:p-8"
            aria-labelledby={`${id}-draft`}
            role="region"
          >
            <h3 id={`${id}-draft`} className="display-sm">
              Your enquiry draft
            </h3>
            <pre className="mt-4 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-iron bg-ground p-4 font-sans text-[0.95rem] text-ink-2" data-lenis-prevent>
              {draft.body}
            </pre>
            <div className="mt-5 flex flex-wrap gap-3">
              <a href={mailto} className="btn btn-primary">
                Open email draft
              </a>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(`To: ${EMAIL}\nSubject: ${draft.subject}\n\n${draft.body}`);
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? <Check size={17} /> : null}
                {copied ? "Copied" : "Copy enquiry"}
              </button>
            </div>
            <p className="mt-3 text-sm text-ink-3" role="status">
              Nothing has been sent yet.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
