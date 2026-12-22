import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { z } from "zod";
import { availableMaterials, type Excerpt } from "../domain/materials";
import { notes } from "../examples/reading";
import type { Editor } from "../useEditor";

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
const settings = z.object({
  open: z.boolean(), floating: z.boolean(), source: z.string(), zoom: z.number().min(75).max(200),
  height: z.number(), width: z.number(), floatHeight: z.number(), left: z.number(), top: z.number(),
});
type Layout = z.infer<typeof settings>;
const screen = () => ({ width: window.innerWidth, height: window.innerHeight });
export const prefsKey = (id: string) => "mmw:reading:" + id;

function restore(key: string, open: boolean): Layout {
  const initial = {
    open, floating: false, source: "", zoom: 100, height: 248, width: 544, floatHeight: 370, left: 28, top: 94,
  };
  try {
    const data = settings.safeParse(JSON.parse(localStorage.getItem(key) || "null"));
    return data.success ? data.data : initial;
  } catch {
    return initial;
  }
}

export function useReader(edit: Editor) {
  const { project, id } = edit;
  const choices = useMemo(() => availableMaterials(project,
    Object.hasOwn(notes, project.duty) ? notes[project.duty] : undefined),
  [project.duty, project.materials, project.manuscript]);
  const key = prefsKey(id);
  const [view, setView] = useState(() => restore(key, !!(project.manuscript || project.materials?.length ||
    (choices.length && window.innerWidth > 1020))));
  const [size, resize] = useState(screen);
  const [quote, setQuote] = useState<Excerpt>();
  const [full, maximize] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const source = choices.find(m => m.id === view.source) ?? choices[0];
  const small = size.width <= 1020;
  const floating = !small && view.floating && !full;
  const docked = view.open && !floating && !full;
  const maxHeight = Math.max(168, Math.floor(size.height * (small ? .43 : .64)));
  const height = clamp(view.height, 168, maxHeight);
  const width = clamp(view.width, 380, size.width - 16);
  const floatHeight = clamp(view.floatHeight, 164, size.height - 82);
  const left = clamp(view.left, 8, size.width - width - 8);
  const top = clamp(view.top, 64, size.height - floatHeight - 8);
  const style = { "--reading-height": height + "px", "--reading-font": view.zoom * .15 + "px" } as CSSProperties;
  function update(patch: Partial<Layout>) {
    setView(prev => ({ ...prev, ...patch }));
  }
  function toggle() {
    if (view.open) maximize(false);
    update({ open: !view.open });
  }
  useEffect(() => {
    const measure = () => resize(screen());
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(view));
    } catch {
      setTemporary(true);
    }
  }, [key, view]);
  useEffect(() => { setQuote(undefined); }, [source?.id, source?.title, source?.text]);
  return {
    choices, source, quote: quote?.source === source?.id ? quote : undefined, setQuote, view, open: view.open,
    small, floating, full, maximize, docked, toggle, update, style, temporary,
    setTemporary, height, maxHeight, rect: { width, height: floatHeight, left, top },
  };
}
export type ReaderState = ReturnType<typeof useReader>;
