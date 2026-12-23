import fs from "node:fs";
import path from "node:path";

export function reactProject(root) {
  const sources = {
    "CartSummary.tsx": `import { useBasket as useCart } from "./basket";
import Price from "./Money";

type Props = { currency: string };

export function CartSummary({ currency }: Props) {
  const { items, subtotal } = useCart();
  if (!items.length) return <p>Your cart is empty</p>;
  return <Price amount={subtotal} currency={currency} />;
}

export function CartIcon() { return <span>🛒</span>; }
`,
    "basket.ts": `import { useContext } from "react";
import { BasketContext } from "./store";

export function useBasket() {
  const items = useContext(BasketContext);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return { items, subtotal };
}

export function itemCount(items: { quantity: number }[]) {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}
`,
    "store.ts": `import { createContext } from "react";
export const BasketContext = createContext<{ quantity: number; price: number }[]>([]);
`,
    "Money.tsx": `export default function Money({amount, currency}: {amount:number; currency:string}) {
  const format = new Intl.NumberFormat("en", { style: "currency", currency });
  return <span>{format.format(amount)}</span>;
}
`,
    "Checkout.tsx": `import { CartSummary } from "./CartSummary";
import { useState } from "react";

export function Checkout() {
  const [email, setEmail] = useState("");
  return <form>
    <input type="email" required value={email} onChange={event => setEmail(event.target.value)} />
    <CartSummary currency="USD" />
    <button disabled={!email}>Place order</button>
  </form>;
}
`,
    "CartDrawer.tsx": `import { CartSummary } from "./CartSummary";

export function CartDrawer({ onClose }: { onClose: () => void }) {
  return <aside>
    <button onClick={onClose}>Close</button>
    <CartSummary currency="EUR" />
    <a href="/checkout">Checkout</a>
  </aside>;
}
`,
  };
  for (const [file, text] of Object.entries(sources))
    fs.writeFileSync(path.join(root, file), text);
  return sources;
}
