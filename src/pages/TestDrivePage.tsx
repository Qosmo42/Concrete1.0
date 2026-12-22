import { useEffect, useMemo, useState } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  MailCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input, Label, Textarea } from '../components/ui/primitives.tsx';
import { VehicleImage } from '../components/VehicleImage.tsx';
import { fetchBookedSlotsForDate, saveBookingToFirestore } from '../lib/firebase.ts';
import { Link, usePageMeta, useRouter } from '../lib/router.tsx';
import {
  buildGoogleCalendarUrl,
  downloadIcsFile,
  formatCurrency,
} from '../lib/utils.ts';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';
import type { TestDriveBooking } from '../types/index.ts';

const bookingSchema = z.object({
  carId: z.string().min(1, 'Please choose a vehicle'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please pick a valid date'),
  timeSlot: z.string().min(2, 'Please select a time slot'),
  name: z.string().trim().min(2, 'Enter your full name'),
  phone: z.string().trim().min(7, 'Enter a valid phone number'),
  email: z.string().trim().email('Enter a valid email address'),
  notes: z.string().trim().max(600).optional(),
});

type BookingFormValues = z.infer<typeof bookingSchema>;

interface SlotAvailability {
  slot: string;
  available: boolean;
}

const DEFAULT_TIME_SLOTS = [
  '09:30 AM',
  '11:00 AM',
  '12:30 PM',
  '02:00 PM',
  '03:30 PM',
  '05:00 PM',
  '06:30 PM',
];

function getTomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

export function TestDrivePage() {
  usePageMeta(
    'Book a Test Drive – AutoVista Motors',
    'Check live showroom calendar availability and schedule a private test drive in three simple steps.',
  );

  const { allCars, getPrimaryImage, showroomInfo } = useVehicleMedia();
  const { search } = useRouter();
  const availableCars = useMemo(() => allCars.filter((c) => c.status !== 'Sold'), [allCars]);

  const preselectedCar = useMemo(() => {
    const sp = new URLSearchParams(search);
    const id = sp.get('car');
    if (id && availableCars.some((c) => c.id.toLowerCase() === id.toLowerCase())) {
      return availableCars.find((c) => c.id.toLowerCase() === id.toLowerCase())!.id;
    }
    return availableCars[0].id;
  }, [search, availableCars]);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<TestDriveBooking | null>(null);
  const [emailPreview, setEmailPreview] = useState<{
    to: string;
    subject: string;
    body: string;
  } | null>(null);
  const [availability, setAvailability] = useState<SlotAvailability[]>(
    DEFAULT_TIME_SLOTS.map((slot) => ({ slot, available: true })),
  );
  const [checkingSlots, setCheckingSlots] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    trigger,
    formState: { errors },
  } = useForm<BookingFormValues>({
    resolver: zodResolver(bookingSchema),
    mode: 'onTouched',
    defaultValues: {
      carId: preselectedCar,
      date: getTomorrowIso(),
      timeSlot: '11:00 AM',
      name: '',
      phone: '',
      email: '',
      notes: '',
    },
  });

  const selectedCarId = watch('carId');
  const selectedDate = watch('date');
  const selectedSlot = watch('timeSlot');
  const selectedCar = availableCars.find((c) => c.id === selectedCarId) ?? availableCars[0];

  // Live Persistent Calendar Availability Check (Firestore `booked_slots` + `/api/availability`)
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate) || !selectedCarId) return;
    let active = true;
    const controller = new AbortController();
    setCheckingSlots(true);

    Promise.all([
      fetchBookedSlotsForDate(selectedCarId, selectedDate).catch(() => new Set<string>()),
      fetch(
        `/api/availability?date=${encodeURIComponent(selectedDate)}&carId=${encodeURIComponent(selectedCarId)}`,
        { signal: controller.signal },
      )
        .then((res) => (res.ok ? (res.json() as Promise<{ slots?: SlotAvailability[] }>) : null))
        .catch(() => null),
    ])
      .then(([firestoreBooked, apiData]) => {
        if (!active) return;
        const apiBooked = new Set(
          (apiData?.slots ?? []).filter((s) => !s.available).map((s) => s.slot),
        );
        const merged = DEFAULT_TIME_SLOTS.map((slot) => ({
          slot,
          available: !firestoreBooked.has(slot) && !apiBooked.has(slot),
        }));
        setAvailability(merged);
        const currentIsOpen = merged.find((s) => s.slot === selectedSlot)?.available;
        if (currentIsOpen === false) {
          const nextOpen = merged.find((s) => s.available);
          setValue('timeSlot', nextOpen?.slot ?? '', { shouldValidate: true });
        }
      })
      .finally(() => {
        if (active) setCheckingSlots(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedDate, selectedCarId, selectedSlot, setValue]);

  const openSlotCount = availability.filter((s) => s.available).length;

  const handleNextStep = async () => {
    if (step === 1) {
      const ok = await trigger(['carId']);
      if (ok) setStep(2);
    } else if (step === 2) {
      const ok = await trigger(['date', 'timeSlot']);
      if (ok) setStep(3);
    }
  };

  const onInvalid = (fieldErrors: FieldErrors<BookingFormValues>) => {
    if (fieldErrors.carId) {
      setStep(1);
      toast.error('Please select a vehicle first.');
      return;
    }
    if (fieldErrors.date || fieldErrors.timeSlot) {
      setStep(2);
      toast.error('Please select an available date and time slot.');
      return;
    }
    toast.error('Please complete your name, phone, and email details.');
  };

  const onSubmit = async (values: BookingFormValues) => {
    setSubmitting(true);
    try {
      const carLabel = `${selectedCar.year} ${selectedCar.make} ${selectedCar.model}`;
      // 1. Atomically lock slot & save booking permanently in Firebase Firestore
      const { id: savedId } = await saveBookingToFirestore({
        carId: values.carId,
        carLabel,
        date: values.date,
        slot: values.timeSlot,
        name: values.name,
        phone: values.phone,
        email: values.email,
        notes: values.notes ?? '',
      });

      const localBooking: TestDriveBooking = {
        id: savedId,
        carId: values.carId,
        carLabel,
        date: values.date,
        timeSlot: values.timeSlot,
        name: values.name,
        phone: values.phone,
        email: values.email,
        notes: values.notes ?? '',
        createdAt: new Date().toISOString(),
        webhookForwarded: false,
      };
      let preview = {
        to: values.email,
        subject: `AutoVista Motors — Test Drive Confirmed (${savedId})`,
        body: `Hi ${values.name},\n\nYour private test drive is confirmed:\n- Reference: ${savedId}\n- Vehicle: ${values.carId} (${carLabel})\n- Date: ${values.date}\n- Time Slot: ${values.timeSlot}\n- Location: ${showroomInfo.address}\n\nPlease bring a valid driver's license.`,
      };

      // 2. Also forward to Express API -> N8N_WEBHOOK_URL (Google Sheets / Calendar / Gmail)
      try {
        const res = await fetch('/api/test-drive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...values,
            slot: values.timeSlot,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json.confirmationEmail) preview = json.confirmationEmail;
        }
      } catch {
        // Firestore already persisted the booking safely
      }

      setConfirmation(localBooking);
      setEmailPreview(preview);
      toast.success('Test drive saved & calendar invite ready!');
    } catch (err) {
      toast.error((err as Error).message || 'Please check your details and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    const calendarUrl = buildGoogleCalendarUrl({
      title: `AutoVista Test Drive: ${confirmation.carLabel}`,
      date: confirmation.date,
      slot: confirmation.timeSlot,
      details: `Ref: ${confirmation.id}\nVehicle: ${confirmation.carId} — ${confirmation.carLabel}\nDriver: ${confirmation.name} (${confirmation.phone})`,
      location: showroomInfo.address,
    });

    const copyReceipt = async () => {
      const text = emailPreview?.body ?? `${confirmation.id} — ${confirmation.carLabel} on ${confirmation.date} at ${confirmation.timeSlot}`;
      try {
        await navigator.clipboard.writeText(text);
        toast.success('Confirmation copied to clipboard');
      } catch {
        toast.error('Could not copy automatically');
      }
    };

    return (
      <div className="pt-32 pb-24 mx-auto max-w-2xl px-4 sm:px-6 space-y-6">
        <div className="glass-panel rounded-2xl p-8 sm:p-10 text-center space-y-6">
          <div className="mx-auto h-14 w-14 rounded-full bg-[#E11D2E]/15 border border-[#E11D2E]/40 flex items-center justify-center">
            <CheckCircle2 className="h-7 w-7 text-[#E11D2E]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#E11D2E]">
              Reference {confirmation.id}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold text-white">
              Your Test Drive Is Confirmed
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              Your time slot has been reserved for {confirmation.carId}. Add the invite to your
              calendar or keep the confirmation receipt below.
            </p>
          </div>

          <dl className="text-left divide-y divide-white/[0.08] border-y border-white/[0.08] text-sm">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-zinc-400">Car ID</dt>
              <dd className="text-white font-medium tabular-nums">{confirmation.carId}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-zinc-400">Vehicle</dt>
              <dd className="text-white font-medium text-right">{confirmation.carLabel}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-zinc-400">Date</dt>
              <dd className="text-white font-medium tabular-nums">{confirmation.date}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-zinc-400">Slot</dt>
              <dd className="text-white font-medium tabular-nums">{confirmation.timeSlot}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-zinc-400">Name</dt>
              <dd className="text-white font-medium">{confirmation.name}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-zinc-400">Phone</dt>
              <dd className="text-white font-medium tabular-nums">{confirmation.phone}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-zinc-400">Email</dt>
              <dd className="text-white font-medium">{confirmation.email}</dd>
            </div>
            {confirmation.notes && (
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-zinc-400">Notes</dt>
                <dd className="text-zinc-300 text-right max-w-xs">{confirmation.notes}</dd>
              </div>
            )}
          </dl>

          {/* Calendar Integration Actions */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a
              href={calendarUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-sm font-medium text-white transition-colors"
            >
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Add to Google Calendar
            </a>
            <Button
              variant="outline"
              onClick={() =>
                downloadIcsFile({
                  filename: `autovista-test-drive-${confirmation.id}.ics`,
                  title: `AutoVista Test Drive: ${confirmation.carLabel}`,
                  date: confirmation.date,
                  slot: confirmation.timeSlot,
                  description: `Ref: ${confirmation.id} | Vehicle: ${confirmation.carId} (${confirmation.carLabel})`,
                  location: showroomInfo.address,
                })
              }
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download .ics Invite
            </Button>
          </div>
        </div>

        {/* Email Confirmation Receipt Preview (`send_confirmation`) */}
        {emailPreview && (
          <div className="glass-panel rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <MailCheck className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
                Confirmation Email Summary
              </div>
              <button
                type="button"
                onClick={copyReceipt}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              To: <span className="text-zinc-200">{emailPreview.to}</span> · Subject:{' '}
              <span className="text-zinc-200">{emailPreview.subject}</span>
            </p>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-300 bg-[#0B0B0F] rounded-lg p-4 border border-white/[0.06]">
              {emailPreview.body}
            </pre>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/cars"
            className="inline-flex items-center justify-center h-11 px-6 rounded-lg border border-white/15 hover:border-white/35 text-sm font-medium text-white"
          >
            Browse More Cars
          </Link>
          <Button
            variant="ghost"
            onClick={() => {
              setConfirmation(null);
              setEmailPreview(null);
              setStep(1);
            }}
          >
            Book Another Slot
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-28 pb-24 mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
      <div className="mb-10">
        <p className="text-sm font-medium text-[#E11D2E]">Live Calendar Booking</p>
        <h1 className="mt-1 font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
          Book a Test Drive
        </h1>
        <p className="mt-3 text-base text-zinc-400">
          Choose your vehicle, check live calendar availability, and receive an instant calendar
          invite and confirmation summary.
        </p>
      </div>

      {/* Interactive Clickable Stepper */}
      <div role="tablist" aria-label="Booking steps" className="grid grid-cols-3 gap-3 mb-8">
        {([
          { num: 1, title: 'Select Vehicle' },
          { num: 2, title: 'Date & Time' },
          { num: 3, title: 'Your Details' },
        ] as const).map((item) => {
          const isCurrent = step === item.num;
          const isDone = step > item.num;
          return (
            <button
              key={item.num}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              onClick={() => setStep(item.num)}
              className={`rounded-lg px-3 sm:px-4 py-3 border text-left text-xs sm:text-sm font-medium transition-all cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E11D2E] ${
                isCurrent
                  ? 'border-[#E11D2E] bg-[#E11D2E]/10 text-white'
                  : isDone
                    ? 'border-white/20 bg-white/[0.04] text-zinc-200 hover:border-white/35 hover:text-white'
                    : 'border-white/[0.08] bg-white/[0.01] text-zinc-400 hover:border-white/25 hover:text-white'
              }`}
            >
              <span className="tabular-nums mr-1.5">0{item.num}.</span>
              {item.title}
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleSubmit(onSubmit, onInvalid)}
        className="glass-panel rounded-2xl p-6 sm:p-8 space-y-8"
      >
        {/* Step 1: Select Vehicle */}
        {step === 1 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-white">
                Choose the vehicle you would like to drive
              </h2>
              <span className="text-xs text-zinc-400 tabular-nums">
                {availableCars.length} vehicles available
              </span>
            </div>
            <div
              data-lenis-prevent
              className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[520px] overflow-y-auto pr-1"
            >
              {availableCars.map((car) => {
                const selected = selectedCarId === car.id;
                return (
                  <button
                    key={car.id}
                    type="button"
                    onClick={() => setValue('carId', car.id, { shouldValidate: true })}
                    className={`flex items-center gap-4 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[#E11D2E] bg-[#E11D2E]/[0.08]'
                        : 'border-white/[0.08] bg-[#0E0E14] hover:border-white/25'
                    }`}
                  >
                    <VehicleImage
                      src={getPrimaryImage(car)}
                      car={car}
                      compact
                      alt={`${car.year} ${car.make} ${car.model}`}
                      className="w-24 h-18 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-zinc-400 tabular-nums">
                        {car.id} · {car.year} · {car.make}
                      </p>
                      <p className="font-display text-sm font-semibold text-white truncate">
                        {car.model}
                      </p>
                      <p className="text-xs font-medium text-zinc-300 tabular-nums mt-1">
                        {formatCurrency(car.price)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
            {errors.carId && <p className="text-xs text-red-400">{errors.carId.message}</p>}
          </div>
        )}

        {/* Step 2: Live Calendar Availability Check */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <div className="flex items-center gap-4">
                <VehicleImage
                  src={getPrimaryImage(selectedCar)}
                  car={selectedCar}
                  compact
                  alt={`${selectedCar.make} ${selectedCar.model}`}
                  className="w-20 h-15 rounded-lg shrink-0"
                />
                <div>
                  <p className="text-xs text-zinc-400 tabular-nums">{selectedCar.id}</p>
                  <p className="font-display text-lg font-semibold text-white">
                    {selectedCar.year} {selectedCar.make} {selectedCar.model}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs text-[#E11D2E] hover:underline cursor-pointer shrink-0"
              >
                Change
              </button>
            </div>

            <div className="max-w-xs">
              <Label htmlFor="td-date">
                <Calendar className="inline h-3.5 w-3.5 mr-1.5 text-[#E11D2E]" />
                Preferred Date
              </Label>
              <Input
                id="td-date"
                type="date"
                min={new Date().toISOString().split('T')[0]}
                {...register('date')}
                className="tabular-nums [color-scheme:dark]"
              />
              {errors.date && <p className="mt-1.5 text-xs text-red-400">{errors.date.message}</p>}
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-xs font-medium text-zinc-300">
                  <Clock className="inline h-3.5 w-3.5 mr-1.5 text-[#E11D2E]" />
                  Calendar Time Slots
                </span>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {checkingSlots
                    ? 'Checking calendar…'
                    : `${openSlotCount} of ${availability.length} slots open`}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {availability.map(({ slot, available }) => (
                  <button
                    key={slot}
                    type="button"
                    disabled={!available}
                    onClick={() => setValue('timeSlot', slot, { shouldValidate: true })}
                    className={`h-11 rounded-lg text-xs font-medium tabular-nums border transition-colors ${
                      !available
                        ? 'border-white/[0.06] bg-white/[0.02] text-zinc-600 line-through cursor-not-allowed'
                        : selectedSlot === slot
                          ? 'border-[#E11D2E] bg-[#E11D2E] text-white cursor-pointer'
                          : 'border-white/12 bg-[#0E0E14] text-zinc-300 hover:border-white/30 cursor-pointer'
                    }`}
                  >
                    {available ? slot : `${slot} (Booked)`}
                  </button>
                ))}
              </div>
              {errors.timeSlot && (
                <p className="mt-1.5 text-xs text-red-400">{errors.timeSlot.message}</p>
              )}
            </div>
          </div>
        )}

        {/* Step 3: Your Details */}
        {step === 3 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08] text-xs text-zinc-300">
              <span>
                <span className="text-zinc-500 mr-1">Car:</span>
                <strong className="text-white font-medium tabular-nums">{selectedCar.id}</strong>{' '}
                — {selectedCar.year} {selectedCar.make} {selectedCar.model}
              </span>
              <span className="tabular-nums">
                <span className="text-zinc-500 mr-1">Appointment:</span>
                {selectedDate} · {selectedSlot}
              </span>
            </div>

            <h2 className="font-display text-xl font-semibold text-white">Driver Information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="td-name">Full Name</Label>
                <Input id="td-name" placeholder="Jordan Alvarez" {...register('name')} />
                {errors.name && <p className="mt-1.5 text-xs text-red-400">{errors.name.message}</p>}
              </div>
              <div>
                <Label htmlFor="td-phone">Phone Number</Label>
                <Input id="td-phone" placeholder="+1 (310) 555-0142" {...register('phone')} />
                {errors.phone && (
                  <p className="mt-1.5 text-xs text-red-400">{errors.phone.message}</p>
                )}
              </div>
            </div>
            <div>
              <Label htmlFor="td-email">Email Address</Label>
              <Input
                id="td-email"
                type="email"
                placeholder="jordan@example.com"
                {...register('email')}
              />
              {errors.email && <p className="mt-1.5 text-xs text-red-400">{errors.email.message}</p>}
            </div>
            <div>
              <Label htmlFor="td-notes">Notes (Optional)</Label>
              <Textarea
                id="td-notes"
                rows={3}
                placeholder="Trade-in details, preferred route, or questions for our specialist..."
                {...register('notes')}
              />
            </div>
          </div>
        )}

        {/* Navigation Actions */}
        <div className="pt-6 border-t border-white/[0.08] flex items-center justify-between gap-4">
          {step > 1 ? (
            <Button variant="outline" onClick={() => setStep((s) => (s - 1) as 1 | 2)}>
              Back
            </Button>
          ) : (
            <Link href="/cars" className="text-sm text-zinc-400 hover:text-white transition-colors">
              Cancel
            </Link>
          )}

          {step < 3 ? (
            <Button onClick={handleNextStep}>Continue</Button>
          ) : (
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Confirming…' : 'Confirm Test Drive'}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
