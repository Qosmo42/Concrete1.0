/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  IconButton,
  Input,
  Select,
  Skeleton,
  type BadgeTone,
} from "@openmodmail/ui";
import { updateGuild, updateSettings } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { GuildLink, IntegrationsResponse, WorkspaceSettings } from "../../api/types";
import { useAuth } from "../../auth/context";
import { Callout } from "../../components/Callout";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import { useRolesQuery } from "../../features/staff/hooks";
import { useIntegrations, useSettings } from "../../features/settings/hooks";
import { rowsToMapping, toRows, type MappingRow } from "../../features/settings/validation";
import { useApiMutation } from "../../lib/useApiMutation";
import styles from "../../components/shared.module.css";

const DOCS = "https://github.com/Rathio12/OpenModmail/blob/main/docs/configuration/discord.md";
const TONES: Record<string, BadgeTone> = {
  CONNECTED: "success",
  ERROR: "danger",
  DISCONNECTED: "neutral",
};

function GuildCard({ guild, canEdit }: { guild: GuildLink; canEdit: boolean }) {
  const roles = useRolesQuery();
  const [category, setCategory] = useState(guild.ticketCategoryId ?? "");
  const [rows, setRows] = useState<MappingRow[]>(toRows(guild.roleMappings));
  const [error, setError] = useState<string | null>(null);
  const save = useApiMutation(
    (mapping: Record<string, string>) =>
      updateGuild(guild.id, { ticketCategoryId: category.trim() || null, roleMappings: mapping }),
    { success: "Server settings saved", invalidate: [qk.integrations] },
  );
  const submit = () => {
    const r = rowsToMapping(rows);
    setError(r.error);
    if (!r.error) save.mutate(r.mapping);
  };
  const set = (i: number, patch: Partial<MappingRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Card>
      <h3 className="text-md" style={{ margin: "0 0 var(--space-1)" }}>
        {guild.guildName ?? "Discord server"}
      </h3>
      <p
        className="text-sm"
        style={{ margin: "0 0 var(--space-4)", color: "var(--text-secondary)" }}
      >
        Server ID <code className={styles.inlineCode}>{guild.guildId}</code>
      </p>
      <div className={styles.form}>
        <Field
          label="Modmail category ID"
          hint="New modmail channels are created under this Discord category. Leave empty for none."
        >
          <Input
            value={category}
            inputMode="numeric"
            disabled={!canEdit}
            onChange={(e) => setCategory(e.target.value)}
          />
        </Field>
        <fieldset className={styles.group}>
          <legend>Role mapping</legend>
          <p
            className="text-sm"
            style={{ margin: "0 0 var(--space-3)", color: "var(--text-secondary)" }}
          >
            Members with a Discord role get the permissions of the OpenModmail role you map it to,
            for replying and commands inside modmail channels.
          </p>
          {rows.map((r, i) => (
            <div key={i} className={styles.formRow}>
              <Field label="Discord role ID">
                <Input
                  value={r.discordRoleId}
                  inputMode="numeric"
                  disabled={!canEdit}
                  onChange={(e) => set(i, { discordRoleId: e.target.value })}
                />
              </Field>
              <Field label="OpenModmail role">
                <Select
                  value={r.roleId}
                  disabled={!canEdit || roles.isPending}
                  onChange={(e) => set(i, { roleId: e.target.value })}
                >
                  <option value="">Choose a role…</option>
                  {roles.data?.roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {canEdit && (
                <IconButton
                  label={`Remove mapping ${i + 1}`}
                  icon={<Trash2 size={16} />}
                  onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                />
              )}
            </div>
          ))}
          {canEdit && (
            <Button
              variant="secondary"
              leftIcon={<Plus size={14} />}
              onClick={() => setRows((rs) => [...rs, { discordRoleId: "", roleId: "" }])}
            >
              Add mapping
            </Button>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}
        {canEdit && (
          <div className={styles.formActions}>
            <Button variant="primary" onClick={submit} loading={save.isPending}>
              Save server
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function Status({ data }: { data: IntegrationsResponse }) {
  const discord = data.integrations.find((i) => i.type === "discord");
  const state = !data.discordConfigured ? "NOT CONFIGURED" : (discord?.status ?? "DISCONNECTED");
  return (
    <Card>
      <div className={styles.toolbar} style={{ marginBottom: 0 }}>
        <h2 className="text-md" style={{ margin: 0, flex: 1 }}>
          Discord bot
        </h2>
        <Badge tone={TONES[state] ?? "warning"} dot>
          {state === "NOT CONFIGURED" ? "Not configured" : state[0] + state.slice(1).toLowerCase()}
        </Badge>
      </div>
      {!data.discordConfigured && (
        <Callout tone="warn">
          No bot token is set. Add <code className={styles.inlineCode}>DISCORD_TOKEN</code> to your
          environment, then restart the bot.{" "}
          <a href={DOCS} target="_blank" rel="noreferrer">
            Setup guide
          </a>
        </Callout>
      )}
      {discord?.lastError && <Callout tone="danger">{discord.lastError}</Callout>}
    </Card>
  );
}

type BotStatus = NonNullable<WorkspaceSettings["settings"]["botStatus"]>;
const DEFAULT_BOT_STATUS: BotStatus = {
  state: "online",
  activity: "custom",
  text: "DM me for support · {open} open threads",
};

/** The bot's Discord presence: a status line (not Rich Presence). {open} and {servers} are filled in live. */
function BotStatusCard({ canEdit }: { canEdit: boolean }) {
  const settings = useSettings();
  const current = settings.data?.settings.botStatus ?? DEFAULT_BOT_STATUS;
  const [draft, setDraft] = useState<BotStatus | null>(null);
  const value = draft ?? current;
  const save = useApiMutation((s: BotStatus) => updateSettings({ settings: { botStatus: s } }), {
    success: "Bot status saved",
    invalidate: [qk.settings],
    onSuccess: () => setDraft(null),
  });
  const set = (patch: Partial<BotStatus>) => setDraft({ ...value, ...patch });
  return (
    <Card>
      <h3 className="text-md" style={{ margin: "0 0 var(--space-1)" }}>
        Bot status
      </h3>
      <p
        className="text-sm"
        style={{ margin: "0 0 var(--space-4)", color: "var(--text-secondary)" }}
      >
        The status line members see under the bot. Use {"{open}"} for open threads and {"{servers}"}{" "}
        for the server count. Leave the text empty to show no status line.
      </p>
      <div className={styles.form}>
        <div className={styles.formRow}>
          <Field label="Presence">
            <Select
              value={value.state}
              disabled={!canEdit}
              onChange={(e) => set({ state: e.target.value as BotStatus["state"] })}
            >
              <option value="online">Online</option>
              <option value="idle">Idle</option>
              <option value="dnd">Do not disturb</option>
              <option value="invisible">Invisible</option>
            </Select>
          </Field>
          <Field label="Activity type">
            <Select
              value={value.activity}
              disabled={!canEdit}
              onChange={(e) => set({ activity: e.target.value as BotStatus["activity"] })}
            >
              <option value="custom">Custom status</option>
              <option value="playing">Playing</option>
              <option value="watching">Watching</option>
              <option value="listening">Listening to</option>
              <option value="competing">Competing in</option>
            </Select>
          </Field>
        </div>
        <Field label="Status text" hint="Up to 128 characters.">
          <Input
            value={value.text}
            maxLength={128}
            disabled={!canEdit}
            onChange={(e) => set({ text: e.target.value })}
          />
        </Field>
        {canEdit && (
          <div className={styles.formActions}>
            <Button
              variant="primary"
              loading={save.isPending}
              disabled={!draft}
              onClick={() => save.mutate(value)}
            >
              Save status
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

export default function DiscordSettingsPage() {
  const { can } = useAuth();
  const q = useIntegrations();
  return (
    <Page>
      <PageHeader title="Discord integration" description="Bot status, servers and role mapping." />
      <div className={styles.sections}>
        {q.isPending ? (
          <Skeleton width="100%" height={160} radius="var(--radius-lg)" />
        ) : q.isError ? (
          <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <>
            <Status data={q.data} />
            <BotStatusCard canEdit={can("settings.manage")} />
            {q.data.guilds.length === 0 ? (
              <EmptyState
                title="No servers yet"
                description="Invite the bot to a Discord server and it will appear here."
              />
            ) : (
              q.data.guilds.map((g) => (
                <GuildCard key={g.id} guild={g} canEdit={can("integrations.manage")} />
              ))
            )}
          </>
        )}
      </div>
    </Page>
  );
}
