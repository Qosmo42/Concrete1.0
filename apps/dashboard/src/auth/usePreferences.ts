/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useCallback } from "react";
import { updatePreferences } from "../api/auth";
import type { UserPreferences } from "../api/types";
import { useAuth } from "./context";

/** Read and persist the signed-in user's preferences (PATCH /auth/preferences). */
export function usePreferences() {
  const { user, setMe, status } = useAuth();
  const update = useCallback(
    async (patch: UserPreferences): Promise<void> => {
      if (status !== "authenticated") return;
      const me = await updatePreferences(patch);
      setMe(me);
    },
    [setMe, status],
  );
  return { preferences: user?.preferences ?? ({} as UserPreferences), update };
}
