import { RouteShell } from "@/components/layout/route-shell";

export default function CheckoutPage() {
  return (
    <RouteShell
      title="Checkout & Payment"
      route="/checkout"
      phase="Phase 2"
      owner="Jabir"
      description="Shipping address form and sandbox/mock payment processing backed by transactional stock deduction."
      endpoints={[
        "GET /api/cart",
        "POST /api/orders/checkout",
      ]}
      checklist={[
        "Protected route requiring authenticated user",
        "Zod + React Hook Form shipping details pre-filled from profile",
        "Sandbox payment method selector (CARD, MOCK_WALLET, COD)",
        "Order confirmation state with mock paymentRef and link to /orders",
      ]}
    />
  );
}
