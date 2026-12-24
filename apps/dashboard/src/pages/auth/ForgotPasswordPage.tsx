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
import { Button, Field, Input } from "@openmodmail/ui";
import { forgotPassword } from "../../api/auth";
import { AuthLayout } from "../../layouts/AuthLayout";
import { AuthLink, FormError } from "./shared";
import styles from "./auth.module.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const m = useMutation({ mutationFn: () => forgotPassword(email.trim()) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your account email and we’ll generate a reset link."
      footer={<AuthLink to="/login">Back to sign in</AuthLink>}
    >
      {m.isSuccess ? (
        <div className={styles.success} role="status">
          If an account exists for that address, a reset link has been generated. OpenModmail has no
          mail transport built in yet, so the workspace operator can find the link in the server
          log.
        </div>
      ) : (
        <form className={styles.form} onSubmit={submit}>
          <FormError error={m.error} />
          <Field label="Email" required>
            <Input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
            />
          </Field>
          <Button type="submit" variant="primary" size="lg" loading={m.isPending} fullWidth>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
