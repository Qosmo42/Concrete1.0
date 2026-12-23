import { useEffect, useState, type FormEvent } from 'react';
import {
  MapPin,
  Phone,
  MessageCircle,
  Copy,
  Check,
  Clock,
  Instagram,
  AlertCircle,
} from 'lucide-react';
import {
  BUSINESS,
  SALON_HOURS,
  SERVICE_CATEGORIES,
  PREFERRED_DAYS,
  PREFERRED_TIMES,
} from '../data/salonData';
import { buildWhatsAppBooking, getSalonOpenStatus } from '../utils/salon';

interface VisitSectionProps {
  preselectedService: string;
}

export function VisitSection({ preselectedService }: VisitSectionProps) {
  const status = getSalonOpenStatus();

  const [name, setName] = useState('');
  const [service, setService] = useState(preselectedService || SERVICE_CATEGORIES[0].title);
  const [preferredDay, setPreferredDay] = useState('Tuesday');
  const [preferredTime, setPreferredTime] = useState(PREFERRED_TIMES[0]);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'service' | 'preferredDay', string>>>({});
  const [preparedUrl, setPreparedUrl] = useState('');
  const [preparedMessage, setPreparedMessage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (preselectedService) {
      setService(preselectedService);
      setPreparedUrl('');
      setErrors({});
    }
  }, [preselectedService]);

  const serviceOptions = [
    ...SERVICE_CATEGORIES.map((c) => c.title),
    "Seasonal / Men's Grooming Special",
  ];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const result = buildWhatsAppBooking({
      name,
      service,
      preferredDay,
      preferredTime,
      note,
    });
    if (!result.valid) {
      setErrors(result.errors);
      setPreparedUrl('');
      setPreparedMessage('');
      return;
    }
    setErrors({});
    setPreparedMessage(result.message);
    setPreparedUrl(result.whatsappUrl);
  };

  const handleCopy = async () => {
    if (!preparedMessage) return;
    try {
      await navigator.clipboard.writeText(preparedMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section id="visit" className="bg-[#F6F7F9] py-14 md:py-20 lg:py-24 scroll-mt-[72px]">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left column: Location & editable weekly hours */}
          <div className="lg:col-span-6">
            <h2 className="font-display font-bold text-[28px] sm:text-[34px] lg:text-[36px] leading-[1.15] tracking-[-0.02em] text-[#111111]">
              Visit us at Cache Centre
            </h2>
            <p className="mt-3 text-[15px] leading-[1.6] text-[#52565A] max-w-[48ch]">
              Find us right in Mayberry Park, serving Alberton and surrounding Gauteng suburbs.
            </p>

            <div className="mt-6 space-y-3 text-[15px]">
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#009EE0] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-[#111111]">{BUSINESS.addressLine1}</p>
                  <p className="text-[#52565A]">{BUSINESS.addressLine2}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Phone className="w-5 h-5 text-[#009EE0] shrink-0" aria-hidden="true" />
                <a
                  href={BUSINESS.phoneHref}
                  className="font-semibold text-[#111111] underline decoration-[#009EE0] decoration-2 underline-offset-4 hover:decoration-[#111111]"
                >
                  {BUSINESS.phoneDisplay}
                </a>
              </div>

              <div className="flex items-center gap-3">
                <Instagram className="w-5 h-5 text-[#009EE0] shrink-0" aria-hidden="true" />
                <a
                  href={BUSINESS.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[#111111] hover:underline decoration-[#009EE0] underline-offset-4"
                >
                  {BUSINESS.instagramHandle}
                </a>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href={BUSINESS.mapsDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[8px] bg-[#111111] text-white text-[14px] font-semibold whitespace-nowrap hover:bg-[#242424] transition-colors"
              >
                <MapPin className="w-4 h-4" aria-hidden="true" />
                Get Directions
              </a>
              <a
                href={BUSINESS.phoneHref}
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[8px] border-[1.5px] border-[#111111] bg-white text-[#111111] text-[14px] font-semibold whitespace-nowrap hover:bg-white/70 transition-colors"
              >
                <Phone className="w-4 h-4" aria-hidden="true" />
                Call Now
              </a>
            </div>

            {/* Weekly hours table */}
            <div className="mt-9 pt-7 border-t border-[#E2E6EA]">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <h3 className="font-display font-semibold text-[18px] text-[#111111] inline-flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#009EE0]" aria-hidden="true" />
                  Opening hours
                </h3>
                <span className="text-[13px] font-medium text-[#111111]">
                  {status.label} · {status.detail}
                </span>
              </div>

              <table className="w-full text-[14px] border-collapse">
                <tbody className="divide-y divide-[#E2E6EA]">
                  {SALON_HOURS.map((entry) => {
                    const isToday = entry.dayIndex === status.currentDayIndex;
                    return (
                      <tr key={entry.day} className={isToday ? 'bg-[#EAF7FD]/70' : ''}>
                        <th
                          scope="row"
                          className={`py-2.5 px-2 text-left font-medium ${
                            isToday ? 'text-[#111111] font-semibold' : 'text-[#52565A]'
                          }`}
                        >
                          {entry.day}
                          {isToday && (
                            <span className="ml-2 text-[12px] font-medium text-[#009EE0]">
                              Today
                            </span>
                          )}
                        </th>
                        <td
                          className={`py-2.5 px-2 text-right tabular-nums ${
                            entry.open ? 'text-[#111111]' : 'text-[#52565A]'
                          } ${isToday ? 'font-semibold' : ''}`}
                        >
                          <span>{entry.displayHours}</span>
                          {entry.confirmNote && (
                            <span className="block text-[12px] text-[#52565A] font-normal">
                              {entry.confirmNote}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <p className="mt-3 text-[13px] text-[#52565A]">
                {BUSINESS.hoursIntro}
              </p>
            </div>
          </div>

          {/* Right column: Working WhatsApp booking enquiry composer */}
          <div className="lg:col-span-6">
            <div className="bg-white rounded-[12px] border border-[#E2E6EA] p-6 sm:p-8">
              <h3 className="font-display font-bold text-[22px] leading-[1.2] text-[#111111]">
                Send a booking enquiry
              </h3>
              <p className="mt-2 text-[14px] leading-[1.55] text-[#52565A]">
                Choose what you&rsquo;d like to book and we&rsquo;ll prepare a ready-to-send WhatsApp message for <span className="font-semibold text-[#111111] tabular-nums">{BUSINESS.phoneDisplay}</span>.
              </p>

              <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="booking-name"
                    className="block text-[14px] font-medium text-[#111111] mb-1.5"
                  >
                    Your name
                  </label>
                  <input
                    id="booking-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                    }}
                    placeholder="e.g. Thandi"
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? 'booking-name-error' : undefined}
                    className="w-full h-[46px] px-3.5 rounded-[8px] border border-[#E2E6EA] text-[15px] text-[#111111] placeholder:text-[#52565A]/60 bg-white focus:border-[#009EE0]"
                  />
                  {errors.name && (
                    <p
                      id="booking-name-error"
                      className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] text-[#B80064] font-medium"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {errors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="booking-service"
                    className="block text-[14px] font-medium text-[#111111] mb-1.5"
                  >
                    Service
                  </label>
                  <select
                    id="booking-service"
                    value={service}
                    onChange={(e) => {
                      setService(e.target.value);
                      if (errors.service) setErrors((prev) => ({ ...prev, service: undefined }));
                    }}
                    aria-invalid={Boolean(errors.service)}
                    className="w-full h-[46px] px-3.5 rounded-[8px] border border-[#E2E6EA] text-[15px] text-[#111111] bg-white focus:border-[#009EE0]"
                  >
                    {serviceOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="booking-day"
                      className="block text-[14px] font-medium text-[#111111] mb-1.5"
                    >
                      Preferred day
                    </label>
                    <select
                      id="booking-day"
                      value={preferredDay}
                      onChange={(e) => {
                        setPreferredDay(e.target.value);
                        if (errors.preferredDay) {
                          setErrors((prev) => ({ ...prev, preferredDay: undefined }));
                        }
                      }}
                      className="w-full h-[46px] px-3.5 rounded-[8px] border border-[#E2E6EA] text-[15px] text-[#111111] bg-white focus:border-[#009EE0]"
                    >
                      {PREFERRED_DAYS.map((day) => (
                        <option key={day} value={day}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="booking-time"
                      className="block text-[14px] font-medium text-[#111111] mb-1.5"
                    >
                      Preferred time
                    </label>
                    <select
                      id="booking-time"
                      value={preferredTime}
                      onChange={(e) => setPreferredTime(e.target.value)}
                      className="w-full h-[46px] px-3.5 rounded-[8px] border border-[#E2E6EA] text-[15px] text-[#111111] bg-white focus:border-[#009EE0]"
                    >
                      {PREFERRED_TIMES.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="booking-note"
                    className="block text-[14px] font-medium text-[#111111] mb-1.5"
                  >
                    Style notes or specialist request <span className="text-[#52565A] font-normal">(optional)</span>
                  </label>
                  <textarea
                    id="booking-note"
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Short square French tips, preferred stylist, or soak-off needed"
                    className="w-full px-3.5 py-2.5 rounded-[8px] border border-[#E2E6EA] text-[15px] text-[#111111] placeholder:text-[#52565A]/60 bg-white focus:border-[#009EE0] resize-y"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 h-12 px-6 rounded-[8px] bg-[#111111] text-white text-[15px] font-semibold leading-none hover:bg-[#242424] transition-colors cursor-pointer"
                >
                  Prepare WhatsApp message
                </button>
              </form>

              {preparedUrl && (
                <div
                  data-testid="booking-ready"
                  className="mt-6 p-4 rounded-[8px] bg-[#EAF7FD] border border-[#009EE0]"
                  aria-live="polite"
                >
                  <p className="text-[14px] font-semibold text-[#111111]">
                    Ready to send on WhatsApp
                  </p>
                  <pre className="mt-2 text-[13px] leading-[1.5] text-[#111111] whitespace-pre-wrap font-sans">
                    {preparedMessage}
                  </pre>
                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <a
                      href={preparedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[8px] bg-[#111111] text-white text-[14px] font-semibold hover:bg-[#242424] transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" aria-hidden="true" />
                      Open WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-[8px] border border-[#111111] bg-white text-[#111111] text-[14px] font-medium hover:bg-[#F6F7F9] transition-colors cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="w-4 h-4" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" aria-hidden="true" />
                          Copy text
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
