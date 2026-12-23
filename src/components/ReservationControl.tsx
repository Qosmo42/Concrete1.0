
import { getCurrentUser } from "@/lib/auth";
import LiveStock from "@/components/LiveStock";

type Props = {
  productId: string;
  initialStock: number;
  priceCents: number;
};

export default async function ReservationControl({
  productId,
  initialStock,
  priceCents,
}: Props) {
  const user = await getCurrentUser();

  return (
    <LiveStock
      key={`${productId}:${user?.id ?? "guest"}`}
      productId={productId}
      initialStock={initialStock}
      priceCents={priceCents}
      viewerRole={user?.role ?? "GUEST"}
    />
  );
}
