/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { Avatar, Button, Card, Field, Input } from "@openmodmail/ui";
import { DISCORD_LOGIN_URL, unlinkDiscord, updateProfile } from "../../api/auth";
import { useAuth } from "../../auth/context";
import { Callout } from "../../components/Callout";
import { Page, PageHeader } from "../../components/PageHeader";
import { useApiMutation } from "../../lib/useApiMutation";
import styles from "../../components/shared.module.css";

export default function ProfilePage() {
  const { user, setMe, workspace, role } = useAuth();
  const [params] = useSearchParams();
  const [name, setName] = useState(user?.displayName ?? "");
  const [alias, setAlias] = useState(user?.alias ?? "");
  const save = useApiMutation(
    (v: { name: string; alias: string }) => updateProfile(v.name, v.alias || null),
    {
      success: "Profile updated",
      onSuccess: (me) => setMe(me),
    },
  );
  const unlink = useApiMutation(() => unlinkDiscord(), {
    success: "Discord unlinked",
    onSuccess: (me) => setMe(me),
  });
  if (!user) return null;
  const trimmed = name.trim();
  const trimmedAlias = alias.trim();
  const invalid = trimmed.length === 0 || trimmed.length > 60 || trimmedAlias.length > 60;
  const unchanged = trimmed === user.displayName && trimmedAlias === (user.alias ?? "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!invalid && !unchanged) save.mutate({ name: trimmed, alias: trimmedAlias });
  };

  return (
    <Page>
      <PageHeader title="Profile" description="How you appear to your team." />
      <div className={styles.sections}>
        {params.get("discord") === "linked" && (
          <Callout tone="ok" icon={<CheckCircle2 size={16} />}>
            Discord account linked.
          </Callout>
        )}
        <Card>
          <form className={styles.form} onSubmit={submit} noValidate>
            <div className={styles.person}>
              <Avatar name={user.displayName} src={user.avatarUrl ?? undefined} size="lg" />
              <div>
                <span className={styles.personName}>{user.displayName}</span>
                <span className={styles.sub}>
                  {role?.name ?? "No role"} · {workspace?.name ?? "No workspace"}
                </span>
              </div>
            </div>
            <Field
              label="Display name"
              required
              error={invalid ? "Enter a name up to 60 characters." : null}
            >
              <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field
              label="Hidden name (optional)"
              hint="Customers see this instead of your display name, including when you reply from Discord. Your team still sees your real name."
              error={trimmedAlias.length > 60 ? "Up to 60 characters." : null}
            >
              <Input
                value={alias}
                maxLength={60}
                placeholder="e.g. Support Team"
                onChange={(e) => setAlias(e.target.value)}
              />
            </Field>
            <Field label="Email" hint="Your sign-in address. Ask an administrator to change it.">
              <Input value={user.email ?? "Not set (signed in with Discord)"} readOnly />
            </Field>
            <div className={styles.formActions}>
              <Button
                type="submit"
                variant="primary"
                loading={save.isPending}
                disabled={invalid || unchanged}
              >
                Save changes
              </Button>
            </div>
          </form>
        </Card>
        <Card>
          <h2 className="text-md" style={{ margin: "0 0 var(--space-2)" }}>
            Discord
          </h2>
          <p
            className="text-sm"
            style={{ margin: "0 0 var(--space-3)", color: "var(--text-secondary)" }}
          >
            {user.discordLinked
              ? `Linked as ${user.discordUsername ?? "your Discord account"}. It is used for sign-in, Discord notifications and so your team can see which Discord account is yours.`
              : "Link your Discord account to sign in with it and get Discord notifications."}
          </p>
          {user.discordLinked ? (
            <Button
              variant="secondary"
              loading={unlink.isPending}
              onClick={() => unlink.mutate(undefined)}
            >
              Unlink Discord
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => window.location.assign(DISCORD_LOGIN_URL)}>
              Connect Discord
            </Button>
          )}
        </Card>
      </div>
    </Page>
  );
}
