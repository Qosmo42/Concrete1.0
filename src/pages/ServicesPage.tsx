import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calculator,
  CalendarCheck2,
  CalendarSearch,
  Database,
  Globe2,
  Mail,
  MessageSquare,
  Search,
  UserPlus,
  Building2,
} from 'lucide-react';
import { Button, Input, Select } from '../components/ui/primitives.tsx';
import { fetchBookedSlotsForDate } from '../lib/firebase.ts';
import { Link, usePageMeta } from '../lib/router.tsx';
import { calculateEmi, formatCurrency } from '../lib/utils.ts';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';

const SHOWROOM_SLOTS = [
  '10:00 AM',
  '11:00 AM',
  '12:00 PM',
  '1:00 PM',
  '2:00 PM',
  '3:00 PM',
  '4:00 PM',
  '5:00 PM',
];

function getTomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().split('T')[0];
}

export function ServicesPage() {
  usePageMeta(
    'MCP Server Services – AutoVista Motors',
    'Explore and test live showroom tools powered by AutoVista Motors: inventory lookup, showroom knowledge base, calendar availability, web research, and financing.',
  );

  const { allCars, showroomInfo, getEffectiveStatus } = useVehicleMedia();

  // 1. Live Inventory Quick Search (`search_inventory`)
  const [invQuery, setInvQuery] = useState('');
  const matchedCars = useMemo(() => {
    const q = invQuery.trim().toLowerCase();
    const list = !q
      ? allCars.slice(0, 4)
      : allCars.filter((c) =>
          `${c.id} ${c.make} ${c.model} ${c.year} ${c.bodyType} ${c.fuel} ${c.color} ${getEffectiveStatus(c)}`
            .toLowerCase()
            .includes(q),
        );
    return list.slice(0, 6);
  }, [invQuery, allCars, getEffectiveStatus]);

  // 2. Live Calendar Availability Checker (`check_test_drive`)
  const [slotCarId, setSlotCarId] = useState<string>(() => allCars[0]?.id ?? 'AV-001');
  const [slotDate, setSlotDate] = useState<string>(getTomorrowIso);
  const [checkingSlots, setCheckingSlots] = useState(false);
  const [slotResult, setSlotResult] = useState<{
    carId: string;
    date: string;
    openSlots: string[];
  } | null>(null);

  const handleCheckSlots = async () => {
    setCheckingSlots(true);
    try {
      const [apiData, firestoreBooked] = await Promise.all([
        fetch(
          `/api/availability?date=${encodeURIComponent(slotDate)}&carId=${encodeURIComponent(slotCarId)}`,
        )
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetchBookedSlotsForDate(slotCarId, slotDate).catch(() => new Set<string>()),
      ]);
      const baseSlots: string[] =
        apiData && Array.isArray(apiData.slots)
          ? (apiData.slots as { slot: string; available: boolean }[])
              .filter((s) => s.available)
              .map((s) => s.slot)
          : SHOWROOM_SLOTS;
      const openSlots = baseSlots.filter((s) => !firestoreBooked.has(s));
      setSlotResult({ carId: slotCarId, date: slotDate, openSlots });
    } finally {
      setCheckingSlots(false);
    }
  };

  // 3. Web Research Lookup (`web_search`)
  const [researchQuery, setResearchQuery] = useState('');
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchOutput, setResearchOutput] = useState<{
    summary: string;
    source: string;
    relatedCars: { id: string; make: string; model: string }[];
  } | null>(null);

  const handleResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = researchQuery.trim();
    if (!q) return;
    setResearchLoading(true);
    try {
      const res = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          summary: string;
          source: string;
          relatedCars: { id: string; make: string; model: string }[];
        };
        setResearchOutput(data);
      }
    } finally {
      setResearchLoading(false);
    }
  };

  // 4. Quick EMI Calculator (`calculator`)
  const [calcPrice, setCalcPrice] = useState('45000');
  const [calcDownPct, setCalcDownPct] = useState('20');
  const [calcMonths, setCalcMonths] = useState('60');
  const emiPreview = useMemo(() => {
    const p = Math.max(0, Number(calcPrice) || 0);
    const down = Math.round(p * (Math.min(90, Math.max(0, Number(calcDownPct) || 0)) / 100));
    return calculateEmi(p, down, 6.49, Number(calcMonths) || 60);
  }, [calcPrice, calcDownPct, calcMonths]);

  const availableCount = allCars.filter((c) => getEffectiveStatus(c) === 'Available').length;

  return (
    <div className="pt-28 pb-24 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-white/[0.08] pb-8">
        <div className="max-w-2xl space-y-3">
          <p className="text-sm font-medium text-[#E11D2E]">AutoVista MCP Server Services</p>
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
            Live Showroom Tools
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed">
            Every automated service wired to our Firestore database, calendar, email, and web
            research—available directly here or through our dedicated Showroom Chatbot.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            href="/chat"
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-sm font-medium text-white whitespace-nowrap transition-colors"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            Open Showroom Chatbot
          </Link>
          <Link
            href="/cars"
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg border border-white/15 bg-white/[0.03] hover:border-white/35 text-sm font-medium text-white whitespace-nowrap transition-colors"
          >
            Browse Inventory ({allCars.length})
          </Link>
        </div>
      </div>

      {/* Live Tool Workbenches Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Tool 1: Live Inventory Search */}
        <section className="glass-panel rounded-2xl p-6 space-y-5 flex flex-col">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-lg bg-[#E11D2E]/15 border border-[#E11D2E]/30 flex items-center justify-center shrink-0">
                <Database className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Live Inventory Search
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                  Tool: <code className="text-zinc-200">search_inventory</code> · {allCars.length}{' '}
                  vehicles ({availableCount} available)
                </p>
              </div>
            </div>
            <Link
              href="/cars"
              className="text-xs text-zinc-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              Full catalog <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="relative">
            <Search
              className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              aria-label="Search live showroom inventory"
              placeholder="Search make, model, body type (e.g. Pickup, BMW, AV-011)…"
              value={invQuery}
              onChange={(e) => setInvQuery(e.target.value)}
              className="pl-10"
            />
          </div>

          <div className="divide-y divide-white/[0.06] border border-white/[0.06] rounded-xl overflow-hidden bg-[#0E0E14]/70">
            {matchedCars.length === 0 ? (
              <p className="p-4 text-sm text-zinc-400">
                No vehicles matched &ldquo;{invQuery}&rdquo;.
              </p>
            ) : (
              matchedCars.map((car) => (
                <Link
                  key={car.id}
                  href={`/cars/${car.id}`}
                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-white/[0.04] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {car.year} {car.make} {car.model}
                    </p>
                    <p className="text-xs text-zinc-400 tabular-nums">
                      {car.id} · {car.bodyType} · {car.fuel} · {getEffectiveStatus(car)}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-white tabular-nums whitespace-nowrap">
                    {formatCurrency(car.price)}
                  </span>
                </Link>
              ))
            )}
          </div>
        </section>

        {/* Tool 2: Live Showroom Info & Policies Reader */}
        <section className="glass-panel rounded-2xl p-6 space-y-5 flex flex-col">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-lg bg-[#E11D2E]/15 border border-[#E11D2E]/30 flex items-center justify-center shrink-0">
                <Building2 className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Showroom Knowledge Base
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Tool: <code className="text-zinc-200">get_showroom_info</code> · Hours, contact &
                  policies
                </p>
              </div>
            </div>
            <Link
              href="/contact"
              className="text-xs text-zinc-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              Contact <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="rounded-xl bg-[#0E0E14]/70 border border-white/[0.06] p-3.5">
              <dt className="text-xs text-zinc-400">Opening Hours</dt>
              <dd className="mt-1 text-zinc-100 leading-relaxed">
                {showroomInfo.hoursWeekday}
                <br />
                {showroomInfo.hoursSunday}
              </dd>
            </div>
            <div className="rounded-xl bg-[#0E0E14]/70 border border-white/[0.06] p-3.5">
              <dt className="text-xs text-zinc-400">Location & Phone</dt>
              <dd className="mt-1 text-zinc-100 leading-relaxed">
                {showroomInfo.address}
                <br />
                <span className="tabular-nums text-zinc-300">{showroomInfo.phone}</span>
              </dd>
            </div>
            <div className="rounded-xl bg-[#0E0E14]/70 border border-white/[0.06] p-3.5 sm:col-span-2">
              <dt className="text-xs text-zinc-400">Inspection & Return Policy</dt>
              <dd className="mt-1 text-zinc-200 leading-relaxed">
                {showroomInfo.returnPolicy}
              </dd>
            </div>
            <div className="rounded-xl bg-[#0E0E14]/70 border border-white/[0.06] p-3.5 sm:col-span-2">
              <dt className="text-xs text-zinc-400">Financing Summary</dt>
              <dd className="mt-1 text-zinc-200 leading-relaxed">
                {showroomInfo.financingSummary}
              </dd>
            </div>
          </dl>
        </section>

        {/* Tool 3: Real-Time Slot Availability Check */}
        <section className="glass-panel rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-lg bg-[#E11D2E]/15 border border-[#E11D2E]/30 flex items-center justify-center shrink-0">
                <CalendarSearch className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Test Drive Availability
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Tool: <code className="text-zinc-200">check_test_drive</code> · Live calendar +
                  Firestore locks
                </p>
              </div>
            </div>
            <Link
              href={`/test-drive?car=${slotCarId}`}
              className="text-xs text-zinc-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              Reserve <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              aria-label="Select vehicle for availability check"
              value={slotCarId}
              onChange={(e) => setSlotCarId(e.target.value)}
            >
              {allCars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} — {c.make} {c.model}
                </option>
              ))}
            </Select>
            <Input
              type="date"
              aria-label="Select test drive date"
              value={slotDate}
              onChange={(e) => setSlotDate(e.target.value)}
              className="tabular-nums"
            />
          </div>

          <Button onClick={handleCheckSlots} disabled={checkingSlots} size="sm">
            {checkingSlots ? 'Checking live slots…' : 'Check Open Slots'}
          </Button>

          {slotResult && (
            <div className="rounded-xl bg-[#0E0E14]/70 border border-white/[0.06] p-4 space-y-2">
              <p className="text-xs text-zinc-400 tabular-nums">
                {slotResult.carId} on {slotResult.date} — {slotResult.openSlots.length} open
              </p>
              {slotResult.openSlots.length === 0 ? (
                <p className="text-sm text-zinc-300">All slots booked for this date.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {slotResult.openSlots.map((slot) => (
                    <Link
                      key={slot}
                      href={`/test-drive?car=${slotResult.carId}`}
                      className="px-3 py-1.5 rounded-lg border border-white/12 bg-white/[0.03] hover:border-[#E11D2E] text-xs text-white tabular-nums transition-colors"
                    >
                      {slot}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Tool 4: Web Research & EMI Calculator */}
        <section className="glass-panel rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-lg bg-[#E11D2E]/15 border border-[#E11D2E]/30 flex items-center justify-center shrink-0">
                <Globe2 className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Market Research Lookup
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Tool: <code className="text-zinc-200">web_search</code> · Specs, reviews &
                  reliability
                </p>
              </div>
            </div>
            <Link
              href="/compare"
              className="text-xs text-zinc-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
            >
              Compare <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <form onSubmit={handleResearch} className="flex gap-2">
            <Input
              aria-label="Research any vehicle"
              placeholder="e.g. Honda Civic RS reliability or BMW 330i review"
              value={researchQuery}
              onChange={(e) => setResearchQuery(e.target.value)}
            />
            <Button type="submit" disabled={researchLoading} size="sm" className="shrink-0">
              {researchLoading ? 'Searching…' : 'Search'}
            </Button>
          </form>

          {researchOutput && (
            <div className="rounded-xl bg-[#0E0E14]/70 border border-white/[0.06] p-4 space-y-3">
              <p className="text-sm text-zinc-200 leading-relaxed">{researchOutput.summary}</p>
              {researchOutput.relatedCars.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {researchOutput.relatedCars.map((c) => (
                    <Link
                      key={c.id}
                      href={`/cars/${c.id}`}
                      className="text-xs text-[#E11D2E] hover:text-white transition-colors"
                    >
                      View {c.make} {c.model} →
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Quick EMI Tool + Workflow Service Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Calculator className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-white">EMI Calculator</h2>
              <p className="text-xs text-zinc-400">
                Tool: <code className="text-zinc-200">calculator</code>
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Input
              type="number"
              aria-label="Vehicle price"
              value={calcPrice}
              onChange={(e) => setCalcPrice(e.target.value)}
              className="tabular-nums text-xs h-10"
              placeholder="Price"
            />
            <Input
              type="number"
              aria-label="Down payment percent"
              value={calcDownPct}
              onChange={(e) => setCalcDownPct(e.target.value)}
              className="tabular-nums text-xs h-10"
              placeholder="Down %"
            />
            <Select
              aria-label="Loan term in months"
              value={calcMonths}
              onChange={(e) => setCalcMonths(e.target.value)}
              className="tabular-nums text-xs h-10"
            >
              <option value="36">36 mo</option>
              <option value="48">48 mo</option>
              <option value="60">60 mo</option>
              <option value="72">72 mo</option>
            </Select>
          </div>
          <p className="text-2xl font-display font-bold text-white tabular-nums">
            {formatCurrency(emiPreview.monthlyPayment)}
            <span className="text-xs font-normal text-zinc-400"> / mo @ 6.49% APR</span>
          </p>
          <Link
            href="/finance"
            className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white transition-colors"
          >
            Open full financing calculator <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="glass-panel rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <CalendarCheck2 className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-white">
                Instant Test Drive Booking
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              Tools: <code className="text-zinc-200">book_test_drive</code> +{' '}
              <code className="text-zinc-200">send_confirmation</code>
            </p>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Locks your time slot atomically in Firestore, schedules the showroom calendar event,
              and sends email confirmation automatically.
            </p>
          </div>
          <Link
            href="/test-drive"
            className="inline-flex items-center gap-1 text-sm font-medium text-[#E11D2E] hover:text-white transition-colors"
          >
            Book a Test Drive <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>

        <section className="glass-panel rounded-2xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <UserPlus className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-white">
                Customer Lead Concierge
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              Tools: <code className="text-zinc-200">save_customer_lead</code> +{' '}
              <Mail className="inline h-3 w-3 mx-0.5" aria-hidden="true" /> Owner Alert
            </p>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Saves every purchase or financing inquiry to Firestore and notifies the showroom team
              by email while keeping a synced spreadsheet backup.
            </p>
          </div>
          <Link
            href="/contact"
            className="inline-flex items-center gap-1 text-sm font-medium text-[#E11D2E] hover:text-white transition-colors"
          >
            Submit an Inquiry <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  );
}
