import { useCallback } from "react";
import { useNotice } from "@/contexts/NoticeContext";

export function useCopyText() {
  const { notify } = useNotice();

  return useCallback(
    async (value: string, label = "已复制") => {
      if (!value) return;
      try {
        await navigator.clipboard.writeText(value);
        notify(label, "success");
      } catch {
        notify("复制失败，请手动选择复制", "error");
      }
    },
    [notify],
  );
}
