import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { AffiliateLink, AffiliateProduct } from "../mansa/services/affiliateService";
import type { AffiliateInvitation } from "../mansa/services/affiliateHistoryService";
import type { LinkPerformance } from "../mansa/services/affiliateEarnings";
import { formatCurrency } from "../mansa/utils/currency";
import { PersonalAffiliateRevenue } from "../mansa/components/dashboard/PersonalAffiliateRevenue";

const link: AffiliateLink = {
  id: "link-1",
  affiliateUid: "parrain-1",
  productId: "product-1",
  productName: "Formation vente",
  commissionRate: 10,
  code: "CODE-1",
};

const product: AffiliateProduct = {
  id: "product-1",
  creatorId: "creator-1",
  name: "Formation vente",
  description: "",
  category: "Formation",
  status: "active",
  affiliateCommissionRate: 10,
  pricingAmount: 100,
  currency: "EUR",
};

const invitations: AffiliateInvitation[] = [
  {
    id: "sale-1",
    inviteeName: "Samira Diallo",
    inviteeEmail: "samira@example.com",
    productId: "product-1",
    productName: "Formation vente",
    status: "converted",
    amount: 100,
    currency: "EUR",
    linkCode: "CODE-1",
    affiliateUid: "parrain-1",
  },
  {
    id: "sale-2",
    inviteeName: "Samira Diallo",
    inviteeEmail: "samira@example.com",
    productId: "product-1",
    productName: "Formation vente",
    status: "converted",
    amount: 50,
    currency: "EUR",
    linkCode: "CODE-1",
    affiliateUid: "parrain-1",
  },
  {
    id: "sale-3",
    inviteeName: "Moussa Ba",
    inviteeEmail: "moussa@example.com",
    productId: "product-1",
    productName: "Formation vente",
    status: "pending",
    amount: 100,
    currency: "EUR",
    linkCode: "CODE-1",
    affiliateUid: "parrain-1",
  },
];

const performance: LinkPerformance[] = [
  { link, sales: 2, revenue: 150, commission: 15 },
];

describe("PersonalAffiliateRevenue", () => {
  it("shows the product and each referred person’s confirmed commission, grouping repeated purchases", () => {
    render(
      <PersonalAffiliateRevenue
        performance={performance}
        products={[product]}
        links={[link]}
        invitations={invitations}
        currency="EUR"
        companyNames={{ "creator-1": "Entreprise Alpha" }}
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Produit" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Taux de conversion" })).not.toBeInTheDocument();
    const samira = screen.getByText("Samira Diallo").closest("tr");
    expect(samira).not.toBeNull();
    expect(within(samira as HTMLElement).getByText("Formation vente")).toBeInTheDocument();
    expect(within(samira as HTMLElement).getByText("2")).toBeInTheDocument();
    expect(within(samira as HTMLElement).getByText(formatCurrency(15, "EUR"))).toBeInTheDocument();

    const moussa = screen.getByText("Moussa Ba").closest("tr");
    expect(moussa).not.toBeNull();
    expect(within(moussa as HTMLElement).getByText("0")).toBeInTheDocument();
    expect(within(moussa as HTMLElement).getByText("—")).toBeInTheDocument();
    expect(screen.getAllByText(formatCurrency(15, "EUR"))).toHaveLength(2);
  });
});
