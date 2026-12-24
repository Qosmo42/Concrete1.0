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
import { Link, useNavigate } from "react-router-dom";
import { Button, Field, Input } from "@openmodmail/ui";
import { useAuth } from "../../auth/context";
import { AuthLayout } from "../../layouts/AuthLayout";
import { AuthLink, DiscordButton, Divider, FormError, useAuthConfig, useNextPath } from "./shared";
import styles from "./auth.module.css";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const next = useNextPath();
  const config = useAuthConfig();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const m = useMutation({
    mutationFn: () => login(email.trim(), password),
    onSuccess: () => navigate(next, { replace: true }),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  const setup = config.data?.setupRequired === true;

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Welcome back. Sign in to your workspace."
      footer={
        config.data?.registrationEnabled && !setup ? (
          <>
            New here? <AuthLink to="/register">Create an account</AuthLink>
          </>
        ) : undefined
      }
    >
      {setup && (
        <div className={styles.notice} role="status">
          <strong>Welcome to OpenModmail</strong>
          <span>
            No accounts exist yet. The first account you create becomes the workspace owner.
          </span>
          <Link to="/register">
            <Button variant="primary" fullWidth>
              Create the owner account
            </Button>
          </Link>
        </div>
      )}
      <form className={styles.form} onSubmit={submit}>
        <FormError error={m.error} />
        <Field label="Email" required>
          <Input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
          />
        </Field>
        <Field label="Password" required>
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="primary" size="lg" loading={m.isPending} fullWidth>
          Sign in
        </Button>
        <div className={styles.rowLinks}>
          <AuthLink to="/forgot-password">Forgot password?</AuthLink>
        </div>
      </form>
      {config.data?.discordEnabled && (
        <>
          <Divider>or</Divider>
          <DiscordButton />
        </>
      )}
    </AuthLayout>
  );
}
