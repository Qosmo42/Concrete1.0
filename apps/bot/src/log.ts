/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

export const log = {
  info: (msg: string): void => console.log(`[bot] ${msg}`),
  warn: (msg: string): void => console.warn(`[bot] ${msg}`),
  error: (msg: string, err?: unknown): void => {
    console.error(`[bot] ${msg}`, err instanceof Error ? err.message : (err ?? ""));
  },
};
