import { useAuth } from "../context/AuthContext";
import { api, useData } from "../api/client";
import Card, { Notice } from "../components/NeonCard";
import Panel from "../components/SesSetupPanel";
import { useState } from "react";
export default function SettingsPage() {
  const { user } = useAuth(),
    p = useData("preferences"),
    [error, set] = useState("");
  return (
    <>
      <h1>Settings</h1>
      <Card title={user?.display_name}>
        <p>{user?.email}</p>
        {p.data && (
          <label className="row">
            <input
              type="checkbox"
              checked={p.data.notify}
              onChange={async (e) => {
                try {
                  await api("preferences", "PUT", { notify: e.target.checked });
                  p.refresh();
                } catch (x: any) {
                  set(x.message);
                }
              }}
            />
            Allow summaries for datasets with email enabled
          </label>
        )}
        <Notice text={error || p.error} />
      </Card>
      <Panel />
    </>
  );
}
