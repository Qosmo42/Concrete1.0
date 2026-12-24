import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { SiteProvider } from './context/SiteContext';
import { OverviewPage } from './pages/OverviewPage';
import { InboxPage } from './pages/InboxPage';
import { LeadsPage } from './pages/LeadsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SitesPage } from './pages/SitesPage';
import { SandboxPage } from './pages/SandboxPage';
import { AiProvidersPage } from './pages/AiProvidersPage';
import { PromptsPage } from './pages/PromptsPage';
import { AiOpsPage } from './pages/AiOpsPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { FaqsPage } from './pages/FaqsPage';
import { KeywordsPage } from './pages/KeywordsPage';
import { CliReleasePage } from './pages/CliReleasePage';
import { UsersPage } from './pages/UsersPage';
import { LoginPage } from './pages/LoginPage';

export function App() {
  return (
    <SiteProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<OverviewPage />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/leads" element={<LeadsPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/sites" element={<SitesPage />} />
        <Route path="/sandbox" element={<SandboxPage />} />
        <Route path="/ai-providers" element={<AiProvidersPage />} />
        <Route path="/prompts" element={<PromptsPage />} />
        <Route path="/ai" element={<AiOpsPage />} />
        <Route path="/knowledge" element={<KnowledgePage />} />
        <Route path="/faqs" element={<FaqsPage />} />
        <Route path="/keywords" element={<KeywordsPage />} />
        <Route path="/cli" element={<CliReleasePage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </SiteProvider>
  );
}
