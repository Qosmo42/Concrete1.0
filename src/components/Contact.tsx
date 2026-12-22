"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  Send,
  X,
  CircleAlert,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Toast } from "@base-ui/react/toast";
import "./contact.css";

function Signal() {
  return (
    <svg className="signal" viewBox="0 0 520 220" aria-hidden="true">
      <defs>
        <linearGradient id="wave">
          <stop stopColor="#365eea" stopOpacity="0" />
          <stop offset=".32" stopColor="#588cff" />
          <stop offset=".67" stopColor="#b9f1ff" />
          <stop offset="1" stopColor="#366dff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#wave)" strokeWidth=".7">
        {Array.from({ length: 36 }, (_, i) => (
          <path
            key={i}
            opacity={0.32 + i * 0.012}
            d={`M 0 ${119 + i * 2.6} C 126 ${265 - i * 4}, 180 ${-80 + i * 6}, 285 ${64 + i * 2} S 420 ${245 - i * 5}, 520 ${i * 2}`}
            style={{ animationDelay: `-${i * 0.11}s` }}
          />
        ))}
      </g>
    </svg>
  );
}

export default function Contact() {
  return (
    <Toast.Provider limit={1} timeout={5500}>
      <ContactSection />
    </Toast.Provider>
  );
}

function ContactSection() {
  const { add, toasts, close } = Toast.useToastManager();
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">(
    "idle",
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;

    const form = event.currentTarget;
    const invalid = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      "input:invalid, textarea:invalid",
    );
    if (invalid) {
      const messages: Record<string, string> = {
        name: "Please enter your name.",
        email: "Please enter a valid email address.",
        subject: "Please enter a subject.",
        message: "Please enter a message.",
      };
      invalid.focus();
      close();
      add({
        type: "error",
        title: messages[invalid.name] ?? invalid.validationMessage,
        priority: "high",
        data: { field: invalid.name },
      });
      return;
    }

    const data = new FormData(form);
    data.set("service_id", "service_pcx5j07");
    data.set("template_id", "template_vd55vf4");
    data.set("user_id", "u8-z7Miab9Ry77y1p");
    close();
    setStatus("sending");

    try {
      const response = await fetch(
        "https://api.emailjs.com/api/v1.0/email/send-form",
        {
          method: "POST",
          body: data,
          signal: AbortSignal.timeout(20000),
        },
      );
      if (!response.ok) throw new Error("Delivery failed");
      form.reset();
      setStatus("sent");
      add({ type: "success", title: "Thanks! Your message was sent." });
    } catch {
      setStatus("error");
      add({
        type: "error",
        title: "Delivery could not be confirmed",
        description: "Your message is still here. Please try again.",
        priority: "high",
        timeout: 9000,
      });
    }
  }

  return (
    <section
      id="contact"
      data-state={status}
      aria-labelledby="contact-heading"
      className="relative mx-auto max-w-6xl scroll-mt-20 px-5 sm:scroll-mt-24 text-white sm:px-10 lg:px-6"
    >
      <div className="grid gap-10 border-t border-white/15 py-12 md:grid-cols-[2fr_3fr] md:gap-12 md:py-24 lg:grid-cols-2">
        <div>
          <h2
            id="contact-heading"
            className="text-5xl font-semibold tracking-tight lg:text-7xl"
          >
            Let&apos;s talk<span className="text-sky-400">.</span>
          </h2>
          <p className="mt-5 max-w-sm text-pretty leading-relaxed text-zinc-300 sm:text-lg">
            Have a project in mind or a question about my work? Send me a
            message.
          </p>
          <a
            href="https://github.com/husseinabourida17-hue"
            className="mt-5 inline-flex items-center gap-1.5 py-2 text-sm font-semibold text-sky-300 underline-offset-4 hover:underline"
          >
            GitHub <ArrowUpRight size={16} aria-hidden />
          </a>
          <Signal />
        </div>
        <form
          className="min-w-0"
          noValidate
          onSubmit={submit}
          onChange={(event) => {
            if (status !== "sending") setStatus("idle");
            const field = event.target;
            if (
              (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
              field.validity.valid
            ) {
              for (const toast of toasts) {
                if (toast.data?.field === field.name) close(toast.id);
              }
            }
          }}
        >
          <fieldset
            disabled={status === "sending"}
            className="grid min-w-0 grid-cols-1 gap-5 text-sm font-medium sm:grid-cols-2"
          >
            <label>
              <span>Name</span>
              <Check aria-hidden size={16} />
              <input
                placeholder="Your name"
                name="name"
                autoComplete="name"
                required
                pattern=".*\S.*"
                maxLength={100}
              />
            </label>
            <label>
              <span>Email</span>
              <Check aria-hidden size={16} />
              <input
                type="email"
                placeholder="you@example.com"
                name="email"
                autoComplete="email"
                required
                maxLength={254}
              />
            </label>
            <label className="sm:col-span-2">
              <span>Subject</span>
              <Check aria-hidden size={16} />
              <input
                placeholder="What’s on your mind?"
                name="subject"
                required
                pattern=".*\S.*"
                maxLength={150}
              />
            </label>
            <label className="sm:col-span-2">
              <span>Message</span>
              <Check aria-hidden size={16} />
              <textarea
                className="resize-y"
                placeholder="Tell me a little more…"
                name="message"
                rows={4}
                required
                maxLength={4000}
                onChange={(event) => {
                  const field = event.currentTarget;
                  field.setCustomValidity(
                    field.value.trim() ? "" : "Please enter a message.",
                  );
                }}
              />
            </label>
            <Button
              disabled={status === "sent"}
              type="submit"
              className="inline-flex w-full sm:w-auto min-h-12 cursor-pointer items-center justify-center gap-2 justify-self-start rounded-full bg-white px-6 font-semibold text-black hover:bg-sky-200 disabled:cursor-wait disabled:opacity-60 sm:col-span-2"
            >
              {status === "sent"
                ? "Sent"
                : status === "sending"
                  ? "Sending…"
                  : "Send message"}
              {status === "sent" ? (
                <Check size={18} aria-hidden />
              ) : (
                <Send size={17} aria-hidden />
              )}
            </Button>
          </fieldset>
        </form>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/15 py-8 text-xs sm:text-sm text-zinc-400">
        <span>© Hussein Abou Rida</span>
        <a
          href="#home"
          className="inline-flex items-center gap-2 py-2 hover:text-white"
        >
          Back to top <ArrowUp size={16} aria-hidden />
        </a>
      </div>
      <Toast.Portal>
        <Toast.Viewport className="contact-notices">
          {toasts.map((toast) => (
            <Toast.Root key={toast.id} toast={toast} className="contact-notice">
              {toast.type === "success" ? (
                <Check aria-hidden />
              ) : (
                <CircleAlert aria-hidden />
              )}
              <Toast.Content>
                <Toast.Title className="font-semibold" />
                <Toast.Description className="text-sm text-slate-300" />
              </Toast.Content>
              <Toast.Close aria-label="Dismiss notification">
                <X size={18} />
              </Toast.Close>
            </Toast.Root>
          ))}
        </Toast.Viewport>
      </Toast.Portal>
    </section>
  );
}
