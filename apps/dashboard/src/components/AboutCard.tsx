/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useQuery } from "@tanstack/react-query";
import { Card } from "@openmodmail/ui";
import { api } from "../api/client";
import { REPO_URL } from "./Brand";

interface About {
  name: string;
  version: string;
  originalAuthor: string;
  repository: string;
  license: string;
}

/** About / attribution. Shows the version this deployment runs and where the project comes from. */
export function AboutCard() {
  const q = useQuery({
    queryKey: ["about"],
    queryFn: () => api<About>("/about"),
    staleTime: Infinity,
  });
  const a = q.data;
  return (
    <Card>
      <h2 className="text-md" style={{ margin: "0 0 var(--space-3)" }}>
        About OpenModmail
      </h2>
      <p className="text-sm" style={{ margin: 0, color: "var(--text-secondary)" }}>
        Powered by{" "}
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
          OpenModmail
        </a>
        {a ? ` ${a.version}` : ""}. Originally developed by{" "}
        <a href="https://github.com/Rathio12" target="_blank" rel="noopener noreferrer">
          Rathio12
        </a>
        .
      </p>
      <p
        className="text-sm"
        style={{ margin: "var(--space-2) 0 0", color: "var(--text-secondary)" }}
      >
        Independent installation. This deployment may contain modifications. Licensed under the{" "}
        <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer">
          OpenModmail License
        </a>
        .
      </p>
    </Card>
  );
}
