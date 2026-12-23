import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { LoadingBlock } from "./components/ui";
import Dashboard from "./pages/Dashboard";

const Explorer = lazy(() => import("./pages/Explorer"));
const Builder = lazy(() => import("./pages/Builder"));
const Collections = lazy(() => import("./pages/Collections"));
const Docs = lazy(() => import("./pages/Docs"));
const Codegen = lazy(() => import("./pages/Codegen"));
const Compare = lazy(() => import("./pages/Compare"));
const Imports = lazy(() => import("./pages/Imports"));
const Settings = lazy(() => import("./pages/Settings"));
const NotFound = lazy(() => import("./pages/NotFound"));

export default function App() {
  return (
    <Suspense fallback={<LoadingBlock label="Loading workspace…" className="min-h-screen" />}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="explorer" element={<Explorer />} />
          <Route path="builder" element={<Builder />} />
          <Route path="collections" element={<Collections />} />
          <Route path="docs" element={<Docs />} />
          <Route path="codegen" element={<Codegen />} />
          <Route path="compare" element={<Compare />} />
          <Route path="imports" element={<Imports />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
