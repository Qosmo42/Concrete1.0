import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentMessage,
  AgentStreamEvent,
  AppSettings,
  OrgoComputer,
} from "../../shared/types";
import { api, ApiClientError } from "../lib/api";
import { playOpenSkyChime } from "../lib/chimes";
import {
  appendTranscriptDeltaToTimeline,
  DelegationCoordinator,
  isExplicitCancelUtterance,
  MAX_TIMELINE_ENTRIES,
  truncateForLiveAppend,
  type TimelineEntry,
  type TranscriptFragment,
} from "../lib/delegationState";

export type VoiceSessionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "closing"
  | "error";

export type CancelStatus = "idle" | "stop_requested" | "local_interrupted" | "cancel_failed";

export interface ActiveAgentState {
  running: boolean;
  runId: string | null;
  delegationId: string | null;
  computerId: string | null;
  prompt: string;
  streamedText: string;
  startedAt: number | null;
  cancelStatus: CancelStatus;
}

interface UseOpenSkyVoiceOptions {
  computer: OrgoComputer | null;
  settings: AppSettings;
  videoTrack: MediaStreamTrack | null;
  visionEnabled: boolean;
  viewOnly: boolean;
}

interface LiveServerEvent {
  type: string;
  event_id?: string;
  client_event_id?: string;
  session?: { id?: string; model?: string; speech_eagerness?: string };
  delta?: string;
  start_ms?: number;
  end_ms?: number;
  offset_ms?: number;
  delegation?: { id: string; type: string; target: string };
  usage?: { seconds?: number };
  reason?: string;
  error?: { message?: string; code?: string; type?: string; param?: string };
}

