
import Link from "next/link";
import { Heart } from "lucide-react";

import { getWishlistStatus } from "@/lib/wishlist";
import WishlistButton from "@/components/WishlistButton";

type Props = {
  productId: string;
};

export default async function WishlistControl({
  productId,
}: Props) {
  const status = await getWishlistStatus(productId);

  if (!status.authenticated) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(
          `/products/${productId}`
        )}`}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700 hover:border-red-300 hover:text-red-600"
      >
        <Heart size={19} />
        Login to Save
      </Link>
    );
  }

  if (!status.canSave) {
    return null;
  }

  return (
    <WishlistButton
      key={`${productId}:${status.saved}`}
      productId={productId}
      initialSaved={status.saved}
    />
  );
}
