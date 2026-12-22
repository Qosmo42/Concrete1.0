"use client";

import { useSearchParams } from "next/navigation";
import { useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { CircleCheck } from "lucide-react";
import { inquiryOptions, site } from "@/data/site";

type Values = Record<string, string>;
type Errors = Record<string, string>;

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Accepts Sri Lankan numbers: 0771234567, 077 123 4567, +94771234567, +94 77 123 4567, 011 234 5678
const phoneRe = /^(?:\+94|0)\s?\d{2}\s?\d{3}\s?\d{4}$/;

function Field({
  id,
  label,
  required,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-navy">
        {label}
        {required ? (
          <span className="text-red-700" aria-hidden>
            {" "}
            *
          </span>
        ) : (
          hint && <span className="ml-1 font-normal text-ink/60">({hint})</span>
        )}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Select({
  bound,
  options,
  placeholder,
}: {
  bound: ComponentProps<"select">;
  options: string[];
  placeholder: string;
}) {
  return (
    <select {...bound}>
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );
}

function Success({ title, children, onReset }: { title: string; children: ReactNode; onReset: () => void }) {
  return (
    <div role="status" className="rounded-xl border border-green-300 bg-green-50 p-8 text-center">
      <CircleCheck className="mx-auto h-14 w-14 text-green-700" aria-hidden />
      <h3 className="mt-4 text-2xl font-bold">{title}</h3>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-ink/80">{children}</p>
      <button type="button" onClick={onReset} className="btn-outline mt-6">
        Submit Another
      </button>
    </div>
  );
}

function useForm(initial: Values, validate: (v: Values) => Errors) {
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useState(false);

  const bind = (name: string) => ({
    id: name,
    name,
    value: values[name] ?? "",
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
    onChange: (e: { target: { value: string } }) => {
      setValues((v) => ({ ...v, [name]: e.target.value }));
      if (errors[name]) setErrors((er) => ({ ...er, [name]: "" }));
    },
    className: `field ${errors[name] ? "field-error" : ""}`,
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const er = validate(values);
    setErrors(er);
    if (Object.values(er).some(Boolean)) {
      const first = Object.keys(er).find((k) => er[k]);
      if (first) document.getElementById(first)?.focus();
      return;
    }
    setDone(true);
  };

  const reset = () => {
    setValues(initial);
    setErrors({});
    setDone(false);
  };

  return { values, setValues, errors, setErrors, bind, submit, done, reset };
}

const inquiryInitial = (service: string): Values => ({
  name: "",
  email: "",
  phone: "",
  location: "",
  projectType: "",
  service,
  budget: "",
  method: "",
  description: "",
  extra: "",
});

export function InquiryForm({ defaultService = "" }: { defaultService?: string }) {
  const initialService = inquiryOptions.services.includes(defaultService) ? defaultService : "";
  const f = useForm(inquiryInitial(initialService), (v) => {
    const e: Errors = {};
    if (!v.name.trim()) e.name = "Please enter your full name.";
    if (!v.email.trim()) e.email = "Please enter your email address.";
    else if (!emailRe.test(v.email.trim())) e.email = "Please enter a valid email address, e.g. name@example.com.";
    if (!v.phone.trim()) e.phone = "Please enter your contact number.";
    else if (!phoneRe.test(v.phone.trim())) e.phone = "Please enter a valid Sri Lankan number, e.g. +94 77 123 4567.";
    if (!v.location.trim()) e.location = "Please tell us the project location.";
    if (!v.projectType) e.projectType = "Please select a project type.";
    if (!v.service) e.service = "Please select the service you require.";
    if (!v.method) e.method = "Please choose a preferred consultation method.";
    if (v.description.trim().length < 15) e.description = "Please describe your project (at least 15 characters).";
    return e;
  });

  if (f.done) {
    return (
      <Success title="Thank you – your inquiry has been received" onReset={f.reset}>
        We will review your project details and contact you via your preferred method ({f.values.method}) to discuss your
        requirements.
      </Success>
    );
  }

  return (
    <form onSubmit={f.submit} noValidate className="space-y-5" aria-label="Project inquiry form">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="name" label="Full Name" required error={f.errors.name}>
          <input type="text" autoComplete="name" placeholder="Your full name" {...f.bind("name")} />
        </Field>
        <Field id="email" label="Email Address" required error={f.errors.email}>
          <input type="email" autoComplete="email" placeholder="name@example.com" {...f.bind("email")} />
        </Field>
        <Field id="phone" label="Contact Number" required error={f.errors.phone}>
          <input type="tel" autoComplete="tel" placeholder="+94 77 123 4567" {...f.bind("phone")} />
        </Field>
        <Field id="location" label="Project Location" required error={f.errors.location}>
          <input type="text" placeholder="e.g. Kandy" {...f.bind("location")} />
        </Field>
        <Field id="projectType" label="Project Type" required error={f.errors.projectType}>
          <Select bound={f.bind("projectType")} options={inquiryOptions.projectTypes} placeholder="Select project type" />
        </Field>
        <Field id="service" label="Required Service" required error={f.errors.service}>
          <Select bound={f.bind("service")} options={inquiryOptions.services} placeholder="Select a service" />
        </Field>
        <Field id="budget" label="Estimated Project Budget" hint="Optional" error={f.errors.budget}>
          <input type="text" placeholder="e.g. LKR range, or “to be discussed”" {...f.bind("budget")} />
        </Field>
        <Field id="method" label="Preferred Consultation Method" required error={f.errors.method}>
          <Select bound={f.bind("method")} options={inquiryOptions.methods} placeholder="How should we contact you?" />
        </Field>
      </div>
      <Field id="description" label="Project Description" required error={f.errors.description}>
        <textarea rows={5} placeholder="Briefly describe your project and what you need help with." {...f.bind("description")} />
      </Field>
      <Field id="extra" label="Additional Requirements" hint="Optional">
        <textarea rows={3} placeholder="Anything else we should know?" {...f.bind("extra")} />
      </Field>

      <button type="submit" className="btn-primary w-full py-3.5! text-base sm:w-auto">
        Submit Inquiry
      </button>
      <p className="text-xs text-ink/60">Fields marked * are required. Your details are used only to respond to your inquiry.</p>
    </form>
  );
}

/** Inquiry form that preselects the service from the `?service=` URL parameter (keeps the page static). */
export function InquiryFormFromUrl() {
  const service = useSearchParams().get("service") ?? "";
  return <InquiryForm key={service || "none"} defaultService={service} />;
}

export function ContactForm() {
  const f = useForm({ name: "", email: "", phone: "", subject: "", message: "" }, (v) => {
    const e: Errors = {};
    if (!v.name.trim()) e.name = "Please enter your name.";
    if (!v.email.trim()) e.email = "Please enter your email address.";
    else if (!emailRe.test(v.email.trim())) e.email = "Please enter a valid email address.";
    if (v.phone.trim() && !phoneRe.test(v.phone.trim())) e.phone = "Please enter a valid Sri Lankan number, e.g. +94 77 123 4567.";
    if (!v.subject.trim()) e.subject = "Please enter a subject.";
    if (v.message.trim().length < 10) e.message = "Please enter your message (at least 10 characters).";
    return e;
  });

  if (f.done)
    return (
      <Success title="Message sent" onReset={f.reset}>
        Thank you for contacting {site.shortName}. We will reply as soon as possible.
      </Success>
    );

  return (
    <form onSubmit={f.submit} noValidate className="space-y-5" aria-label="Contact form">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="name" label="Name" required error={f.errors.name}>
          <input type="text" autoComplete="name" {...f.bind("name")} />
        </Field>
        <Field id="email" label="Email" required error={f.errors.email}>
          <input type="email" autoComplete="email" {...f.bind("email")} />
        </Field>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="phone" label="Telephone" hint="Optional" error={f.errors.phone}>
          <input type="tel" autoComplete="tel" placeholder="+94 77 123 4567" {...f.bind("phone")} />
        </Field>
        <Field id="subject" label="Subject" required error={f.errors.subject}>
          <input type="text" {...f.bind("subject")} />
        </Field>
      </div>
      <Field id="message" label="Message" required error={f.errors.message}>
        <textarea rows={5} {...f.bind("message")} />
      </Field>
      <button type="submit" className="btn-primary">
        Send Message
      </button>
    </form>
  );
}
