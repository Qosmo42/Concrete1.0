import { Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { Spinner } from "@/components/common/Spinner";
import { AdminGuard } from "./AdminGuard";
import { Layout } from "./Layout";
import { ReceiverGuard } from "./ReceiverGuard";
import {
  adminAndroidRoute,
  adminAppLogsRoute,
  adminAuditLogsRoute,
  adminStatusRoute,
  authErrorRoute,
  entryRoute,
  paths,
  receiveRoute,
  sendRoute,
} from "./routes";

const EntryPage = entryRoute.page;
const AuthErrorPage = authErrorRoute.page;
const SendPage = sendRoute.page;
const ReceivePage = receiveRoute.page;
const AdminStatusPage = adminStatusRoute.page;
const AdminAppLogsPage = adminAppLogsRoute.page;
const AdminAuditLogsPage = adminAuditLogsRoute.page;
const AdminAndroidPage = adminAndroidRoute.page;

export function AppRouter() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path={paths.entry} element={<EntryPage />} />
        <Route path={paths.authError} element={<AuthErrorPage />} />
        <Route element={<Layout />}>
          <Route path={paths.send} element={<SendPage />} />
          <Route element={<ReceiverGuard />}>
            <Route path={paths.receive} element={<ReceivePage />} />
          </Route>
          <Route element={<AdminGuard />}>
            <Route path={paths.admin} element={<AdminLayout />}>
              <Route index element={<Navigate to={paths.adminStatus} replace />} />
              <Route path="status" element={<AdminStatusPage />} />
              <Route path="app-logs" element={<AdminAppLogsPage />} />
              <Route path="audit-logs" element={<AdminAuditLogsPage />} />
              <Route path="android" element={<AdminAndroidPage />} />
              <Route path="*" element={<Navigate to={paths.adminStatus} replace />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to={paths.entry} replace />} />
      </Routes>
    </Suspense>
  );
}
