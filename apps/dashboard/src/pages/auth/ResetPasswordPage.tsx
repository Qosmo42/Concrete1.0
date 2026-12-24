/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button, EmptyState, Field, Input } from "@openmodmail/ui";
import { resetPassword } from "../../api/auth";
import { AuthLayout } from "../../layouts/AuthLayout";
import { AuthLink, FormError } from "./shared";
import styles from "./auth.module.css";

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const mismatch = confirm.length > 0 && confirm !== password;
  const m = useMutation({ mutationFn: () => resetPassword(token, password) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!mismatch) m.mutate();
  };

  return (
    <AuthLayout
      title="Choose a new password"
      footer={<AuthLink to="/login">Back to sign in</AuthLink>}
    >
      {!token ? (
        <EmptyState
          title="Reset link is missing its token"
          description="Open the full link you were given, or request a new one."
          action={<AuthLink to="/forgot-password">Request a new link</AuthLink>}
        />
      ) : m.isSuccess ? (
        <div className={styles.form}>
          <div className={styles.success} role="status">
            Your password was changed. You can sign in now.
          </div>
          <Button variant="primary" size="lg" onClick={() => navigate("/login", { replace: true })}>
            Go to sign in
          </Button>
        </div>
      ) : (
        <form className={styles.form} onSubmit={submit}>
          <FormError error={m.error} />
          <Field label="New password" required>
            <Input
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
            />
          </Field>
          <Field
            label="Confirm new password"
            required
            error={mismatch ? "Passwords do not match" : undefined}
          >
            <Input
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </Field>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={m.isPending}
            disabled={mismatch}
            fullWidth
          >
            Set new password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
