import { useEffect, useState, useRef } from "react";

import { Input } from "@ui-sdk/react/input";
import { Button } from "@ui-sdk/react/button";
import { Tabs, TabsList, TabsTab, TabsPanel } from "@ui-sdk/react/tabs";
import {
  Accordion,
  AccordionItem,
  AccordionHeader,
  AccordionTrigger,
  AccordionPanel,
} from "@ui-sdk/react/accordion";
import { Toggle } from "@ui-sdk/react/toggle";

import {
  ArrowDown,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  GitCommitHorizontal,
  Layers,
  Map as MapIcon,
  Moon,
  ScanSearch,
  Sun,
  Terminal,
  Waypoints,
} from "lucide-react";
import { Studies } from "./Studies";
import samples from "./examples.json";
import {
  ArrowRight,
  ArrowLeft,
  Database,
  GitFork,
  FileCode2,
  ShieldCheck,
  BookOpen,
  CornerDownLeft,
  ChevronRight,
} from "lucide-react";
import { Terrain } from "./Terrain";

declare const __RELEASES__: {
  tag: string;
  sha: string;
  date: string;
  title: string;
  notes: string[];
}[];
const releases = __RELEASES__;
const repo = "https://github.com/internet-kid/CodeAtlas";
const examples = [
  {
    id: "context",
    label: "Context",
    icon: Layers,
    cmd: 'npx codeatlas context "useAuth" --tokens 500',
    code: `// src/hooks/useAuth.ts:4
export function useAuth() {
  const session = useContext(AuthContext)
  return session.user
}`,
  },
  {
    id: "map",
    label: "Map",
    icon: MapIcon,
    cmd: "npx codeatlas map",
    code: `[
  {
    "file": "src/hooks/useAuth.ts",
    "exports": ["useAuth"],
    "dependencies": ["src/auth/context.ts"]
  }
]`,
  },
  {
    id: "search",
    label: "Search",
    icon: ScanSearch,
    cmd: 'npx codeatlas search "useAuth"',
    code: `[
  {
    "file": "src/hooks/useAuth.ts",
    "score": 22,
    "hits": [{ "name": "useAuth", "line": 4, "end": 7, "score": 5 }]
  }
]`,
  },
  {
    id: "impact",
    label: "Impact",
    icon: Waypoints,
    cmd: "npx codeatlas impact src/hooks/useAuth.ts",
    code: `[
  "src/components/AccountMenu.tsx",
  "src/pages/Profile.tsx",
  "src/App.tsx"
]`,
  },
];
function CopyCommand({ value, label }: { value: string; label: string }) {
  const [state, set] = useState("idle");
  useEffect(() => {
    if (state !== "idle") {
      const id = setTimeout(() => set("idle"), 2000);
      return () => clearTimeout(id);
    }
  }, [state]);
  return (
    <Button
      className="copy"
      aria-label={"Copy " + label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          set("copied");
        } catch {
          set("failed");
        }
      }}
    >
      {state === "copied" ? <Check /> : <Copy />}
      <span aria-live="polite">
        {state === "copied"
          ? "Copied"
          : state === "failed"
            ? "Copy unavailable"
            : ""}
      </span>
    </Button>
  );
}
function Brand() {
  return (
    <a className="brand" href="/">
      <img alt="" src="/mark.svg" />
      CodeAtlas
    </a>
  );
}
function Syntax({ code }: { code: string }) {
  const parts = code.split(
    /(\/\/[^\n]*|"[^"]*"|\b(?:export|const|function|return|useAuth|useContext)\b)/g,
  );
  let offset = 0;
  return (
    <code>
      {parts.filter(Boolean).map((s) => {
        const start = offset;
        offset += s.length;
        return (
          <span
            key={start}
            className={
              s.startsWith("//")
                ? "comment"
                : s.startsWith('"')
                  ? "string"
                  : s.startsWith("use")
                    ? "call"
                    : /^(export|const|function|return)$/.test(s)
                      ? "keyword"
                      : ""
            }
          >
            {s}
          </span>
        );
      })}
    </code>
  );
}
function Examples() {
  return (
    <section id="reference" aria-label="Command examples">
      <Tabs defaultValue="context" className="terminal">
        <div className="bar">
          <TabsList aria-label="CLI examples">
            {examples.map(({ id, icon: Icon, label }) => (
              <TabsTab key={id} value={id}>
                <Icon />
                {label}
              </TabsTab>
            ))}
          </TabsList>
          <span className="terminal-label">
            <Terminal /> CLI EXAMPLES
          </span>
        </div>
        {examples.map(({ id, cmd, code, label }) => (
          <TabsPanel value={id} key={id}>
            <div className="cmd">
              <code>
                <b>$</b> {cmd}
              </code>
              <CopyCommand value={cmd} label={label + " command"} />
            </div>
            <pre>
              <Syntax code={code} />
            </pre>
          </TabsPanel>
        ))}
      </Tabs>
    </section>
  );
}
const install = [
  {
    label: "CLI",
    description:
      "Install the CLI in your project with Node.js 24 or later. The first query builds a local index.",
    cmd: `npm install -D @internet-kid/codeatlas
npx codeatlas "validate email before submitting a form"`,
  },
  {
    label: "Agents",
    description:
      "After installing the CLI, connect Codex, Claude Code and Cursor. Agents start a local daemon on demand. It exits after five idle minutes. If the sandbox blocks socket creation, the daemon can exchange requests through private files in .codeatlas.",
    cmd: `npx codeatlas setup --agents all
npx codeatlas edit "fix article pagination" --auto-daemon`,
  },
  {
    label: "MCP",
    description:
      "Build the optional MCP server from source and connect it to Codex.",
    cmd: `git clone --branch v0.5.1 ${repo}.git
cd CodeAtlas
npm ci
npm run build
codex mcp add codeatlas -- "$(command -v node)" "$PWD/dist/cli.js" mcp`,
  },
  {
    label: "Embeddings",
    description:
      "Build the optional embeddings package from source and download the local E5 model once. Queries run offline.",
    cmd: `git clone --branch v0.5.1 ${repo}.git
cd CodeAtlas
npm ci
npm run build
npm run models
node dist/cli.js search "validate email" --mode hybrid`,
  },
];
function QuickStart() {
  return (
    <section id="quickstart" className="split">
      <div>
        <h2>Quickstart</h2>
        <p>
          Start with the CLI. Add an MCP server or local embeddings when you
          need them.
        </p>
        <a className="inline" href="/docs/quickstart/">
          Read the docs <ArrowUpRight />
        </a>
      </div>
      <Tabs defaultValue="CLI" className="setup">
        <TabsList aria-label="Setup instructions">
          {install.map(({ label }) => (
            <TabsTab key={label} value={label}>
              {label}
            </TabsTab>
          ))}
        </TabsList>
        {install.map(({ label, description, cmd }) => (
          <TabsPanel key={label} value={label}>
            <p>{description}</p>
            <div className="block">
              <pre>
                <code>{cmd}</code>
              </pre>
              <CopyCommand value={cmd} label={label + " setup"} />
            </div>
          </TabsPanel>
        ))}
      </Tabs>
    </section>
  );
}
function Changelog() {
  return (
    <section id="changelog" className="split">
      <div>
        <h2>Changelog</h2>
        <p>Release notes from the Git history.</p>
        <a className="inline" href={repo + "/tags"}>
          All tags <ArrowUpRight />
        </a>
      </div>
      <Accordion
        aria-label="Release notes"
        defaultValue={[releases[0].tag]}
        multiple
      >
        {releases.map(({ tag, sha, title, date, notes }) => (
          <AccordionItem key={tag} value={tag}>
            <AccordionHeader>
              <AccordionTrigger>
                {tag}
                <time dateTime={date}>{date || "Unreleased"}</time>
                <ChevronDown />
              </AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel>
              <h3>{title}</h3>
              {notes.length > 0 && (
                <ul>
                  {notes.map((note, index) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              )}
              {sha && (
                <a className="inline" href={"/changelog/" + tag + "/"}>
                  Release notes <ArrowRight />
                </a>
              )}
              {sha && (
                <a href={repo + "/commit/" + sha} className="inline">
                  <GitCommitHorizontal />
                  {sha.slice(0, 7)}
                  <ArrowUpRight />
                </a>
              )}
            </AccordionPanel>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
type Page = { title: string; description: string; html?: string };
declare const __PAGES__: Record<string, Page>;
const docs = __PAGES__;
const npm = "https://www.npmjs.com/package/@internet-kid/codeatlas";
const agents = [
  ["codex", "Codex"],
  ["claude-code", "Claude Code"],
  ["cursor", "Cursor"],
];
export const routes: Record<string, Page> = {
  "/": {
    title: "CodeAtlas — Local code search for AI coding agents",
    description:
      "Find the right JavaScript and TypeScript context for Codex, Claude Code and Cursor. Trace dependencies and limit tokens with a local CLI.",
  },
  "/benchmarks/": {
    title: "AI coding agent benchmarks",
    description:
      "Compare token usage, session time and change quality with CodeAtlas, CodeGraph and GitNexus on real React applications.",
  },
  "/changelog/": {
    title: "Changelog",
    description:
      "Explore CodeAtlas CLI releases, setup changes and search improvements from Git tags.",
  },
  ...Object.fromEntries(
    releases
      .filter((r) => r.sha)
      .map((r) => [
        "/changelog/" + r.tag + "/",
        {
          title: r.tag + " · " + r.title,
          description: r.notes.join(" ").slice(0, 158),
        },
      ]),
  ),
  ...docs,
};
const commands = [
  ["npm", "npm install -D @internet-kid/codeatlas"],
  ["pnpm", "pnpm add -D @internet-kid/codeatlas"],
  ["yarn", "yarn add -D @internet-kid/codeatlas"],
];
function Install() {
  return (
    <Tabs className="installer" defaultValue="npm">
      <TabsList aria-label="Package manager">
        {commands.map(([name]) => (
          <TabsTab key={name} value={name}>
            {name}
          </TabsTab>
        ))}
      </TabsList>
      {commands.map(([name, cmd]) => (
        <TabsPanel value={name} key={name}>
          <span aria-hidden="true">$</span>
          <code>{cmd}</code>
          <CopyCommand value={cmd} label={name + " install"} />
        </TabsPanel>
      ))}
    </Tabs>
  );
}
function editCommand(sample: (typeof samples)[number]) {
  return `npx codeatlas edit "${sample.query}" --tokens 600`;
}

// Only the bundled examples are available. No shell or network access.
function SampleTerminal({
  id,
  pick,
  showMap,
  inputRef,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  id: number;
  pick: (index: number) => void;
  showMap: () => void;
}) {
  const sample = samples[id];
  const [input, setInput] = useState("");
  const [last, setLast] = useState("");
  const [mode, setMode] = useState<
    "edit" | "dependencies" | "source" | "help" | "unknown"
  >("edit");
  const help = [
    "Sample commands",
    "edit          Show the selected context",
    "dependencies  List imported files",
    "source        Read the sample code",
    "map           Open the dependency map",
    ...samples.map((s, i) => `${i + 1}             ${s.query}`),
  ].join("\n");
  function run() {
    const raw = input.trim();
    if (!raw) return;
    const cmd = raw.toLowerCase().replace(/^(?:npx\s+)?codeatlas\s+/, "");
    setInput("");
    setLast(raw);
    const index = samples.findIndex((s, i) =>
      [
        String(i + 1),
        s.query.toLowerCase(),
        s.label.toLowerCase(),
        editCommand(s).replace("npx codeatlas ", "").toLowerCase(),
        `edit "${s.query.toLowerCase()}"`,
      ].includes(cmd),
    );
    if (index >= 0) {
      pick(index);
      requestAnimationFrame(() => inputRef.current?.focus());
      setMode("edit");
      return;
    }
    if (cmd === "map") {
      showMap();
      return;
    }
    if (cmd === "dependencies " + sample.files[0].toLowerCase())
      setMode("dependencies");
    else if (
      cmd === "edit" ||
      cmd === "dependencies" ||
      cmd === "source" ||
      cmd === "help"
    )
      setMode(cmd);
    else setMode("unknown");
  }
  const [command, output] = {
    edit: [editCommand(sample), sample.context],
    dependencies: [
      "npx codeatlas dependencies " + sample.files[0],
      JSON.stringify(sample.dependencies, null, 2),
    ],
    source: ["source", sample.source],
    help: ["help", help],
    unknown: [
      last,
      "Unknown sample command. Try help, map or a task number.\n\n" + help,
    ],
  }[mode];
  return (
    <div className="shell">
      <div className="cmd">
        <code>
          <b>$</b> {command}
        </code>
        {(mode === "edit" || mode === "dependencies") && (
          <CopyCommand value={command} label="terminal command" />
        )}
      </div>
      <pre
        key={command}
        tabIndex={0}
        aria-label="Sample output"
        aria-live="polite"
      >
        <Syntax code={output} />
      </pre>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <span aria-hidden="true">$</span>
        <Input
          ref={inputRef}
          aria-label="Sample command"
          placeholder="Try help, source or 1–3"
          maxLength={120}
          value={input}
          onValueChange={setInput}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setInput(last || command);
            }
          }}
        />
        <Button
          type="submit"
          disabled={!input.trim()}
          aria-label="Run sample command"
        >
          <CornerDownLeft />
        </Button>
      </form>
    </div>
  );
}

function Home({ dark }: { dark: boolean }) {
  const [id, pick] = useState(0);
  const [view, setView] = useState("map");
  const inputRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<HTMLButtonElement>(null);
  function openView(next: "map" | "terminal") {
    setView(next);
    requestAnimationFrame(() =>
      (next === "map" ? mapRef : inputRef).current?.focus(),
    );
  }
  const sample = samples[id];
  const views = [
    ["Context", sample.context],
    ["Dependencies", JSON.stringify(sample.dependencies, null, 2)],
    ["Source", sample.source],
  ];
  return (
    <>
      <section className="hero">
        <div className="intro">
          <a href="/changelog/" className="release">
            <i />
            {releases[0].tag}{" "}
            <span>{releases[0].sha ? "Release notes" : "Preview"}</span>
            <ChevronRight />
          </a>
          <h1>
            Find the code
            <br />
            behind a <em>task</em>
          </h1>
          <p>
            Describe a change in your JavaScript or TypeScript project.
            CodeAtlas finds the relevant lines for your agent within a token
            budget.
          </p>
          <Install />
          <div className="actions">
            <a href="/docs/quickstart/" className="primary">
              Get started <ArrowRight />
            </a>
            <Button className="inline" onClick={() => openView("terminal")}>
              <Terminal />
              Try terminal
            </Button>
          </div>
        </div>
        <div className="figure">
          <Tabs
            className="preview"
            value={view}
            onValueChange={(v) => v && setView(v)}
          >
            <div className="preview-bar">
              <TabsList aria-label="Task preview">
                <TabsTab value="map" ref={mapRef}>
                  <MapIcon />
                  Dependency map
                </TabsTab>
                <TabsTab value="terminal">
                  <Terminal />
                  Terminal
                </TabsTab>
              </TabsList>
              <span>
                {view === "map"
                  ? sample.files.length + " files"
                  : sample.tokens + " / 600 tokens"}
              </span>
            </div>
            <TabsPanel className="map-panel" value="map">
              <Terrain dark={dark} files={sample.files} active={id} />
              <span className="sr-only">
                Import chain: {sample.files.join(" → ")}
              </span>
            </TabsPanel>
            <TabsPanel value="terminal">
              <SampleTerminal
                key={id}
                id={id}
                pick={pick}
                inputRef={inputRef}
                showMap={() => openView("map")}
              />
            </TabsPanel>
          </Tabs>
          <div className="map-control">
            <Button
              aria-label="Previous task"
              onClick={() => pick((id + samples.length - 1) % samples.length)}
            >
              <ArrowLeft />
            </Button>
            <span aria-live="polite">
              <b>
                {id + 1}/{samples.length}
              </b>{" "}
              {sample.query}
            </span>
            <Button
              aria-label="Next task"
              onClick={() => pick((id + 1) % samples.length)}
            >
              <ArrowRight />
            </Button>
          </div>
        </div>
      </section>
      <div className="agent-row">
        <span className="kicker">Works with</span>
        {agents.map(([slug, name]) => (
          <a href={"/integrations/" + slug + "/"} key={slug}>
            <img alt="" src={"/icons/" + slug.split("-")[0] + ".svg"} />
            {name}
            <ArrowUpRight />
          </a>
        ))}
        <a className="inline" href="/docs/privacy/">
          <ShieldCheck /> Local indexing
        </a>
      </div>
      <section className="lab" id="commands">
        <div className="lab-heading">
          <div>
            <div className="kicker">Interactive demo</div>
            <h2>From task to code</h2>
          </div>
          <p>
            Recorded CLI output from a{" "}
            <a href={repo + "/tree/master/website/example"}>
              sample React project ↗
            </a>
          </p>
        </div>
        <Tabs
          className="terminal"
          value={sample.label}
          onValueChange={(v) => {
            const i = samples.findIndex((s) => s.label === v);
            if (i >= 0) pick(i);
          }}
        >
          <div className="bar">
            <TabsList aria-label="Sample task">
              {samples.map((s) => (
                <TabsTab key={s.label} value={s.label}>
                  {s.label}
                </TabsTab>
              ))}
            </TabsList>
            <span className="terminal-label">
              <Terminal /> CodeAtlas CLI
            </span>
          </div>
          {samples.map((s) => (
            <TabsPanel value={s.label} key={s.label}>
              <div className="cmd">
                <code>
                  <b>$</b> {editCommand(s)}
                </code>
                <CopyCommand label="demo query" value={editCommand(s)} />
              </div>
              <div className="console">
                <div className="files">
                  <div className="kicker">Import chain</div>
                  {s.files.map((file, i) => (
                    <div key={file}>
                      <small>{i + 1}</small>
                      {file}
                    </div>
                  ))}
                  <div className="budget">
                    {s.tokens} / 600 tokens
                    <meter
                      min={0}
                      max={600}
                      value={s.tokens}
                      aria-label="Context tokens"
                    />
                  </div>
                </div>
                <Tabs defaultValue="Context" className="code-pane">
                  <TabsList aria-label="Demo output">
                    {views.map(([name]) => (
                      <TabsTab value={name} key={name}>
                        {name}
                      </TabsTab>
                    ))}
                  </TabsList>
                  {views.map(([name, output]) => (
                    <TabsPanel key={name} value={name}>
                      <pre tabIndex={0}>
                        <Syntax code={output} />
                      </pre>
                    </TabsPanel>
                  ))}
                </Tabs>
              </div>
            </TabsPanel>
          ))}
        </Tabs>
      </section>
      <section className="steps">
        <h2>How it works</h2>
        <div className="triptych">
          {[
            [
              Database,
              "Index locally",
              "CodeAtlas parses JS and TS into a local SQLite index. Later queries refresh changed files.",
              "configuration",
            ],
            [
              GitFork,
              "Follow the change",
              "Search by task, symbol or path. Follow imports, JSX handlers and references across files.",
              "search",
            ],
            [
              FileCode2,
              "Set a token budget",
              "Choose a context limit and reuse a session to avoid sending unchanged lines twice.",
              "editing",
            ],
          ].map(([Icon, name, detail, page]) => (
            <a key={String(name)} href={"/docs/" + page + "/"}>
              <Icon />
              <h3>{String(name)}</h3>
              <p>{String(detail)}</p>
            </a>
          ))}
        </div>
      </section>
      <section className="findings">
        <div className="kicker">CodeAtlas 0.5.0 / Memos + Outline</div>
        <div className="figures">
          <div>
            <b>11.3%</b>fewer tokens
          </div>
          <div>
            <b>12.9%</b>less session time
          </div>
          <div>
            <b>8/8</b>changes passed
          </div>
        </div>
        <p>
          Compared with CodeGraph in two four-step Codex sessions per tool. Both
          passed all eight changes.{" "}
          <a href="/benchmarks/">See the test conditions ↗</a>
        </p>
      </section>
      <Studies />
      <QuickStart />
      <section className="split library">
        <div>
          <div className="kicker">Documentation</div>
          <h2>Local by default</h2>
          <p>
            The local CLI indexes and searches without an API key. A connected
            coding agent may send snippets to its provider.
          </p>
        </div>
        <div>
          {[
            "/docs/",
            "/docs/cli/",
            "/docs/api/",
            "/docs/privacy/",
            "/docs/extensions/",
          ].map((path) => (
            <a key={path} href={path}>
              <BookOpen />
              {docs[path].title}
              <ArrowRight />
            </a>
          ))}
        </div>
      </section>
      <Changelog />
    </>
  );
}
function Guide({ url, article }: { url: string; article?: string }) {
  const page = routes[url];
  const release = releases.find((r) => url === "/changelog/" + r.tag + "/");
  return (
    <div className="guide">
      <aside aria-label="Guide navigation">
        {["docs", "integrations", "comparisons"].map((group) => (
          <div key={group}>
            <div className="kicker">{group.toUpperCase()}</div>
            {Object.keys(docs)
              .filter((p) => p.startsWith("/" + group + "/"))
              .map((p) => (
                <a
                  key={p}
                  href={p}
                  aria-current={p === url ? "page" : undefined}
                >
                  {docs[p].title}
                </a>
              ))}
          </div>
        ))}
      </aside>
      <article>
        <a className="kicker" href="/">
          CODEATLAS / {url.split("/")[1].toUpperCase()}
        </a>
        <h1>{page?.title || "Page not found"}</h1>
        {release ? (
          <>
            <p>{release.date}</p>
            <ul>
              {release.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <a href={repo + "/tree/" + release.tag}>Browse this version ↗</a>
            <p>
              <a href="/changelog/">All releases</a>
            </p>
          </>
        ) : (
          <>
            <p className="lede">{page?.description}</p>
            <div
              className="prose"
              dangerouslySetInnerHTML={{ __html: article ?? page?.html ?? "" }}
            />
            {url === "/docs/cli/" && <Examples />}
            {url === "/docs/installation/" && <Install />}
          </>
        )}
      </article>
    </div>
  );
}
export function App({ url, article }: { url: string; article?: string }) {
  const [dark, setDark] = useState(false);
  useEffect(
    () => setDark(document.documentElement.dataset.theme === "dark"),
    [],
  );
  function theme(next: boolean) {
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try {
      localStorage.setItem("atlas-theme", next ? "dark" : "light");
    } catch {}
  }
  return (
    <div id="top">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header>
        <div className="wrap">
          <Brand />
          <nav aria-label="Main">
            <a href="/docs/">Docs</a>
            <a href="/#commands">Playground</a>
            <a href="/benchmarks/">Benchmarks</a>
            <a href="/changelog/">Changelog</a>
          </nav>
          <div className="tools">
            <a className="inline" href={repo}>
              <img alt="" src="/icons/github.svg" />
              GitHub <ArrowUpRight />
            </a>
            <Toggle
              aria-label="Dark theme"
              pressed={dark}
              onPressedChange={theme}
            >
              {dark ? <Sun /> : <Moon />}
            </Toggle>
          </div>
        </div>
      </header>
      <main id="main" className="wrap">
        {url === "/" ? (
          <Home dark={dark} />
        ) : url === "/benchmarks/" || url === "/changelog/" ? (
          <>
            <h1 className="page-title">{routes[url].title}</h1>
            {url === "/benchmarks/" ? <Studies full /> : <Changelog />}
          </>
        ) : (
          <Guide url={url} article={article} />
        )}
      </main>
      <footer className="wrap">
        <Brand />
        <div>
          <a href={repo}>GitHub</a>
          <a href={npm}>npm</a>
          <a href="/docs/privacy/">Privacy</a>
          <a href="/license/">MITNC-1.0</a>
          <a href="#top">Back to top ↑</a>
        </div>
      </footer>
    </div>
  );
}
