import { siteInfo } from '../data/site';

// Fixed WhatsApp chat button (bottom-right corner)
// Number: siteInfo.whatsapp
export default function WhatsAppButton() {
  if (!siteInfo.whatsapp) return null;

  const message = encodeURIComponent(
    `Hello ${siteInfo.businessName}, मुझे आपके Products की जानकारी चाहिए।`
  );
  const href = `https://wa.me/${siteInfo.whatsapp.replace(/[^0-9]/g, '')}?text=${message}`;

  return (
    <a
      href={href}
      className="wa-float"
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chat with ${siteInfo.businessName} on WhatsApp`}
    >
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="currentColor">
        <path d="M16.01 3.2c-7.06 0-12.8 5.73-12.8 12.79 0 2.26.6 4.47 1.73 6.41L3.2 28.8l6.55-1.71a12.78 12.78 0 0 0 6.26 1.63h.01c7.06 0 12.8-5.74 12.8-12.8 0-3.41-1.33-6.62-3.74-9.04a12.71 12.71 0 0 0-9.07-3.68zm0 23.32h-.01c-1.94 0-3.84-.52-5.5-1.5l-.4-.24-4.03 1.05 1.08-3.93-.26-.4a10.6 10.6 0 0 1-1.63-5.66c0-5.87 4.79-10.65 10.66-10.65 2.84 0 5.51 1.11 7.53 3.12a10.58 10.58 0 0 1 3.11 7.54c0 5.87-4.79 10.65-10.65 10.65zm5.84-7.98c-.32-.16-1.89-.93-2.18-1.04-.29-.11-.5-.16-.71.16-.21.32-.82 1.04-1 1.25-.19.21-.37.24-.68.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.89-1.78-2.21-.18-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.71-1.72-.98-2.35-.26-.62-.52-.54-.71-.55l-.61-.01c-.21 0-.56.08-.85.4-.29.32-1.11 1.09-1.11 2.65s1.14 3.08 1.3 3.29c.16.21 2.24 3.42 5.43 4.8.76.33 1.35.52 1.81.67.76.24 1.46.21 2.01.13.61-.09 1.89-.77 2.15-1.52.27-.74.27-1.38.19-1.51-.08-.13-.29-.21-.61-.37z" />
      </svg>
      <span className="wa-float-label">WhatsApp</span>
    </a>
  );
}