export function useOpenSkyVoice({
  computer,
  settings,
  videoTrack,
  visionEnabled,
  viewOnly,
}: UseOpenSkyVoiceOptions) {
  const [voiceState, setVoiceState] = useState<VoiceSessionState>("disconnected");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [modelUnavailableWarning, setModelUnavailableWarning] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [activeModel, setActiveModel] = useState<string>(settings.liveModel);
  const [muted, setMuted] = useState(false);
  const [visionStreaming, setVisionStreaming] = useState(false);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [finalUsageSec, setFinalUsageSec] = useState<number | null>(null);

  const [micLevel, setMicLevel] = useState(0);
  const [assistantLevel, setAssistantLevel] = useState(0);
  const [liveUserCaption, setLiveUserCaption] = useState("");
  const [liveAssistantCaption, setLiveAssistantCaption] = useState("");

  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [agentState, setAgentState] = useState<ActiveAgentState>({
    running: false,
    runId: null,
    delegationId: null,
    computerId: null,
    prompt: "",
    streamedText: "",
    startedAt: null,
    cancelStatus: "idle",
  });

  // WebRTC & Audio refs
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const videoTransceiverRef = useRef<RTCRtpTransceiver | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const closeTimeoutRef = useRef<number | null>(null);
  const sessionTimerRef = useRef<number | null>(null);
  const finalizedRef = useRef(false);
  const readyRef = useRef(false);
  const connectSeqRef = useRef(0);

  // Delegation & Orgo history refs
  const coordinatorRef = useRef(new DelegationCoordinator());
  const orgoHistoryRef = useRef<AgentMessage[]>([]);
  const orgoThreadIdRef = useRef<string | null>(null);
  const agentAbortRef = useRef<AbortController | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const activeRunComputerIdRef = useRef<string | null>(null);
  const latestTaskSeqRef = useRef(0);

  // Latest prop refs
  const computerRef = useRef(computer);
  computerRef.current = computer;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const videoTrackRef = useRef(videoTrack);
  videoTrackRef.current = videoTrack;
  const visionEnabledRef = useRef(visionEnabled);
  visionEnabledRef.current = visionEnabled;
  const viewOnlyRef = useRef(viewOnly);
  viewOnlyRef.current = viewOnly;

  const pushSystemTimeline = useCallback((text: string) => {
    setTimeline((prev) => {
      const next: TimelineEntry[] = [
        ...prev,
        {
          id: `sys_${crypto.randomUUID().slice(0, 8)}`,
          kind: "system",
          text,
          timestamp: Date.now(),
        },
      ];
      return next.length > MAX_TIMELINE_ENTRIES ? next.slice(-MAX_TIMELINE_ENTRIES) : next;
    });
  }, []);

  const sendLiveEvent = useCallback((payload: Record<string, unknown>): boolean => {
    const dc = dataChannelRef.current;
    if (!dc || dc.readyState !== "open") return false;
    dc.send(JSON.stringify(payload));
    return true;
  }, []);

  const appendThinking = useCallback(
    (content: string, delegationId: string | null = null) => {
      sendLiveEvent({
        type: "session.thinking.append",
        event_id: `think_${crypto.randomUUID().slice(0, 12)}`,
        delegation_id: delegationId,
        content: truncateForLiveAppend(content, 1100),
      });
    },
    [sendLiveEvent],
  );

  const appendCommentary = useCallback(
    (content: string, delegationId: string | null = null) => {
      sendLiveEvent({
        type: "session.commentary.append",
        event_id: `comm_${crypto.randomUUID().slice(0, 12)}`,
        delegation_id: delegationId,
        content: truncateForLiveAppend(content, 1100),
      });
    },
    [sendLiveEvent],
  );

  const appendInstruction = useCallback(
    (content: string) => {
      sendLiveEvent({
        type: "session.instructions.append",
        event_id: `inst_${crypto.randomUUID().slice(0, 12)}`,
        delegation_id: null,
        content: truncateForLiveAppend(content, 1100),
      });
    },
    [sendLiveEvent],
  );

  // Synchronously stop all local capture tracks (mic + outbound video) so media never leaks
  const stopLocalMediaImmediately = useCallback(() => {
    micStreamRef.current?.getTracks().forEach((t) => {
      try {
        t.enabled = false;
        t.stop();
      } catch {
        // ignore
      }
    });
    micStreamRef.current = null;

    const sender = videoTransceiverRef.current?.sender;
    if (sender) {
      try {
        if (sender.track) {
          sender.track.enabled = false;
          sender.track.stop();
        }
        void sender.replaceTrack(null).catch(() => {});
      } catch {
        // ignore
      }
    }
    setVisionStreaming(false);
    setMicLevel(0);
  }, []);

  const cleanupWebRtc = useCallback(() => {
    coordinatorRef.current.invalidatePending();

    if (closeTimeoutRef.current !== null) {
      window.clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    if (sessionTimerRef.current !== null) {
      window.clearInterval(sessionTimerRef.current);
      sessionTimerRef.current = null;
    }
    if (meterRafRef.current !== null) {
      window.cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }

    stopLocalMediaImmediately();

    try {
      dataChannelRef.current?.close();
    } catch {
      // ignore
    }
    dataChannelRef.current = null;

    try {
      peerRef.current?.close();
    } catch {
      // ignore
    }
    peerRef.current = null;
    videoTransceiverRef.current = null;

    if (audioElRef.current) {
      audioElRef.current.srcObject = null;
    }

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    readyRef.current = false;
    setAssistantLevel(0);
    setMuted(false);
  }, [stopLocalMediaImmediately]);

  // Synchronously invalidate pending delegations & cancel active runs on computer switch
  useEffect(() => {
    const prevCompId = coordinatorRef.current.getBoundComputerId();
    const nextCompId = computer?.id || null;
    if (prevCompId === nextCompId) return;

    coordinatorRef.current.switchComputer(nextCompId);
    orgoHistoryRef.current = [];
    orgoThreadIdRef.current = null;

    // Cancel any active run targeting the previous computer
    if (prevCompId && activeRunComputerIdRef.current === prevCompId) {
      latestTaskSeqRef.current += 1;
      agentAbortRef.current?.abort("Switched computers");
      agentAbortRef.current = null;
      const runId = activeRunIdRef.current;
      activeRunIdRef.current = null;
      activeRunComputerIdRef.current = null;
      setAgentState({
        running: false,
        runId: null,
        delegationId: null,
        computerId: null,
        prompt: "",
        streamedText: "",
        startedAt: null,
        cancelStatus: "idle",
      });
      void api
        .cancelAgent({
          computerId: prevCompId,
          runId: runId || undefined,
          reason: "Switched computers",
        })
        .catch(() => {});
    }
  }, [computer?.id]);

  // Attach / detach live VNC video track on active WebRTC connection with hard failure protection
  const syncVideoTrack = useCallback(
    async (announceChange: boolean) => {
      const transceiver = videoTransceiverRef.current;
      if (!transceiver || !readyRef.current) {
        setVisionStreaming(false);
        return;
      }

      const desiredTrack = visionEnabledRef.current ? videoTrackRef.current : null;
      const currentTrack = transceiver.sender.track;
      if (currentTrack === desiredTrack) {
        setVisionStreaming(Boolean(desiredTrack));
        return;
      }

      try {
        await transceiver.sender.replaceTrack(desiredTrack);
        const nowStreaming = Boolean(desiredTrack);
        setVisionStreaming(nowStreaming);

        if (announceChange) {
          if (nowStreaming) {
            appendInstruction(
              "Live video of the cloud Linux desktop screen is now enabled. Use new video frames to describe what is visible. Don't announce this change.",
            );
          } else {
            appendInstruction(
              "Live video of the cloud desktop screen is paused. Treat earlier video frames as history; do not claim to see the current screen until sharing resumes. Don't announce this change.",
            );
          }
        }
      } catch (err) {
        // Hard privacy enforcement: if detaching a video track failed, stop the track directly
        // and terminate the media connection rather than leaving video transmitting silently.
        if (!desiredTrack) {
          try {
            if (currentTrack) {
              currentTrack.enabled = false;
              currentTrack.stop();
            }
          } catch {
            // ignore
          }
          setVoiceError(
            "Screen video could not be cleanly detached from WebRTC — closed the voice session to protect privacy.",
          );
          cleanupWebRtc();
          setVoiceState("error");
          return;
        }
        console.warn("replaceTrack failed:", err);
        setVisionStreaming(false);
      }
    },
    [appendInstruction, cleanupWebRtc],
  );

  useEffect(() => {
    if (voiceState === "connected") {
      void syncVideoTrack(true);
    } else {
      setVisionStreaming(false);
    }
  }, [voiceState, visionEnabled, videoTrack, syncVideoTrack]);

  // Execute a task on Orgo's built-in computer-use agent (`orgo-agent`)
  const dispatchOrgoAgentTask = useCallback(
    async (params: {
      prompt: string;
      delegationId: string | null;
      source: "voice" | "text";
      expectedComputerId?: string;
    }) => {
      const activeComp = computerRef.current;
      const trimmedPrompt = params.prompt.trim();
      if (!trimmedPrompt) return;

      // Enforce immutable computer identity binding
      if (params.expectedComputerId && activeComp?.id !== params.expectedComputerId) {
        return;
      }

      if (!activeComp) {
        const msg = "No cloud computer is selected yet. Launch or connect a Linux computer first.";
        pushSystemTimeline(msg);
        if (params.delegationId) appendCommentary(msg, params.delegationId);
        return;
      }

      // View-Only mode blocks BOTH local input and remote computer-use agent actions
      if (viewOnlyRef.current) {
        const msg =
          "View-Only safety lock is active — agent actions are blocked until you switch back to Interactive mode.";
        pushSystemTimeline(msg);
        if (params.delegationId) appendCommentary(msg, params.delegationId);
        return;
      }

      if (activeComp.status !== "running") {
        const msg = `${activeComp.name} is currently ${activeComp.status}. Start or wake it before running tasks.`;
        pushSystemTimeline(msg);
        if (params.delegationId) appendCommentary(msg, params.delegationId);
        return;
      }

      const targetComputerId = activeComp.id;
      const seq = ++latestTaskSeqRef.current;

      if (agentAbortRef.current) {
        agentAbortRef.current.abort("Superseded by new task");
        agentAbortRef.current = null;
      }
      if (activeRunIdRef.current && activeRunComputerIdRef.current) {
        void api
          .cancelAgent({
            computerId: activeRunComputerIdRef.current,
            runId: activeRunIdRef.current,
            reason: "Superseded by new task",
          })
          .catch(() => {});
      }

      const controller = new AbortController();
      agentAbortRef.current = controller;
      activeRunComputerIdRef.current = targetComputerId;

      const entryId = `del_${crypto.randomUUID().slice(0, 10)}`;
      const startedAt = Date.now();

      if (params.source === "text") {
        setTimeline((prev) => {
          const next: TimelineEntry[] = [
            ...prev,
            {
              id: `utxt_${crypto.randomUUID().slice(0, 8)}`,
              kind: "user_text",
              text: trimmedPrompt,
              timestamp: startedAt,
            },
          ];
          return next.length > MAX_TIMELINE_ENTRIES ? next.slice(-MAX_TIMELINE_ENTRIES) : next;
        });
        if (readyRef.current) {
          appendThinking(
            `The user typed a command for the cloud desktop: "${trimmedPrompt}". Orgo computer agent is executing it now.`,
            null,
          );
        }
      }

      setTimeline((prev) => {
        const next: TimelineEntry[] = [
          ...prev,
          {
            id: entryId,
            kind: "delegation",
            text: trimmedPrompt,
            timestamp: startedAt,
            delegationId: params.delegationId,
            status: "running",
            model: settingsRef.current.orgoAgentModel,
          },
        ];
        return next.length > MAX_TIMELINE_ENTRIES ? next.slice(-MAX_TIMELINE_ENTRIES) : next;
      });

      setAgentState({
        running: true,
        runId: null,
        delegationId: params.delegationId,
        computerId: targetComputerId,
        prompt: trimmedPrompt,
        streamedText: "",
        startedAt,
        cancelStatus: "idle",
      });

      const nextMessages: AgentMessage[] = [
        ...orgoHistoryRef.current.slice(-18),
        { role: "user", content: trimmedPrompt },
      ];

      let accumulated = "";
      let lastThinkingSentAt = 0;

      const handleEvent = (evt: AgentStreamEvent) => {
        if (seq !== latestTaskSeqRef.current) return;
        if (computerRef.current?.id !== targetComputerId) return;

        if (evt.type === "started") {
          activeRunIdRef.current = evt.runId;
          if (evt.threadId) orgoThreadIdRef.current = evt.threadId;
          setAgentState((prev) => ({ ...prev, runId: evt.runId }));
          setTimeline((prev) =>
            prev.map((item) =>
              item.id === entryId ? { ...item, runId: evt.runId, model: evt.model } : item,
            ),
          );
          return;
        }

        if (evt.type === "delta") {
          accumulated = (accumulated + evt.text).slice(-120_000);
          setAgentState((prev) => ({ ...prev, streamedText: accumulated }));
          setTimeline((prev) =>
            prev.map((item) =>
              item.id === entryId ? { ...item, text: accumulated } : item,
            ),
          );

          const now = Date.now();
          if (readyRef.current && now - lastThinkingSentAt > 2800 && accumulated.trim().length > 24) {
            lastThinkingSentAt = now;
            appendThinking(
              `Orgo computer agent progress on "${trimmedPrompt}": ${accumulated.slice(-360)}`,
              params.delegationId,
            );
          }
          return;
        }

        if (evt.type === "done") {
          activeRunIdRef.current = null;
          activeRunComputerIdRef.current = null;
          if (evt.threadId) orgoThreadIdRef.current = evt.threadId;

          orgoHistoryRef.current = [
            ...nextMessages,
            { role: "assistant", content: evt.content },
          ];

          setAgentState({
            running: false,
            runId: null,
            delegationId: null,
            computerId: null,
            prompt: "",
            streamedText: "",
            startedAt: null,
            cancelStatus: "idle",
          });

          setTimeline((prev) =>
            prev.map((item) =>
              item.id === entryId
                ? {
                    ...item,
                    text: evt.content,
                    status: "done",
                    model: evt.model,
                    elapsedMs: evt.elapsedMs,
                    tokens: evt.usage?.total_tokens,
                  }
                : item,
            ),
          );

          if (readyRef.current) {
            const suffix =
              evt.finishReason === "length"
                ? " (Reached step limit; tell the user they can ask to keep going.)"
                : "";
            appendCommentary(
              `Completed task on ${activeComp.name}: ${evt.content}${suffix}`,
              params.delegationId,
            );
          }
          return;
        }

        if (evt.type === "cancelled") {
          activeRunIdRef.current = null;
          activeRunComputerIdRef.current = null;
          setAgentState({
            running: false,
            runId: null,
            delegationId: null,
            computerId: null,
            prompt: "",
            streamedText: "",
            startedAt: null,
            cancelStatus: "local_interrupted",
          });
          setTimeline((prev) =>
            prev.map((item) =>
              item.id === entryId
                ? {
                    ...item,
                    text: accumulated
                      ? `${accumulated}\n\n[Stop requested: ${evt.reason}]`
                      : `[Stop requested: ${evt.reason}]`,
                    status: "cancelled",
                    elapsedMs: Date.now() - startedAt,
                  }
                : item,
            ),
          );
          return;
        }

        if (evt.type === "error") {
          activeRunIdRef.current = null;
          activeRunComputerIdRef.current = null;
          setAgentState({
            running: false,
            runId: null,
            delegationId: null,
            computerId: null,
            prompt: "",
            streamedText: "",
            startedAt: null,
            cancelStatus: "idle",
          });
          setTimeline((prev) =>
            prev.map((item) =>
              item.id === entryId
                ? {
                    ...item,
                    text: `Error (${evt.code}): ${evt.message}`,
                    status: "error",
                    elapsedMs: Date.now() - startedAt,
                  }
                : item,
            ),
          );
          if (readyRef.current) {
            appendCommentary(
              `The computer agent hit an error (${evt.code}): ${evt.message}`,
              params.delegationId,
            );
          }
        }
      };

      try {
        await api.runAgentStream(
          {
            computerId: targetComputerId,
            messages: nextMessages,
            threadId: orgoThreadIdRef.current,
            delegationId: params.delegationId,
            model: settingsRef.current.orgoAgentModel,
            maxSteps: settingsRef.current.maxSteps,
          },
          handleEvent,
          controller.signal,
        );
      } catch (err) {
        if (seq !== latestTaskSeqRef.current) return;
        activeRunIdRef.current = null;
        activeRunComputerIdRef.current = null;
        if (controller.signal.aborted) {
          setAgentState({
            running: false,
            runId: null,
            delegationId: null,
            computerId: null,
            prompt: "",
            streamedText: "",
            startedAt: null,
            cancelStatus: "local_interrupted",
          });
          setTimeline((prev) =>
            prev.map((item) =>
              item.id === entryId ? { ...item, status: "cancelled" } : item,
            ),
          );
          return;
        }

        const message = err instanceof Error ? err.message : "Orgo computer agent failed";
        const code = err instanceof ApiClientError ? err.code : "agent_error";
        setAgentState({
          running: false,
          runId: null,
          delegationId: null,
          computerId: null,
          prompt: "",
          streamedText: "",
          startedAt: null,
          cancelStatus: "idle",
        });
        setTimeline((prev) =>
          prev.map((item) =>
            item.id === entryId
              ? { ...item, text: `Error (${code}): ${message}`, status: "error" }
              : item,
          ),
        );
        if (readyRef.current) {
          appendCommentary(`I couldn't run that on the computer: ${message}`, params.delegationId);
        }
      } finally {
        if (agentAbortRef.current === controller) {
          agentAbortRef.current = null;
        }
      }
    },
    [appendCommentary, appendThinking, pushSystemTimeline],
  );

  // Honest 3-state Emergency Stop: cancels pending delegation timers synchronously,
  // aborts local SSE stream, and reports truthfully whether server cancel succeeded.
  const emergencyStop = useCallback(
    async (delegationIdToConfirm: string | null = null): Promise<CancelStatus> => {
      coordinatorRef.current.invalidatePending();
      latestTaskSeqRef.current += 1;

      const compId = activeRunComputerIdRef.current || computerRef.current?.id || null;
      const runId = activeRunIdRef.current;
      const hadLocalRun = Boolean(agentAbortRef.current || runId);

      setAgentState((prev) => ({
        ...prev,
        cancelStatus: "stop_requested",
      }));

      if (agentAbortRef.current) {
        agentAbortRef.current.abort("Stopped by user (Emergency Stop)");
        agentAbortRef.current = null;
      }

      playOpenSkyChime("stop");

      let finalStatus: CancelStatus = "local_interrupted";
      if (compId || runId) {
        try {
          const res = await api.cancelAgent({
            computerId: compId || undefined,
            runId: runId || undefined,
            reason: "Stopped by user",
          });
          finalStatus = res.ok ? "local_interrupted" : "cancel_failed";
        } catch {
          finalStatus = "cancel_failed";
        }
      }

      activeRunIdRef.current = null;
      activeRunComputerIdRef.current = null;

      setAgentState({
        running: false,
        runId: null,
        delegationId: null,
        computerId: null,
        prompt: "",
        streamedText: "",
        startedAt: null,
        cancelStatus: finalStatus,
      });

      if (finalStatus === "cancel_failed") {
        pushSystemTimeline(
          "Local stream interrupted, but the server cancel request failed — watch the cloud desktop to confirm actions stopped.",
        );
        if (readyRef.current) {
          const msg =
            "I interrupted the local stream, but the stop request to the server failed. Please check the desktop screen before continuing.";
          if (delegationIdToConfirm) {
            appendCommentary(msg, delegationIdToConfirm);
          } else {
            appendInstruction(
              `The user triggered Emergency Stop. ${msg} Tell them briefly and wait for instructions.`,
            );
          }
        }
      } else {
        pushSystemTimeline(
          hadLocalRun
            ? "Stop requested — local agent stream closed (Orgo stops at its next agent step)."
            : "Stop requested — cleared pending voice delegations.",
        );
        if (readyRef.current) {
          const msg =
            "I closed the local agent stream and requested a stop; Orgo will halt at its next step.";
          if (delegationIdToConfirm) {
            appendCommentary(msg, delegationIdToConfirm);
          } else {
            appendInstruction(
              `The user triggered Emergency Stop. Immediately stop narrating the previous task, briefly explain that you interrupted the local stream and requested a stop, and wait for their next direction.`,
            );
          }
        }
      }

      return finalStatus;
    },
    [appendCommentary, appendInstruction, pushSystemTimeline],
  );

  // Revoke active voice session & agent runs immediately (e.g., when credentials change or are removed)
  const revokeSession = useCallback(
    (reason: string) => {
      connectSeqRef.current += 1;
      coordinatorRef.current.invalidatePending();
      latestTaskSeqRef.current += 1;

      if (agentAbortRef.current) {
        agentAbortRef.current.abort(reason);
        agentAbortRef.current = null;
      }
      activeRunIdRef.current = null;
      activeRunComputerIdRef.current = null;
      orgoHistoryRef.current = [];
      orgoThreadIdRef.current = null;

      cleanupWebRtc();
      setVoiceState("disconnected");
      setSessionId(null);
      setLiveUserCaption("");
      setLiveAssistantCaption("");
      setAgentState({
        running: false,
        runId: null,
        delegationId: null,
        computerId: null,
        prompt: "",
        streamedText: "",
        startedAt: null,
        cancelStatus: "idle",
      });
      pushSystemTimeline(reason);
    },
    [cleanupWebRtc, pushSystemTimeline],
  );

  const startAudioMeters = useCallback((micStream: MediaStream, remoteStream: MediaStream) => {
    if (meterRafRef.current !== null) {
      window.cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }

    try {
      const ctx = audioCtxRef.current || new AudioContext();
      audioCtxRef.current = ctx;

      const micAnalyser = ctx.createAnalyser();
      micAnalyser.fftSize = 256;
      const micSource = ctx.createMediaStreamSource(micStream);
      micSource.connect(micAnalyser);

      const outAnalyser = ctx.createAnalyser();
      outAnalyser.fftSize = 256;
      const outSource = ctx.createMediaStreamSource(remoteStream);
      outSource.connect(outAnalyser);

      const micData = new Uint8Array(micAnalyser.frequencyBinCount);
      const outData = new Uint8Array(outAnalyser.frequencyBinCount);

      const computeRms = (arr: Uint8Array) => {
        let sum = 0;
        for (let i = 0; i < arr.length; i++) {
          const norm = (arr[i] - 128) / 128;
          sum += norm * norm;
        }
        return Math.min(1, Math.sqrt(sum / arr.length) * 3.4);
      };

      const tick = () => {
        micAnalyser.getByteTimeDomainData(micData);
        outAnalyser.getByteTimeDomainData(outData);
        setMicLevel(computeRms(micData));
        setAssistantLevel(computeRms(outData));
        meterRafRef.current = window.requestAnimationFrame(tick);
      };
      meterRafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Metering is purely visual
    }
  }, []);

  const startVoiceSession = useCallback(async () => {
    if (voiceState === "connecting" || voiceState === "connected") return;

    const myConnectSeq = ++connectSeqRef.current;

    setVoiceError(null);
    setModelUnavailableWarning(null);
    setFinalUsageSec(null);
    setSessionElapsedSec(0);
    setLiveUserCaption("");
    setLiveAssistantCaption("");
    finalizedRef.current = false;
    coordinatorRef.current.startSession(computerRef.current?.id || null);
    setVoiceState("connecting");

    try {
      if (window.openSkyDesktop?.requestMicAccess) {
        const perm = await window.openSkyDesktop.requestMicAccess();
        if (myConnectSeq !== connectSeqRef.current) return;
        if (!perm.granted) {
          throw new Error(
            "Microphone access was denied on macOS. Allow microphone access for Open Sky in System Settings → Privacy & Security → Microphone.",
          );
        }
      }

      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      // Guard against late permission resolution after the user cancelled/disconnected
      if (myConnectSeq !== connectSeqRef.current) {
        micStream.getTracks().forEach((t) => t.stop());
        return;
      }

      micStreamRef.current = micStream;

      const pc = new RTCPeerConnection();
      peerRef.current = pc;

      const audioEl = audioElRef.current || new Audio();
      audioEl.autoplay = true;
      audioElRef.current = audioEl;

      pc.addEventListener("track", (event) => {
        const remoteStream = new MediaStream([event.track]);
        audioEl.srcObject = remoteStream;
        void audioEl.play().catch(() => {});
        if (micStreamRef.current) {
          startAudioMeters(micStreamRef.current, remoteStream);
        }
      });

      for (const track of micStream.getAudioTracks()) {
        pc.addTrack(track, micStream);
      }

      const videoTransceiver = pc.addTransceiver("video", { direction: "sendonly" });
      videoTransceiverRef.current = videoTransceiver;

      const dc = pc.createDataChannel("oai-events");
      dataChannelRef.current = dc;

      dc.addEventListener("message", ({ data }) => {
        if (myConnectSeq !== connectSeqRef.current) return;

        let evt: LiveServerEvent;
        try {
          evt = JSON.parse(String(data)) as LiveServerEvent;
        } catch {
          return;
        }

        if (evt.type === "session.started") {
          readyRef.current = true;
          const sid = evt.session?.id || sessionId || "live_session";
          setSessionId(sid);
          setVoiceState("connected");
          playOpenSkyChime("start");

          const startedAt = Date.now();
          sessionTimerRef.current = window.setInterval(() => {
            setSessionElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
          }, 1000);

          pushSystemTimeline(
            `Connected to ${settingsRef.current.liveModel} (${settingsRef.current.voice}) over WebRTC.`,
          );

          void syncVideoTrack(false);
          return;
        }

        if (evt.type === "session.input_transcript.delta" && typeof evt.delta === "string") {
          const frag: TranscriptFragment = {
            speaker: "user",
            delta: evt.delta,
            startMs: evt.start_ms ?? Date.now(),
            endMs: evt.end_ms ?? evt.start_ms ?? Date.now(),
          };
          coordinatorRef.current.pushFragment(frag);
          setLiveUserCaption((prev) => (prev + evt.delta).slice(-220));
          setTimeline((prev) => appendTranscriptDeltaToTimeline(prev, frag));
          return;
        }

        if (evt.type === "session.output_transcript.delta" && typeof evt.delta === "string") {
          const frag: TranscriptFragment = {
            speaker: "assistant",
            delta: evt.delta,
            startMs: evt.start_ms ?? Date.now(),
            endMs: evt.end_ms ?? evt.start_ms ?? Date.now(),
          };
          coordinatorRef.current.pushFragment(frag);
          setLiveAssistantCaption((prev) => (prev + evt.delta).slice(-240));
          setTimeline((prev) => appendTranscriptDeltaToTimeline(prev, frag));
          return;
        }

        if (evt.type === "session.delegation.created" && evt.delegation?.id) {
          const delegationId = evt.delegation.id;
          const scheduled = coordinatorRef.current.scheduleDelegation({
            delegationId,
            offsetMs: evt.offset_ms,
            delayMs: 220,
            onNoFreshSpeech: (id) => {
              appendThinking(
                "No fresh user instruction detected since the last delegation — taking no action.",
                id,
              );
            },
            onReady: (payload) => {
              if (isExplicitCancelUtterance(payload.prompt)) {
                void emergencyStop(payload.delegationId);
                return;
              }
              setLiveUserCaption("");
              void dispatchOrgoAgentTask({
                prompt: payload.prompt,
                delegationId: payload.delegationId,
                source: "voice",
                expectedComputerId: payload.computerId || undefined,
              });
            },
          });

          if (scheduled) {
            appendThinking(
              "Received delegation — reading the latest spoken instruction and preparing to dispatch.",
              delegationId,
            );
          }
          return;
        }

        if (evt.type === "session.closed") {
          finalizedRef.current = true;
          if (typeof evt.usage?.seconds === "number") {
            setFinalUsageSec(evt.usage.seconds);
          }
          pushSystemTimeline(
            `Voice session ended${typeof evt.usage?.seconds === "number" ? ` (${evt.usage.seconds}s billed)` : ""}.`,
          );
          cleanupWebRtc();
          setVoiceState("disconnected");
          return;
        }

        if (evt.type === "error") {
          const errMsg = evt.error?.message || "GPT-Live session error";
          pushSystemTimeline(`Live API warning: ${errMsg}`);
        }
      });

      dc.addEventListener("close", () => {
        if (!finalizedRef.current && readyRef.current) {
          cleanupWebRtc();
          setVoiceState("disconnected");
          pushSystemTimeline("Voice connection closed.");
        }
      });

      pc.addEventListener("connectionstatechange", () => {
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          if (!finalizedRef.current && readyRef.current) {
            setVoiceError("WebRTC media connection dropped.");
            cleanupWebRtc();
            setVoiceState("error");
          }
        }
      });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (pc.iceGatheringState !== "complete") {
        await new Promise<void>((resolve) => {
          const timeout = window.setTimeout(() => {
            pc.removeEventListener("icegatheringstatechange", onState);
            resolve();
          }, 6000);

          const onState = () => {
            if (pc.iceGatheringState === "complete") {
              window.clearTimeout(timeout);
              pc.removeEventListener("icegatheringstatechange", onState);
              resolve();
            }
          };
          pc.addEventListener("icegatheringstatechange", onState);
          onState();
        });
      }

      if (myConnectSeq !== connectSeqRef.current) {
        cleanupWebRtc();
        return;
      }

      const localSdp = pc.localDescription?.sdp;
      if (!localSdp) throw new Error("Failed to generate local WebRTC SDP offer.");

      const comp = computerRef.current;
      const result = await api.createLiveSession({
        sdp: localSdp,
        computerName: comp?.name,
        computerSpecs: comp ? `${comp.cpu} vCPU, ${comp.ram} GB RAM, ${comp.os}` : undefined,
        visionActive: Boolean(visionEnabledRef.current && videoTrackRef.current),
        voice: settingsRef.current.voice,
        liveModel: settingsRef.current.liveModel,
        speechEagerness: settingsRef.current.speechEagerness,
        autoGreet: settingsRef.current.autoGreet,
      });

      if (myConnectSeq !== connectSeqRef.current) {
        cleanupWebRtc();
        return;
      }

      setSessionId(result.session.id);
      setActiveModel(result.model);

      await pc.setRemoteDescription({
        type: "answer",
        sdp: result.transport.sdp,
      });
    } catch (err) {
      if (myConnectSeq !== connectSeqRef.current) return;
      cleanupWebRtc();
      const message = err instanceof Error ? err.message : "Failed to start voice session.";
      if (err instanceof ApiClientError && err.modelUnavailable) {
        setModelUnavailableWarning(
          `${settingsRef.current.liveModel} was rejected by OpenAI for your API key (${message}). Open Settings to verify your OpenAI key or switch to gpt-live-1.1.`,
        );
      }
      setVoiceError(message);
      setVoiceState("error");
    }
  }, [
    appendThinking,
    cleanupWebRtc,
    dispatchOrgoAgentTask,
    emergencyStop,
    pushSystemTimeline,
    sessionId,
    startAudioMeters,
    syncVideoTrack,
    voiceState,
  ]);

  // Stop local media tracks IMMEDIATELY before waiting for `session.closed` usage confirmation
  const stopVoiceSession = useCallback(() => {
    if (voiceState === "disconnected") return;
    connectSeqRef.current += 1;
    coordinatorRef.current.invalidatePending();
    stopLocalMediaImmediately();
    playOpenSkyChime("end");

    if (dataChannelRef.current?.readyState === "open") {
      setVoiceState("closing");
      dataChannelRef.current.send(JSON.stringify({ type: "session.close" }));
      closeTimeoutRef.current = window.setTimeout(() => {
        cleanupWebRtc();
        setVoiceState("disconnected");
      }, 4500);
    } else {
      cleanupWebRtc();
      setVoiceState("disconnected");
    }
  }, [cleanupWebRtc, stopLocalMediaImmediately, voiceState]);

  const toggleMute = useCallback(() => {
    if (!micStreamRef.current) return;
    setMuted((prev) => {
      const next = !prev;
      micStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
      if (readyRef.current) {
        sendLiveEvent({
          type: next ? "session.input_audio.mute" : "session.input_audio.unmute",
          event_id: `mute_${crypto.randomUUID().slice(0, 10)}`,
        });
      }
      return next;
    });
  }, [sendLiveEvent]);

  const sendTextCommand = useCallback(
    async (text: string) => {
      await dispatchOrgoAgentTask({
        prompt: text,
        delegationId: null,
        source: "text",
      });
    },
    [dispatchOrgoAgentTask],
  );

  const clearTimeline = useCallback(() => {
    setTimeline([]);
    orgoHistoryRef.current = [];
    orgoThreadIdRef.current = null;
    setLiveUserCaption("");
    setLiveAssistantCaption("");
  }, []);

  const dismissError = useCallback(() => {
    setVoiceError(null);
    setModelUnavailableWarning(null);
  }, []);

  useEffect(() => {
    return () => {
      connectSeqRef.current += 1;
      agentAbortRef.current?.abort();
      cleanupWebRtc();
    };
  }, [cleanupWebRtc]);

  return {
    voiceState,
    voiceError,
    modelUnavailableWarning,
    sessionId,
    activeModel,
    muted,
    visionStreaming,
    sessionElapsedSec,
    finalUsageSec,
    micLevel,
    assistantLevel,
    liveUserCaption,
    liveAssistantCaption,
    timeline,
    agentState,
    startVoiceSession,
    stopVoiceSession,
    toggleMute,
    sendTextCommand,
    emergencyStop,
    revokeSession,
    clearTimeline,
    dismissError,
  };
}
