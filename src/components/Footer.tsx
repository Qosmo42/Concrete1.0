import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { BrandLogo } from './Header';

export function Footer() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setStatus(null);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus({ type: 'err', text: data.error || 'Could not subscribe right now.' });
      } else {
        setStatus({ type: 'ok', text: data.message });
        setEmail('');
      }
    } catch {
      setStatus({ type: 'err', text: 'Network error. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="bg-[#F8F4EE] dark:bg-[#1A110E] border-t border-black/[0.08] dark:border-white/[0.08] text-[#1A1715] dark:text-[#F5EFEA] transition-colors">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-4 space-y-4">
            <Link to="/" className="inline-block">
              <BrandLogo />
            </Link>
            <p className="text-sm text-[#6B625B] dark:text-[#BFAEA6] leading-relaxed max-w-sm">
              Celebration cake studio since 2009. Freshly baked every morning at Everleigh Estate Greenbank, Australia.
            </p>
            <form onSubmit={handleSubscribe} className="pt-2 space-y-2 max-w-sm">
              <label htmlFor="footer-newsletter" className="block text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA]">
                Join OneBakeVilla Rewards &amp; Seasonal Offers
              </label>
              <div className="flex gap-2">
                <input
                  id="footer-newsletter"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="flex-1 px-3.5 py-2.5 text-sm rounded-lg bg-white dark:bg-[#120B09] text-[#1A1715] dark:text-[#F5EFEA] placeholder:text-[#6B625B] dark:placeholder:text-[#8E7D75] border border-black/15 dark:border-white/15 focus:outline-none focus:border-[#47180e] dark:focus:border-[#E8A889]"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-lg bg-[#47180e] hover:bg-[#5E2215] dark:bg-[#7D2E1D] dark:hover:bg-[#943824] text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Joining...' : 'Subscribe'}
                </button>
              </div>
              {status && (
                <p className={`text-xs ${status.type === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#47180e] dark:text-[#E8A889]'}`}>
                  {status.text}
                </p>
              )}
            </form>
          </div>

          <div className="lg:col-span-2">
            <h3 className="font-display text-sm font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-3.5">Shop Cakes</h3>
            <ul className="space-y-2.5 text-sm text-[#6B625B] dark:text-[#BFAEA6]">
              <li><Link to="/collections/all" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">All Cakes</Link></li>
              <li><Link to="/collections/buttercream-cakes" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Buttercream Cakes</Link></li>
              <li><Link to="/collections/dessert-cakes" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Dessert Cakes</Link></li>
              <li><Link to="/collections/cake-in-a-can" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Cake in a Can</Link></li>
              <li><Link to="/collections/loaf-cakes" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Loaf Cakes</Link></li>
              <li><Link to="/collections/cupcakes" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Cupcakes</Link></li>
              <li><Link to="/collections/occasions" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Occasion Cakes</Link></li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h3 className="font-display text-sm font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-3.5">Customer Service</h3>
            <ul className="space-y-2.5 text-sm text-[#6B625B] dark:text-[#BFAEA6]">
              <li><Link to="/pages/find-us" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Find Us</Link></li>
              <li><Link to="/pages/reviews" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Customer Reviews</Link></li>
              <li><Link to="/pages/faq" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">FAQ</Link></li>
              <li><Link to="/pages/about" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">About OneBakeVilla</Link></li>
              <li><Link to="/blogs/news" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Bakery Journal</Link></li>
              <li><Link to="/pages/contact" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">Contact Us</Link></li>
            </ul>
          </div>

          <div className="lg:col-span-3 space-y-3 text-sm text-[#6B625B] dark:text-[#BFAEA6]">
            <h3 className="font-display text-sm font-bold text-[#1A1715] dark:text-[#F5EFEA] mb-3.5">Location &amp; Contact</h3>
            <p className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0 mt-0.5" />
              <span>Everleigh Estate Greenbank, Australia</span>
            </p>
            <p className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
              <a href="tel:+61430401154" className="hover:text-[#1A1715] dark:hover:text-[#F5EFEA] font-medium">+61-430-401-154</a>
            </p>
            <p className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#47180e] dark:text-[#E8A889] shrink-0" />
              <a href="mailto:onebakevilla@gmail.com" className="hover:text-[#1A1715] dark:hover:text-[#F5EFEA]">onebakevilla@gmail.com</a>
            </p>
            <p className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-[#25D366] shrink-0" />
              <a
                href="https://wa.me/61430401154"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1A1715] dark:hover:text-[#F5EFEA] font-medium"
              >
                Chat on WhatsApp
              </a>
            </p>
            <div className="pt-2 flex items-center gap-4 text-xs font-semibold text-[#1A1715] dark:text-[#F5EFEA]">
              <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                Instagram
              </a>
              <a href="https://facebook.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                Facebook
              </a>
              <a href="https://x.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#47180e] dark:hover:text-[#E8A889]">
                X
              </a>
            </div>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-black/[0.08] dark:border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B625B] dark:text-[#BFAEA6]">
          <p>© {new Date().getFullYear()} OneBakeVilla &amp; Confections. All rights reserved.</p>
          <div className="flex items-center gap-5">
            <Link to="/policies/privacy-policy" className="hover:text-[#1A1715] dark:hover:text-[#F5EFEA]">Privacy Policy</Link>
            <Link to="/policies/terms-of-service" className="hover:text-[#1A1715] dark:hover:text-[#F5EFEA]">Terms &amp; Conditions</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
