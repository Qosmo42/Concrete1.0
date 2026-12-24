/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import nodemailer, { type Transporter } from "nodemailer";
import type { Env } from "@openmodmail/config";

let transport: Transporter | null | undefined;

function getTransport(env: Env): Transporter | null {
  if (transport === undefined)
    transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
  return transport;
}

/** Sends a password reset email. Returns false when SMTP is not configured (the caller logs the link instead). */
export async function sendPasswordReset(env: Env, to: string, link: string): Promise<boolean> {
  const t = getTransport(env);
  if (!t) return false;
  await t.sendMail({
    from: env.SMTP_FROM,
    to,
    subject: "Reset your OpenModmail password",
    text: `Someone asked to reset the password for this account.\n\nUse this link within one hour:\n${link}\n\nIf this was not you, you can ignore this email.`,
  });
  return true;
}
