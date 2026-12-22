import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ChevronRight, RefreshCw } from "lucide-react";
import { adminAPI } from "@/api/admin";
import { EmptyState } from "@/components/common/EmptyState";
import { Spinner } from "@/components/common/Spinner";
import { StatusTag } from "@/components/common/StatusTag";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useNotice } from "@/contexts/NoticeContext";
import type { AdminSystemStatus, RoomListItem } from "@/types/admin";
import {
  formatDateTime,
  formatMB,
  formatRelativeDuration,
  formatUptime,
} from "./adminFormat";
import { GoroutineTraceDialog } from "./GoroutineTraceDialog";
import { RoomDetailDialog } from "./RoomDetailDialog";

function roomStateTag(room: RoomListItem) {
  if (room.state === "casting") {
    return (
      <StatusTag tone="success" size="sm" dot>
        投屏中
      </StatusTag>
    );
  }
  if (room.state === "pending") {
    return (
      <StatusTag tone="warning" size="sm" dot>
        待确认
      </StatusTag>
    );
  }
  return (
    <StatusTag tone="neutral" size="sm">
      空闲
    </StatusTag>
  );
}

function RuntimeMetric({
  label,
  value,
  title,
}: {
  label: string;
  value: ReactNode;
  title?: string;
}) {
  return (
    <div className="bg-surface px-4 py-3" title={title}>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-sm font-medium text-foreground tabular-nums">{value}</div>
    </div>
  );
}

export function SystemStatusPanel() {
  const { notifyError } = useNotice();
  const [status, setStatus] = useState<AdminSystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [traceOpen, setTraceOpen] = useState(false);
  const handleCloseDetail = useCallback(() => setSelectedCode(null), []);

  const handleManualRefresh = () => {
    setRefreshing(true);
    void adminAPI
      .getStatus()
      .then((data) => setStatus(data))
      .catch((error) => notifyError(error))
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    const poll = () => {
      void adminAPI
        .getStatus(controller.signal)
        .then((data) => setStatus(data))
        .catch((error) => {
          if (!controller.signal.aborted) {
            notifyError(error);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    };
    poll();
    if (!autoRefresh) return () => controller.abort();
    const timer = window.setInterval(poll, 3000);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [autoRefresh, notifyError]);

  if (loading && !status) {
    return <Spinner label="正在加载系统状态…" />;
  }

  const rooms = status?.rooms ?? [];

  return (
    <div className="space-y-5">
      {status && (
        <>
          <section className="surface-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator px-4 py-3">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h2 className="text-sm font-semibold text-foreground">Go 运行时</h2>
                <span className="font-mono text-xs text-muted">
                  {status.go_version} · {status.os}/{status.arch} · {status.num_cpu} 核
                </span>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted select-none">
                  <Switch checked={autoRefresh} onCheckedChange={setAutoRefresh} />
                  自动刷新
                </label>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={refreshing}
                  onClick={handleManualRefresh}
                >
                  <RefreshCw
                    className={refreshing ? "size-3.5 animate-spin" : "size-3.5"}
                  />
                  刷新
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-px bg-separator sm:grid-cols-4">
              <RuntimeMetric label="运行时间" value={formatUptime(status.uptime_sec)} />
              <RuntimeMetric
                label="Goroutines"
                value={
                  <span className="inline-flex items-baseline gap-2">
                    <span>{status.goroutines.toLocaleString()}</span>
                    <button
                      type="button"
                      onClick={() => setTraceOpen(true)}
                      className="cursor-pointer text-xs font-normal text-accent hover:underline"
                    >
                      调用栈
                    </button>
                  </span>
                }
              />
              <RuntimeMetric
                label="堆内存使用"
                value={formatMB(status.go_memory.heap_alloc_mb)}
              />
              <RuntimeMetric
                label="堆内存保留"
                value={formatMB(status.go_memory.heap_sys_mb)}
              />
              <RuntimeMetric
                label="堆活跃 / 空闲"
                value={`${formatMB(status.go_memory.heap_inuse_mb)} / ${formatMB(status.go_memory.heap_idle_mb)}`}
              />
              <RuntimeMetric
                label="栈内存"
                value={formatMB(status.go_memory.stack_inuse_mb)}
              />
              <RuntimeMetric
                label="运行时总内存"
                value={formatMB(status.go_memory.sys_mb)}
              />
              <RuntimeMetric
                label="堆对象数"
                value={status.go_memory.heap_objects.toLocaleString()}
              />
              <RuntimeMetric label="GC 次数" value={status.gc.num_gc.toLocaleString()} />
              <RuntimeMetric
                label="最近 GC 暂停"
                value={`${status.gc.last_pause_ms.toFixed(2)} ms`}
                title={
                  status.gc.last_gc
                    ? `最近 GC：${formatDateTime(status.gc.last_gc)}`
                    : undefined
                }
              />
              <RuntimeMetric
                label="GC CPU 占比"
                value={`${(status.gc.gc_cpu_fraction * 100).toFixed(2)}%`}
              />
              <RuntimeMetric
                label="下次 GC 阈值"
                value={formatMB(status.gc.next_gc_mb)}
              />
            </div>
          </section>

          <section className="surface-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-separator px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">当前在线接收端</h2>
              <span className="text-xs text-muted tabular-nums">
                共 {rooms.length} 台
              </span>
            </div>

            {rooms.length === 0 ? (
              <EmptyState title="暂无在线接收端">
                <p>当有设备打开接收投屏页面后，会实时显示在这里。</p>
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-separator text-xs text-muted">
                      <th className="px-4 py-2.5 font-medium">接收端</th>
                      <th className="w-[140px] px-4 py-2.5 font-medium">状态</th>
                      <th className="w-[160px] px-4 py-2.5 font-medium">在线时长</th>
                      <th className="w-[40px] px-2 py-2.5" aria-label="详情" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-separator">
                    {rooms.map((room) => (
                      <tr
                        key={room.code}
                        onClick={() => setSelectedCode(room.code)}
                        className="group cursor-pointer hover:bg-surface-secondary/70"
                      >
                        <td className="px-4 py-2.5 font-medium text-foreground">
                          {room.receiver_name}
                        </td>
                        <td className="px-4 py-2.5">{roomStateTag(room)}</td>
                        <td className="px-4 py-2.5 text-muted tabular-nums">
                          {formatRelativeDuration(room.created_at)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-muted">
                          <ChevronRight className="inline-block size-4 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <RoomDetailDialog code={selectedCode} onClose={handleCloseDetail} />

      <GoroutineTraceDialog open={traceOpen} onClose={() => setTraceOpen(false)} />
    </div>
  );
}
