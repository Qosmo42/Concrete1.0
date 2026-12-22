"use client";

import React from "react";
import { MessageCircle } from "lucide-react";
import { buildGeneralWhatsAppUrl } from "@/lib/whatsapp";

export function FloatingWhatsApp() {
  return (
    <a
      href={buildGeneralWhatsAppUrl("Quick Hardware Inquiry")}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat with Tech Tears Ltd. on WhatsApp"
      className="group fixed bottom-6 right-6 z-40 inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-[var(--ink-navy)] px-4 py-3 text-sm text-white shadow-[0_14px_34px_-10px_rgba(6,18,36,0.55)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-[var(--accent-cobalt)]"
    >
      <span className="relative flex h-2.5 w-2.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#38BDF8] opacity-75" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#38BDF8]" />
      </span>
      <MessageCircle className="h-4 w-4" />
      <span className="hidden pr-1 sm:inline">Inquire on WhatsApp</span>
    </a>
  );
}
