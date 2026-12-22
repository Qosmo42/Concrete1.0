import { useEffect, useState } from "react";
import { groupLink, isRemembered, privateLink } from "../../lib/identity.ts";
import { Button } from "../../ui/Button.tsx";
import { CopyField } from "../../ui/CopyField.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { Disclosure } from "../../ui/Disclosure.tsx";
import { canShare, copyLink, shareLink } from "../../ui/sendLink.ts";

type ShareGroupProps = { eventId: string; title: string };

/** The group link in full, for a host whose friends do not have it yet. */
export function ShareGroup({ eventId, title }: ShareGroupProps) {
  return (
    <CopyField
      kind="group"
      title="Invite your friends"
      label="Group link"
      description="Send them this link. Anyone with it can see the event and answer."
      url={groupLink(eventId)}
      shareTitle={title}
    />
  );
}

/** The group link in one press: the share sheet on a phone, the clipboard anywhere else. */
export function ShareButton({ eventId, title }: ShareGroupProps) {
  const [result, setResult] = useState<"copied" | "blocked" | null>(null);
  const url = groupLink(eventId);
  const onPhone = canShare() && window.matchMedia("(pointer: coarse)").matches;

  useEffect(() => {
    if (result !== "copied") return;
    const timer = setTimeout(() => setResult(null), 4000);
    return () => clearTimeout(timer);
  }, [result]);

  async function send() {
    if (onPhone && (await shareLink(title, url))) return;
    setResult((await copyLink(url)) ? "copied" : "blocked");
  }

  return (
    <>
      <Button onClick={() => void send()}>
        {result === "copied" ? "Link copied" : onPhone ? "Share" : "Copy link"}
      </Button>
      <span className="visually-hidden" role="status">
        {result === "copied" && "Link copied. Send it to your friends."}
      </span>
      <Dialog open={result === "blocked"} onClose={() => setResult(null)} title="Copy this link">
        <p>Your browser blocked copying, so select the link and copy it yourself.</p>
        <CopyField
          kind="group"
          label="Group link"
          description="For your friends. Anyone with it can see the event."
          url={url}
          shareTitle={title}
        />
      </Dialog>
    </>
  );
}

type ShareSelfProps = { eventId: string; token: string; isHost: boolean };

export function ShareSelf({ eventId, token, isHost }: ShareSelfProps) {
  return (
    <Disclosure
      open={!isRemembered(eventId)}
      summary={
        <>
          <strong>Use another device</strong>
          <span className="field-hint">Copy your private link</span>
        </>
      }
    >
      <CopyField
        kind="private"
        label="Private link"
        description={
          isHost
            ? "Only for you. Opens this event as you, with control of it."
            : "Only for you. Opens this event as you. Do not share it."
        }
        url={privateLink(eventId, token)}
      />
    </Disclosure>
  );
}
