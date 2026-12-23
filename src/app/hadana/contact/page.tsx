import type { Metadata } from "next";

export const metadata: Metadata = { title: "Contact us" };

const ROWS = [
  ["Email", "hamzahadana96@gmail.com", "mailto:hamzahadana96@gmail.com"],
  ["Phone", "+212 641 243 693", "tel:+212641243693"],
  ["WhatsApp", "Message us", "https://wa.me/212641243693"],
  ["Instagram", "@hadana.store0", "https://www.instagram.com/hadana.store0/"],
] as const;

export default function Contact() {
  return (
    <>
      <section className="hd-band"><div className="hd-wrap"><h1>Contact us</h1><p>Questions about an order or a product? We answer anytime, 24/7.</p></div></section>
      <div className="hd-wrap grid gap-4 py-10 sm:grid-cols-2">
        {ROWS.map(([k, v, h]) => (
          <a key={k} href={h} target={h.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="rounded-lg bg-[#f4efe8] p-6 transition-colors hover:bg-[#ece5da]">
            <p className="hd-kicker">{k}</p>
            <p className="serif mt-2 text-[22px]">{v}</p>
          </a>
        ))}
      </div>
    </>
  );
}
