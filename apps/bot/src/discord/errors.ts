/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { AppError } from "@openmodmail/core";

/** Map a thrown error to a message that is safe to show in Discord. */
export function friendlyError(e: unknown): string {
  if (e instanceof AppError) {
    switch (e.code) {
      case "forbidden":
        return "You don't have permission to do that. Ask an admin to map your Discord role in the dashboard.";
      case "not_found":
        return "That thread or record no longer exists.";
      case "conflict":
        return e.message;
      case "bad_request":
        return e.message;
      default:
        return "Something went wrong. Please try again.";
    }
  }
  return "Something went wrong. Please try again.";
}
