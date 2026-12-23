import { Fragment, h, type FunctionalComponent } from "vue";

export type Segment = { text: string; action: boolean };
// Same rules as the mobile app: an asterisk toggles an action. A long reply
// wrapped in asterisks as a whole reads better as ordinary text.
export function segments(source: string): Segment[] {
  const parts = source.split("*");
  const trimmed = source.trim();
  if (
    source.length > 220 &&
    parts.length === 3 &&
    trimmed.startsWith("*") &&
    trimmed.endsWith("*")
  )
    return [{ text: trimmed.slice(1, -1).trim(), action: false }];
  return parts
    .map((text, i) => ({ text, action: i % 2 === 1 }))
    .filter((s) => s.text);
}
export const RichText: FunctionalComponent<{ text: string }> = ({ text }) =>
  h(
    Fragment,
    segments(text).map((s) => (s.action ? h("em", s.text) : s.text)),
  );
RichText.props = ["text"];
