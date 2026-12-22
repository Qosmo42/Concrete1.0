// app/components/building/accept-status.tsx (یا داخل همون فایل)
import { CheckCircle2, XCircle } from "lucide-react";

export function AcceptStatus({ accepted }: { accepted: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm font-bold ${
        accepted ? "text-brand-700" : "text-red-600"
      }`}
    >
      {accepted ? (
        <>
          <CheckCircle2 className="size-4" />
          تأیید شده
        </>
      ) : (
        <>
          <XCircle className="size-4" />
          تأیید نشده
        </>
      )}
    </span>
  );
}
