import { BrowserRouter } from "react-router-dom";
import { getBasePath } from "@/api/client";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { AuthProvider } from "@/contexts/AuthContext";
import { NoticeProvider } from "@/contexts/NoticeContext";
import { WebsiteProvider } from "@/contexts/WebsiteContext";
import { AppRouter } from "@/router/AppRouter";

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter basename={getBasePath() || undefined}>
        <WebsiteProvider>
          <AuthProvider>
            <NoticeProvider>
              <AppRouter />
            </NoticeProvider>
          </AuthProvider>
        </WebsiteProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
