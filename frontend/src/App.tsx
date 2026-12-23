import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import Layout from "./components/Layout";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import DatasetsPage from "./pages/DatasetsPage";
import UploadWizardPage from "./pages/UploadWizardPage";
import RuleStudioPage from "./pages/RuleStudioPage";
import RunResultsPage from "./pages/RunResultsPage";
import DatasetHistoryPage from "./pages/DatasetHistoryPage";
import SettingsPage from "./pages/SettingsPage";
export default function App() {
  const { user } = useAuth();
  if (!user) return <LoginPage />;
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/datasets" element={<DatasetsPage />} />
        <Route path="/upload/:d" element={<UploadWizardPage />} />
        <Route path="/rules/:d/:r" element={<RuleStudioPage />} />
        <Route path="/runs/:d/:r" element={<RunResultsPage />} />
        <Route path="/history/:d" element={<DatasetHistoryPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </Layout>
  );
}
