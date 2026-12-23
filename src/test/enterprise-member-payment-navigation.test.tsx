import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnterpriseMemberView } from "@/mansa/components/dashboard/EnterpriseMemberView";

const { subscribeToCompanyOffersMock, fetchPublicCreatorProfileIdentityMock } = vi.hoisted(() => ({
  subscribeToCompanyOffersMock: vi.fn(),
  fetchPublicCreatorProfileIdentityMock: vi.fn(),
}));

vi.mock("@/mansa/components/dashboard/OfferCheckoutModal", () => ({
  OfferCheckoutModal: ({
    isOpen,
    offer,
    onPaymentSuccess,
  }: {
    isOpen: boolean;
    offer: { id: string; companyId: string; companyName: string; title: string };
    onPaymentSuccess: (subscription: Record<string, unknown>) => void;
  }) =>
    isOpen ? (
      <button
        type="button"
        onClick={() =>
          onPaymentSuccess({
            id: "subscription-confirmed-payment-test",
            companyId: offer.companyId,
            creatorId: "creator-payment-navigation-test",
            companyName: offer.companyName,
            productName: offer.title,
            productId: offer.id,
            status: "active",
            subscribedAt: "2026-12-14T13:00:00.000Z",
            hasJoined: true,
            hasPaidOffer: true,
            includedApps: ["dashboard", "support"],
            purchasedOfferIds: [offer.id],
            unlockedProductIds: [offer.id],
            telegramChannels: [],
          })
        }
      >
        Confirmer paiement SAS Pay
      </button>
    ) : null,
}));

vi.mock("@/mansa/services/supabaseCommunityService", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchMemberCommunities: vi.fn().mockResolvedValue(["company-paid-navigation-test"]),
}));

vi.mock("@/mansa/services/dbService", async (importOriginal) => ({
  ...(await importOriginal()),
  persistFreeMemberEntitlement: vi.fn().mockResolvedValue(undefined),
  subscribeToCompanyOffers: subscribeToCompanyOffersMock,
  getMemberProductsByIds: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/mansa/services/supabaseProfileService", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPublicCreatorProfileIdentity: fetchPublicCreatorProfileIdentityMock,
}));

const companyId = "company-paid-navigation-test";

beforeEach(() => {
  localStorage.clear();
  fetchPublicCreatorProfileIdentityMock.mockResolvedValue({
    uid: "creator-payment-navigation-test",
    displayName: "Créateur test",
    handle: "createur-test",
  });
  subscribeToCompanyOffersMock.mockImplementation((_id, callback) => {
    callback([
      {
        id: "offer-paid-navigation-test",
        title: "Offre payante de test",
        companyId,
        companyName: "Communauté achetée",
        category: "community",
        priceDisplay: "10 XOF",
        priceAmount: 10,
        currency: "XOF",
        pricingType: "paid",
        billingCycle: "monthly",
        includedApps: ["Telegram"],
      },
    ]);
    return () => {};
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("redirection après paiement membre", () => {
  it("transmet à la navigation l’identifiant de l’entreprise dont le paiement est confirmé", async () => {
    const onPaymentConfirmed = vi.fn();

    render(
      <EnterpriseMemberView
        lang="fr"
        user={{ uid: "member-payment-test", name: "Membre test", email: "member@example.test" }}
        subscription={
          {
            id: "subscription-before-payment-test",
            companyId,
            creatorId: "creator-payment-navigation-test",
            companyName: "Communauté achetée",
            productName: "Adhésion membre",
            status: "active",
            hasJoined: true,
            includedApps: ["dashboard", "support"],
            unlockedProductIds: [],
            purchasedOfferIds: [],
            hasPaidOffer: false,
            telegramChannels: [],
          } as any
        }
        onPaymentConfirmed={onPaymentConfirmed}
      />,
    );

    const productTabs = await screen.findAllByRole("button", { name: /Produits/ });
    fireEvent.click(productTabs[productTabs.length - 1]);
    fireEvent.click(await screen.findByRole("button", { name: /Offre payante de test/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Rejoindre maintenant" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmer paiement SAS Pay" }));

    await waitFor(() => expect(onPaymentConfirmed).toHaveBeenCalledWith(companyId));
  });
});
