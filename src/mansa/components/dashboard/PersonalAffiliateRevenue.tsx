import type { AffiliateProduct, AffiliateLink } from "../../services/affiliateService";
import type { AffiliateInvitation } from "../../services/affiliateHistoryService";
import type { LinkPerformance } from "../../services/affiliateEarnings";
import { formatCurrency, type CurrencyCode } from "../../utils/currency";
import { AffiliateTable, affiliateCell } from "./AffiliateTable";
import { matchesAffiliateSale, referralAmounts } from "./affiliatePresentation";
import { UserProfileLink } from "../common/UserProfileLink";

interface Props {
  performance: LinkPerformance[];
  products: AffiliateProduct[];
  links: AffiliateLink[];
  invitations: AffiliateInvitation[];
  currency: string;
  companyNames?: Record<string, string>;
}

export function PersonalAffiliateRevenue({
  performance,
  products,
  links,
  invitations,
  currency,
  companyNames = {},
}: Props) {
  const total = performance.reduce((sum, row) => sum + row.commission, 0);
  const referrals = new Map<
    string,
    { name: string; uid?: string; link: AffiliateLink; confirmedPurchases: number; earnings: number }
  >();

  for (const invitation of invitations) {
    const link = links.find((candidate) => matchesAffiliateSale(invitation, candidate));
    if (!link) continue;

    const identity =
      invitation.inviteeUid || invitation.inviteeEmail.trim().toLowerCase() || invitation.inviteeName || invitation.id;
    const key = `${link.id}:${identity}`;
    const row = referrals.get(key) ?? {
      name: invitation.inviteeUsername?.trim() || invitation.inviteeName || "Personne parrainée",
      ...(invitation.inviteeUid ? { uid: invitation.inviteeUid } : {}),
      link,
      confirmedPurchases: 0,
      earnings: 0,
    };
    const amounts = referralAmounts(invitation, link);
    if (amounts) {
      row.confirmedPurchases += 1;
      row.earnings += amounts.commission;
    }
    referrals.set(key, row);
  }

  const rows = [...referrals.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));

  return (
    <section className="py-6" aria-labelledby="my-earnings-heading">
      <h2 id="my-earnings-heading" className="text-base font-semibold">
        Mes gains de parrainage
      </h2>
      <p className="mb-6 mt-2 text-2xl font-bold tabular-nums">
        {formatCurrency(total, currency as CurrencyCode)}
      </p>
      <AffiliateTable
        columns={["Personne ramenée", "Produit", "Achats confirmés", "Gains"]}
        empty={rows.length ? undefined : "Aucune personne attribuée à vos liens pour le moment."}
      >
        {rows.map((row) => {
          const product = products.find((item) => item.id === row.link.productId);
          return (
            <tr key={`${row.link.id}:${row.uid || row.name}`}>
              <td className={affiliateCell}>
                <UserProfileLink userId={row.uid} className="font-medium">
                  {row.name}
                </UserProfileLink>
              </td>
              <td className={affiliateCell}>
                <span className="font-medium">{row.link.productName}</span>
                {product && companyNames[product.creatorId] && (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {companyNames[product.creatorId]}
                  </span>
                )}
              </td>
              <td className={affiliateCell}>{row.confirmedPurchases}</td>
              <td className={`${affiliateCell} font-medium`}>
                {row.earnings > 0
                  ? formatCurrency(row.earnings, currency as CurrencyCode)
                  : "—"}
              </td>
            </tr>
          );
        })}
      </AffiliateTable>
      <p className="mt-3 text-xs text-muted-foreground">
        Les gains sont calculés sur les achats confirmés attribués à chaque personne; les achats en
        attente ne génèrent pas encore de commission.
      </p>
    </section>
  );
}
