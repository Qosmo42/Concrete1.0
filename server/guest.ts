/// <reference types="node" />
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import { root, UpstreamError } from "./lunivo";

const quota = z.object({
  remaining: z.number().int().min(0).max(10),
  resetsAt: z.iso.datetime(),
});

export function networkGroup(ip: string) {
  switch (isIP(ip)) {
    case 4:
      return ip;
    case 6: {
      if (ip.includes("%")) break;
      // Use the /64 prefix, so rotating IPv6 privacy addresses share a bucket.
      const canonical = new URL("http://[" + ip + "]/").hostname.slice(1, -1);
      const [a, b] = canonical.split("::");
      const left = a ? a.split(":") : [],
        right = b ? b.split(":") : [];
      const full = [
        ...left,
        ...Array(8 - left.length - right.length).fill("0"),
        ...right,
      ];
      if (full.slice(0, 6).join(":") === "0:0:0:0:0:ffff") {
        const high = parseInt(full[6], 16),
          low = parseInt(full[7], 16);
        return [high >> 8, high & 255, low >> 8, low & 255].join(".");
      }
      return full.slice(0, 4).join(":");
    }
  }
  throw new UpstreamError(503);
}

export function quotaClient(platformAddress?: string) {
  const key = process.env.WEB_GUEST_KEY;
  if (!key || key.length < 32 || process.env.VERCEL !== "1" || !platformAddress)
    throw new UpstreamError(503);
  const network = createHmac("sha256", key)
    .update(
      new Date().toISOString().slice(0, 10) +
        "|" +
        networkGroup(platformAddress),
    )
    .digest("hex");
  return async (token: string, reserve: boolean) => {
    const response = await fetch(root + "/web/guest-quota", {
      headers: {
        "Content-Type": "application/json",
        "X-Web-Key": key,
        Authorization: "Bearer " + token,
      },
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ network, reserve }),
    });
    if (!response.ok) throw new UpstreamError(response.status);
    return quota.parse((await response.json()).data);
  };
}
