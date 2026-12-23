"use client";

import { useState, type FormEvent, type InputHTMLAttributes } from "react";
import Arrow from "./Arrow";

const types = ["Full home", "Single room", "Renovation", "Hospitality", "Workspace"];
const budgets = ["Under 25k", "25k – 75k", "75k – 150k", "150k +"];

/*
  NOTE: this form only shows a confirmation on the page.
  To receive enquiries, connect handleSubmit to a form service
  (e.g. Formspree, Resend) or a Next.js route handler.
*/
export default function ContactForm() {
  const [type, setType] = useState(types[0]);
  const [budget, setBudget] = useState(budgets[1]);
  const [sent, setSent] = useState(false);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSent(true);
  }

  if (sent) {
    return (
      <div className="page-in flex min-h-[420px] flex-col items-start justify-center">
        <span className="accent text-6xl">Thank you.</span>
        <p className="mt-6 max-w-sm text-ink/70">
          Your note has landed with us. We reply to every enquiry within two working days.
        </p>
        <button onClick={() => setSent(false)} className="btn btn-line mt-10">
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-10">
      <div className="grid gap-8 sm:grid-cols-2">
        <Field label="Your name" name="name" autoComplete="name" required />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Phone (optional)" name="phone" type="tel" autoComplete="tel" />
        <Field label="Location of the project" name="location" />
      </div>

      <Chips label="What are we designing?" options={types} value={type} onChange={setType} />
      <Chips label="Approximate budget" options={budgets} value={budget} onChange={setBudget} />

      <label className="block">
        <span className="eyebrow text-stone">Tell us about the space</span>
        <textarea
          name="message"
          rows={4}
          placeholder="How do you want it to feel?"
          className="mt-3 w-full resize-none border-b border-ink/25 bg-transparent pb-3 text-lg outline-none transition-colors placeholder:text-ink/30 focus:border-ink"
        />
      </label>

      <button type="submit" className="btn btn-ink group">
        Send enquiry
        <Arrow className="transition-transform duration-500 group-hover:translate-x-1" />
      </button>
    </form>
  );
}

function Field({
  label,
  ...props
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="eyebrow text-stone">{label}</span>
      <input
        {...props}
        className="mt-3 w-full border-b border-ink/25 bg-transparent pb-3 text-lg outline-none transition-colors focus:border-ink"
      />
    </label>
  );
}

function Chips({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend className="eyebrow mb-4 text-stone">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            type="button"
            key={o}
            onClick={() => onChange(o)}
            aria-pressed={value === o}
            className={`rounded-full border px-4 py-2 text-sm transition-all duration-300 ${
              value === o ? "border-ink bg-ink text-sand" : "border-ink/20 hover:border-ink"
            }`}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
