import { randomUUID } from "node:crypto";
import { z } from "zod";
import { read, sample, safe, questions, tasks, categories } from "./src/engine";
import type { Item } from "./src/engine";
import { vault } from "./vault";
import { review } from "./api/review";
const item = z
  .object({
    id: z.string().min(1).max(200),
    area: z.enum(categories),
    title: z.string().max(200),
    quote: z.string().max(6000),
    at: z.number().int(),
    status: z.enum(["Confirmed", "Unclear", "Missing"]),
    text: z.string().max(6000),
    question: z.string().max(12000),
    idea: z.string().max(6000).optional(),
    asked: z.boolean().optional(),
    reply: z.boolean().optional(),
    match: z.string().optional(),
  })
  .strict();
const project = z
  .object({
    name: z.string().trim().min(1).max(70),
    source: z.string().max(6000),
    mode: z.enum(["Limited review", "AI assisted"]),
    items: z.array(item).max(2500),
    omit: z.array(z.string()),
    pending: z.array(item).max(2500),
    done: z.array(z.string()),
  })
  .strict();
type Project = z.infer<typeof project>;

function describe(old: Project, next: Project) {
  if (old.name !== next.name) return "Renamed the project to " + next.name;
  if (JSON.stringify(old.done) !== JSON.stringify(next.done)) {
    const dif = tasks(next.items).filter(
      (t) => old.done.includes(t.id) !== next.done.includes(t.id),
    );
    return (
      (next.done.length > old.done.length ? "Completed " : "Reopened ") +
      (dif.length === 1 ? dif[0].text : dif.length + " checklist items")
    );
  }
  if (old.pending.length > next.pending.length)
    return next.items.some((i) => old.pending.some((p) => p.id === i.id))
      ? "Reviewed and applied a client reply"
      : "Skipped a proposed change";
  if (next.pending.length > old.pending.length)
    return "Added replies for review";
  if (JSON.stringify(old.omit) !== JSON.stringify(next.omit))
    return "Updated questions for the client";
  const changed = next.items.find(
    (i) =>
      JSON.stringify(i) !==
      JSON.stringify(old.items.find((x) => x.id === i.id)),
  );
  return changed ? "Updated " + changed.title : "Updated the brief";
}

type Entry = {
  time: number;
  action: string;
  detail: string;
  value: Project;
  completed: boolean;
};
type RecordData = { id: string; client: string; history: Entry[] };
const note = z.object({
  action: z.string().min(1).max(180),
  detail: z.string().max(100000),
});
function make(client: string, value: Project): RecordData {
  return {
    id: randomUUID(),
    client,
    history: [
      {
        time: Date.now(),
        action: "Created project",
        detail: value.source,
        value,
        completed: false,
      },
    ],
  };
}
function view(r: RecordData) {
  const e = r.history.at(-1)!;
  return {
    id: r.id,
    client: r.client,
    revision: r.history.length,
    completed: e.completed,
    project: e.value,
  };
}
export function createWorkspace(root: string) {
  const disk = vault<RecordData[]>(root, () => [
    make("Crumb & Co.", {
      name: "Bakery website",
      source: sample,
      mode: "Limited review",
      items: read(sample),
      pending: [],
      omit: [],
      done: [],
    }),
  ]);
  async function handle(
    action: string,
    body: any = {},
  ): Promise<{ code: number; data?: any }> {
    const ok = (data: any) => ({ code: 200, data });
    if (action === "review") {
      const { code, points } = await review(body, "localhost");
      return { code, data: { points } };
    }
    if (action === "list")
      return ok(
        disk.data
          .map((r) => {
            const { project: p, ...info } = view(r),
              work = tasks(p.items);
            return {
              ...info,
              name: p.name,
              updated: r.history.at(-1)!.time,
              created: r.history[0].time,
              open: questions(p.items).length,
              focus: questions(p.items)[0]?.question,
              pending: p.pending.length,
              total: work.length,
              done: work.filter((t) => p.done.includes(t.id)).length,
              sample: p.source === sample,
            };
          })
          .sort((a, b) => b.updated - a.updated),
      );
    if (action === "create") {
      const input = z
        .object({ client: z.string().trim().min(1).max(90), value: project })
        .safeParse(body);
      if (!input.success || input.data.value.source.trim().length < 3)
        return { code: 400 };
      const r = make(input.data.client, input.data.value);
      disk.commit([...disk.data, r]);
      return ok(view(r));
    }
    const r = disk.data.find((p) => p.id === body?.id);
    if (!r) return { code: 404 };
    if (action === "open")
      return ok({
        ...view(r),
        lastQuestions:
          r.history
            .slice()
            .reverse()
            .find((e) =>
              ["Copied questions", "Copied questions for WhatsApp"].includes(
                e.action,
              ),
            )?.detail || "",
      });
    if (action === "history")
      return ok(
        r.history.map((e, index) => ({ ...e, number: index + 1 })).reverse(),
      );
    if (action !== "save") return { code: 404 };
    if (body.revision !== r.history.length) return { code: 409 };
    const old = r.history.at(-1)!;
    const input = z
      .object({ value: project, completed: z.boolean(), event: note.nullish() })
      .safeParse(body);
    if (!input.success || input.data.value.source !== old.value.source)
      return { code: 400 };
    const { value, event, completed } = input.data;
    const actionLabel =
      completed !== old.completed
        ? completed
          ? "Completed project"
          : "Reopened project"
        : describe(old.value, value);
    const next = {
      ...r,
      history: [
        ...r.history,
        {
          value,
          time: Date.now(),
          action: event?.action || actionLabel,
          detail: event?.detail || "",
          completed,
        },
      ],
    };
    disk.commit(disk.data.map((x) => (x === r ? next : x)));
    return ok({ revision: next.history.length });
  }
  return { handle, close: disk.close };
}
