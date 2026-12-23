import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EnterpriseSubscription } from "../mansa/types";
import {
  appendLocalSupportMessage,
  getLocalCompanyMemberCount,
  getLocalSupportConversation,
  registerLocalCompanyMember,
  unregisterLocalCompanyMember,
} from "../mansa/utils/localCommunityStore";
import { saveSubscription } from "../mansa/utils/subscriptionsStorage";
import { loadDiscoverableCompanies, saveCompany } from "../mansa/utils/companyStorage";

vi.mock("../mansa/services/supabaseCommunityService", () => ({
  fetchCreatorCommunities: vi.fn().mockResolvedValue([]),
  fetchDiscoverableCommunities: vi.fn().mockRejectedValue(new Error("offline")),
  saveCommunityToSupabase: vi.fn().mockResolvedValue(undefined),
  deleteCommunityFromSupabase: vi.fn().mockResolvedValue(undefined),
  fetchCommunityMemberCount: vi.fn().mockResolvedValue(0),
}));

const createFreeSubscription = (
  memberId: string,
  companyId = "company-demo",
): EnterpriseSubscription => ({
  id: `sub-${companyId}-${memberId}`,
  companyId,
  companyName: "Entreprise de démonstration",
  productName: "Accès gratuit",
  priceDisplay: "Gratuit",
  status: "active",
  subscribedAt: new Date().toISOString(),
  includedApps: ["dashboard", "support"],
  telegramChannels: [],
  hasPaidOffer: false,
});

describe("local development community sync", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("counts separate free members once and removes them when they leave", () => {
    registerLocalCompanyMember("company-count", {
      memberId: "alice",
      email: "alice@example.test",
      name: "Alice",
    });
    registerLocalCompanyMember("company-count", {
      memberId: "alice",
      email: "alice@example.test",
      name: "Alice",
    });
    registerLocalCompanyMember("company-count", {
      memberId: "bob",
      email: "bob@example.test",
      name: "Bob",
    });

    expect(getLocalCompanyMemberCount("company-count")).toBe(2);

    unregisterLocalCompanyMember("company-count", "alice");
    expect(getLocalCompanyMemberCount("company-count")).toBe(1);
  });

  it("does not count an unjoined visitor preview as a member", () => {
    const preview = {
      ...createFreeSubscription("preview", "company-preview"),
      isCommunityPreview: true,
      hasJoined: false,
    };
    saveSubscription("preview@example.test", preview);

    expect(getLocalCompanyMemberCount("company-preview")).toBe(0);
  });

  it("does not restore member counts from legacy subscription storage", () => {
    window.localStorage.setItem(
      "mansa_enterprise_subscriptions_legacy@example.test",
      JSON.stringify([createFreeSubscription("legacy", "company-legacy")]),
    );

    expect(getLocalCompanyMemberCount("company-legacy")).toBe(0);
  });

  it("shows the member count on a locally cached creator company when offline", async () => {
    const { created, persisted } = saveCompany("creator-id", {
      id: "company-discoverable-demo",
      ownerUid: "creator-id",
      name: "Entreprise de démonstration",
      description: "Communauté de test",
      acceptedPayments: [],
      primaryCurrency: "XOF",
      discoverable: true,
    });
    await persisted;
    registerLocalCompanyMember(created.id, {
      memberId: "alice",
      email: "alice@example.test",
      name: "Alice",
    });

    const companies = await loadDiscoverableCompanies();
    expect(
      companies.find((company) => company.id === created.id)?.membersCount,
    ).toBe(1);
  });

  it("persists member messages and creator replies in the same conversation", () => {
    const updateListener = vi.fn();
    window.addEventListener("mansa_support_conversations_updated", updateListener);
    appendLocalSupportMessage({
      companyId: "company-support",
      memberEmail: "alice@example.test",
      memberName: "Alice",
      sender: "member",
      text: "Bonjour, j’ai besoin d’aide.",
    });
    appendLocalSupportMessage({
      companyId: "company-support",
      memberEmail: "alice@example.test",
      memberName: "Alice",
      sender: "creator",
      text: "Bonjour Alice, je regarde cela.",
    });

    const conversation = getLocalSupportConversation("company-support", "ALICE@example.test");
    expect(conversation?.messages.map((message) => message.sender)).toEqual(["member", "creator"]);
    expect(conversation?.messages).toHaveLength(2);
    expect(updateListener).toHaveBeenCalledTimes(2);
    window.removeEventListener("mansa_support_conversations_updated", updateListener);
  });
});
