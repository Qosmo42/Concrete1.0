import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfferCheckoutModal } from "@/mansa/components/dashboard/OfferCheckoutModal";
import { prepareTemporaryFreeCheckoutOffer } from "@/mansa/utils/temporaryFreeAccess";
import type { CreatorPlatformOffer } from "@/mansa/types";
import { supabase } from "@/mansa/services/supabase";

vi.mock("@/mansa/services/dbService", () => ({
  createRealTransaction: vi.fn().mockResolvedValue(undefined),
  persistFreeMemberEntitlement: vi.fn().mockResolvedValue(undefined),
  persistVerifiedMemberEntitlement: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/mansa/services/creatorPayoutLedger", () => ({
  recordConfirmedSale: vi.fn().mockResolvedValue(undefined),
}));

const paidOffer: CreatorPlatformOffer = {
  id: "offer-scalping",
  title: "Accès Club VIP Scalping",
  companyId: "good-money",
  companyName: "Good money",
  category: "community",
  priceDisplay: "15 000 XOF",
  priceAmount: 15000,
  currency: "XOF",
  pricingType: "paid",
  billingCycle: "monthly",
  includedApps: ["Telegram", "Discord"],
  pricingOptions: [{ id: "monthly", name: "Mensuel", price: 15000, billing: "par mois" }],
};
const freeOffer: CreatorPlatformOffer = {
  ...paidOffer,
  pricingType: "free",
  priceAmount: 0,
  priceDisplay: "0 XOF Gratuit",
};
const euroOffer: CreatorPlatformOffer = {
  ...paidOffer,
  priceAmount: 10,
  priceDisplay: "10 €",
  currency: "EUR",
  pricingOptions: [{ id: "monthly", name: "Mensuel", price: 10, billing: "par mois" }],
};

