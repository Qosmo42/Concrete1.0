"use node";

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  BaseLlm,
  InMemoryRunner,
  LlmAgent,
  isFinalResponse,
  type LlmRequest,
  type LlmResponse,
} from "@google/adk";
import { getServiceToken } from "convex/server";
import { z } from "zod";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import {
  context,
  fitNext,
  fixture,
  groupLines,
  instruction,
  parseTurn,
  type Group,
  type Role,
  type Turn,
} from "./lyrics";
import { localEndpoint, requireRoute, type Route } from "./routes";
import { requireLocal } from "./studio";
import { readingsFor, ticket } from "./workshop";
import { packFolder } from "./singer";
import type { Profile } from "./profiles";

const execute = promisify(execFile);
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const responseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().min(1).max(30000) }),
      }),
    )
    .min(1),
  usage: z
    .object({
      total_tokens: z.number().nonnegative().optional(),
      cost_usd: z.number().nonnegative().optional(),
    })
    .optional(),
});

// One ADK turn per Convex claim. No chat history, tool loop or model-controlled transfers.
class LyricModel extends BaseLlm {
  tokens?: number;
  usd?: number;
  constructor(
    private route: Route,
    readonly profile: Profile,
    private role: Turn,
    private groups: Group[],
    private active: () => Promise<boolean>,
  ) {
    super({ model: route.model });
  }
  async *generateContentAsync(
    request: LlmRequest,
  ): AsyncGenerator<LlmResponse> {
    const system = request.config?.systemInstruction;
    const user = request.contents[0]?.parts?.[0]?.text;
    if (typeof system !== "string" || !user) throw new Error("Missing brief");
    requireRoute(this.route);
    let text: string;
    if (this.route.provider === "fixture")
      text = JSON.stringify(fixture(this.role, this.groups, this.profile));
    else {
      const gateway = this.route.provider === "gateway";
      const endpoint = gateway
        ? "https://ai-gateway.convex.dev/v1/chat/completions"
        : localEndpoint();
      const headers = new Headers({ "Content-Type": "application/json" });
      if (gateway)
        headers.set(
          "Authorization",
          "Bearer " + (await getServiceToken("ai-gateway")),
        );
      if (!endpoint || !(await this.active())) throw new Error("Expired claim");
      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(105000),
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          response_format: { type: "json_object" },
          ...(gateway
            ? { max_completion_tokens: 4096 }
            : { max_tokens: 3072, temperature: 0.65 }),
        }),
      });
      if (!response.ok) throw new Error("Model unavailable");
      const payload = responseSchema.parse(await response.json());
      this.tokens = payload.usage?.total_tokens;
      this.usd = payload.usage?.cost_usd;
      text = payload.choices[0].message.content;
    }
    yield { content: { role: "model", parts: [{ text }] }, turnComplete: true };
  }
  async connect(): Promise<never> {
    throw new Error("Streaming is disabled");
  }
}

async function turn(
  role: Turn,
  model: LyricModel,
  prompt: string,
  repair: boolean,
) {
  const agent = new LlmAgent({
    name: role,
    instruction: () => instruction(role, model.profile, repair),
    model,
  });
  const appName = "bakaraoke";
  const runner = new InMemoryRunner({ agent, appName });
  const userId = "studio";
  try {
    const session = await runner.sessionService.createSession({
      appName,
      userId,
    });
    for await (const event of runner.runAsync({
      userId,
      sessionId: session.id,
      newMessage: { role: "user", parts: [{ text: prompt }] },
      runConfig: { maxLlmCalls: 1 },
    })) {
      if (event.author !== role || !isFinalResponse(event)) continue;
      const output = event.content?.parts?.find(
        (p) => p.text && !p.thought,
      )?.text;
      if (output) return output;
    }
    throw new Error("Missing final answer");
  } finally {
    await runner.close();
  }
}

function python(root: string, script: string, args: string[], input: unknown) {
  const process = execute(
    join(root, "tmp/voicevox/.venv/bin/python"),
    [join(root, "workers/audio", script), ...args],
    { timeout: 120000 },
  );
  process.child.stdin
    ?.on("error", () => {
      /* execFile reports an early worker exit. */
    })
    .end(JSON.stringify(input));
  return process;
}

