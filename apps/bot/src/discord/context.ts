/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { Client } from "discord.js";

/** Process-wide handles shared by the thin Discord adapters. */
export interface BotContext {
  client: Client;
  workspaceId: string;
}
