import { setResponseHeader } from "@tanstack/react-start/server";
import { boundedText } from "./content-sources.server";
import { notesRequest, notesPage, peoplePage, noteDetail, personDetail } from "./mickeynotes";
import type { z } from "zod";
import { fetchSourceResponse } from "./source-fetch.server";

export async function readMickeyNotes(input: z.infer<typeof notesRequest>) {
  const data = notesRequest.parse(input);
  if (!data.id && data.kind === "notes" && data.q.length < 2) throw new Error("Enter at least two characters to search notes.");
  const key = process.env["UDC_MICKEYNOTES_API_KEY"];
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  if (!key || !gatewayKey) throw new Error("MickeyNotes connection is not configured.");
  const path = data.id ? `${data.kind}/${encodeURIComponent(data.id)}` : data.kind === "notes" ? "notes/search" : "people";
  const url = new URL(`https://connector-gateway.lovable.dev/udc_mickeynotes/${path}`);
  if (!data.id) { url.searchParams.set("limit", "10"); if (data.q) url.searchParams.set("q", data.q); }
  if (data.cursor && !(data.id && data.kind === "people")) url.searchParams.set("cursor", data.cursor);
  const response = await fetchSourceResponse(url, { headers: { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": key }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    // The upstream body can contain personal information; never log it.
    throw new Error(`MickeyNotes could not complete this read (${response.status}).`);
  }
  const value: unknown = JSON.parse(await boundedText(response, 250000));
  setResponseHeader("Cache-Control", "private, no-store");
  if (data.id) return data.kind === "notes" ? { kind: "note" as const, detail: noteDetail.parse(value) } : { kind: "person" as const, detail: personDetail.parse(value) };
  return data.kind === "notes" ? { kind: "notes" as const, page: notesPage.parse(value) } : { kind: "people" as const, page: peoplePage.parse(value) };
}