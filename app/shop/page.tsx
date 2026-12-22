import type { Metadata } from "next";
import ShopBrowser from "@/components/ShopBrowser";

export const metadata: Metadata = {
  title: "Shop Kurtis",
  description: "Shop pure-cotton kurtis by Lakshmi Kurti Collection — daily wear, printed, festive and straight silhouettes.",
};

export default function ShopPage() {
  return (
    <>
      <section className="page-hero container">
        <span className="eyebrow center">The Collection</span>
        <h1>Every kurti,<br />on the rail.</h1>
        <p>
          Small-batch kurtis from our Surat atelier, hanging ready to wear. Pick your
          silhouette, choose your size, and order in under a minute on WhatsApp.
        </p>
      </section>
      <ShopBrowser />
    </>
  );
}
