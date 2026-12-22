import { assets, footerContact, whatsapp } from "../data/site";
import { Icon } from "./Icons";

const phone = footerContact.phones[0];

export function FloatingContact() {
  return (
    <div className="fixed bottom-24 right-6 z-40 flex flex-col gap-3 print:hidden">
      <a
        href={phone.href}
        aria-label={`Call ${phone.label}`}
        title={`Call ${phone.label}`}
        className="group relative flex h-[52px] w-[52px] items-center justify-center rounded-full bg-gold text-navy shadow-lg transition duration-300 hover:-translate-y-1 hover:bg-gold-hover hover:text-white"
      >
        <Icon name="phone" className="h-6 w-6" />
        <span className="pointer-events-none absolute right-full mr-3 hidden whitespace-nowrap rounded bg-navy px-3 py-1.5 text-xs font-semibold text-white group-hover:block">
          {phone.label}
        </span>
      </a>

      <a
        href={whatsapp.href}
        target="_blank"
        rel="noreferrer"
        aria-label={`Chat on WhatsApp ${whatsapp.label}`}
        title={`Chat on WhatsApp ${whatsapp.label}`}
        className="group relative flex h-[52px] w-[52px] items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition duration-300 hover:-translate-y-1 hover:bg-[#1ebe5d]"
      >
        <img src={assets.whatsapp} alt="" className="h-7 w-7 object-contain" />
        <span className="pointer-events-none absolute right-full mr-3 hidden whitespace-nowrap rounded bg-navy px-3 py-1.5 text-xs font-semibold text-white group-hover:block">
          {whatsapp.label}
        </span>
      </a>
    </div>
  );
}
