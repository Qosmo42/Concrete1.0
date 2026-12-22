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
import type { AppLogEntry } from "@/types/admin";
import { formatDateTime, formatLogTime, levelTone, todayDateString } from "./adminFormat";

const PAGE_SIZE = 50;
const ALL_VALUE = "__all__";
const LEVELS = ["DEBUG", "INFO", "WARN", "ERROR", "FATAL"] as const;
const KNOWN_LOG_KEYS = new Set(["ts", "level", "caller", "msg"]);

export function AppLogsPanel() {
  const { notify, notifyError } = useNotice();
  const [dates, setDates] = useState<string[]>([]);
  const [date, setDate] = useState(todayDateString);
  const [level, setLevel] = useState("");
  const [msg, setMsg] = useState("");
  const [appliedMsg, setAppliedMsg] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<AppLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [beforeDate, setBeforeDate] = useState(todayDateString);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    void adminAPI
      .getAppDates()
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
    void adminAPI
      .getAppLogs(
        {
          date,
          level: level || undefined,
          msg: appliedMsg || undefined,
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
  }, [appliedMsg, date, level, notifyError, page, reloadTick]);

  const handleInspect = async (row: AppLogEntry) => {
    setDetailLoading(true);
    setDetail({ ts: row.ts, level: row.level, caller: row.caller, msg: row.msg });
    try {
      const full = await adminAPI.getAppLogDetail({
        date,
        ts: row.ts,
        caller: row.caller,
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
      await adminAPI.deleteAppLogsBefore(beforeDate);
      notify("旧应用日志已清理", "success");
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
          setAppliedMsg(msg.trim());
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

        <div className="w-[120px]">
          <Select
            value={level || ALL_VALUE}
            onValueChange={(value) => {
              setLevel(value === ALL_VALUE ? "" : value);
              setPage(1);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>全部级别</SelectItem>
              {LEVELS.map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-[200px] flex-1">
          <Input
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder="搜索日志消息关键词…"
          />
        </div>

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
          <Spinner label="正在加载应用日志…" />
        ) : items.length === 0 ? (
          <EmptyState title="暂无应用日志">
            <p>当前日期与筛选条件下没有匹配的日志记录。</p>
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-separator text-xs text-muted">
                  <th className="w-[104px] px-4 py-2.5 font-medium">时间</th>
                  <th className="w-[84px] px-4 py-2.5 font-medium">级别</th>
                  <th className="w-[180px] px-4 py-2.5 font-medium">调用位置</th>
                  <th className="px-4 py-2.5 font-medium">消息</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-separator">
                {items.map((row, idx) => (
                  <tr
                    key={`${row.ts}-${idx}`}
                    onClick={() => void handleInspect(row)}
                    className="cursor-pointer hover:bg-surface-secondary/70"
                  >
                    <td className="px-4 py-2 font-mono text-xs whitespace-nowrap text-muted tabular-nums">
                      {formatLogTime(row.ts)}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <StatusTag tone={levelTone(row.level)} size="sm">
                        {row.level}
                      </StatusTag>
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-2 font-mono text-xs text-muted">
                      {row.caller || "—"}
                    </td>
                    <td className="max-w-[540px] truncate px-4 py-2 text-foreground">
                      {row.msg}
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
        title="应用日志详情"
        size="lg"
      >
        {detail && (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">时间</dt>
                <dd className="mt-0.5 font-mono text-xs text-foreground">
                  {typeof detail.ts === "string"
                    ? `${formatDateTime(detail.ts)} (${detail.ts})`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">级别</dt>
                <dd className="mt-0.5">
                  {typeof detail.level === "string" ? (
                    <StatusTag tone={levelTone(detail.level)} size="sm">
                      {detail.level}
                    </StatusTag>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">调用位置</dt>
                <dd className="mt-0.5 break-all font-mono text-xs text-foreground">
                  {typeof detail.caller === "string" && detail.caller
                    ? detail.caller
                    : "—"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted">消息</dt>
                <dd className="mt-0.5 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground">
                  {typeof detail.msg === "string" ? detail.msg : "—"}
                </dd>
              </div>
              {Object.entries(detail)
                .filter(([key]) => !KNOWN_LOG_KEYS.has(key))
                .map(([key, value]) => (
                  <div key={key} className="sm:col-span-2">
                    <dt className="text-xs text-muted">{key}</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap break-all font-mono text-xs text-foreground">
                      {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
                    </dd>
                  </div>
                ))}
            </dl>

            {detailLoading ? (
              <Spinner label="正在加载完整日志…" />
            ) : (
              <div>
                <div className="mb-1.5 text-xs text-muted">原始 JSON</div>
                <pre className="max-h-[40vh] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-separator bg-surface-secondary p-3.5 font-mono text-xs leading-relaxed text-foreground">
                  {JSON.stringify(detail, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={cleanupOpen}
        onClose={() => setCleanupOpen(false)}
        title="清理历史应用日志"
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
            将删除所选日期之前的全部应用日志文件（不会删除今日日志）。
          </p>
          <div>
            <label htmlFor="app-log-before-date" className="form-label">
              清理此日期之前
            </label>
            <Input
              id="app-log-before-date"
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
