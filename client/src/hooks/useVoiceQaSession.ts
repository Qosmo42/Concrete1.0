import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearVoiceQaRecovery,
  isVoiceTurnTerminal,
  mergeVoiceTurns,
  parseVoiceQaSession,
  parseVoiceQaSessionMutation,
  parseVoiceQaTurn,
  parseVoiceQaTurnMutation,
  restoreVoiceQaRecovery,
  saveVoiceQaRecovery,
  voicePollDelay,
  type VoiceQaSession,
  type VoiceQaTurn,
  type VoiceRecordingResult,
} from "../domain/voiceQa";

type VoiceQaScope = {
  projectId: string | null;
  meetingId: string | null;
  answerMode?: "personal" | "external";
  authorizationProfileId?: string | null;
};

export function useVoiceQaSession(scope: VoiceQaScope) {
  const [session, setSession] = useState<VoiceQaSession | null>(null);
  const [turns, setTurns] = useState<VoiceQaTurn[]>([]);
  const [loading, setLoading] = useState(true);
  const timers = useRef(new Map<string, number>());
  const disposed = useRef(false);

  const persist = useCallback(
    (nextSession: VoiceQaSession | null, nextTurns: VoiceQaTurn[]) => {
      if (!nextSession) return;
      saveVoiceQaRecovery({
        sessionId: nextSession.id,
        turnIds: nextTurns.map((turn) => turn.id),
      });
    },
    [],
  );

  const clearPoll = useCallback((turnId: string) => {
    const timer = timers.current.get(turnId);
    if (timer !== undefined) window.clearTimeout(timer);
    timers.current.delete(turnId);
  }, []);

  const updateTurn = useCallback(
    (updated: VoiceQaTurn) => {
      setTurns((current) => {
        const next = mergeVoiceTurns(current, updated);
        setSession((currentSession) => {
          persist(currentSession, next);
          return currentSession;
        });
        return next;
      });
    },
    [persist],
  );

  const pollTurn = useCallback(
    (turnId: string, attempt = 0) => {
      clearPoll(turnId);
      const poll = async () => {
        try {
          const data = parseVoiceQaTurn(
            await invoke<unknown>("get_voice_qa_turn", { turnId }),
          );
          if (disposed.current) return;
          updateTurn(data);
          if (!isVoiceTurnTerminal(data.status)) {
            timers.current.set(
              turnId,
              window.setTimeout(
                () => pollTurn(turnId, attempt + 1),
                voicePollDelay(attempt + 1),
              ),
            );
          }
        } catch {
          if (disposed.current || attempt >= 3) return;
          timers.current.set(
            turnId,
            window.setTimeout(
              () => pollTurn(turnId, attempt + 1),
              voicePollDelay(attempt + 1),
            ),
          );
        }
      };
      void poll();
    },
    [clearPoll, updateTurn],
  );

  const restore = useCallback(async () => {
    const recovery = restoreVoiceQaRecovery();
    if (!recovery) {
      setLoading(false);
      return;
    }
    try {
      const restored = parseVoiceQaSession(
        await invoke<unknown>("get_voice_qa_session", {
          sessionId: recovery.sessionId,
        }),
      );
      if (disposed.current) return;
      setSession(restored);
      setTurns(restored.recent_turns);
      persist(restored, restored.recent_turns);
      restored.recent_turns
        .filter((turn) => !isVoiceTurnTerminal(turn.status))
        .forEach((turn) => pollTurn(turn.id));
    } catch {
      clearVoiceQaRecovery();
    } finally {
      if (!disposed.current) setLoading(false);
    }
  }, [persist, pollTurn]);

  useEffect(() => {
    disposed.current = false;
    void restore();
    return () => {
      disposed.current = true;
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
    };
  }, [restore]);

  const create = useCallback(async () => {
    const data = parseVoiceQaSession(
      await invoke<unknown>(
        scope.answerMode === "external"
          ? "create_external_voice_qa_session"
          : "create_voice_qa_session",
        scope.answerMode === "external"
          ? {
              projectId: scope.projectId,
              meetingId: scope.meetingId,
              authorizationProfileId: scope.authorizationProfileId,
            }
          : { projectId: scope.projectId, meetingId: scope.meetingId },
      ),
    );
    setSession(data);
    setTurns([]);
    persist(data, []);
    return data;
  }, [
    persist,
    scope.answerMode,
    scope.authorizationProfileId,
    scope.meetingId,
    scope.projectId,
  ]);

  const submit = useCallback(
    async (sessionId: string, recording: VoiceRecordingResult) => {
      const data = parseVoiceQaTurnMutation(
        await invoke<unknown>("submit_voice_question", {
          sessionId,
          turnId: recording.turn_id,
          sha256: recording.sha256,
          durationMs: recording.duration_ms,
        }),
      );
      updateTurn(data);
      if (!isVoiceTurnTerminal(data.status)) pollTurn(data.id);
      return data;
    },
    [pollTurn, updateTurn],
  );

  const cancel = useCallback(
    async (turnId: string) => {
      const data = parseVoiceQaTurnMutation(
        await invoke<unknown>("cancel_voice_qa_turn", { turnId }),
      );
      clearPoll(turnId);
      updateTurn(data);
      return data;
    },
    [clearPoll, updateTurn],
  );

  const retry = useCallback(
    async (turnId: string) => {
      const data = parseVoiceQaTurnMutation(
        await invoke<unknown>("retry_voice_qa_turn", { turnId }),
      );
      updateTurn(data);
      if (!isVoiceTurnTerminal(data.status)) pollTurn(data.id);
      return data;
    },
    [pollTurn, updateTurn],
  );

  const end = useCallback(async () => {
    if (!session) return null;
    const next = parseVoiceQaSessionMutation(
      await invoke<unknown>("end_voice_qa_session", { sessionId: session.id }),
    );
    setSession(next);
    persist(next, turns);
    return next;
  }, [persist, session, turns]);

  const clear = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
    setSession(null);
    setTurns([]);
    clearVoiceQaRecovery();
  }, []);

  return {
    session,
    turns,
    loading,
    create,
    submit,
    cancel,
    retry,
    end,
    clear,
    updateTurn,
  };
}
