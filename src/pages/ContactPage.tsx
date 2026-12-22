import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle2, Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { Accordion, Button, Input, Label, Select, Textarea } from '../components/ui/primitives.tsx';
import { HOME_FAQS } from '../data/showroom.ts';
import { saveLeadToFirestore } from '../lib/firebase.ts';
import { usePageMeta } from '../lib/router.tsx';
import { formatCurrency, getWhatsAppHref } from '../lib/utils.ts';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name'),
  phone: z.string().trim().min(7, 'Please enter a valid phone number'),
  email: z.string().trim().email('Please enter a valid email address'),
  interestedCar: z.string().trim().min(1, 'Please select a vehicle or general inquiry'),
  budget: z.string().trim().min(1, 'Please select or enter a budget'),
  notes: z.string().trim().min(5, 'Please include a brief note about your inquiry'),
});

type ContactFormValues = z.infer<typeof contactSchema>;

const BUDGET_OPTIONS = [
  'Under $20,000',
  '$20,000 – $35,000',
  '$35,000 – $50,000',
  '$50,000 – $70,000',
  '$70,000+',
  'Financing / Flexible',
];

export function ContactPage() {
  usePageMeta(
    'About & Contact – AutoVista Motors',
    'Visit our West Hollywood luxury car showroom, check opening hours, or message our concierge team.',
  );

  const { allCars, showroomInfo } = useVehicleMedia();
  const [submitting, setSubmitting] = useState(false);
  const [sentId, setSentId] = useState<string | null>(null);
  const [emailPreview, setEmailPreview] = useState<{
    to: string;
    subject: string;
    body: string;
  } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      name: '',
      phone: '',
      email: '',
      interestedCar: 'General Showroom Inquiry',
      budget: '$20,000 – $35,000',
      notes: '',
    },
  });

  const onSubmit = async (values: ContactFormValues) => {
    setSubmitting(true);
    try {
      // 1. Save permanently to Firebase Firestore (`leads` collection)
      const savedId = await saveLeadToFirestore({
        name: values.name,
        phone: values.phone,
        email: values.email,
        interestedCar: values.interestedCar,
        budget: values.budget,
        notes: values.notes,
        source: 'contact',
      });

      // 2. Also forward to Express API -> N8N_WEBHOOK_URL (Google Sheets / Gmail) when configured
      let preview: { to: string; subject: string; body: string } = {
        to: values.email,
        subject: `AutoVista Motors — Inquiry Received (${savedId})`,
        body: `Hi ${values.name},\n\nThank you for contacting AutoVista Motors. Your inquiry is saved:\n- Reference: ${savedId}\n- Interested Vehicle: ${values.interestedCar}\n- Budget: ${values.budget}\n- Notes: ${values.notes}\n\nWe will reply shortly during showroom hours.`,
      };
      try {
        const res = await fetch('/api/lead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: values.name,
            phone: values.phone,
            email: values.email,
            interestedCar: values.interestedCar,
            budget: values.budget,
            notes: values.notes,
            subject: values.interestedCar,
            message: values.notes,
            source: 'contact',
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.confirmationEmail) preview = json.confirmationEmail;
        }
      } catch {
        // Firestore already persisted the real record safely
      }

      setSentId(savedId);
      setEmailPreview(preview);
      toast.success('Inquiry saved permanently in Owner Inbox!');
      reset();
    } catch (err) {
      toast.error((err as Error).message || 'Could not save inquiry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pt-28 pb-24 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-20">
      {/* Header / About */}
      <div className="max-w-3xl">
        <p className="text-sm font-medium text-[#E11D2E]">About AutoVista Motors</p>
        <h1 className="mt-1 font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
          A Calmer Way to Buy Your Next Car
        </h1>
        <p className="mt-4 text-base text-zinc-400 leading-relaxed">
          Founded in Los Angeles, AutoVista Motors curates reliable daily drivers, luxury SUVs,
          executive sedans, coupes, and electric vehicles. Every vehicle is backed by a documented
          210-point inspection and transparent pricing with zero dealership pressure.
        </p>
      </div>

      {/* Contact Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-5 space-y-8">
          <div className="glass-panel rounded-xl p-6 sm:p-8 space-y-6">
            <h2 className="font-display text-2xl font-bold text-white">Showroom Details</h2>
            <ul className="space-y-5 text-sm text-zinc-300">
              <li className="flex items-start gap-3.5">
                <MapPin className="h-5 w-5 text-[#E11D2E] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium text-white">Address</p>
                  <p className="text-zinc-400 mt-0.5">{showroomInfo.address}</p>
                </div>
              </li>
              <li className="flex items-start gap-3.5">
                <Clock className="h-5 w-5 text-[#E11D2E] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium text-white">Opening Hours</p>
                  <p className="text-zinc-400 mt-0.5">{showroomInfo.hoursWeekday}</p>
                  <p className="text-zinc-400">{showroomInfo.hoursSunday}</p>
                </div>
              </li>
              <li className="flex items-start gap-3.5">
                <Phone className="h-5 w-5 text-[#E11D2E] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium text-white">Phone</p>
                  <a
                    href={`tel:${showroomInfo.phone.replace(/[^\d+]/g, '')}`}
                    className="text-zinc-400 hover:text-white transition-colors tabular-nums"
                  >
                    {showroomInfo.phone}
                  </a>
                </div>
              </li>
              <li className="flex items-start gap-3.5">
                <Mail className="h-5 w-5 text-[#E11D2E] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium text-white">Email</p>
                  <a
                    href={`mailto:${showroomInfo.email}`}
                    className="text-zinc-400 hover:text-white transition-colors"
                  >
                    {showroomInfo.email}
                  </a>
                </div>
              </li>
            </ul>

            <a
              href={getWhatsAppHref('Hi AutoVista Motors, I have a question about your showroom.')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 w-full h-11 rounded-lg border border-white/15 hover:border-white/35 text-sm font-medium text-white transition-colors"
            >
              <MessageCircle className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
              Chat on WhatsApp
            </a>
          </div>

          {/* Embedded Showroom Map */}
          <div className="rounded-xl overflow-hidden border border-white/[0.08] bg-[#121218] aspect-[4/3]">
            <iframe
              title="AutoVista Motors Showroom Location Map"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="w-full h-full grayscale contrast-125 opacity-85"
              src="https://www.openstreetmap.org/export/embed.html?bbox=-118.382%2C34.086%2C-118.366%2C34.098&layer=mapnik&marker=34.0919%2C-118.374"
            />
          </div>
        </div>

        {/* Contact / Lead Form aligned with `Leads` Google Sheet */}
        <div className="lg:col-span-7 glass-panel rounded-xl p-6 sm:p-8">
          <h2 className="font-display text-2xl font-bold text-white mb-2">Send an Inquiry</h2>
          <p className="text-sm text-zinc-400 mb-6">
            Tell us which car catches your eye and your target budget—our team replies promptly.
          </p>

          {sentId ? (
            <div className="py-8 space-y-5">
              <div className="text-center space-y-3">
                <CheckCircle2 className="h-10 w-10 text-[#E11D2E] mx-auto" aria-hidden="true" />
                <h3 className="font-display text-2xl font-semibold text-white">Inquiry Received</h3>
                <p className="text-sm text-zinc-400 max-w-md mx-auto">
                  Reference <span className="text-white font-medium">{sentId}</span>. A showroom
                  specialist will reply within one business day.
                </p>
              </div>
              {emailPreview && (
                <div className="bg-[#0B0B0F] rounded-xl p-4 border border-white/[0.08] space-y-2 text-left">
                  <p className="text-xs text-zinc-400">
                    Confirmation prepared for <span className="text-zinc-200">{emailPreview.to}</span>
                  </p>
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-300">
                    {emailPreview.body}
                  </pre>
                </div>
              )}
              <div className="text-center">
                <Button
                  variant="outline"
                  onClick={() => {
                    setSentId(null);
                    setEmailPreview(null);
                  }}
                >
                  Send Another Inquiry
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="ct-name">Name</Label>
                  <Input id="ct-name" placeholder="Alex Morgan" {...register('name')} />
                  {errors.name && (
                    <p className="mt-1.5 text-xs text-red-400">{errors.name.message}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="ct-phone">Phone</Label>
                  <Input id="ct-phone" placeholder="+1 (310) 555-0188" {...register('phone')} />
                  {errors.phone && (
                    <p className="mt-1.5 text-xs text-red-400">{errors.phone.message}</p>
                  )}
                </div>
              </div>

              <div>
                <Label htmlFor="ct-email">Email</Label>
                <Input
                  id="ct-email"
                  type="email"
                  placeholder="alex@example.com"
                  {...register('email')}
                />
                {errors.email && (
                  <p className="mt-1.5 text-xs text-red-400">{errors.email.message}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="ct-car">Interested Car</Label>
                  <Select id="ct-car" {...register('interestedCar')}>
                    <option value="General Showroom Inquiry">General Showroom Inquiry</option>
                    {allCars.map((car) => (
                      <option
                        key={car.id}
                        value={`${car.id} – ${car.year} ${car.make} ${car.model}`}
                      >
                        {car.id} · {car.year} {car.make} {car.model} ({formatCurrency(car.price)})
                      </option>
                    ))}
                  </Select>
                  {errors.interestedCar && (
                    <p className="mt-1.5 text-xs text-red-400">{errors.interestedCar.message}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="ct-budget">Budget</Label>
                  <Select id="ct-budget" {...register('budget')}>
                    {BUDGET_OPTIONS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </Select>
                  {errors.budget && (
                    <p className="mt-1.5 text-xs text-red-400">{errors.budget.message}</p>
                  )}
                </div>
              </div>

              <div>
                <Label htmlFor="ct-notes">Notes</Label>
                <Textarea
                  id="ct-notes"
                  rows={4}
                  placeholder="Share financing questions, trade-in details, or preferred contact time..."
                  {...register('notes')}
                />
                {errors.notes && (
                  <p className="mt-1.5 text-xs text-red-400">{errors.notes.message}</p>
                )}
              </div>

              <Button type="submit" size="lg" disabled={submitting} className="w-full sm:w-auto">
                {submitting ? 'Sending…' : 'Submit Inquiry'}
              </Button>
            </form>
          )}
        </div>
      </div>

      {/* FAQs anchor */}
      <section id="faq" className="max-w-4xl pt-14 border-t border-white/[0.06]">
        <h2 className="font-display text-3xl font-bold text-white mb-8">Showroom FAQs</h2>
        <Accordion items={HOME_FAQS} />
      </section>
    </div>
  );
}
