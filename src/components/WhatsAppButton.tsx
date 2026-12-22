import { whatsappUrl } from "@/data/site";
import { WhatsAppIcon } from "./BrandIcons";

export function WhatsAppButton() {
  return (
    <div className="fixed bottom-5 right-5 z-50 sm:bottom-7 sm:right-7">
      <a
        href={whatsappUrl()}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with us on WhatsApp"
        className="group relative grid h-14 w-14 place-items-center rounded-full bg-wa text-white shadow-lg shadow-black/25 transition-transform duration-200 hover:scale-110 focus-visible:scale-110"
      >
        <WhatsAppIcon className="h-8 w-8" />
        <span
          role="tooltip"
          className="pointer-events-none absolute right-[calc(100%+12px)] top-1/2 hidden -translate-y-1/2 whitespace-nowrap rounded-md bg-navy px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block"
        >
          Chat with Us
        </span>
      </a>
    </div>
  );
}
