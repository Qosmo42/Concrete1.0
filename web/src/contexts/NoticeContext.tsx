import { createContext, useCallback, useContext, type ReactNode } from "react";
import { toast } from "sonner";
import { dispatchRawResponseError } from "@/api/authEvents";
import { errorMessage, RawResponseError } from "@/api/errors";
import { RawResponseDialog } from "@/components/common/RawResponseDialog";
import { Toaster } from "@/components/ui/sonner";

type NoticeKind = "success" | "error" | "info";

interface NoticeActions {
  notify: (message: string, kind?: NoticeKind, description?: string) => void;
  notifyError: (error: unknown) => void;
}

const NoticeContext = createContext<NoticeActions>({
  notify: () => {},
  notifyError: () => {},
});

export function NoticeProvider({ children }: { children: ReactNode }) {
  const notify = useCallback(
    (message: string, kind: NoticeKind = "success", description?: string) => {
      const options = description ? { description } : undefined;
      if (kind === "error") {
        toast.error(message, options);
      } else if (kind === "info") {
        toast(message, options);
      } else {
        toast.success(message, options);
      }
    },
    [],
  );

  const notifyError = useCallback((error: unknown) => {
    if (error instanceof RawResponseError) {
      dispatchRawResponseError(error.raw);
      return;
    }
    toast.error(errorMessage(error));
  }, []);

  return (
    <NoticeContext.Provider value={{ notify, notifyError }}>
      {children}
      <Toaster />
      <RawResponseDialog />
    </NoticeContext.Provider>
  );
}

export function useNotice(): NoticeActions {
  return useContext(NoticeContext);
}
