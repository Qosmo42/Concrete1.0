/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { Lock, Paperclip, Send, X } from "lucide-react";
import { Button, IconButton, Spinner, Textarea, Tabs, useToast } from "@openmodmail/ui";
import { uploadFile } from "../../api/tickets";
import type { AttachmentInput } from "../../api/types";
import { errorMessage } from "../../components/QueryState";
import { useSendReply } from "./hooks";
import styles from "./Conversation.module.css";

interface ComposerProps {
  ticketId: string;
  closed: boolean;
  canReply: boolean;
  canNote: boolean;
}

/** Reply / internal-note composer. Enter sends, Shift+Enter inserts a newline. */
export function Composer({ ticketId, closed, canReply, canNote }: ComposerProps) {
  const toast = useToast();
  const send = useSendReply(ticketId);
  const [mode, setMode] = useState<"reply" | "note">(canReply && !closed ? "reply" : "note");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<AttachmentInput[]>([]);
  const [uploading, setUploading] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  // One key per message attempt: a retry after a network error can't create a duplicate.
  const key = useRef(crypto.randomUUID());

  const replyBlocked = !canReply
    ? "You don’t have permission to reply to customers."
    : closed
      ? "This thread is closed. Reopen it to reply."
      : null;
  const noteBlocked = !canNote ? "You don’t have permission to add internal notes." : null;
  const blocked = mode === "reply" ? replyBlocked : noteBlocked;
  const everythingBlocked = replyBlocked !== null && noteBlocked !== null;

  if (everythingBlocked) {
    return (
      <div className={styles.composerBlocked} role="status">
        {replyBlocked}
      </div>
    );
  }

  const empty = text.trim().length === 0 && files.length === 0;
  const submit = () => {
    if (blocked || empty || send.isPending || uploading > 0) return;
    send.mutate(
      {
        input: {
          content: text.trim(),
          internal: mode === "note",
          attachments: files.length ? files : undefined,
        },
        key: key.current,
      },
      {
        onSuccess: () => {
          setText("");
          setFiles([]);
          key.current = crypto.randomUUID();
        },
        onError: (e) => toast.error(errorMessage(e), "Message not sent"),
      },
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    for (const f of picked) {
      setUploading((n) => n + 1);
      try {
        const up = await uploadFile(f);
        setFiles((l) => [
          ...l,
          { filename: up.filename, url: up.url, contentType: up.contentType, size: up.size },
        ]);
      } catch (err) {
        toast.error(errorMessage(err), `Couldn’t upload ${f.name}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const tabs = [
    { id: "reply", label: "Reply", disabled: replyBlocked !== null },
    {
      id: "note",
      label: (
        <span className="row">
          <Lock size={12} aria-hidden="true" /> Internal note
        </span>
      ),
      disabled: noteBlocked !== null,
    },
  ];

  return (
    <form
      className={styles.composer}
      data-mode={mode}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Tabs
        tabs={tabs}
        value={mode}
        onChange={(v) => setMode(v === "note" ? "note" : "reply")}
        label="Message type"
      />
      {blocked && (
        <p className={styles.composerNote} role="status">
          {blocked}
        </p>
      )}
      <Textarea
        aria-label={mode === "note" ? "Internal note" : "Reply to customer"}
        placeholder={
          mode === "note"
            ? "Write an internal note — only staff can see this…"
            : "Reply to the customer…  (Enter to send, Shift+Enter for a new line)"
        }
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        disabled={blocked !== null}
        maxLength={4000}
        rows={3}
      />
      {files.length > 0 && (
        <ul className={styles.chips} role="list" aria-label="Attachments">
          {files.map((f) => (
            <li key={f.url} className={styles.chip}>
              <Paperclip size={12} aria-hidden="true" />
              <span className="truncate">{f.filename}</span>
              <IconButton
                label={`Remove ${f.filename}`}
                size="sm"
                icon={<X />}
                onClick={() => setFiles((l) => l.filter((x) => x.url !== f.url))}
              />
            </li>
          ))}
        </ul>
      )}
      <div className={styles.composerActions}>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => void onPick(e)} />
        <Button
          size="sm"
          variant="ghost"
          leftIcon={uploading > 0 ? <Spinner size="sm" label="" /> : <Paperclip size={14} />}
          disabled={blocked !== null}
          onClick={() => fileInput.current?.click()}
        >
          {uploading > 0 ? "Uploading…" : "Attach"}
        </Button>
        <span className="grow" />
        <span className="text-xs text-muted" aria-live="off">
          {text.length}/4000
        </span>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          leftIcon={<Send size={14} />}
          loading={send.isPending}
          disabled={blocked !== null || empty || uploading > 0}
        >
          {mode === "note" ? "Add note" : "Send"}
        </Button>
      </div>
    </form>
  );
}