async function direct(root: string, score: string, groups: Group[]) {
  const items = groups.flatMap((g) =>
    g.choices
      .filter((c) => c.cost === undefined)
      .map((c) => ({ indices: g.indices, reading: c.reading })),
  );
  const { stdout } = await python(root, "director.py", [score], items);
  const results = z
    .array(
      z.union([
        z.object({ reason: z.string() }),
        z.object({ romaji: z.string(), cost: z.number() }),
      ]),
    )
    .length(items.length)
    .parse(JSON.parse(stdout));
  let index = 0;
  for (const g of groups) {
    g.choices = g.choices.filter((c) => {
      if (c.cost !== undefined) return true;
      const result = results[index++];
      if ("reason" in result) {
        g.feedback = result.reason;
        return false;
      }
      Object.assign(c, result);
      return true;
    });
    if (g.choices.length) delete g.feedback;
    else g.feedback ??= "Use a different reading of " + g.target + " mora";
  }
  return results.filter((r) => "reason" in r).length;
}

export const run = internalAction({
  args: ticket,
  handler: async (ctx, args): Promise<void> => {
    requireLocal();
    const claim = await ctx.runMutation(internal.workshop.claim, args);
    if (!claim) return;
    const { root, cache, assets, stem } = claim;
    const run: Doc<"runs"> = claim.run;
    const { role } = run;
    let model: LyricModel | undefined;
    let error = "Could not load the score";
    let scratch: string | undefined;
    async function restore(id: Id<"_storage">, path: string) {
      const file = await ctx.storage.get(id);
      if (!file) throw new Error("Missing stored input");
      await writeFile(path, new Uint8Array(await file.arrayBuffer()));
    }
    try {
      if (
        assets &&
        (role === "producer" || role === "director" || role === "singer")
      ) {
        error =
          "Could not restore the stored score. Check the arrangement files.";
        scratch = await mkdtemp(join(tmpdir(), "bakaraoke-"));
        await restore(assets.score, join(scratch, "score.json"));
      }
      const folder = scratch ?? packFolder(root, claim.edition);
      const score = join(folder, "score.json");
      if (role === "singer") {
        const runs = join(root, "tmp/studio/renders", run.studio);
        const out = scratch
          ? join(scratch, "output")
          : join(runs, run._id + "-" + args.step);
        let previous = cache ? join(runs, cache, "vocal.npy") : undefined;
        if (assets) {
          error = "Could not restore the stored backing or vocal.";
          await restore(assets.backing, join(folder, "backing.wav"));
          if (stem) {
            previous = join(folder, "vocal.npy");
            await restore(stem.file, previous);
            await writeFile(
              join(folder, "readings.json"),
              JSON.stringify(stem.readings),
            );
          }
        }
        error = "VOICEVOX failed. Check the score and singer.";
        await python(
          root,
          "render.py",
          [
            folder,
            "--out",
            out,
            "--draft",
            ...(run.singer !== undefined
              ? ["--singer", String(run.singer)]
              : []),
            ...(run.knobs ? ["--knobs", JSON.stringify(run.knobs)] : []),
            ...(previous ? ["--vocal", previous] : []),
          ],
          readingsFor(run),
        );
        error = "Could not save the rendered audio.";
        const store = async (name: string, type: string) =>
          ctx.storage.store(
            new Blob([new Uint8Array(await readFile(join(out, name)))], {
              type,
            }),
          );
        const file = await store("draft.mp3", "audio/mpeg");
        let vocal: Id<"_storage"> | undefined;
        try {
          if (assets)
            vocal = await store("vocal.npy", "application/octet-stream");
          await ctx.runMutation(internal.workshop.finish, {
            ...args,
            file,
            vocal,
          });
        } catch (cause) {
          await ctx.storage.delete(file);
          if (vocal) await ctx.storage.delete(vocal);
          throw cause;
        }
        return;
      }
      const fromScore = run.kind === "edit" && !run.groups.length;
      if (fromScore || (role === "producer" && run.focus === undefined)) {
        const data = JSON.parse(await readFile(score, "utf8"));
        const counts = data.lines.map(
          (line: { notes: unknown[] }) => line.notes.length,
        );
        if (counts.length !== run.sources.length)
          throw new Error("Score changed");
        run.groups = groupLines(run.sources, counts, run.groups);
        if (fromScore) {
          for (const group of run.groups) {
            const line = data.lines[group.indices[0]];
            const reading = line.notes
              .map((note: { kana: string }) => note.kana)
              .join("");
            group.choices = [
              { ja: line.ja, reading, en: line.en, writer: "manual" },
            ];
          }
        }
      }
      const active = run.groups.filter((g) => g.active);
      if (role === "producer") {
        for (const group of active) group.origin = run.route;
        const extended = run.groups.filter(
          (g) => g.locked && g.choices.some((c) => c.cost === undefined),
        );
        if (extended.length) {
          error =
            "A locked hook does not fit its new occurrence. Unlock the hook and try again.";
          const picks = extended.map((g) => g.choices[g.pick]);
          await direct(root, score, extended);
          extended.forEach((g, i) => {
            g.pick = g.choices.indexOf(picks[i]);
            if (g.pick < 0) throw new Error("Locked pick rejected");
          });
        }
      }
      let next: Role;
      let detail: string;
      if (!active.length) {
        next = "singer";
        detail = "Reused locked hooks";
      } else if (role === "director") {
        error = "Could not check readings against the local score";
        const rejected = await direct(root, score, active);
        const missing = active
          .filter((g) => !g.choices.length)
          .map((g) => "#" + (g.indices[0] + 1) + " " + g.feedback);
        detail =
          rejected +
          " rejected" +
          (missing.length
            ? " · Rewrite " + missing.join("; ")
            : " · All phrases fit");
        error = "No fit after two rewrites: " + missing.join("; ");
        if (run.kind === "edit") {
          if (missing.length) {
            error = "Check the reading on line " + missing.join("; ");
            throw new Error(error);
          }
          next = "singer";
        } else {
          const handoff = fitNext(active, run.repair);
          next = handoff.role;
          run.repair = handoff.repair;
        }
      } else {
        const groups =
          role === "producer"
            ? run.groups
            : run.repair && role !== "editor"
              ? active.filter((g) => !g.choices.length)
              : active;
        model = new LyricModel(
          run.route,
          run.profile ?? "literal",
          role,
          groups,
          () => ctx.runQuery(internal.workshop.active, args),
        );
        error = "No response. Check the configured model.";
        const output = await turn(
          role,
          model,
          context(role, groups, run.brief),
          groups.every((g) => !!g.feedback),
        );
        error =
          "Invalid answer. Expected one JSON response matching the requested lines.";
        const brief = parseTurn(role, output, groups);
        if (brief) run.brief = brief;
        const after = {
          producer: "literal",
          literal: "keigo",
          keigo: "phonetic",
          phonetic: "director",
          editor: "singer",
        } as const;
        next = run.repair && role !== "editor" ? "director" : after[role];
        detail =
          role === "producer"
            ? count(
                groups.filter((g) => g.indices.length > 1).length,
                "recurring hook",
              )
            : role === "editor"
              ? count(groups.length, "selection")
              : (run.repair ? "Rewrote " : "Wrote ") +
                count(groups.length, "phrase");
      }
      await ctx.runMutation(internal.workshop.finish, {
        ...args,
        tokens: model?.tokens,
        usd: model?.usd,
        result: {
          next,
          groups: run.groups,
          brief: run.brief,
          repair: run.repair,
          detail,
        },
      });
    } catch {
      await ctx.runMutation(internal.workshop.finish, {
        ...args,
        error,
        tokens: model?.tokens,
        usd: model?.usd,
      });
    } finally {
      if (scratch) await rm(scratch, { recursive: true, force: true });
    }
  },
});
