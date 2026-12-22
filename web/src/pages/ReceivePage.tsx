import { useState } from "react";
import { ApprovalDialog } from "@/components/receive/ApprovalDialog";
import { ReceiverNameDialog } from "@/components/receive/ReceiverNameDialog";
import { ReceiverStandby } from "@/components/receive/ReceiverStandby";
import { VideoStage } from "@/components/receive/VideoStage";
import { useCopyText } from "@/hooks/useCopyText";
import { useReceiverSession } from "@/hooks/useReceiverSession";

export default function ReceivePage() {
  const [nameDialogOpen, setNameDialogOpen] = useState(false);
  const copyText = useCopyText();
  const session = useReceiverSession(true);

  return (
    <>
      {session.activePeer ? (
        <VideoStage
          stream={session.remoteStream}
          peer={session.activePeer}
          transport={session.transport}
          getStats={session.getMediaStats}
          onDisconnect={session.disconnectPeer}
        />
      ) : (
        <ReceiverStandby
          wsState={session.wsState}
          isOffline={session.isOffline}
          code={session.code}
          receiverName={session.receiverName}
          requireApproval={session.requireApproval}
          onCopyCode={() => void copyText(session.code, "投屏码已复制")}
          onRefreshCode={session.refreshCode}
          onReconnect={session.reconnect}
          onToggleApproval={session.toggleRequireApproval}
          onEditName={() => setNameDialogOpen(true)}
        />
      )}

      <ApprovalDialog
        request={session.pendingRequest}
        onApprove={session.approveRequest}
        onReject={session.rejectRequest}
      />

      <ReceiverNameDialog
        key={nameDialogOpen ? session.receiverName : "closed"}
        open={nameDialogOpen}
        currentName={session.receiverName}
        onClose={() => setNameDialogOpen(false)}
        onSave={session.updateReceiverName}
      />
    </>
  );
}
