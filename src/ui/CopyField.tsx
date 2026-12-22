import { useRef, useState } from "react";
import { Button } from "./Button.tsx";
import { TextInput } from "./Field.tsx";
import { KeyIcon, PeopleIcon } from "./icons.tsx";
import { canShare, copyLink, shareLink } from "./sendLink.ts";
import { Card } from "./Surface.tsx";

type CopyFieldProps = {
  /** `group` is for friends and can be shared. `private` can only be copied. */
  kind: "group" | "private";
  /** Names the link itself. */
  label: string;
  /** Shown instead of the label. */
  title?: string;
  description: string;
  url: string;
  /** Title passed to the share sheet. */
  shareTitle?: string;
};

export function CopyField(props: CopyFieldProps) {
  const { kind, label, title = label, description, url, shareTitle = "" } = props;
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const offerShare = kind === "group" && canShare();

  async function copy() {
    setMessage("");
    if (await copyLink(url)) {
      setMessage(kind === "private" ? "Private link copied. Keep it to yourself." : "Link copied.");
    } else {
      setMessage("Your browser blocked copying. Select the link above and copy it.");
      input.current?.select();
    }
  }

  async function share() {
    if (!(await shareLink(shareTitle, url))) await copy();
  }

  return (
    <Card className="copy-field" tone={kind === "private" ? "muted" : "plain"}>
      <div>
        <p className="copy-field-title">
          {kind === "private" ? <KeyIcon /> : <PeopleIcon />}
          {title}
        </p>
        <p className="field-hint">{description}</p>
      </div>
      <div className="copy-field-row">
        <TextInput
          ref={input}
          readOnly
          aria-label={label}
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
        {offerShare && (
          <Button variant="primary" onClick={() => void share()}>
            Share
          </Button>
        )}
        <Button
          variant={kind === "group" && !offerShare ? "primary" : "secondary"}
          onClick={() => void copy()}
        >
          {kind === "private" ? "Copy private link" : "Copy link"}
        </Button>
      </div>
      <p className="field-hint" role="status">
        {message}
      </p>
    </Card>
  );
}
