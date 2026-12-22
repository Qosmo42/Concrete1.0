import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { VoiceQaHistory } from "../components/voice-qa/VoiceQaHistory";
import { VoiceQuestionPanel } from "../components/voice-qa/VoiceQuestionPanel";
import { DigitalAvatarLauncher } from "../components/DigitalAvatarLauncher";
import {
  citationTranscriptPath,
  parseQaResult,
  similarityPercent,
  type QaResult,
} from "../domain/qa";
import { safeVoiceQaError } from "../domain/voiceQa";
import {
  parseAuthorizationProfilePage,
  safeD13Error,
  type AuthorizationProfile,
} from "../domain/d13";
import {
  activeAuthorizationProfiles,
  canSubmitExternalQuestion,
} from "../domain/governance";
import type { StartupStatus } from "../domain/runtime";
import { useVoiceAnswerPlayer } from "../hooks/useVoiceAnswerPlayer";
import { useVoiceQaSession } from "../hooks/useVoiceQaSession";

type QaTab = "text" | "voice";

type MeetingProjectReference = {
  project_id: string | null;
};

function errorMessage(reason: unknown): string {
  const raw = reason instanceof Error ? reason.message : String(reason);
  const parts = raw.split("|");
  return parts.length >= 4 ? parts.slice(3).join("|") : raw;
}

