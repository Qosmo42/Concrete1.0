/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Button, EmptyState } from "@openmodmail/ui";
import { Hourglass, LogOut, ShieldAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/context";
import { AuthLayout } from "../layouts/AuthLayout";

/** Signed in, but not yet granted a workspace role. */
export function NoAccess() {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  return (
    <AuthLayout
      title="Waiting for an administrator"
      subtitle={user ? `Signed in as ${user.displayName}` : undefined}
    >
      <EmptyState
        icon={<Hourglass size={20} />}
        title="Your account has no workspace access yet"
        description="An administrator needs to add you to the workspace and give you a role. Once they do, reload this page."
        action={
          <div className="row">
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Check again
            </Button>
            <Button
              leftIcon={<LogOut size={14} />}
              onClick={() => void logout().then(() => navigate("/login", { replace: true }))}
            >
              Log out
            </Button>
          </div>
        }
      />
    </AuthLayout>
  );
}

/** Rendered by <RequirePermission> when the role lacks a permission for the page. */
export function Forbidden() {
  return (
    <EmptyState
      icon={<ShieldAlert size={20} />}
      title="You don’t have access to this page"
      description="Your role doesn’t include the permission this page needs. Ask a workspace administrator if you think this is a mistake."
    />
  );
}
