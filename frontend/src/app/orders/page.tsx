import { RouteShell } from "@/components/layout/route-shell";

export default function OrdersPage() {
  return (
    <RouteShell
      title="Order History & Tracking"
      route="/orders"
      phase="Phase 2"
      owner="Jabir"
      description="View placed orders with line-item breakdowns and live 4-stage fulfillment status tracking."
      endpoints={[
        "GET /api/orders",
        "GET /api/orders/:id",
      ]}
      checklist={[
        "Protected route displaying user's order history",
        "Visual 4-step status tracker: PENDING -> CONFIRMED -> SHIPPED -> DELIVERED",
        "Payment reference, shipping destination, and line-item summary",
      ]}
    />
  );
}
