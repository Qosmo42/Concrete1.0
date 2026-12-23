import type { Metadata } from "next";
import CartView from "@/components/hadana/CartView";

export const metadata: Metadata = { title: "Cart" };

export default function CartPage() {
  return (
    <>
      <section className="hd-band"><div className="hd-wrap"><h1>Shopping Cart</h1><p>Review your items before ordering.</p></div></section>
      <div className="hd-wrap pt-6"><CartView /></div>
    </>
  );
}
