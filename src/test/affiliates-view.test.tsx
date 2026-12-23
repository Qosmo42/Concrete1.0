import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getAffiliateEligibleProductsMock,
  getAffiliateLinksForUserMock,
  createOrGetAffiliateLinkMock,
} = vi.hoisted(() => ({
  getAffiliateEligibleProductsMock: vi.fn(),
  getAffiliateLinksForUserMock: vi.fn(),
  createOrGetAffiliateLinkMock: vi.fn(),
}));

vi.mock("../mansa/context/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "affiliate-account-uid", displayName: "Nom à ne pas utiliser" } }),
}));
vi.mock("../mansa/services/affiliateService", () => ({
  getAffiliateEligibleProducts: getAffiliateEligibleProductsMock,
  getAffiliateLinksForUser: getAffiliateLinksForUserMock,
  createOrGetAffiliateLink: createOrGetAffiliateLinkMock,
}));

import { AffiliatesView } from "../mansa/components/dashboard/AffiliatesView";

const eligibleProduct = {
  id: "product-unique-17",
  creatorId: "product-creator-uid",
  name: "Cours de commerce",
  description: "Un cours utile.",
  category: "Formation",
  status: "active" as const,
  affiliateCommissionRate: 12.75,
  pricingAmount: 30,
  currency: "EUR",
};

beforeEach(() => {
  getAffiliateEligibleProductsMock.mockReset().mockResolvedValue([eligibleProduct]);
  getAffiliateLinksForUserMock.mockReset().mockResolvedValue([]);
  createOrGetAffiliateLinkMock.mockReset().mockResolvedValue({
    id: "affiliate-link-doc",
    affiliateUid: "affiliate-account-uid",
    productId: "product-unique-17",
    productName: "Cours de commerce",
    commissionRate: 12.75,
    code: "QmFzZTY0VXJsU2VjdXJlVG9rZW4xMjM0",
  });
});

describe("AffiliatesView", () => {
  it("shows exact terms before any code creation and requires acceptance", async () => {
    render(<AffiliatesView currency="EUR" userRefName="Nom à ne pas utiliser" />);

    fireEvent.click(await screen.findByRole("button", { name: "Promouvoir ce produit" }));
    expect(screen.getByRole("heading", { name: "Cours de commerce" })).toBeInTheDocument();
    expect(screen.getByTestId("accepted-rate")).toHaveTextContent("12.75 %");
    expect(screen.getByText(/n’employez pas de pratiques trompeuses/i)).toBeInTheDocument();
    expect(
      screen.getByText(/une commission est comptabilisée uniquement lorsqu’un achat confirmé lui est attribué/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Firebase|Firestore|backend|webhook|dépôt|UID/i)).not.toBeInTheDocument();
    const acceptButton = screen.getByRole("button", {
      name: /j’accepte les conditions et génère mon lien/i,
    });
    expect(acceptButton).toBeDisabled();
    expect(createOrGetAffiliateLinkMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox"));
    expect(acceptButton).toBeEnabled();
    fireEvent.click(acceptButton);

    await waitFor(() =>
      expect(createOrGetAffiliateLinkMock).toHaveBeenCalledWith(
        "affiliate-account-uid",
        eligibleProduct,
      ),
    );
    expect(await screen.findByText(/Lien de parrainage créé/i)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Votre lien de parrainage" })).toHaveValue(
      "/affiliate/QmFzZTY0VXJsU2VjdXJlVG9rZW4xMjM0",
    );
    expect(screen.getByText(/Vous pouvez le copier et le partager avec votre audience/i)).toBeInTheDocument();
  });

  it("loads product and existing links using the authenticated Firebase UID, never the display name", async () => {
    render(<AffiliatesView userRefName="Nom à ne pas utiliser" />);
    await screen.findByRole("button", { name: "Promouvoir ce produit" });
    expect(getAffiliateEligibleProductsMock).toHaveBeenCalledWith("affiliate-account-uid");
    expect(getAffiliateLinksForUserMock).toHaveBeenCalledWith("affiliate-account-uid");
    expect(getAffiliateEligibleProductsMock).not.toHaveBeenCalledWith("Nom à ne pas utiliser");
  });

  it("closes invitation history on outside click but not on a click inside the panel", async () => {
    render(<AffiliatesView />);
    fireEvent.click(await screen.findByRole("button", { name: "Historique des invitations" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    fireEvent.click(screen.getByRole("heading", { name: "Historique des invitations" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(dialog);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a distinct empty-catalog explanation and retries loading when requested", async () => {
    getAffiliateEligibleProductsMock.mockResolvedValue([]);
    render(<AffiliatesView />);

    expect(
      await screen.findByRole("heading", { name: "Aucun programme de parrainage disponible" }),
    ).toBeInTheDocument();
    expect(
        screen.getByText(/aucun produit actif proposé par un autre créateur avec une commission de parrainage valide/i),
    ).toBeInTheDocument();
    expect(getAffiliateEligibleProductsMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Réessayer le chargement" }));
    await waitFor(() => expect(getAffiliateEligibleProductsMock).toHaveBeenCalledTimes(2));
  });

  it("shows the clipboard failure instead of claiming the link was copied", async () => {
    getAffiliateLinksForUserMock.mockResolvedValue([
      {
        id: "affiliate-link-doc",
        affiliateUid: "affiliate-account-uid",
        productId: "product-unique-17",
        productName: "Cours de commerce",
        commissionRate: 12.75,
        code: "QmFzZTY0VXJsU2VjdXJlVG9rZW4xMjM0",
      },
    ]);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("permission denied")) },
    });

    render(<AffiliatesView />);
    fireEvent.click(await screen.findByRole("button", { name: "Copier le lien" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Copie impossible. Copiez le lien manuellement.",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent("permission denied");
    expect(screen.queryByRole("button", { name: "Copié" })).not.toBeInTheDocument();
  });
});
