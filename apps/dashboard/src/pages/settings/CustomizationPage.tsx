/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type FormEvent } from "react";
import { Button, Card, Field, Input, Skeleton } from "@openmodmail/ui";
import { updateSettings } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { WorkspaceSettings } from "../../api/types";
import { useAuth } from "../../auth/context";
import { Callout } from "../../components/Callout";
import { Page, PageHeader } from "../../components/PageHeader";
import { ErrorBlock } from "../../components/QueryState";
import {
  DEFAULT_ACCENT,
  contrastText,
  normalizeHex,
  validateAccent,
  validateBrandName,
} from "../../features/customization/branding";
import { ImagePicker } from "../../features/customization/ImagePicker";
import { useSettings } from "../../features/settings/hooks";
import { useApiMutation } from "../../lib/useApiMutation";
import styles from "../../components/shared.module.css";

function Preview({ name, accent, logo }: { name: string; accent: string; logo: string | null }) {
  return (
    <div
      aria-label="Preview of a bot message"
      role="img"
      style={{
        borderLeft: `4px solid ${accent}`,
        background: "var(--bg-tertiary)",
        borderRadius: "var(--radius-md)",
        padding: "var(--space-3) var(--space-4)",
        maxWidth: 420,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-2)",
          marginBottom: "var(--space-2)",
        }}
      >
        {logo && <img src={logo} alt="" width={20} height={20} style={{ borderRadius: "50%" }} />}
        <strong className="text-sm">Support staff</strong>
      </div>
      <p className="text-sm" style={{ margin: 0 }}>
        Thanks for reaching out! We’ve received your message and will reply here shortly.
      </p>
      <p className="text-xs" style={{ margin: "var(--space-2) 0 0", color: "var(--text-muted)" }}>
        {name || "OpenModmail"}
      </p>
      <span
        style={{
          display: "inline-block",
          marginTop: "var(--space-3)",
          padding: "2px 10px",
          borderRadius: "var(--radius-sm)",
          background: accent,
          color: contrastText(accent),
          fontSize: "var(--text-xs)",
        }}
      >
        Accent
      </span>
    </div>
  );
}

function BrandingForm({ data }: { data: WorkspaceSettings }) {
  const { can } = useAuth();
  const manage = can("settings.manage");
  const b = data.branding;
  const [name, setName] = useState(b.name ?? "");
  const [accent, setAccent] = useState(b.accentColor ?? DEFAULT_ACCENT);
  const [logo, setLogo] = useState<string | null>(b.logoUrl ?? null);
  const [banner, setBanner] = useState<string | null>(b.bannerUrl ?? null);

  const nameErr = validateBrandName(name);
  const accentErr = validateAccent(accent);
  const normalized = normalizeHex(accent) ?? DEFAULT_ACCENT;
  const save = useApiMutation(
    () =>
      updateSettings({
        branding: { name: name.trim(), accentColor: normalized, logoUrl: logo, bannerUrl: banner },
      }),
    {
      success: "Branding saved. The bot will update its profile shortly.",
      invalidate: [qk.settings],
    },
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!nameErr && !accentErr) save.mutate();
  };

  return (
    <form className={styles.sections} onSubmit={submit} noValidate>
      <Card>
        <div className={styles.form}>
          <Field
            label="Display name"
            error={nameErr}
            hint="Shown in the footer of messages the bot sends."
          >
            <Input
              value={name}
              maxLength={60}
              disabled={!manage}
              onChange={(e) => setName(e.target.value)}
              placeholder="OpenModmail"
            />
          </Field>
          <Field
            label="Accent colour"
            error={accentErr}
            hint="Used for the colour bar on bot messages."
          >
            <div className={styles.copyRow}>
              <input
                type="color"
                aria-label="Pick accent colour"
                value={normalized}
                disabled={!manage}
                onChange={(e) => setAccent(e.target.value)}
                style={{
                  width: 44,
                  height: 36,
                  padding: 0,
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm)",
                  background: "transparent",
                }}
              />
              <Input
                value={accent}
                maxLength={7}
                disabled={!manage}
                onChange={(e) => setAccent(e.target.value)}
                aria-label="Accent colour hex"
              />
            </div>
          </Field>
        </div>
      </Card>
      <Card>
        <div className={styles.form}>
          <ImagePicker
            label="Logo (bot avatar)"
            hint="PNG, JPEG or GIF, up to 8 MB. Square images look best."
            value={logo}
            onChange={setLogo}
            disabled={!manage}
          />
          <ImagePicker
            label="Banner"
            hint="PNG, JPEG or GIF, up to 8 MB. Wide images (3:1) look best."
            value={banner}
            onChange={setBanner}
            disabled={!manage}
            shape="wide"
          />
          <Callout>
            The Discord bot applies the logo and banner automatically. Discord limits how often a
            bot can change its profile, so changes may take a few minutes.
          </Callout>
        </div>
      </Card>
      <Card>
        <h2 className="text-md" style={{ margin: "0 0 var(--space-3)" }}>
          Preview
        </h2>
        <Preview name={name.trim()} accent={normalized} logo={logo} />
      </Card>
      {manage && (
        <div className={styles.formActions}>
          <Button
            type="submit"
            variant="primary"
            loading={save.isPending}
            disabled={Boolean(nameErr || accentErr)}
          >
            Save branding
          </Button>
        </div>
      )}
    </form>
  );
}

export default function CustomizationPage() {
  const q = useSettings();
  return (
    <Page>
      <PageHeader
        title="Customization"
        description="Your bot’s name, logo, banner and accent colour."
      />
      {q.isPending ? (
        <Skeleton width="100%" height={360} radius="var(--radius-lg)" />
      ) : q.isError ? (
        <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <BrandingForm data={q.data} />
      )}
    </Page>
  );
}
