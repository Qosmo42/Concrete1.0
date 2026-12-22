import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Menu } from 'lucide-react';
import { AuthScreen } from './components/AuthModal';
import { Sidebar } from './components/Sidebar';
import { ToastContainer, type ToastItem } from './components/Toast';
import {
  d1Api,
  fetchD1Health,
  fetchHealth,
  logoutAccount,
  setAuthToken,
  updateRemoteSettings,
  type D1HealthReport,
} from './lib/api';
import { makeId, nowIso, studioRepo } from './lib/storage';
import { AiManagerPage } from './pages/AiManagerPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AssetsPage } from './pages/AssetsPage';
import { AudioStudioPage } from './pages/AudioStudioPage';
import { CalendarPage } from './pages/CalendarPage';
import { ClientsPage } from './pages/ClientsPage';
import { DashboardPage } from './pages/DashboardPage';
import { IdeasPage } from './pages/IdeasPage';
import { ImageStudioPage } from './pages/ImageStudioPage';
import { MediaStudioPage } from './pages/MediaStudioPage';
import { ProductionEnginePage } from './pages/ProductionEnginePage';
import { ProductionPage } from './pages/ProductionPage';
import { ResearchPage } from './pages/ResearchPage';
import { ScriptWriterPage } from './pages/ScriptWriterPage';
import { SeoPage } from './pages/SeoPage';
import { SettingsPage } from './pages/SettingsPage';
import { VideoStudioPage } from './pages/VideoStudioPage';
import {
  BUSINESS_DEFAULTS,
  NAV_ITEMS,
  type AnalyticsEntry,
  type AssetRecord,
  type AuthUserInfo,
  type BusinessType,
  type ChatMessage,
  type ClientRecord,
  type ContentDraft,
  type CreatorSettings,
  type GeneratorFormValues,
  type ModuleId,
  type ScheduleItem,
} from './types/studio';

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [booting, setBooting] = useState(true);
  const [d1Report, setD1Report] = useState<D1HealthReport | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [authUser, setAuthUser] = useState<AuthUserInfo | null>(null);

  const [settings, setSettings] = useState<CreatorSettings>(() => studioRepo.getSettings());
  const [drafts, setDrafts] = useState<ContentDraft[]>(() => studioRepo.listDrafts());
  const [schedules, setSchedules] = useState<ScheduleItem[]>(() => studioRepo.listSchedules());
  const [analytics, setAnalytics] = useState<AnalyticsEntry[]>(() => studioRepo.listAnalytics());
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>(() => studioRepo.listMessages());

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [sharedForm, setSharedForm] = useState<GeneratorFormValues>(() => {
    const s = studioRepo.getSettings();
    const base = BUSINESS_DEFAULTS[s.defaultBusiness];
    return {
      ...base,
      platform: s.defaultPlatform,
      language: s.defaultLanguage,
      contentStyle: s.defaultStyle,
      contentGoal: s.defaultGoal,
      topic: '',
    };
  });

  const isD1Mode = Boolean(d1Report?.d1Connected && d1Report.status === 'ok');

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = makeId('tst');
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadAllFromD1 = useCallback(async () => {
    const [proj, sch, anl, cli, ast, chat] = await Promise.all([
      d1Api.listProjects(),
      d1Api.listSchedules(),
      d1Api.listAnalytics(),
      d1Api.listClients(),
      d1Api.listAssets(),
      d1Api.listChatHistory(),
    ]);
    setDrafts(proj);
    setSchedules(sch);
    setAnalytics(anl);
    setClients(cli);
    setAssets(ast);
    setMessages(chat);
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [healthRes, d1Res] = await Promise.all([
          fetchHealth().catch(() => null),
          fetchD1Health(),
        ]);
        if (!active) return;
        if (healthRes) setGeminiConfigured(healthRes.geminiConfigured);
        setD1Report(d1Res);
        if (d1Res.d1Connected && d1Res.status === 'ok') {
          // Kosongkan state lokal agar tidak mencampur data antar akun pada mode D1
          setDrafts([]);
          setSchedules([]);
          setAnalytics([]);
          setClients([]);
          setAssets([]);
          setMessages([]);
        }
      } finally {
        if (active) setBooting(false);
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  async function handleAuthenticated(user: AuthUserInfo) {
    setAuthUser(user);
    setSettings((prev) => ({
      ...prev,
      creatorName: user.displayName,
      ...(user.settings as Partial<CreatorSettings>),
    }));
    try {
      await loadAllFromD1();
      notify('success', `Selamat datang, ${user.displayName}. Data dimuat dari Cloudflare D1.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat data dari D1.');
    }
  }

  async function handleLogout() {
    try {
      await logoutAccount();
    } catch {
      // ignore network error on logout
    }
    setAuthToken(null);
    setAuthUser(null);
    setDrafts([]);
    setSchedules([]);
    setAnalytics([]);
    setClients([]);
    setAssets([]);
    setMessages([]);
    notify('info', 'Anda telah keluar.');
  }

  function reloadPreviewStorage() {
    setSettings(studioRepo.getSettings());
    setDrafts(studioRepo.listDrafts());
    setSchedules(studioRepo.listSchedules());
    setAnalytics(studioRepo.listAnalytics());
    setMessages(studioRepo.listMessages());
  }

  function handleNavigate(moduleId: ModuleId, businessPreset?: BusinessType) {
    if (businessPreset) {
      setSharedForm((prev) => ({
        ...prev,
        ...BUSINESS_DEFAULTS[businessPreset],
        topic: prev.topic,
      }));
    }
    setActiveModule(moduleId);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  async function handleSaveDraft(
    draft: Omit<ContentDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<ContentDraft | null> {
    if (isD1Mode && authUser) {
      try {
        const saved = await d1Api.saveProject(draft);
        setDrafts(await d1Api.listProjects());
        return saved;
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Gagal menyimpan proyek ke D1.');
        throw err;
      }
    }
    const saved = studioRepo.saveDraft(draft);
    setDrafts(studioRepo.listDrafts());
    return saved;
  }

  async function handleRefreshProjects() {
    if (isD1Mode && authUser) {
      setDrafts(await d1Api.listProjects());
      return;
    }
    setDrafts(studioRepo.listDrafts());
  }

  async function handleDeleteDraft(id: string) {
    if (isD1Mode && authUser) {
      try {
        await d1Api.deleteProject(id);
        setDrafts(await d1Api.listProjects());
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Gagal menghapus proyek di D1.');
      }
      return;
    }
    studioRepo.deleteDraft(id);
    setDrafts(studioRepo.listDrafts());
  }

  function handleAttachFieldToDraft(
    draftId: string,
    field: 'imagePrompts' | 'videoPrompts' | 'audioPrompts',
    text: string
  ) {
    const found = drafts.find((d) => d.id === draftId);
    if (!found) return;
    const merged = found[field] ? `${found[field]}\n\n---\n\n${text}` : text;
    void handleSaveDraft({ ...found, [field]: merged });
  }

  function handleAttachSeoToDraft(draftId: string, seo: ContentDraft['seoMetadata']) {
    const found = drafts.find((d) => d.id === draftId);
    if (!found) return;
    void handleSaveDraft({ ...found, seoMetadata: seo });
  }

  async function handleSaveSchedule(
    item: Omit<ScheduleItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) {
    if (isD1Mode && authUser) {
      try {
        await d1Api.saveSchedule(item);
        setSchedules(await d1Api.listSchedules());
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Gagal menyimpan jadwal ke D1.');
      }
      return;
    }
    studioRepo.saveSchedule(item);
    setSchedules(studioRepo.listSchedules());
  }

  async function handleDeleteSchedule(id: string) {
    if (isD1Mode && authUser) {
      try {
        await d1Api.deleteSchedule(id);
        setSchedules(await d1Api.listSchedules());
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Gagal menghapus jadwal di D1.');
      }
      return;
    }
    studioRepo.deleteSchedule(id);
    setSchedules(studioRepo.listSchedules());
  }

  async function handleSaveAnalytics(
    entry: Omit<AnalyticsEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) {
    if (isD1Mode && authUser) {
      try {
        await d1Api.saveAnalytics(entry);
        setAnalytics(await d1Api.listAnalytics());
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Gagal menyimpan analytics ke D1.');
      }
      return;
    }
    studioRepo.saveAnalytics(entry);
    setAnalytics(studioRepo.listAnalytics());
  }

  async function handleDeleteAnalytics(id: string) {
    if (isD1Mode && authUser) {
      try {
        await d1Api.deleteAnalytics(id);
        setAnalytics(await d1Api.listAnalytics());
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Gagal menghapus analytics di D1.');
      }
      return;
    }
    studioRepo.deleteAnalytics(id);
    setAnalytics(studioRepo.listAnalytics());
  }

  async function handleSaveClient(
    client: Omit<ClientRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) {
    if (isD1Mode && authUser) {
      await d1Api.saveClient(client);
      setClients(await d1Api.listClients());
      return;
    }
    const ts = nowIso();
    if (client.id) {
      setClients((prev) =>
        prev.map((c) => (c.id === client.id ? { ...c, ...client, updatedAt: ts } : c))
      );
    } else {
      setClients((prev) => [
        {
          ...client,
          id: makeId('cli'),
          ownerId: 'preview-local',
          createdAt: ts,
          updatedAt: ts,
        },
        ...prev,
      ]);
    }
  }

  async function handleDeleteClient(id: string) {
    if (isD1Mode && authUser) {
      await d1Api.deleteClient(id);
      setClients(await d1Api.listClients());
      return;
    }
    setClients((prev) => prev.filter((c) => c.id !== id));
  }

  async function handleSaveAsset(
    asset: Omit<AssetRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) {
    if (isD1Mode && authUser) {
      await d1Api.saveAsset(asset);
      setAssets(await d1Api.listAssets());
      return;
    }
    const ts = nowIso();
    if (asset.id) {
      setAssets((prev) =>
        prev.map((a) => (a.id === asset.id ? { ...a, ...asset, updatedAt: ts } : a))
      );
    } else {
      setAssets((prev) => [
        {
          ...asset,
          id: makeId('ast'),
          ownerId: 'preview-local',
          createdAt: ts,
          updatedAt: ts,
        },
        ...prev,
      ]);
    }
  }

  async function handleDeleteAsset(id: string) {
    if (isD1Mode && authUser) {
      await d1Api.deleteAsset(id);
      setAssets(await d1Api.listAssets());
      return;
    }
    setAssets((prev) => prev.filter((a) => a.id !== id));
  }

  function handleMessagesChange(next: ChatMessage[]) {
    setMessages(next);
    if (isD1Mode && authUser) {
      if (next.length === 0) {
        void d1Api.clearChatHistory();
      }
      return;
    }
    studioRepo.saveMessages(next);
  }

  async function handleSaveSettings(next: CreatorSettings) {
    if (isD1Mode && authUser) {
      const res = await updateRemoteSettings({
        displayName: next.creatorName,
        settings: next as unknown as Record<string, unknown>,
      });
      setAuthUser(res.user);
      setSettings(next);
      return;
    }
    const saved = studioRepo.saveSettings(next);
    setSettings(saved);
  }

  async function handleSeedTemplates() {
    if (isD1Mode && authUser) {
      await handleSaveDraft({
        title: 'Template Ide: Organizer Dapur Hemat Ruang',
        businessType: 'Affiliate Marketing',
        platform: 'TikTok',
        status: 'Ide',
        niche: BUSINESS_DEFAULTS['Affiliate Marketing'].niche,
        language: 'Bahasa Indonesia',
        targetAudience: BUSINESS_DEFAULTS['Affiliate Marketing'].targetAudience,
        duration: '30-45 detik',
        contentStyle: BUSINESS_DEFAULTS['Affiliate Marketing'].contentStyle,
        contentGoal: BUSINESS_DEFAULTS['Affiliate Marketing'].contentGoal,
        hook: 'Isi hook 3 detik di Script Writer.',
        script: '',
        cta: 'Arahkan penonton cek tautan secara natural.',
        storyboard: [],
        platformAdaptations: [],
        imagePrompts: '',
        videoPrompts: '',
        audioPrompts: '',
        seoMetadata: { titles: [], description: '', hashtags: [], keywords: [], thumbnailConcept: '' },
        researchNotes: '',
        notes: 'Template kerangka awal (disimpan di D1).',
        ownerApproved: false,
      });
      notify('success', 'Template kerangka draft berhasil disimpan ke D1.');
      return;
    }
    studioRepo.seedStarterTemplates();
    setDrafts(studioRepo.listDrafts());
    notify('success', '3 template kerangka draft berstatus Ide berhasil ditambahkan.');
  }

  function handleResetAll() {
    studioRepo.resetAll();
    reloadPreviewStorage();
    setClients([]);
    setAssets([]);
    setSharedForm({
      ...BUSINESS_DEFAULTS['Affiliate Marketing'],
      topic: '',
    });
  }

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeModule)?.label || 'Dashboard';

  const contextSummary = useMemo(() => {
    const byBiz = ['Affiliate Marketing', 'Jasa Video AI', 'YouTube ASMR & Musik USA']
      .map((biz) => `${biz}: ${drafts.filter((d) => d.businessType === biz).length} draft`)
      .join(', ');
    const upcomingCount = schedules.filter((s) => s.status !== 'Terbit (Manual)').length;
    return `Jumlah proyek: ${drafts.length} (${byBiz}). Jadwal aktif: ${upcomingCount}. Klien UMKM: ${clients.length}. Aset Google Drive: ${assets.length}. Data analytics manual: ${analytics.length} entri.`;
  }, [drafts, schedules, analytics, clients, assets]);

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B162C] text-slate-200">
        <div className="flex items-center gap-3 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-blue-400" />
          <span>Memeriksa status Cloudflare D1 & AI Creator Studio...</span>
        </div>
      </div>
    );
  }

  // Pada Cloudflare Workers nyata dengan D1 aktif, wajib login agar tiap pengguna hanya mengakses datanya sendiri.
  if (isD1Mode && !authUser) {
    return (
      <>
        <AuthScreen onAuthenticated={handleAuthenticated} d1Message={d1Report?.message} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F4F7FB] text-[#0F172A]">
      <Sidebar
        activeModule={activeModule}
        onSelect={(id) => handleNavigate(id)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        draftCount={drafts.length}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline whitespace-nowrap shrink-0">
                AI Creator Studio
              </span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-display font-semibold text-[#0B162C]">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate('produksi')}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Produksi ({drafts.length})
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('ai-manager')}
              className="hidden rounded-lg bg-[#0B162C] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#16294f] sm:inline-flex whitespace-nowrap shrink-0"
            >
              AI Manager
            </button>
          </div>
        </header>

        {/* Banner kejujuran status D1 saat berjalan di luar Cloudflare Workers */}
        {!isD1Mode && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950 sm:px-6 lg:px-8">
            <span className="font-semibold">Status D1: Belum tersambung di preview. </span>
            {d1Report?.message || 'Deploy ke Cloudflare Workers untuk mengaktifkan D1 & login.'}{' '}
            <button
              type="button"
              onClick={() => handleNavigate('pengaturan')}
              className="font-semibold underline hover:text-amber-900"
            >
              Cek di Pengaturan
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activeModule === 'dashboard' && (
            <DashboardPage
              creatorName={authUser?.displayName || settings.creatorName}
              drafts={drafts}
              schedules={schedules}
              analytics={analytics}
              onNavigate={handleNavigate}
              onSeedTemplates={() => void handleSeedTemplates()}
            />
          )}

          {activeModule === 'ai-manager' && (
            <AiManagerPage
              messages={messages}
              onMessagesChange={handleMessagesChange}
              contextSummary={contextSummary}
              onNavigate={(id) => handleNavigate(id)}
              onSaveDraft={(d) => void handleSaveDraft(d)}
              onNotify={notify}
            />
          )}

          {activeModule === 'production-engine' && (
            <ProductionEnginePage
              initialForm={sharedForm}
              drafts={drafts}
              isD1Mode={isD1Mode}
              onFormChange={setSharedForm}
              onSaveDraft={handleSaveDraft}
              onDeleteDraft={handleDeleteDraft}
              onRefreshProjects={handleRefreshProjects}
              onNotify={notify}
            />
          )}

          {activeModule === 'riset-tren' && (
            <ResearchPage
              initialForm={sharedForm}
              onFormChange={setSharedForm}
              onSaveDraft={(d) => void handleSaveDraft(d)}
              onNotify={notify}
            />
          )}

          {activeModule === 'ide-konten' && (
            <IdeasPage
              initialForm={sharedForm}
              onFormChange={setSharedForm}
              onSaveDraft={(d) => void handleSaveDraft(d)}
              onSendToScript={(topic, form) => {
                setSharedForm({ ...form, topic });
                handleNavigate('script-writer');
              }}
              onNotify={notify}
            />
          )}

          {activeModule === 'script-writer' && (
            <ScriptWriterPage
              initialForm={sharedForm}
              onFormChange={setSharedForm}
              onSaveDraft={(d) => void handleSaveDraft(d)}
              onNotify={notify}
            />
          )}

          {activeModule === 'image-studio' && (
            <ImageStudioPage
              initialForm={sharedForm}
              onFormChange={setSharedForm}
              drafts={drafts}
              onAttachToDraft={(id, text) => handleAttachFieldToDraft(id, 'imagePrompts', text)}
              onSaveNewDraft={(d) => void handleSaveDraft(d)}
              onNotify={notify}
            />
          )}

          {activeModule === 'video-studio' && (
            <VideoStudioPage
              initialForm={sharedForm}
              onFormChange={setSharedForm}
              drafts={drafts}
              onAttachToDraft={(id, text) => handleAttachFieldToDraft(id, 'videoPrompts', text)}
              onSaveNewDraft={(d) => void handleSaveDraft(d)}
              onNotify={notify}
            />
          )}

          {activeModule === 'audio-studio' && (
            <AudioStudioPage
              initialForm={sharedForm}
              onFormChange={setSharedForm}
              drafts={drafts}
              onAttachToDraft={(id, text) => handleAttachFieldToDraft(id, 'audioPrompts', text)}
              onSaveNewDraft={(d) => void handleSaveDraft(d)}
              onNotify={notify}
            />
          )}

          {activeModule === 'media-studio' && (
            <MediaStudioPage
              drafts={drafts}
              isD1Mode={isD1Mode}
              onNotify={notify}
            />
          )}

          {activeModule === 'seo-metadata' && (
            <SeoPage
              initialForm={sharedForm}
              onFormChange={setSharedForm}
              drafts={drafts}
              onAttachSeoToDraft={handleAttachSeoToDraft}
              onSaveNewDraft={(d) => void handleSaveDraft(d)}
              onNotify={notify}
            />
          )}

          {activeModule === 'kalender' && (
            <CalendarPage
              schedules={schedules}
              drafts={drafts}
              onSaveSchedule={(item) => void handleSaveSchedule(item)}
              onDeleteSchedule={(id) => void handleDeleteSchedule(id)}
              onNotify={notify}
            />
          )}

          {activeModule === 'produksi' && (
            <ProductionPage
              drafts={drafts}
              onSaveDraft={(d) => void handleSaveDraft(d)}
              onDeleteDraft={(id) => void handleDeleteDraft(id)}
              onNotify={notify}
            />
          )}

          {activeModule === 'clients' && (
            <ClientsPage
              clients={clients}
              onSaveClient={handleSaveClient}
              onDeleteClient={handleDeleteClient}
              onSendBriefToScript={(client) => {
                setSharedForm({
                  ...BUSINESS_DEFAULTS['Jasa Video AI'],
                  niche: client.niche || BUSINESS_DEFAULTS['Jasa Video AI'].niche,
                  topic: `Klien: ${client.name}${client.businessName ? ` (${client.businessName})` : ''}\nBrief:\n${client.brief}`,
                });
                handleNavigate('script-writer');
              }}
              onNotify={notify}
            />
          )}

          {activeModule === 'assets' && (
            <AssetsPage
              assets={assets}
              drafts={drafts}
              onSaveAsset={handleSaveAsset}
              onDeleteAsset={handleDeleteAsset}
              onNotify={notify}
            />
          )}

          {activeModule === 'analytics' && (
            <AnalyticsPage
              entries={analytics}
              drafts={drafts}
              onSaveEntry={(e) => void handleSaveAnalytics(e)}
              onDeleteEntry={(id) => void handleDeleteAnalytics(id)}
              onNotify={notify}
            />
          )}

          {activeModule === 'pengaturan' && (
            <SettingsPage
              settings={settings}
              authUser={authUser}
              geminiConfigured={geminiConfigured}
              d1Report={d1Report}
              draftCount={drafts.length}
              scheduleCount={schedules.length}
              analyticsCount={analytics.length}
              clientCount={clients.length}
              assetCount={assets.length}
              onD1ReportChange={setD1Report}
              onSaveSettings={handleSaveSettings}
              onLogout={handleLogout}
              onDataImported={reloadPreviewStorage}
              onResetAll={handleResetAll}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
