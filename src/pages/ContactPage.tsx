import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { STORE_OUTLETS } from '../data/stores';
import { usePageMeta } from '../context/StoreContext';

export function ContactPage() {
  usePageMeta(
    'Contact OneBakeVilla | Head Office & Customer Care',
    'Get in touch with OneBakeVilla by phone, WhatsApp, email, or our contact form. Located at Everleigh Estate Greenbank, Australia.'
  );

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sentRef, setSentRef] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !email.trim() || !message.trim()) {
      setError('Please complete your name, email, and message.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, message }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send inquiry.');
      setSentRef(data.reference);
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-14">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#47180e] dark:text-[#E8A889] mb-1.5">
          Customer Care &amp; Head Office
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1715] dark:text-[#F5EFEA]">
          Contact OneBakeVilla
        </h1>
        <p className="text-sm sm:text-base text-[#6B625B] dark:text-[#BFAEA6] mt-2">
          Speak with our celebration desk for corporate orders, wedding consultations, or delivery assistance—open 7 days a week from 8:00 AM to 8:00 PM.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-5 space-y-6">
          <div className="p-6 rounded-2xl bg-[#F8F4EE] dark:bg-[#1D1310] border border-black/[0.06] dark:border-white/[0.08] space-y-4 text-sm">
            <h2 className="font-display text-lg font-bold text-[#1A1715] dark:text-[#F5EFEA]">Our Studio</h2>
            <p className="flex items-start gap-2.5 text-[#6B625B] dark:text-[#BFAEA6]">
              <MapPin className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0 mt-0.5" />
              <span>Everleigh Estate Greenbank, Australia</span>
            </p>
            <p className="flex items-center gap-2.5">
              <Phone className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
              <a href="tel:+61430401154" className="font-semibold text-[#1A1715] dark:text-[#F5EFEA] hover:text-[#47180e] dark:hover:text-[#E8A889]">
                +61-430-401-154
              </a>
            </p>
            <p className="flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
              <a href="mailto:onebakevilla@gmail.com" className="text-[#1A1715] dark:text-[#F5EFEA] hover:text-[#47180e] dark:hover:text-[#E8A889]">
                onebakevilla@gmail.com
              </a>
            </p>
            <a
              href="https://wa.me/61430401154"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white text-xs font-semibold"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Chat on WhatsApp Now</span>
            </a>
          </div>

          <div className="p-6 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1A110E] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#1A1715] dark:text-[#F5EFEA]">Pickup &amp; Hours</h3>
              <Link to="/pages/find-us" className="text-xs font-semibold text-[#47180e] dark:text-[#E8A889] hover:underline">
                View map →
              </Link>
            </div>
            <div className="text-xs text-[#6B625B] dark:text-[#BFAEA6] space-y-1">
              <strong className="text-[#1A1715] dark:text-[#F5EFEA] block">{STORE_OUTLETS[0].name}</strong>
              <span className="block">{STORE_OUTLETS[0].address}</span>
              <span className="block">{STORE_OUTLETS[0].hours}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#1A110E] rounded-3xl border border-black/10 dark:border-white/10 p-6 sm:p-8">
          <h2 className="font-display text-2xl font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-2">Send Us a Message</h2>
          <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] mb-6">
            Our customer team responds within 30 minutes during bakery hours.
          </p>

          {sentRef ? (
            <div className="p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold">
                <CheckCircle2 className="w-5 h-5" />
                <span>Message received (Ref: {sentRef})</span>
              </div>
              <p className="text-sm text-emerald-900 dark:text-emerald-200">
                Thank you for contacting OneBakeVilla. A customer care specialist will reach out shortly.
              </p>
              <button
                type="button"
                onClick={() => setSentRef(null)}
                className="text-xs font-semibold text-[#47180e] dark:text-[#E8A889] underline cursor-pointer"
              >
                Send another inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ct-name" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="ct-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Kemi Adeosun"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ct-email" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="ct-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="kemi@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ct-phone" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                  Phone / WhatsApp Number (Optional)
                </label>
                <input
                  id="ct-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+61-430-401-154"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                />
              </div>

              <div>
                <label htmlFor="ct-msg" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA] mb-1.5">
                  How Can We Help?
                </label>
                <textarea
                  id="ct-msg"
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us about your event date, cake inquiry, or order reference..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-black/15 dark:border-white/15 bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] text-sm"
                />
              </div>

              {error && <p className="text-xs text-[#47180e] dark:text-[#E8A889]">{error}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-3 rounded-xl bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
