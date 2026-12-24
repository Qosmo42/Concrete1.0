import { LayoutDashboard, Package, ReceiptText, Settings, ShoppingCart } from "lucide-react";

export const navigation = [
  { href: "/", key: "dashboard", icon: LayoutDashboard },
  { href: "/pos", key: "pos", icon: ShoppingCart },
  { href: "/products", key: "products", icon: Package },
  { href: "/sales", key: "sales", icon: ReceiptText },
  { href: "/settings", key: "settings", icon: Settings },
];
