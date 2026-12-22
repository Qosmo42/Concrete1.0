import { useEffect, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { adminAPI } from "@/api/admin";
import { ModalDialog } from "@/components/common/ModalDialog";
import { Spinner } from "@/components/common/Spinner";
import { StatusTag } from "@/components/common/StatusTag";
import { Button } from "@/components/ui/button";
import { useNotice } from "@/contexts/NoticeContext";
import type { PeerSnapshot, RoomDetail, SessionDetail } from "@/types/admin";
import {
  formatAudioMode,
  formatClientType,
  formatDateTime,
  formatRelativeDuration,
} from "./adminFormat";

interface RoomDetailDialogProps {
  code: string | null;
  onClose: () => void;
}

function PropItem({
  label,
  value,
  mono = false,
  full = false,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
  full?: boolean;
}) {
  return (
    <div className={full ? "sm:col-span-2" : undefined}>
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd
        className={
          mono
            ? "mt-0.5 break-all font-mono text-xs text-foreground"
            : "mt-0.5 break-words text-[13px] text-foreground"
        }
      >
        {value}
      </dd>
    </div>
  );
}

function PeerSection({ title, peer }: { title: string; peer: PeerSnapshot }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-xs font-semibold tracking-wide text-muted">{title}</h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 rounded-lg border border-separator bg-surface-secondary/50 p-3.5 sm:grid-cols-2">
        <PropItem label="客户端 IP" value={peer.ip || "—"} mono />
        <PropItem
          label="信令收发"
          value={`发送 ${peer.messages_sent} / 接收 ${peer.messages_received}`}
          mono
        />
        <PropItem
          label="连接时间"
          value={`${formatDateTime(peer.connected_at)}（${formatRelativeDuration(peer.connected_at)}）`}
        />
        <PropItem
          label="最近心跳 (Pong)"
          value={
            peer.last_pong_at
              ? `${formatDateTime(peer.last_pong_at)}（${formatRelativeDuration(peer.last_pong_at)}前）`
              : "暂无"
          }
        />
        {peer.user_agent && (
          <PropItem label="User-Agent" value={peer.user_agent} mono full />
        )}
      </dl>
    </section>
  );
}

function SessionSection({ title, session }: { title: string; session: SessionDetail }) {
  const { signals } = session;
  return (
    <div className="space-y-4">
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-wide text-muted">{title}</h3>
          <StatusTag
            tone={session.state === "casting" ? "success" : "warning"}
            size="sm"
            dot
          >
            {session.state === "casting" ? "投屏中" : "等待接收端确认"}
          </StatusTag>
        </div>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 rounded-lg border border-separator bg-surface-secondary/50 p-3.5 sm:grid-cols-2">
          <PropItem label="会话 ID" value={session.id} mono />
          <PropItem label="配对码" value={session.pair_code || "—"} mono />
          <PropItem label="发射端类型" value={formatClientType(session.client_type)} />
          <PropItem
            label="画面源 / 音频"
            value={`${session.source === "camera" ? "摄像头" : "屏幕"} · ${formatAudioMode(session.audio_mode, session.has_audio)}`}
          />
          <PropItem label="已持续" value={formatRelativeDuration(session.started_at)} />
          <PropItem label="发起时间" value={formatDateTime(session.started_at)} />
          <PropItem label="同意时间" value={formatDateTime(session.approved_at)} />
          <PropItem
            label="信令转发统计"
            value={`Offer ${signals.offers} · Answer ${signals.answers} · ICE 候选 ${signals.candidates} · 元数据 ${signals.meta_updates}`}
            mono
            full
          />
          {signals.last_at && (
            <PropItem label="最近信令时间" value={formatDateTime(signals.last_at)} full />
          )}
        </dl>
      </section>

      <PeerSection title="发射端连接" peer={session.sender} />
    </div>
  );
}

export function RoomDetailDialog({ code, onClose }: RoomDetailDialogProps) {
  const { notifyError } = useNotice();
  const [detail, setDetail] = useState<RoomDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!code) return;
    const controller = new AbortController();
    void adminAPI
      .getRoomDetail(code, controller.signal)
      .then((data) => setDetail(data))
      .catch((error) => {
        if (!controller.signal.aborted) {
          notifyError(error);
          onClose();
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [code, notifyError, onClose, refreshTick]);

  const current = code && detail?.code === code ? detail : null;

  return (
    <ModalDialog
      open={code !== null}
      onClose={onClose}
      title={current ? `接收端详情 · ${current.receiver_name}` : "接收端详情"}
      size="lg"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            disabled={!code || loading}
            onClick={() => {
              setLoading(true);
              setRefreshTick((n) => n + 1);
            }}
          >
            <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} />
            刷新
          </Button>
          <Button size="sm" onClick={onClose}>
            关闭
          </Button>
        </>
      }
    >
      {!current ? (
        <Spinner label="正在加载接收端详情…" />
      ) : (
        <div className="space-y-5">
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-muted">房间信息</h3>
              <StatusTag
                tone={
                  current.state === "casting"
                    ? "success"
                    : current.state === "pending"
                      ? "warning"
                      : "neutral"
                }
                size="sm"
                dot={current.state !== "idle"}
              >
                {current.state === "casting"
                  ? "投屏中"
                  : current.state === "pending"
                    ? "待确认"
                    : "空闲"}
              </StatusTag>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 rounded-lg border border-separator bg-surface-secondary/50 p-3.5 sm:grid-cols-2">
              <PropItem label="投屏码" value={current.code} mono />
              <PropItem label="显示名称" value={current.receiver_name} />
              <PropItem label="登录账号" value={current.receiver_username || "—"} />
              <PropItem
                label="投屏审批"
                value={current.require_approval ? "需接收端确认" : "自动同意"}
              />
              <PropItem
                label="上线时间"
                value={`${formatDateTime(current.created_at)}（${formatRelativeDuration(current.created_at)}）`}
              />
              <PropItem
                label="最近活动"
                value={formatDateTime(current.last_activity_at)}
              />
            </dl>
          </section>

          <PeerSection title="接收端连接" peer={current.receiver} />

          {current.active_session && (
            <SessionSection title="当前投屏会话" session={current.active_session} />
          )}

          {current.pending_session && (
            <SessionSection title="待确认投屏请求" session={current.pending_session} />
          )}

          {!current.active_session && !current.pending_session && (
            <div className="rounded-lg border border-dashed border-separator px-4 py-3 text-center text-xs text-muted">
              当前暂无活跃或待确认的投屏会话
            </div>
          )}
        </div>
      )}
    </ModalDialog>
  );
}
