import { usePageMeta } from '../context/StoreContext';

export function PolicyPage({ type }: { type: 'privacy' | 'terms' }) {
  const isPrivacy = type === 'privacy';
  usePageMeta(
    isPrivacy ? 'Privacy Policy | OneBakeVilla' : 'Terms & Conditions | OneBakeVilla',
    isPrivacy
      ? 'How OneBakeVilla collects, stores, and protects your order and contact details.'
      : 'Terms of service, delivery commitments, and custom cake booking policies at OneBakeVilla.'
  );

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889]">
        Legal &amp; Store Policies
      </p>
      <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
        {isPrivacy ? 'Privacy Policy' : 'Terms & Conditions'}
      </h1>

      {isPrivacy ? (
        <div className="space-y-4 text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
          <p>
            OneBakeVilla &amp; Confections respects your privacy and handles customer information strictly to bake, personalise, and deliver your cake orders safely.
          </p>
          <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] pt-2">
            1. Information We Collect
          </h2>
          <p>
            When you place an order, submit a custom cake request, or contact our customer desk, we collect your name, phone number, email address, delivery address or selected pickup outlet, and any cake inscription notes you provide.
          </p>
          <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] pt-2">
            2. WhatsApp Booking &amp; Payment Privacy
          </h2>
          <p>
            Orders are booked directly with our team through WhatsApp without collecting credit or debit card details on the website. Payment options are shared directly in your verified WhatsApp conversation once cake availability is confirmed.
          </p>
          <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] pt-2">
            3. Contact &amp; Data Requests
          </h2>
          <p>
            You may request an update or removal of your saved profile details anytime by emailing onebakevilla@gmail.com or calling +61-430-401-154.
          </p>
        </div>
      ) : (
        <div className="space-y-4 text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed">
          <p>
            By placing an order through OneBakeVilla &amp; Confections, you agree to the following preparation, delivery, and cancellation guidelines.
          </p>
          <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] pt-2">
            1. Same-Day &amp; Custom Lead Times
          </h2>
          <p>
            Ready-today catalog cakes qualify for same-day delivery when confirmed before the zone cut-off time (3:00 PM for standard local zones). Bespoke fondant and tiered wedding orders require 24–72 hours notice.
          </p>
          <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] pt-2">
            2. Allergens &amp; Ingredients
          </h2>
          <p>
            Our bakeries work with dairy, eggs, wheat flour, cocoa, and tree nuts. While we take care with dietary notes, trace cross-contact may occur in shared kitchens.
          </p>
          <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA] pt-2">
            3. Rescheduling &amp; Cancellations
          </h2>
          <p>
            Delivery windows or dates can be adjusted free of charge at least 24 hours before scheduled dispatch. Custom designs already in production cannot be refunded.
          </p>
        </div>
      )}
    </div>
  );
}
