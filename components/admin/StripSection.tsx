"use client";

import { useState } from "react";
import ScrollTextMarquee from "@/components/ui/scroll-text-marquee";
import { LIMITS } from "@/lib/content";
import { isSame, ListField, patchContent, SaveBar, useSave, WithPreview, type SectionProps } from "./shared";

export default function StripSection({ content, onSaved }: SectionProps) {
  const [strip, setStrip] = useState(content.strip);
  const { status, save } = useSave(onSaved);

  return (
    <WithPreview preview={<div className="intro-strip"><ScrollTextMarquee items={strip} /></div>}>
      <form
        className="admin-card"
        onSubmit={async (e) => {
          e.preventDefault();
          const saved = await save(...patchContent({ strip }));
          if (saved) setStrip(saved.strip);
        }}
      >
        <ListField label="Teks strip" items={strip} {...LIMITS.strip} maxLength={LIMITS.listItem} onChange={setStrip} />
        <SaveBar status={status} dirty={!isSame(strip, content.strip)} />
      </form>
    </WithPreview>
  );
}
