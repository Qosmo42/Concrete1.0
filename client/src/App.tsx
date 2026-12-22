import { invoke } from "@tauri-apps/api/core";
import { lazy, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import "./App.css";
import { AnalysisPage } from "./pages/AnalysisPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DiagnosticsPage } from "./pages/DiagnosticsPage";
import { KnowledgeCenterPage } from "./pages/KnowledgeCenterPage";
import { MeetingDetailPage } from "./pages/MeetingDetailPage";
import { MeetingsPage } from "./pages/MeetingsPage";
import { PeoplePage } from "./pages/PeoplePage";
import { PersonDetailPage } from "./pages/PersonDetailPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { ProjectAuthorizationDetailPage } from "./pages/ProjectAuthorizationDetailPage";
import { ProjectAuthorizationsPage } from "./pages/ProjectAuthorizationsPage";
import { QaPage } from "./pages/QaPage";
import { RecordingPage } from "./pages/RecordingPage";
import { ReviewsPage } from "./pages/ReviewsPage";
import { StartupGate } from "./pages/StartupGate";
import { TasksPage } from "./pages/TasksPage";
import { TranscriptPage } from "./pages/TranscriptPage";
import { RelationshipsPage } from "./pages/RelationshipsPage";
import { defaultRouteForMode } from "./domain/runtime";
import { governanceRoutes } from "./domain/governance";
import type { RuntimeMode } from "./domain/runtime";

const devLoginEnabled = import.meta.env.DEV;
const DevLoginPage = devLoginEnabled
  ? lazy(async () => {
      const module = await import("./pages/DevLoginPage");
      return { default: module.DevLoginPage };
    })
  : null;

function BusinessShell({ mode }: { mode: RuntimeMode }) {
  const defaultRoute = defaultRouteForMode(mode);

  return (
    <div className="app-shell">
      <aside>
        <div className="brand">Knowledge</div>
        <nav aria-label="主导航">
          <NavLink to="/dashboard">首页工作台</NavLink>
          <NavLink to="/meetings">会议列表</NavLink>
          <NavLink to="/reviews">审核中心</NavLink>
          <NavLink to="/knowledge">正式知识</NavLink>
          <NavLink to="/tasks">任务中心</NavLink>
          <NavLink to="/people">人物</NavLink>
          <NavLink to={governanceRoutes.relationships}>关系图谱</NavLink>
          <NavLink to={governanceRoutes.projectAuthorizations}>项目授权</NavLink>
          <NavLink to="/recording">开始录音</NavLink>
          <NavLink to="/qa">知识问答</NavLink>
          <NavLink to={governanceRoutes.privacy}>隐私与备份</NavLink>
          {devLoginEnabled && mode === "dev_local" && (
            <NavLink to="/dev-login">本地登录</NavLink>
          )}
          <NavLink to="/diagnostics">诊断</NavLink>
        </nav>
      </aside>
      <main>
        <Routes>
          <Route path="/" element={<Navigate to={defaultRoute} replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/meetings" element={<MeetingsPage />} />
          <Route path="/recording" element={<RecordingPage />} />
          <Route path="/meetings/:meetingId" element={<MeetingDetailPage />} />
          <Route
            path="/meetings/:meetingId/transcript"
            element={<TranscriptPage />}
          />
          <Route
            path="/meetings/:meetingId/analysis"
            element={<AnalysisPage />}
          />
          <Route path="/qa" element={<QaPage />} />
          <Route path="/reviews" element={<ReviewsPage />} />
          <Route path="/knowledge" element={<KnowledgeCenterPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/people/:personId" element={<PersonDetailPage />} />
          <Route
            path={governanceRoutes.relationships}
            element={<RelationshipsPage />}
          />
          <Route
            path={governanceRoutes.projectAuthorizations}
            element={<ProjectAuthorizationsPage />}
          />
          <Route
            path={governanceRoutes.projectAuthorizationDetail}
            element={<ProjectAuthorizationDetailPage />}
          />
          <Route path={governanceRoutes.privacy} element={<PrivacyPage />} />
          {DevLoginPage && (
            <Route path="/dev-login" element={<DevLoginPage mode={mode} />} />
          )}
          <Route path="*" element={<Navigate to={defaultRoute} replace />} />
        </Routes>
      </main>
    </div>
  );
}

function App() {
  const [mode, setMode] = useState<RuntimeMode | null>(null);

  useEffect(() => {
    void invoke<{ mode: RuntimeMode }>("get_startup_status")
      .then((status) => setMode(status.mode))
      .catch(() => setMode("invalid"));
  }, []);

  if (!mode) {
    return (
      <section className="page">
        <div className="placeholder">正在读取运行模式…</div>
      </section>
    );
  }

  return (
    <Routes>
      <Route path="/diagnostics" element={<DiagnosticsPage />} />
      <Route
        path="*"
        element={
          <StartupGate>
            <BusinessShell mode={mode} />
          </StartupGate>
        }
      />
    </Routes>
  );
}

export default App;
