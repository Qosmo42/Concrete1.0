import { useEffect, useState } from "react";
import { RefreshCw, Search, Trash2 } from "lucide-react";
import { adminAPI } from "@/api/admin";
import { EmptyState } from "@/components/common/EmptyState";
import { ModalDialog } from "@/components/common/ModalDialog";
import { Spinner } from "@/components/common/Spinner";
import { StatusTag } from "@/components/common/StatusTag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useNotice } from "@/contexts/NoticeContext";
import type { AuditLogEntry } from "@/types/admin";
import { formatLogTime, statusTone, todayDateString } from "./adminFormat";

const PAGE_SIZE = 50;
const ALL_VALUE = "__all__";
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

interface AuditFilters {
  username: string;
  method: string;
  status: string;
  path: string;
  ip: string;
  requestId: string;
}

const emptyFilters: AuditFilters = {
  username: "",
  method: "",
  status: "",
  path: "",
  ip: "",
  requestId: "",
};

export function AuditLogsPanel() {
  const { notify, notifyError } = useNotice();
  const [dates, setDates] = useState<string[]>([]);
  const [date, setDate] = useState(todayDateString);
  const [draft, setDraft] = useState<AuditFilters>(emptyFilters);
  const [applied, setApplied] = useState<AuditFilters>(emptyFilters);
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  const [detail, setDetail] = useState<AuditLogEntry | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [beforeDate, setBeforeDate] = useState(todayDateString);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    void adminAPI
      .getAuditDates()
      .then((list) => {
        if (!active) return;
        setDates(list);
        if (list.length > 0) {
          setDate((prev) => (list.includes(prev) ? prev : list[0]));
        }
      })
      .catch((error) => {
        if (active) notifyError(error);
      });
    return () => {
      active = false;
    };
  }, [notifyError, reloadTick]);

  useEffect(() => {
    const controller = new AbortController();
    const parsedStatus = applied.status ? Number(applied.status) : undefined;
    void adminAPI
      .getAuditLogs(
        {
          date,
          username: applied.username || undefined,
          method: applied.method || undefined,
          status: parsedStatus && !Number.isNaN(parsedStatus) ? parsedStatus : undefined,
          path: applied.path || undefined,
          ip_address: applied.ip || undefined,
          request_id: applied.requestId || undefined,
          page,
          page_size: PAGE_SIZE,
        },
        controller.signal,
      )
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
      })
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
    return () => controller.abort();
  }, [applied, date, notifyError, page, reloadTick]);

  const handleInspect = async (row: AuditLogEntry) => {
    setDetail(row);
    setDetailLoading(true);
    try {
      const full = await adminAPI.getAuditLogDetail({
        date,
        request_id: row.request_id,
        timestamp: row.timestamp,
      });
      setDetail(full);
    } catch (error) {
      notifyError(error);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCleanup = async () => {
    if (!beforeDate) return;
    setDeleting(true);
    try {
      await adminAPI.deleteAuditLogsBefore(beforeDate);
      notify("旧审计日志已清理", "success");
      setCleanupOpen(false);
      setLoading(true);
      setReloadTick((n) => n + 1);
    } catch (error) {
      notifyError(error);
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const dateOptions = dates.includes(date) ? dates : [date, ...dates];

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setApplied({
            username: draft.username.trim(),
            method: draft.method,
            status: draft.status.trim(),
            path: draft.path.trim(),
            ip: draft.ip.trim(),
            requestId: draft.requestId.trim(),
          });
        }}
        className="flex flex-wrap items-center gap-2.5"
      >
        <div className="w-[152px]">
          <Select
            value={date}
            onValueChange={(value) => {
              setDate(value);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {dateOptions.map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-[116px]">
          <Select
            value={draft.method || ALL_VALUE}
            onValueChange={(value) => {
              const nextMethod = value === ALL_VALUE ? "" : value;
              setDraft((prev) => ({ ...prev, method: nextMethod }));
              setApplied((prev) => ({ ...prev, method: nextMethod }));
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>全部方法</SelectItem>
              {METHODS.map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Input
          className="w-[130px]"
          value={draft.username}
          onChange={(e) => setDraft((prev) => ({ ...prev, username: e.target.value }))}
          placeholder="用户名"
        />

        <Input
          className="w-[96px]"
          value={draft.status}
          onChange={(e) => setDraft((prev) => ({ ...prev, status: e.target.value }))}
          placeholder="状态码"
        />

        <Input
          className="min-w-[160px] flex-1"
          value={draft.path}
          onChange={(e) => setDraft((prev) => ({ ...prev, path: e.target.value }))}
          placeholder="路径，如 /api/cast"
        />

        <Input
          className="w-[136px]"
          value={draft.ip}
          onChange={(e) => setDraft((prev) => ({ ...prev, ip: e.target.value }))}
          placeholder="IP 地址"
        />

        <Input
          className="w-[150px]"
          value={draft.requestId}
          onChange={(e) => setDraft((prev) => ({ ...prev, requestId: e.target.value }))}
          placeholder="请求编号"
        />

        <Button type="submit" size="sm" variant="secondary">
          <Search className="size-3.5" />
          筛选
        </Button>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setReloadTick((n) => n + 1);
          }}
        >
          <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} />
          刷新
        </Button>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setCleanupOpen(true)}
        >
          <Trash2 className="size-3.5" />
          清理旧日志
        </Button>
      </form>

      <div className="surface-card overflow-hidden">
        {loading && items.length === 0 ? (
          <Spinner label="正在加载审计日志…" />
        ) : items.length === 0 ? (
          <EmptyState title="暂无审计日志">
            <p>当前日期与筛选条件下没有匹配的请求记录。</p>
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-separator text-xs text-muted">
                  <th className="w-[104px] px-4 py-2.5 font-medium">时间</th>
                  <th className="w-[120px] px-4 py-2.5 font-medium">用户</th>
                  <th className="px-4 py-2.5 font-medium">请求</th>
                  <th className="w-[84px] px-4 py-2.5 font-medium">状态</th>
                  <th className="w-[84px] px-4 py-2.5 font-medium">耗时</th>
                  <th className="w-[130px] px-4 py-2.5 font-medium">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-separator">
                {items.map((row, idx) => (
                  <tr
                    key={`${row.request_id || row.timestamp}-${idx}`}
                    onClick={() => void handleInspect(row)}
                    className="cursor-pointer hover:bg-surface-secondary/70"
                  >
                    <td className="px-4 py-2 font-mono text-xs whitespace-nowrap text-muted tabular-nums">
                      {formatLogTime(row.timestamp)}
                    </td>
                    <td className="max-w-[140px] truncate px-4 py-2 text-foreground">
                      {row.username || <span className="text-muted">未登录</span>}
                    </td>
                    <td className="max-w-[420px] truncate px-4 py-2 font-mono text-xs">
                      <span className="mr-2 font-semibold text-foreground">
                        {row.method}
                      </span>
                      <span className="text-muted">{row.path}</span>
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <StatusTag tone={statusTone(row.status)} size="sm">
                        {row.status}
                      </StatusTag>
                    </td>
                    <td className="px-4 py-2 font-mono text-xs whitespace-nowrap text-muted tabular-nums">
                      {row.duration_ms} ms
                    </td>
                    <td className="px-4 py-2 font-mono text-xs whitespace-nowrap text-muted">
                      {row.ip_address || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > 0 && (
          <div className="flex items-center justify-between border-t border-separator px-4 py-2.5 text-xs text-muted">
            <span>
              共 {total} 条 · 第 {page} / {totalPages} 页
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                上一页
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                下一页
              </Button>
            </div>
          </div>
        )}
      </div>

      <ModalDialog
        open={detail !== null}
        onClose={() => setDetail(null)}
        title="审计日志详情"
        size="lg"
      >
        {detail && (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">时间</dt>
                <dd className="font-mono text-xs text-foreground">{detail.timestamp}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">请求编号</dt>
                <dd className="font-mono text-xs text-foreground">
                  {detail.request_id || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">用户</dt>
                <dd className="text-foreground">{detail.username || "未登录"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">IP 地址</dt>
                <dd className="font-mono text-xs text-foreground">
                  {detail.ip_address || "—"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">请求</dt>
                <dd className="font-mono text-xs text-foreground">
                  {detail.method} {detail.path} · HTTP {detail.status} ·{" "}
                  {detail.duration_ms} ms
                </dd>
              </div>
              {detail.user_agent && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted">User-Agent</dt>
                  <dd className="break-all text-xs text-muted">{detail.user_agent}</dd>
                </div>
              )}
            </dl>

            {detailLoading ? (
              <Spinner label="正在加载详情…" />
            ) : (
              detail.detail !== undefined && (
                <div>
                  <div className="mb-1.5 text-xs text-muted">附加详情</div>
                  <pre className="max-h-[40vh] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-separator bg-surface-secondary p-3.5 font-mono text-xs leading-relaxed text-foreground">
                    {JSON.stringify(detail.detail, null, 2)}
                  </pre>
                </div>
              )
            )}
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={cleanupOpen}
        onClose={() => setCleanupOpen(false)}
        title="清理历史审计日志"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCleanupOpen(false)}>
              取消
            </Button>
            <Button
              variant="danger"
              disabled={deleting || !beforeDate}
              onClick={() => void handleCleanup()}
            >
              {deleting ? "清理中…" : "确认清理"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-muted">
            将删除所选日期之前的全部审计日志文件（不会删除今日日志）。
          </p>
          <div>
            <label htmlFor="audit-log-before-date" className="form-label">
              清理此日期之前
            </label>
            <Input
              id="audit-log-before-date"
              type="date"
              value={beforeDate}
              onChange={(e) => setBeforeDate(e.target.value)}
            />
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
