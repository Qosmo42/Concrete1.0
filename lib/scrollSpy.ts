export interface SectionTop {
  id: string;
  top: number;
}

export function pickActiveSection(
  sections: SectionTop[],
  line: number,
  isAtBottom: boolean
): string | null {
  if (sections.length === 0) return null;
  if (isAtBottom) return sections[sections.length - 1].id;
  let current = sections[0].id;
  for (const section of sections) {
    if (section.top <= line) current = section.id;
  }
  return current;
}
