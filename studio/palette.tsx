import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

interface Command {
  label: string;
  run: () => void;
}
export function Palette({
  actions,
  close,
  t,
}: {
  actions: Command[];
  close: () => void;
  t: (en: string, zh: string) => string;
}) {
  const [query, filter] = useState(""),
    [index, set] = useState(0);
  const matches = actions.filter((a) =>
    a.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const active = matches.length ? Math.min(index, matches.length - 1) : 0;
  const choice = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    choice.current?.scrollIntoView({ block: "nearest" });
  }, [active, query]);
  function choose(action: Command) {
    close();
    action.run();
  }
  const title = t("Find a section, file or action", "搜索章节、文件或操作");
  return (
    <section className="palette" role="dialog" aria-label={title}>
      <input
        autoFocus
        placeholder={title}
        aria-label={title}
        role="combobox"
        aria-expanded="true"
        aria-controls="commands"
        aria-activedescendant={matches.length ? "cmd-" + active : undefined}
        value={query}
        onChange={(e) => {
          filter(e.target.value);
          set(0);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || !matches.length) return;
          if (e.key === "Enter") choose(matches[active]);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            set((active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
          }
        }}
      />
      <div id="commands" role="listbox" aria-label={title}>
        {matches.map((a, i) => (
          <button
            key={i}
            id={"cmd-" + i}
            role="option"
            aria-selected={i === active}
            ref={i === active ? choice : null}
            onClick={() => choose(a)}
          >
            {a.label}
          </button>
        ))}
      </div>
      {!matches.length && (
        <p role="status">{t("No matching file, section or command", "没有匹配的文件、章节或命令")}</p>
      )}
      <button onClick={close}>
        <X />
        Esc
      </button>
    </section>
  );
}
