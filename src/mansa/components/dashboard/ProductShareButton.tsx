import { useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductAffiliateSharePage } from "./ProductAffiliateSharePage";

interface ProductShareButtonProps {
  productName: string;
  isCompanyOwner: boolean;
  commissionRate: number;
  isCreatingLink: boolean;
  onAffiliateShare: () => Promise<void>;
}

export function ProductShareButton({
  productName,
  isCompanyOwner,
  commissionRate,
  isCreatingLink,
  onAffiliateShare,
}: ProductShareButtonProps) {
  const [shareUrl, setShareUrl] = useState("");

  const share = async () => {
    if (!isCompanyOwner && Number.isFinite(commissionRate) && commissionRate > 0) {
      await onAffiliateShare();
      return;
    }
    setShareUrl(window.location.href);
  };

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => void share()}
        disabled={isCreatingLink}
        aria-label="Partager"
        title="Partager"
        className="size-8 rounded-full border border-border text-muted-foreground hover:text-foreground"
      >
        <Share2 />
      </Button>
      {shareUrl && (
        <ProductAffiliateSharePage
          productName={productName}
          shareMode="ordinary"
          publicUrl={shareUrl}
          onBack={() => setShareUrl("")}
        />
      )}
    </>
  );
}