"use client";

import { useCallback, useEffect, useState } from "react";
import ChatPanel from "@/components/ChatPanel";
import ModelInfoPanel from "@/components/ModelInfoPanel";
import SettingsPanel from "@/components/SettingsPanel";
import TrainingPanel from "@/components/TrainingPanel";
import { getModelInfo, getTrainingStatus } from "@/lib/api";
import type { ModelInfo, Settings, TrainingStatus } from "@/lib/types";

export default function Home() {
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [status, setStatus] = useState<TrainingStatus | null>(null);
  const [offline, setOffline] = useState(false);
  const [settings, setSettings] = useState<Settings>({
    temperature: 0.3,
    top_k: 20,
    max_new_tokens: 160,
    use_tools: true,
    showTokens: false,
  });

  const refresh = useCallback(async () => {
    try {
      const [i, s] = await Promise.all([getModelInfo(), getTrainingStatus()]);
      setInfo(i);
      setStatus(s);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  // Poll quickly while training, slowly otherwise.
  const training = status?.state === "training" || status?.state === "preparing";
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, training ? 1500 : 8000);
    return () => clearInterval(id);
  }, [refresh, training]);

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <div>
          <h1 className="text-base font-semibold">MiniLLM</h1>
          <p className="text-xs text-slate-500">A Transformer language model trained from scratch on your Mac</p>
        </div>
        <nav className="flex items-center gap-4">
          <a href="/model-builder" className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">
            🛠 Model Builder
          </a>
          <a href={`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"}/docs`} target="_blank"
            className="text-xs text-slate-500 underline hover:text-slate-900">API docs</a>
        </nav>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-80 shrink-0 space-y-3 overflow-y-auto border-r border-slate-200 bg-slate-50 p-4 scrollbar-thin">
          <ModelInfoPanel info={info} offline={offline} />
          <TrainingPanel status={status} onChange={refresh} />
          <SettingsPanel value={settings} onChange={setSettings} />
        </aside>
        <main className="min-w-0 flex-1">
          <ChatPanel settings={settings} modelReady={!!info?.loaded} />
        </main>
      </div>
    </div>
  );
}