export function QaPage() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<QaTab>("text");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<QaResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<StartupStatus["mode"] | null>(null);
  const [answerMode, setAnswerMode] = useState<"personal" | "external">(
    "personal",
  );
  const [externalProjectId, setExternalProjectId] = useState(
    params.get("project_id") ?? "",
  );
  const [authorizationProfileId, setAuthorizationProfileId] = useState("");
  const [profiles, setProfiles] = useState<AuthorizationProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [resolvingProject, setResolvingProject] = useState(false);
  const selectedAuthorizationProfile = profiles.find(
    (profile) => profile.id === authorizationProfileId,
  );
  const externalQuestionReady = canSubmitExternalQuestion(
    externalProjectId,
    authorizationProfileId,
  );
  const voice = useVoiceQaSession({
    projectId:
      answerMode === "external"
        ? externalProjectId || null
        : params.get("project_id"),
    meetingId: params.get("meeting_id"),
    answerMode,
    authorizationProfileId: authorizationProfileId || null,
  });
  const player = useVoiceAnswerPlayer();
  const autoPlayed = useRef(new Set<string>());
  const scope = params.get("meeting_id")
    ? `当前范围：会议 ${params.get("meeting_id")}`
    : params.get("project_id")
      ? `当前范围：项目 ${params.get("project_id")}`
      : "当前范围：可访问的正式知识";

  useEffect(() => {
    void invoke<StartupStatus>("get_startup_status")
      .then((status) => setMode(status.mode))
      .catch(() => setMode(null));
  }, []);

  const loadAuthorizationProfiles = useCallback(async (projectId: string) => {
    const normalizedProjectId = projectId.trim();
    if (!normalizedProjectId) {
      setProfiles([]);
      setAuthorizationProfileId("");
      return;
    }

    setProfilesLoading(true);
    try {
      const page = parseAuthorizationProfilePage(
        await invoke<unknown>("list_project_authorization_profiles", {
          cursor: undefined,
          projectId: normalizedProjectId,
          // The server returns all accessible cards; filter status locally so
          // older API versions that do not support a status query remain safe.
          includeInactive: false,
          limit: 100,
        }),
      );
      const activeProfiles = activeAuthorizationProfiles(page.items);
      setProfiles(activeProfiles);
      setAuthorizationProfileId((current) =>
        activeProfiles.some((profile) => profile.id === current) ? current : "",
      );
      setError(null);
    } catch (reason) {
      setProfiles([]);
      setAuthorizationProfileId("");
      setError(safeD13Error(reason));
    } finally {
      setProfilesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (answerMode !== "external") {
      setProfiles([]);
      setAuthorizationProfileId("");
      return;
    }
    void loadAuthorizationProfiles(externalProjectId);
  }, [answerMode, externalProjectId, loadAuthorizationProfiles]);

  async function resolveProjectFromMeeting() {
    const meetingId = externalProjectId.trim();
    if (!meetingId) {
      setError("请先粘贴会议 ID，再读取其所属项目。");
      return;
    }
    if (resolvingProject) return;

    setResolvingProject(true);
    setError(null);
    try {
      const meeting = await invoke<MeetingProjectReference>("get_meeting", {
        meetingId,
      });
      if (!meeting.project_id) {
        setError("该会议尚未关联项目，不能用于对外回答。");
        return;
      }
      setExternalProjectId(meeting.project_id);
      // State updates are asynchronous. Load immediately with the resolved
      // UUID so the valid card selector does not stay empty until another UI
      // interaction happens.
      await loadAuthorizationProfiles(meeting.project_id);
    } catch (reason) {
      setError(`无法从该会议读取项目：${errorMessage(reason)}`);
    } finally {
      setResolvingProject(false);
    }
  }

  /*
   * Keep this separate from the meeting lookup above: users who already have
   * a project UUID can refresh cards without treating it as a meeting ID.
   */
  function refreshAuthorizationProfiles() {
    void loadAuthorizationProfiles(externalProjectId);
  }

  useEffect(() => {
    if (mode === "usb_license") {
      const timer = window.setInterval(() => {
        void invoke<StartupStatus>("get_startup_status")
          .then((status) => {
            setMode(status.mode);
            if (!status.business_allowed) player.stop();
          })
          .catch(() => player.stop());
      }, 2_000);
      return () => window.clearInterval(timer);
    }
    return undefined;
  }, [mode, player.stop]);

  useEffect(() => {
    if (!player.autoplay) return;
    const ready = voice.turns.find(
      (turn) =>
        turn.status === "succeeded" &&
        turn.answer_audio_sha256 !== null &&
        !autoPlayed.current.has(turn.id),
    );
    if (!ready) return;
    autoPlayed.current.add(ready.id);
    void player.play(ready.id);
  }, [player, voice.turns]);

  async function ask() {
    const normalized = question.trim();
    if (
      !normalized ||
      loading ||
      (answerMode === "external" && !externalQuestionReady)
    )
      return;
    setLoading(true);
    setError(null);
    try {
      const next = parseQaResult(
        await invoke<unknown>(
          answerMode === "external"
            ? "ask_external_knowledge_question"
            : "ask_knowledge_question",
          answerMode === "external"
            ? {
                question: normalized,
                projectId: externalProjectId,
                authorizationProfileId,
              }
            : { question: normalized },
        ),
      );
      setResult(next);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  async function createVoiceSession() {
    if (voice.session?.status === "active") return;
    if (
      answerMode === "external" &&
      !externalQuestionReady
    ) {
      setError("对外回答必须先选择项目和有效授权卡");
      return;
    }
    setError(null);
    try {
      await voice.create();
    } catch (reason) {
      setError(safeVoiceQaError(reason));
    }
  }

  async function submitRecorded(
    recording: import("../domain/voiceQa").VoiceRecordingResult,
  ) {
    if (!voice.session) return;
    setError(null);
    try {
      await voice.submit(voice.session.id, recording);
    } catch (reason) {
      setError(safeVoiceQaError(reason));
    }
  }

  async function retryVoiceTurn(turnId: string) {
    try {
      await voice.retry(turnId);
    } catch (reason) {
      setError(safeVoiceQaError(reason));
    }
  }

  async function cancelVoiceTurn(turnId: string) {
    try {
      await voice.cancel(turnId);
    } catch (reason) {
      setError(safeVoiceQaError(reason));
    }
  }

  async function endVoiceSession() {
    try {
      await voice.end();
    } catch (reason) {
      setError(safeVoiceQaError(reason));
    }
  }

  return (
    <section className="page qa-page">
      <div className="eyebrow">Knowledge Q&amp;A</div>
      <h1>知识问答</h1>
      <p>{scope}</p>
      <p>回答和引用均来自服务端已授权的正式知识检索结果。</p>
      {mode === "dev_local" && <p className="dev-mode-badge">本地开发模式</p>}
      <div className="qa-tabs" role="tablist" aria-label="提问方式">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "text"}
          className={tab === "text" ? "active" : ""}
          onClick={() => setTab("text")}
        >
          文字提问
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "voice"}
          className={tab === "voice" ? "active" : ""}
          onClick={() => setTab("voice")}
        >
          语音提问
        </button>
      </div>
      <fieldset className="answer-mode-panel">
        <legend>回答模式</legend>
        <label>
          <input
            type="radio"
            checked={answerMode === "personal"}
            onChange={() => setAnswerMode("personal")}
          />
          个人模式
        </label>
        <label>
          <input
            type="radio"
            checked={answerMode === "external"}
            onChange={() => setAnswerMode("external")}
          />
          对外回答模式
        </label>
        {answerMode === "external" && (
          <div className="external-authorization-controls">
            <label>
              项目 ID
              <input
                value={externalProjectId}
                onChange={(event) => setExternalProjectId(event.target.value)}
                placeholder="项目 UUID（不是会议 ID）"
              />
            </label>
            <div className="external-project-help">
              <button
                type="button"
                onClick={() => void resolveProjectFromMeeting()}
                disabled={resolvingProject || !externalProjectId.trim()}
              >
                {resolvingProject ? "正在读取项目…" : "这是会议 ID？读取所属项目"}
              </button>
              <p className="form-hint">
                对外回答必须使用项目 ID。若你复制的是会议 ID，点击此按钮会安全读取该会议所属项目；无权访问的会议不会泄露项目信息。
              </p>
            </div>
            <label>
              有效授权卡
              <div className="authorization-select-row">
                <select
                  value={authorizationProfileId}
                  disabled={profilesLoading || !externalProjectId.trim()}
                  onChange={(event) =>
                    setAuthorizationProfileId(event.target.value)
                  }
                >
                  <option value="">
                    {profilesLoading ? "正在读取有效授权卡…" : "请选择有效授权卡"}
                  </option>
                  {profiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name} · 上限 {profile.classification_max}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={refreshAuthorizationProfiles}
                  disabled={profilesLoading || !externalProjectId.trim()}
                >
                  刷新授权卡
                </button>
              </div>
            </label>
            {authorizationProfileId && (
              <p className="form-hint">
                当前授权卡最高允许使用 {selectedAuthorizationProfile?.classification_max}
                级正式知识；高于此密级的知识会被服务端排除。禁止主题、人物范围和人工确认要求同样由服务端强制执行。
              </p>
            )}
            {externalProjectId.trim() && profiles.length === 0 && (
              <p className="form-hint">
                当前项目没有已启用授权卡。请先
                <Link
                  to={`/project-authorizations?project_id=${encodeURIComponent(externalProjectId.trim())}`}
                >
                  为此项目创建授权卡
                </Link>
                ，再在授权卡详情中启用它。
              </p>
            )}
          </div>
        )}
      </fieldset>
      <DigitalAvatarLauncher
        initialAuthorizationProfileId={authorizationProfileId}
        initialProjectId={externalProjectId}
      />
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {tab === "text" ? (
        <>
          <div className="qa-form">
            <textarea
              value={question}
              maxLength={4000}
              placeholder="请输入需要从个人知识库查询的问题"
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey))
                  void ask();
              }}
            />
            <div className="qa-form-actions">
              <button
                className="primary-button"
                type="button"
                disabled={
                  loading ||
                  !question.trim() ||
                  (answerMode === "external" &&
                    !externalQuestionReady)
                }
                onClick={() => void ask()}
              >
                {loading ? "正在查询知识库…" : "提问"}
              </button>
              <button
                type="button"
                disabled={loading || !result}
                onClick={() => {
                  setResult(null);
                  setError(null);
                }}
              >
                清除结果
              </button>
            </div>
          </div>
          {result?.insufficient_evidence ? (
            <div className="empty-state">
              现有正式知识中没有足够可靠的证据回答该问题，不展示推测性答案。
            </div>
          ) : (
            result && (
              <section className="qa-result">
                <div className="knowledge-heading">
                  <h2>回答</h2>
                  <span>可信度 {similarityPercent(result.confidence)}</span>
                </div>
                <p className="qa-answer">{result.answer}</p>
                {result.needs_confirmation && (
                  <p className="qa-warning">
                    该回答需要结合引用来源进一步确认。
                  </p>
                )}
                <h3>引用来源</h3>
                {result.citations.length === 0 ? (
                  <div className="empty-state">服务端未返回可追溯引用。</div>
                ) : (
                  result.citations.map((citation) => (
                    <article
                      className="qa-citation"
                      key={citation.knowledge_index_id}
                    >
                      <div>
                        <strong>来源分段 {citation.segment_id}</strong>
                        <span>
                          相似度 {similarityPercent(citation.similarity)}
                        </span>
                      </div>
                      <Link
                        to={citationTranscriptPath(citation)}
                        onClick={player.stop}
                      >
                        打开逐字稿并定位音频
                      </Link>
                    </article>
                  ))
                )}
              </section>
            )
          )}
        </>
      ) : (
        <section className="voice-qa-workspace">
          <div className="voice-session-actions">
            <span>
              {voice.session
                ? `当前会话：${voice.session.status === "active" ? "进行中" : "已结束"}`
                : "尚未创建语音会话"}
            </span>
            <button
              type="button"
              className="primary-button"
              disabled={voice.loading || voice.session?.status === "active"}
              onClick={() => void createVoiceSession()}
            >
              新建语音会话
            </button>
            <button
              type="button"
              disabled={!voice.session || voice.session.status === "ended"}
              onClick={() => void endVoiceSession()}
            >
              结束会话
            </button>
            <button type="button" onClick={voice.clear}>
              清空本页记录
            </button>
          </div>
          <label className="voice-autoplay-setting">
            <input
              type="checkbox"
              checked={player.autoplay}
              onChange={(event) => player.setAutoplay(event.target.checked)}
            />
            回答完成后自动播放语音
          </label>
          <VoiceQuestionPanel
            sessionId={voice.session?.id ?? null}
            sessionEnded={voice.session?.status === "ended"}
            onRecorded={submitRecorded}
            onError={setError}
          />
          <VoiceQaHistory
            turns={voice.turns}
            activeTurnId={player.activeTurnId}
            playing={player.playing}
            currentTime={player.currentTime}
            duration={player.duration}
            playerError={player.error}
            onPlay={(turnId, restart) => void player.play(turnId, { restart })}
            onPause={player.pause}
            onStopForNavigation={player.stop}
            onRetry={(turnId) => void retryVoiceTurn(turnId)}
            onCancel={(turnId) => void cancelVoiceTurn(turnId)}
          />
        </section>
      )}
    </section>
  );
}
