import type { EventView, Participant } from "../../../shared/contract.ts";
import * as api from "../../lib/api.ts";
import {
  adoptLinkToken,
  dropLinkToken,
  getLinkToken,
  getToken,
  rejectToken,
} from "../../lib/identity.ts";
import { findMe } from "./draft.ts";

export type Loaded = { view: EventView; token: string | null };

/** A private link for one person, opened where this browser is already someone else. */
export type Choice = {
  me: Participant;
  myToken: string;
  them: Participant;
  /** The event as the link's person sees it, ready to switch to. */
  loaded: Loaded;
};

export type Fetched = Loaded & { rejected: boolean; choice: Choice | null };

/**
 * Settle a private link opened in a browser that already has a token. Returns the choice to put to
 * the visitor when both work for different people, or whether the link's token was rejected.
 */
async function settleLink(eventId: string, link: string): Promise<Fetched | "rejected" | null> {
  const asLink = await api.getEvent(eventId, link);
  const them = findMe(asLink);
  if (!them) {
    dropLinkToken(eventId);
    return "rejected";
  }
  const token = getToken(eventId);
  const view = token === null ? null : await api.getEvent(eventId, token);
  const me = view && findMe(view);
  if (token && me && me.id !== them.id) {
    const choice = { me, them, loaded: { view: asLink, token: link }, myToken: token };
    return { view, token, rejected: false, choice };
  }
  adoptLinkToken(eventId, link);
  return null;
}

/** Load the event as the best identity this browser has, dropping any token the API rejects. */
export async function fetchEvent(eventId: string): Promise<Fetched> {
  const link = getLinkToken(eventId);
  const settled = link === null ? null : await settleLink(eventId, link);
  if (settled && settled !== "rejected") return settled;
  let rejected = settled === "rejected";
  for (;;) {
    const token = getToken(eventId);
    const view = await api.getEvent(eventId, token);
    if (!token || view.me) return { view, token, rejected, choice: null };
    rejected = true;
    rejectToken(eventId, token);
  }
}
