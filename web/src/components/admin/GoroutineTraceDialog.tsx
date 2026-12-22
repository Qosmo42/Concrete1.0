import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { adminAPI } from "@/api/admin";
import { ModalDialog } from "@/components/common/ModalDialog";
import { Spinner } from "@/components/common/Spinner";
import { Button } from "@/components/ui/button";
import { useNotice } from "@/contexts/NoticeContext";

interface GoroutineTraceDialogProps {
  open: boolean;
  onClose: () => void;
}

export function GoroutineTraceDialog({ open, onClose }: GoroutineTraceDialogProps) {
  const { notifyError } = useNotice();
  const [trace, setTrace] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void adminAPI
      .getGoroutineTrace(controller.signal)
      .then((res) => setTrace(res.trace))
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
  }, [notifyError, open, tick]);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Goroutine 调用栈"
      size="lg"
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setTick((n) => n + 1);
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
      {trace === null ? (
        <Spinner label="正在抓取调用栈…" />
      ) : (
        <pre className="max-h-[60vh] overflow-auto rounded-lg border border-separator bg-surface-secondary p-3.5 font-mono text-[11px] leading-relaxed text-foreground">
          {trace}
        </pre>
      )}
    </ModalDialog>
  );
}
