/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

export const ticketChannelName = (number: number): string => `modmail-${number}`;
export const closedChannelName = (number: number): string => `closed-${number}`;

/** Extract the ticket number from a `modmail-N` / `closed-N` channel name. */
export function parseTicketNumber(name: string): number | null {
  const m = /^(?:modmail|ticket|closed)-(\d+)$/.exec(name);
  return m?.[1] ? Number(m[1]) : null;
}
