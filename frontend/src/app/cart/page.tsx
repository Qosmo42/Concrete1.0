import { RouteShell } from "@/components/layout/route-shell";

export default function CartPage() {
  return (
    <RouteShell
      title="Shopping Cart"
      route="/cart"
      phase="Phase 2"
      owner="Jabir"
      description="Persistent shopping cart with quantity controls, item removal, and subtotal summary."
      endpoints={[
        "GET /api/cart",
        "PATCH /api/cart/items/:itemId",
        "DELETE /api/cart/items/:itemId",
      ]}
      checklist={[
        "Display cart items with product thumbnails and unit prices",
        "Increment/decrement quantity and delete item controls",
        "Order summary card with subtotal and Proceed to Checkout CTA",
        "Empty cart state linking back to /products",
      ]}
    />
  );
}