describe("temporary free checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const sessionResult = {
      data: { session: { access_token: "test-session-token" } },
      error: null,
    } as unknown as Awaited<ReturnType<typeof supabase.auth.getSession>>;
    vi.spyOn(supabase.auth, "getSession").mockResolvedValue(sessionResult);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("lets a customer pay a euro-priced offer in the local Mobile Money currency", async () => {
    const onPaymentSuccess = vi.fn();
    const onClose = vi.fn();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          invoice: { paymentId: "test-invoice" },
          confirmationToken: "signed-test-receipt",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          invoice: {
            creatorNetAmount: 6500,
            grossAmount: 6576,
            providerFee: 0,
            platformFee: 0,
            currency: "XAF",
          },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <OfferCheckoutModal
        isOpen
        onClose={onClose}
        offer={euroOffer}
        user={{ uid: "test-customer", name: "Client test", email: "client@example.test" }}
        onPaymentSuccess={onPaymentSuccess}
      />,
    );

    const phoneInput = screen.getByLabelText("Numéro de téléphone");
    const dialCode = screen.getByRole("combobox", { name: "Indicatif international" });
    expect(phoneInput).toBeEnabled();
    expect(dialCode).toBeEnabled();
    fireEvent.change(phoneInput, { target: { value: "06 123 45 67" } });
    expect(screen.queryByText(/Disponible pour \+242/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Format attendu|Saisie sans indicatif/)).not.toBeInTheDocument();
    expect(
      screen.queryByText(
        /Numéro valide|Numéro conforme|Numéro incompatible|Longueur de numéro incorrecte/,
      ),
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Payer/ })).toBeEnabled();
    });
    expect(screen.getAllByText("10 €").length).toBeGreaterThan(0);
    expect(screen.queryByText(/À régler/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Payer 6.?576 FCFA/ })).toBeEnabled();
    expect(screen.queryByText(/devise.*prise en charge/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/n'est pas compatible avec MTN/i)).not.toBeInTheDocument();
    expect(phoneInput).toBeEnabled();
    expect(dialCode).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: /Payer/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const invoicePayload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(invoicePayload).toMatchObject({ grossAmount: 6576, currency: "XAF" });
    expect(invoicePayload.returnUrl).toBe(`${window.location.origin}/app`);
    expect(fetchMock.mock.calls[0][1].body).toContain('"paymentProvider":"saspay"');
    expect(fetchMock.mock.calls[1][0]).toBe("/api/payment/invoices/test-invoice/confirm");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      confirmationToken: "signed-test-receipt",
    });
    expect(await screen.findByRole("heading", { name: "Paiement réussi" })).toBeInTheDocument();
    expect(screen.getByText("Redirection vers votre espace membre…")).toBeInTheDocument();
    expect(onPaymentSuccess).not.toHaveBeenCalled();
    await waitFor(
      () => {
        expect(onPaymentSuccess).toHaveBeenCalledWith(
          expect.objectContaining({ companyId: "good-money", hasPaidOffer: true }),
        );
        expect(onClose).toHaveBeenCalledOnce();
      },
      { timeout: 5000 },
    );
  });

  it("converts an offer to zero cost for a non-manager, without mutating its source", () => {
    const checkoutOffer = prepareTemporaryFreeCheckoutOffer(paidOffer, false, true);

    expect(checkoutOffer).toMatchObject({
      pricingType: "free",
      priceAmount: 0,
      priceDisplay: "Gratuit",
      pricingOptions: [
        { id: "temporary-free-access", name: "Accès gratuit", price: 0, billing: "gratuit" },
      ],
    });
    expect(paidOffer.pricingType).toBe("paid");
    expect(paidOffer.priceAmount).toBe(15000);
  });

  it("completes the free checkout and grants the offer without a payment step", async () => {
    const onPaymentSuccess = vi.fn();
    const checkoutOffer = prepareTemporaryFreeCheckoutOffer(paidOffer, false, true);
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, offerId: checkoutOffer.id }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <OfferCheckoutModal
        isOpen
        onClose={() => {}}
        offer={checkoutOffer}
        user={{ uid: "test-customer", name: "Client test", email: "client@example.test" }}
        onPaymentSuccess={onPaymentSuccess}
      />,
    );

    expect(screen.getByText("Gratuit")).toBeInTheDocument();
    const joinButton = screen.getByRole("button", { name: "Rejoindre gratuitement" });
    expect(joinButton).toBeEnabled();
    fireEvent.click(joinButton);

    expect(
      await screen.findByRole("heading", { name: "Bienvenue !" }, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Votre accès à Accès Club VIP Scalping est maintenant disponible."),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/payment/entitlements/free",
      expect.objectContaining({ method: "POST" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Accéder à l'entreprise" }));
    expect(onPaymentSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        productId: "offer-scalping",
        hasPaidOffer: false,
        unlockedProductIds: ["offer-scalping"],
        purchasedOfferIds: ["offer-scalping"],
        includedApps: expect.arrayContaining(["Telegram", "Discord"]),
      }),
    );
  });

  it("joins a genuinely free product and grants its associated applications", async () => {
    const onPaymentSuccess = vi.fn();
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, offerId: freeOffer.id }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <OfferCheckoutModal
        isOpen
        onClose={() => {}}
        offer={freeOffer}
        user={{ uid: "test-customer", name: "Client test", email: "client@example.test" }}
        onPaymentSuccess={onPaymentSuccess}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Rejoindre gratuitement" }));
    expect(
      await screen.findByRole("heading", { name: "Bienvenue !" }, { timeout: 3000 }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accéder à l'entreprise" }));

    expect(onPaymentSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        productId: freeOffer.id,
        hasPaidOffer: false,
        unlockedProductIds: [freeOffer.id],
        purchasedOfferIds: [freeOffer.id],
        includedApps: expect.arrayContaining(["Telegram", "Discord"]),
      }),
    );
  });

  it("shows a safe persistence error without exposing Supabase details", async () => {
    const supabaseError = "Impossible d'obtenir cette offre gratuite : Offre non réclamable";
    const safeError = "Impossible d’activer cette offre pour le moment. Réessayez.";
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, error: supabaseError }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <OfferCheckoutModal
        isOpen
        onClose={() => {}}
        offer={freeOffer}
        user={{ uid: "test-customer", name: "Client test", email: "client@example.test" }}
        onPaymentSuccess={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Rejoindre gratuitement" }));

    expect(await screen.findByText(safeError)).toBeInTheDocument();
    expect(screen.queryByText(supabaseError)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Bienvenue !" })).not.toBeInTheDocument();
  });

  it("keeps the paid price for managers or when temporary access is disabled", () => {
    expect(prepareTemporaryFreeCheckoutOffer(paidOffer, true, true)).toBe(paidOffer);
    expect(prepareTemporaryFreeCheckoutOffer(paidOffer, false, false)).toBe(paidOffer);
  });
});
