import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Smartphone } from "lucide-react";
import { useState } from "react";
import { listListenerDevices, unlinkListenerDevice } from "@/lib/listener.functions";
export function ListenerDevicesPanel() {
  const list = useServerFn(listListenerDevices), unlink = useServerFn(unlinkListenerDevice), qc = useQueryClient();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const devices = useQuery({ queryKey: ["listener-devices"], queryFn: () => list(), retry: false });
  const mutation = useMutation({ mutationFn: unlink, onSuccess: () => { setConfirmId(null); void qc.invalidateQueries({ queryKey: ["listener-devices"] }); } });
  return <section className="settings-panel"><h2><Smartphone size={19} />Linked devices</h2><p>Private Android listening and car voice notes. Unlinking stops this device’s access immediately.</p>
    <Link to="/link-device" className="button-secondary">Connect MickeyRadio for Android</Link>
    {devices.isPending && <p role="status">Loading linked devices…</p>}{devices.isError && <p role="alert">{devices.error.message}</p>}
    {devices.data?.devices.length === 0 && <p>No devices linked yet.</p>}
    {devices.data?.devices.map(d => <div key={d.id}><div className="setting-row"><div><strong>{d.name}</strong><p>Linked {new Date(d.created_at).toLocaleString()}<br />Last used: {d.last_used_at ? new Date(d.last_used_at).toLocaleString() : "Not yet"}</p></div><button className="button-secondary" aria-label={`Unlink ${d.name}`} disabled={mutation.isPending} onClick={() => setConfirmId(d.id)}>Unlink</button></div>{confirmId === d.id && <div><p>This device will lose access and need to connect again.</p><button className="button-primary" disabled={mutation.isPending} onClick={() => mutation.mutate({ data: { id: d.id } })}>Confirm unlink</button> <button className="button-secondary" disabled={mutation.isPending} onClick={() => setConfirmId(null)}>Cancel</button></div>}</div>)}
    {mutation.isError && <p role="alert">{mutation.error.message}</p>}
    {devices.data && !devices.data.captureKeySet && <p role="status">MickeyNotes key not set. Voice notes remain private and pending until the key is added.</p>}
  </section>;
}
