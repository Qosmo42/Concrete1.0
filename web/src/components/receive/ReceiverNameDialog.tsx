import { useState, type FormEvent } from "react";
import { ModalDialog } from "@/components/common/ModalDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ReceiverNameDialogProps {
  open: boolean;
  currentName: string;
  onClose: () => void;
  onSave: (name: string) => boolean;
}

export function ReceiverNameDialog({
  open,
  currentName,
  onClose,
  onSave,
}: ReceiverNameDialogProps) {
  const [draft, setDraft] = useState(currentName);
  const [error, setError] = useState("");

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) {
      setError("请输入名称");
      return;
    }
    if (onSave(draft)) {
      setError("");
      onClose();
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="修改接收端名称"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" form="receiver-name-form">
            保存
          </Button>
        </>
      }
    >
      <form id="receiver-name-form" onSubmit={handleSubmit} className="space-y-2">
        <label htmlFor="receiver-name-input" className="form-label">
          显示名称
        </label>
        <Input
          id="receiver-name-input"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError("");
          }}
          maxLength={48}
          placeholder="例如：301 接收端"
          autoFocus
        />
        {error && <p className="form-error">{error}</p>}
      </form>
    </ModalDialog>
  );
}
