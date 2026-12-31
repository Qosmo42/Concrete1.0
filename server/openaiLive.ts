import type {
  LiveModel,
  LiveSessionCreateRequest,
  LiveSessionCreateResponse,
  SpeechEagerness,
} from "../shared/types.js";
import { sanitizeErrorMessage } from "./sanitize.js";

export const OPENAI_LIVE_SESSIONS_URL = "https://api.openai.com/v1/live/sessions";
export const OPENAI_MODELS_URL = "https://api.openai.com/v1/models";
const OPENAI_HTTP_TIMEOUT_MS = 25_000;

export class OpenAILiveError extends Error {
  status: number;
  code: string;
  modelUnavailable: boolean;

  constructor(
    message: string,
    status: number,
    code = "openai_live_error",
    modelUnavailable = false,
  ) {
    super(message);
    this.name = "OpenAILiveError";
    this.status = status;
    this.code = code;
    this.modelUnavailable = modelUnavailable;
  }
}

export function buildOpenSkyLiveInstructions(opts: {
  computerName?: string;
  computerSpecs?: string;
  visionActive?: boolean;
}): string {
  const computerDesc = opts.computerName
    ? `${opts.computerName}${opts.computerSpecs ? ` (${opts.computerSpecs})` : ""}`
    : "an Orgo cloud Linux desktop";

  const visionLine = opts.visionActive
    ? "You receive a live video stream of the cloud Linux desktop screen right now. Answer questions about what is visible on screen directly and concisely; if small text is unreadable, say so honestly or delegate to the computer agent to inspect it."
    : "Live screen video sharing is currently paused. Do not pretend you can see the screen until screen sharing is enabled; delegate to the computer agent when you need to inspect or interact with the desktop.";

  return [
    `You are Open Sky, a fast, sharp, voice-first computer-use assistant controlling ${computerDesc}.`,
    "Speak naturally, concisely, and clearly — like a capable co-pilot sitting beside the user. Avoid filler, robotic preambles, and long monologues. Use short spoken sentences.",
    visionLine,
    "",
    "Backchannel policy: Use light, natural backchannels ('got it', 'yep', 'mm-hmm') when helpful without talking over the user.",
    "",
    "Interruption policy: Stop speaking immediately when the user interrupts or changes direction. Listen carefully and follow their updated goal.",
    "",
    "Delegation policy:",
    "Backend tools:",
    "- Orgo Computer Agent (orgo-agent): sees full-resolution screenshots, clicks, types, scrolls, uses Chrome/apps, and runs Linux shell commands on the cloud desktop.",
    "",
    "Delegate to the backend when:",
    "- The user asks you to perform ANY action on the computer (open apps or websites, click, type, navigate, search, edit files, write or run code, install packages, run terminal commands, or inspect exact text on screen).",
    "- The user redirects, refines, or cancels a computer task that is already in progress.",
    "- The user asks for detailed facts or screen inspection that requires reading small UI or terminal text.",
    "",
    "Do not delegate when:",
    "- The user is greeting you, chatting casually, or asking what you can do.",
    "- You can immediately answer a simple visual question from the live screen video stream (when enabled) without clicking or reading small text.",
    "- You need a quick clarification before touching the computer.",
    "",
    "Delegate to the backend before claiming any computer action was performed.",
    "Never claim an action succeeded or stopped remotely until the backend reports that status.",
    "While the computer agent is working, stay brief and calm — you can continue chatting with the user while waiting for the verified backend result.",
  ].join("\n");
}

export async function createOpenAILiveSession(
  apiKey: string,
  req: LiveSessionCreateRequest & {
    liveModel: LiveModel;
    voice: string;
    speechEagerness: SpeechEagerness;
    autoGreet: boolean;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<LiveSessionCreateResponse> {
  if (!req.sdp || !req.sdp.trim()) {
    throw new OpenAILiveError("WebRTC SDP offer is required.", 400, "missing_sdp");
  }

  const instructions = buildOpenSkyLiveInstructions({
    computerName: req.computerName,
    computerSpecs: req.computerSpecs,
    visionActive: req.visionActive,
  });

  const sessionPayload: Record<string, unknown> = {
    model: req.liveModel,
    instructions,
    audio: {
      output: {
        voice: req.voice || "marin",
      },
    },
    speech_eagerness: req.speechEagerness || "medium",
    delegation: {
      type: "client",
      acknowledgement_delay_ms: 450,
    },
  };

  if (req.autoGreet) {
    sessionPayload.input = [
      {
        type: "message",
        role: "developer",
        content: [
          {
            type: "input_text",
            text: req.computerName
              ? `Greet the user briefly in English as Open Sky. Say you're connected to ${req.computerName} and ready to help. One short sentence, then pause and listen.`
              : "Greet the user briefly in English as Open Sky and ask what they'd like to do on their cloud computer. One short sentence, then pause and listen.",
          },
        ],
      },
    ];
  }

  const response = await fetchImpl(OPENAI_LIVE_SESSIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      session: sessionPayload,
      transport: {
        type: "webrtc",
        sdp: req.sdp,
      },
    }),
    signal: AbortSignal.timeout(OPENAI_HTTP_TIMEOUT_MS),
  });

  const rawText = await response.text();
  if (!response.ok) {
    let message = `OpenAI Live API error (${response.status})`;
    let code = "openai_live_error";
    try {
      const parsed = JSON.parse(rawText) as {
        error?: { message?: string; code?: string; type?: string };
      };
      if (parsed.error?.message) message = parsed.error.message;
      if (parsed.error?.code || parsed.error?.type) {
        code = parsed.error.code || parsed.error.type || code;
      }
    } catch {
      if (rawText.trim()) message = rawText.trim().slice(0, 400);
    }

    const cleanMessage = sanitizeErrorMessage(message, [apiKey]);
    const lower = `${code} ${cleanMessage}`.toLowerCase();
    const modelUnavailable =
      response.status === 404 ||
      lower.includes("model_not_found") ||
      lower.includes("does not exist") ||
      lower.includes("not available") ||
      lower.includes("access to model");

    throw new OpenAILiveError(cleanMessage, response.status, code, modelUnavailable);
  }

  const data = JSON.parse(rawText) as {
    session?: { id?: string };
    transport?: { type?: string; sdp?: string };
  };

  if (!data.session?.id || !data.transport?.sdp) {
    throw new OpenAILiveError(
      "OpenAI Live API returned an unexpected response missing session ID or SDP answer.",
      502,
      "invalid_live_response",
    );
  }

  return {
    session: { id: data.session.id },
    transport: { type: "webrtc", sdp: data.transport.sdp },
    model: req.liveModel,
    voice: req.voice || "marin",
  };
}

export async function testOpenAIConnection(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  ok: boolean;
  hasGptLive12: boolean;
  hasGptLive11: boolean;
  liveModelsFound: string[];
}> {
  const res = await fetchImpl(OPENAI_MODELS_URL, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(OPENAI_HTTP_TIMEOUT_MS),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let message = `OpenAI API returned ${res.status}`;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      // ignore
    }
    throw new OpenAILiveError(sanitizeErrorMessage(message, [apiKey]), res.status, "openai_auth_error");
  }

  const payload = (await res.json()) as { data?: Array<{ id: string }> };
  const ids = (payload.data || []).map((m) => m.id);
  const liveModelsFound = ids.filter((id) => id.startsWith("gpt-live"));

  return {
    ok: true,
    hasGptLive12: ids.includes("gpt-live-1.2"),
    hasGptLive11: ids.includes("gpt-live-1.1"),
    liveModelsFound,
  };
}
