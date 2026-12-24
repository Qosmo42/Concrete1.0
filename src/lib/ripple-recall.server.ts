import { setResponseHeader } from "@tanstack/react-start/server";
import { boundedText } from "./content-sources.server";
import { fetchSourceResponse } from "./source-fetch.server";
import { recallRequest, recallDeckPage, recallDuePage } from "./ripple-recall";
import type { z } from "zod";

export async function readRippleRecall(input: z.infer<typeof recallRequest>) {
  const result = await fetchRippleRecall(input);
  setResponseHeader("Cache-Control", "private, no-store");
  return result;
}

// Read-only; usable outside a request (scheduled jobs). Never grades or mutates.
export async function fetchRippleRecall(input: z.infer<typeof recallRequest>) {
  const data = recallRequest.parse(input);
  const key = process.env["UDC_RIPPLE_RECALL_API_KEY"];
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  if (!key || !gatewayKey) throw new Error("Ripple Recall connection is not configured.");
  const url = new URL(`https://connector-gateway.lovable.dev/udc_ripple_recall/${data.kind}`);
  url.searchParams.set("limit", "10");
  if (data.cursor) url.searchParams.set("cursor", data.cursor);
  if (data.kind === "due" && data.deckId) url.searchParams.set("deck_id", data.deckId);
  const response = await fetchSourceResponse(url, { method: "GET", headers: { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": key }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Ripple Recall could not complete this read (${response.status}).`);
  const value: unknown = JSON.parse(await boundedText(response, 500000));
  return data.kind === "decks" ? { kind: "decks" as const, page: recallDeckPage.parse(value) } : { kind: "due" as const, page: recallDuePage.parse(value) };
}