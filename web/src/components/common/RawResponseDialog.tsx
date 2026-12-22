import { useEffect, useState } from "react";
import { RAW_RESPONSE_ERROR_EVENT } from "@/api/authEvents";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "./ModalDialog";

export function RawResponseDialog() {
  const [raw, setRaw] = useState<string | null>(null);

  useEffect(() => {
    const show = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === "string") {
        setRaw(event.detail);
      }
    };
    window.addEventListener(RAW_RESPONSE_ERROR_EVENT, show);
    return () => window.removeEventListener(RAW_RESPONSE_ERROR_EVENT, show);
  }, []);

  return (
    <ModalDialog
      open={raw !== null}
      onClose={() => setRaw(null)}
      title="服务器返回异常"
      size="lg"
      footer={
        <Button variant="secondary" onClick={() => setRaw(null)}>
          关闭
        </Button>
      }
    >
      <iframe
        srcDoc={raw ?? ""}
        sandbox="allow-scripts"
        title="错误详情"
        className="h-[56vh] max-h-[600px] w-full rounded-lg border border-separator bg-white"
      />
    </ModalDialog>
  );
}
