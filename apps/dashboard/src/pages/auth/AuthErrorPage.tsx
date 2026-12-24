/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useSearchParams } from "react-router-dom";
import { Button, EmptyState } from "@openmodmail/ui";
import { AlertTriangle } from "lucide-react";
import { Link } from "react-router-dom";
import { AuthLayout } from "../../layouts/AuthLayout";

const REASONS: Record<string, string> = {
  invalid_state: "The sign-in request expired or was tampered with. Please try again.",
  token_exchange_failed: "Discord rejected the sign-in. Please try again.",
  profile_fetch_failed: "We couldn’t read your Discord profile. Please try again.",
  oauth_error: "Something went wrong while signing in with Discord.",
};

export default function AuthErrorPage() {
  const [params] = useSearchParams();
  const reason = params.get("reason") ?? "";
  return (
    <AuthLayout title="Sign-in failed">
      <EmptyState
        tone="danger"
        icon={<AlertTriangle size={20} />}
        title="We couldn’t sign you in"
        description={REASONS[reason] ?? "An unknown error occurred during sign-in."}
        action={
          <Link to="/login">
            <Button variant="primary">Back to sign in</Button>
          </Link>
        }
      />
    </AuthLayout>
  );
}
