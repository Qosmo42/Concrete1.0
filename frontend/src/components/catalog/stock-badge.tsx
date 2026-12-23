import { Badge } from "@/components/ui/badge";
import { LOW_STOCK_THRESHOLD } from "@/lib/catalog";

export function StockBadge({ stock }: { stock: number }) {
  if (stock <= 0) {
    return <Badge variant="outline">Out of stock</Badge>;
  }
  if (stock < LOW_STOCK_THRESHOLD) {
    return <Badge variant="warning">Only {stock} left</Badge>;
  }
  return <Badge variant="success">In stock</Badge>;
}
