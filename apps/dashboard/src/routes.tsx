/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { lazy, type ReactElement } from "react";
import { Navigate, type RouteObject } from "react-router-dom";
import { RedirectIfAuthenticated, RequireAuth, RequirePermission } from "./auth/guards";
import type { Permission } from "./auth/permissions";
import { DashboardLayout } from "./layouts/DashboardLayout";

/**
 * Route table. To add a page:
 *  1. create src/pages/<area>/<Name>Page.tsx with a default export
 *  2. add a lazy() import + an entry below (wrap with gated() when it needs a permission)
 *  3. add a nav item in src/layouts/nav.ts if it belongs in the sidebar
 */
const LoginPage = lazy(() => import("./pages/auth/LoginPage"));
const RegisterPage = lazy(() => import("./pages/auth/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("./pages/auth/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/auth/ResetPasswordPage"));
const AuthErrorPage = lazy(() => import("./pages/auth/AuthErrorPage"));

const OverviewPage = lazy(() => import("./pages/overview/OverviewPage"));
const InboxPage = lazy(() => import("./pages/inbox/InboxPage"));
const TicketsPage = lazy(() => import("./pages/tickets/TicketsPage"));
const TicketPage = lazy(() => import("./pages/tickets/TicketPage"));
const CustomersPage = lazy(() => import("./pages/customers/CustomersPage"));
const CustomerDetailPage = lazy(() => import("./pages/customers/CustomerDetailPage"));
const StaffPage = lazy(() => import("./pages/staff/StaffPage"));
const TeamsPage = lazy(() => import("./pages/staff/TeamsPage"));
const RolesPage = lazy(() => import("./pages/staff/RolesPage"));
const AnalyticsPage = lazy(() => import("./pages/analytics/AnalyticsPage"));
const ActivityPage = lazy(() => import("./pages/analytics/ActivityPage"));
const GeneralSettingsPage = lazy(() => import("./pages/settings/GeneralSettingsPage"));
const DiscordSettingsPage = lazy(() => import("./pages/settings/DiscordSettingsPage"));
const ApiSettingsPage = lazy(() => import("./pages/settings/ApiSettingsPage"));
const WebhooksPage = lazy(() => import("./pages/settings/WebhooksPage"));
const CustomizationPage = lazy(() => import("./pages/settings/CustomizationPage"));
const ProfilePage = lazy(() => import("./pages/account/ProfilePage"));
const SecurityPage = lazy(() => import("./pages/account/SecurityPage"));
const PreferencesPage = lazy(() => import("./pages/account/PreferencesPage"));

/** Wrap a page element so it only renders when the user holds (any of) the permission(s). */
const gated = (
  permission: Permission | readonly Permission[],
  element: ReactElement,
): ReactElement => <RequirePermission permission={permission}>{element}</RequirePermission>;

export const routes: RouteObject[] = [
  {
    path: "/login",
    element: (
      <RedirectIfAuthenticated to="/">
        <LoginPage />
      </RedirectIfAuthenticated>
    ),
  },
  {
    path: "/register",
    element: (
      <RedirectIfAuthenticated to="/">
        <RegisterPage />
      </RedirectIfAuthenticated>
    ),
  },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  { path: "/reset-password", element: <ResetPasswordPage /> },
  { path: "/auth/error", element: <AuthErrorPage /> },
  {
    element: (
      <RequireAuth>
        <DashboardLayout />
      </RequireAuth>
    ),
    children: [
      { path: "/", element: <OverviewPage /> },
      { path: "/inbox", element: gated("tickets.read", <InboxPage />) },
      { path: "/inbox/:ticketId", element: gated("tickets.read", <InboxPage />) },
      { path: "/tickets", element: gated("tickets.read", <TicketsPage />) },
      { path: "/tickets/:ticketId", element: gated("tickets.read", <TicketPage />) },
      { path: "/customers", element: gated("customers.read", <CustomersPage />) },
      { path: "/customers/:id", element: gated("customers.read", <CustomerDetailPage />) },
      { path: "/staff", element: gated("staff.read", <StaffPage />) },
      { path: "/teams", element: gated("staff.read", <TeamsPage />) },
      { path: "/roles", element: gated("staff.read", <RolesPage />) },
      { path: "/analytics", element: gated("analytics.read", <AnalyticsPage />) },
      { path: "/activity", element: gated("audit.read", <ActivityPage />) },
      { path: "/settings/general", element: gated("settings.manage", <GeneralSettingsPage />) },
      { path: "/settings/discord", element: gated("integrations.manage", <DiscordSettingsPage />) },
      { path: "/settings/api", element: gated("integrations.manage", <ApiSettingsPage />) },
      { path: "/settings/webhooks", element: gated("integrations.manage", <WebhooksPage />) },
      { path: "/settings/customization", element: gated("settings.manage", <CustomizationPage />) },
      { path: "/account/profile", element: <ProfilePage /> },
      { path: "/account/security", element: <SecurityPage /> },
      { path: "/account/preferences", element: <PreferencesPage /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
];
