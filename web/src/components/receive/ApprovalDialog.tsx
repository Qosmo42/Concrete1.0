import { ModalDialog } from "@/components/common/ModalDialog";
import { Button } from "@/components/ui/button";
import type { PendingCastRequest } from "@/types/cast";
import { formatCastCode } from "@/utils/format";

interface ApprovalDialogProps {
  request: PendingCastRequest | null;
  onApprove: () => void;
  onReject: () => void;
}

export function ApprovalDialog({ request, onApprove, onReject }: ApprovalDialogProps) {
  return (
    <ModalDialog
      open={request !== null}
      onClose={onReject}
      title="投屏请求"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onReject}>
            拒绝
          </Button>
          <Button type="button" onClick={onApprove}>
            同意
          </Button>
        </>
      }
    >
      {request && (
        <div className="space-y-2 py-2 text-center">
          <div className="text-[13px] text-muted">请确认发射端显示相同的配对码</div>
          <div className="font-mono text-[32px] font-semibold tracking-[0.22em] text-foreground tabular-nums">
            {request.pairCode ? formatCastCode(request.pairCode) : "------"}
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
