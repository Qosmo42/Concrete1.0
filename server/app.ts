import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { DEMO_FALLBACK_NOTE, applyEngine, runTurn } from "./agent.js";
import { SAMPLE_ESSAYS } from "./data/essays.js";
import { listRubricSummaries, getRubric } from "./data/rubrics.js";
import { getExperiment, runExperimentTurn, startExperiment } from "./experiment.js";
import { groqConfigured, activeGroqModel } from "./groqCoach.js";
import { LIMITS, takeChatTurn, takeExperiment, takeSession } from "./rateLimit.js";
import { createSession, getSession, resetSessionWork, submissionById, touch, upsertCustomSubmission } from "./sessions.js";
import { flushTraces } from "./trace.js";
import type { EngineMode } from "./types.js";

const RATE_LIMIT_DETAIL = "This desk has reached its grading limit for now. Wait a few minutes and try again.";

function isEngine(value: unknown): value is EngineMode {
  return value === "v1-buggy" || value === "v2-fixed";
}

function publicSession(session: ReturnType<typeof createSession>) {
  return {
    sessionId: session.id,
    engine: session.engine,
    requestedRubricId: session.requestedRubricId,
    activeSubmissionId: session.activeSubmissionId,
    submissions: Object.values(session.submissions).map((submission) => ({
      id: submission.id,
      title: submission.title,
      text: submission.text,
      revisionHash: submission.revisionHash,
      source: submission.source,
      draft: submission.draft ?? null,
    })),
    messages: session.messages,
    scorecard: session.scorecard,
    traces: session.traces,
  };
}

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "32kb" }));
  app.use((error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith("/api") && error instanceof SyntaxError) {
      res.status(400).json({ error: "invalid_json", detail: "Send a JSON body." });
      return;
    }
    next(error);
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      groq: groqConfigured(),
      sentry: Boolean(process.env.SENTRY_DSN?.trim()),
      model: groqConfigured() ? activeGroqModel() : "studio-coach",
      defaultEngine: "v2-fixed",
    });
  });

  app.get("/api/catalog", (_req, res) => {
    res.json({
      rubrics: listRubricSummaries(),
      essays: SAMPLE_ESSAYS.map((essay) => ({
        id: essay.id,
        draft: essay.draft,
        title: essay.title,
        student: essay.student,
        assignment: essay.assignment,
        text: essay.text,
      })),
      prompts: [
        "Grade my essay",
        "Why did I lose points on Evidence?",
        "Regrade with the stricter AP rubric",
        "Compare Draft v1 vs v2",
      ],
    });
  });

  app.post("/api/session", (req, res) => {
    if (!takeSession(req.ip ?? "unknown")) {
      res.status(429).json({
        error: "rate_limited",
        detail: "This desk has reached its session limit for now. Wait a few minutes and try again.",
      });
      return;
    }
    const engine = isEngine(req.body?.engine) ? req.body.engine : "v2-fixed";
    const session = createSession(engine);
    res.json(publicSession(session));
  });

  app.get("/api/session/:id", (req, res) => {
    const session = getSession(req.params.id);
    if (!session) {
      res.status(404).json({ error: "session_not_found" });
      return;
    }
    res.json(publicSession(session));
  });

  app.post("/api/chat", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId : "";
    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: "session_not_found" });
      return;
    }

    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!message || message.length > LIMITS.maxMessageChars) {
      res.status(400).json({ error: "invalid_message", detail: "Send a question between 1 and 1500 characters." });
      return;
    }

    if (typeof req.body?.essayText === "string" && req.body.essayText.trim().length > LIMITS.maxEssayChars) {
      res.status(400).json({ error: "essay_too_long", detail: "Keep the essay under 8000 characters." });
      return;
    }

    const allowance = takeChatTurn(req.ip ?? "unknown", session.id);
    if (!allowance.allowed) {
      res.status(429).json({ error: "rate_limited", detail: RATE_LIMIT_DETAIL });
      return;
    }

    if (isEngine(req.body?.engine) && req.body.engine !== session.engine) {
      applyEngine(session, req.body.engine);
      resetSessionWork(session);
    }

    if (typeof req.body?.rubricId === "string" && getRubric(req.body.rubricId)) {
      session.requestedRubricId = req.body.rubricId;
    }

    if (typeof req.body?.essayText === "string" && req.body.essayText.trim()) {
      const text = req.body.essayText.trim();
      const rawTitle = typeof req.body?.essayTitle === "string" ? req.body.essayTitle.trim() : "Pasted draft";
      const title = rawTitle.slice(0, LIMITS.maxTitleChars) || "Pasted draft";
      upsertCustomSubmission(session, title, text);
      session.cache.submissionId = undefined;
    } else if (typeof req.body?.submissionId === "string" && submissionById(session, req.body.submissionId)) {
      if (session.activeSubmissionId !== req.body.submissionId) {
        session.cache.submissionId = undefined;
      }
      session.activeSubmissionId = req.body.submissionId;
    }

    touch(session);

    try {
      const result = await runTurn(session, message, {
        allowPaidModel: allowance.paid,
        fallbackNote: DEMO_FALLBACK_NOTE,
      });
      await flushTraces();
      res.json({
        reply: result.reply,
        scorecard: result.scorecard,
        trace: result.trace,
        provider: result.provider,
        modelNote: result.modelNote ?? null,
        session: publicSession(session),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "The coach could not finish this turn.";
      res.status(500).json({ error: "turn_failed", detail });
    }
  });

  app.post("/api/experiment", (req, res) => {
    const allowance = takeExperiment(req.ip ?? "unknown");
    if (!allowance.allowed) {
      res.status(429).json({
        error: "rate_limited",
        detail: "This desk has reached its experiment limit for now. Wait a few minutes and try again.",
      });
      return;
    }
    try {
      res.json(startExperiment({ allowPaidModel: allowance.paid }));
    } catch (error) {
      const detail = error instanceof Error ? error.message : "The experiment could not start.";
      res.status(500).json({ error: "experiment_failed", detail });
    }
  });

  app.post("/api/experiment/turn", async (req, res) => {
    const experimentId = typeof req.body?.experimentId === "string" ? req.body.experimentId : "";
    const engine = isEngine(req.body?.engine) ? req.body.engine : null;
    const turnIndex = typeof req.body?.turnIndex === "number" ? req.body.turnIndex : Number.NaN;
    if (!experimentId || !engine || !Number.isInteger(turnIndex)) {
      res.status(400).json({ error: "invalid_turn", detail: "Send the experiment id, engine, and turn index." });
      return;
    }
    try {
      const turn = await runExperimentTurn(experimentId, engine, turnIndex);
      await flushTraces();
      res.json(turn);
    } catch (error) {
      const status = typeof error === "object" && error && "status" in error && typeof error.status === "number" ? error.status : 500;
      const code = typeof error === "object" && error && "code" in error && typeof error.code === "string" ? error.code : "experiment_failed";
      const detail = error instanceof Error ? error.message : "The experiment turn could not finish.";
      res.status(status).json({ error: code, detail });
    }
  });

  app.get("/api/experiment/:id", (req, res) => {
    const result = getExperiment(req.params.id);
    if (!result) {
      res.status(404).json({ error: "experiment_not_found", detail: "That experiment is no longer available. Start it again." });
      return;
    }
    res.json(result);
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "not_found", detail: "That desk route does not exist." });
  });

  const here = path.dirname(fileURLToPath(import.meta.url));
  const clientDir = [
    path.resolve(here, "../dist"),
    path.resolve(here, "../../dist"),
    path.resolve(here, "../client"),
    path.resolve(here, "../dist/client"),
  ].find((candidate) => existsSync(path.join(candidate, "index.html"))) ?? path.resolve(here, "../dist");
  app.use(express.static(clientDir));
  app.get(/^(?!\/api\/).*/, (_req, res) => {
    res.sendFile(path.join(clientDir, "index.html"), (error) => {
      if (error) res.status(404).json({ error: "client_not_built" });
    });
  });

  app.use((error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (req.path.startsWith("/api")) {
      const detail = error instanceof Error ? error.message : "The desk could not finish this request.";
      res.status(500).json({ error: "server_error", detail });
      return;
    }
    next(error);
  });

  return app;
}
