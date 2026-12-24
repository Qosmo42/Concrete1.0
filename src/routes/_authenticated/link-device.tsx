import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { Smartphone, ShieldCheck } from "lucide-react";
import { createListenerLinkCode } from "@/lib/listener.functions";
import { radioHead } from "@/lib/radio";
export const Route = createFileRoute("/_authenticated/link-device")({ head: () => radioHead("Connect Android"), component: LinkDevice });
function LinkDevice() {
  const create = useServerFn(createListenerLinkCode);
  const mutation = useMutation({ mutationFn: create, retry: false, onSuccess: ({ code }) => { window.location.assign(`mickeyradio-app://link?code=${encodeURIComponent(code)}`); } });
  return <main className="page-content auth-page"><section className="auth-card">
    <div className="auth-emblem"><Smartphone size={30} /></div><div className="eyebrow">YOUR PRIVATE ANDROID PLAYER</div>
    <h1>Connect MickeyRadio for Android</h1><p>Open this page in Chrome. Only your authorized Google account can connect a device.</p>
    <button className="button-primary" disabled={mutation.isPending} onClick={() => mutation.mutate({})}>{mutation.isPending ? "Preparing connection…" : "Connect Android app"}</button>
    {mutation.data && <p><a className="button-secondary" href={`mickeyradio-app://link?code=${encodeURIComponent(mutation.data.code)}`} rel="noreferrer">Open MickeyRadio app</a></p>}
    {mutation.isError && <p role="alert">{mutation.error.message}</p>}
    <p>If nothing happened, open the MickeyRadio app and tap Link again.</p>
    <div className="auth-privacy"><ShieldCheck size={14} />One use, valid for ten minutes. Unlink any time in Settings.</div>
  </section></main>;
}
