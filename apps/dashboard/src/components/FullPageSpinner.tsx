/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { Spinner } from "@openmodmail/ui";

export function FullPageSpinner() {
  return (
    <div style={{ display: "grid", placeItems: "center", minHeight: "100%", height: "100vh" }}>
      <Spinner size="lg" label="Loading" />
    </div>
  );
}
