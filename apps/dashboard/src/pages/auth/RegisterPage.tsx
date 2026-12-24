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
import { Navigate, useNavigate } from "react-router-dom";
import { Button, Field, Input } from "@openmodmail/ui";
import { useAuth } from "../../auth/context";
import { FullPageSpinner } from "../../components/FullPageSpinner";
import { AuthLayout } from "../../layouts/AuthLayout";
import { AuthLink, DiscordButton, Divider, FormError, useAuthConfig } from "./shared";
import styles from "./auth.module.css";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const config = useAuthConfig();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const mismatch = confirm.length > 0 && confirm !== password;

  const m = useMutation({
    mutationFn: () => register({ email: email.trim(), password, displayName: displayName.trim() }),
    onSuccess: () => navigate("/", { replace: true }),
  });

  if (config.isPending) return <FullPageSpinner />;
  if (config.data && !config.data.registrationEnabled) return <Navigate to="/login" replace />;
  const setup = config.data?.setupRequired === true;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!mismatch) m.mutate();
  };
  return (
    <AuthLayout
      title={setup ? "Create the owner account" : "Create an account"}
      subtitle={
        setup
          ? "This first account becomes the workspace owner."
          : "Registration may need an administrator to grant you access."
      }
      footer={
        <>
          Already have an account? <AuthLink to="/login">Sign in</AuthLink>
        </>
      }
    >
      <form className={styles.form} onSubmit={submit}>
        <FormError error={m.error} />
        <Field label="Display name" required>
          <Input
            autoComplete="name"
            required
            maxLength={60}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            autoFocus
          />
        </Field>
        <Field label="Email" required>
          <Input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password" required hint="Use a long, unique password.">
          <Input
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field
          label="Confirm password"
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
          {setup ? "Create owner account" : "Create account"}
        </Button>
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
