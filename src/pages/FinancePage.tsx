import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { EmiCalculator } from '../components/EmiCalculator.tsx';
import { Accordion, Input, Label } from '../components/ui/primitives.tsx';
import { FINANCE_DOCUMENTS, FINANCE_FAQS } from '../data/showroom.ts';
import { Link, usePageMeta } from '../lib/router.tsx';
import { calculateEmi, formatCurrency } from '../lib/utils.ts';

type CalcTab = 'emi' | 'compare' | 'fuel';

export function FinancePage() {
  usePageMeta(
    'Financing & Calculators – AutoVista Motors',
    'Estimate monthly car loan payments, compare loan terms side-by-side, and calculate annual fuel vs electric running costs.',
  );

  const [tab, setTab] = useState<CalcTab>('emi');
  const [checkedIds, setCheckedIds] = useState<string[]>(['doc-id']);

  // Term comparison state
  const [cmpPrice, setCmpPrice] = useState(49500);
  const [cmpDown, setCmpDown] = useState(10000);
  const [cmpApr, setCmpApr] = useState(6.49);

  // Fuel vs EV calculator state
  const [weeklyMiles, setWeeklyMiles] = useState(250);
  const [gasPrice, setGasPrice] = useState(4.35);
  const [kwhRate, setKwhRate] = useState(0.22);

  const annualMiles = weeklyMiles * 52;
  const fuelCosts = useMemo(() => {
    const petrol = Math.round((annualMiles / 26) * gasPrice);
    const hybrid = Math.round((annualMiles / 44) * gasPrice);
    const electric = Math.round((annualMiles / 3.8) * kwhRate);
    return { petrol, hybrid, electric, evSavingsVsPetrol: Math.max(0, petrol - electric) };
  }, [annualMiles, gasPrice, kwhRate]);

  const termComparisons = useMemo(
    () =>
      [36, 48, 60, 72, 84].map((months) => ({
        months,
        ...calculateEmi(cmpPrice, cmpDown, cmpApr, months),
      })),
    [cmpPrice, cmpDown, cmpApr],
  );

  const toggleDoc = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <div className="pt-28 pb-24 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-20">
      <div className="max-w-2xl">
        <p className="text-sm font-medium text-[#E11D2E]">Precision Calculators & Financing</p>
        <h1 className="mt-1 font-display text-3xl sm:text-5xl font-bold tracking-tight text-white">
          Simple, Transparent Auto Loans
        </h1>
        <p className="mt-4 text-base text-zinc-400 leading-relaxed">
          Calculate exact EMI payments, compare loan terms side-by-side, and estimate annual
          fuel versus electric savings before stepping into the showroom.
        </p>
      </div>

      {/* Calculator Suite Tabs */}
      <section className="space-y-6">
        <div
          role="tablist"
          aria-label="Calculator modes"
          className="flex sm:inline-flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] overflow-x-auto no-scrollbar max-w-full"
        >
          {([
            { id: 'emi', label: 'EMI Calculator' },
            { id: 'compare', label: 'Term Comparison' },
            { id: 'fuel', label: 'Fuel vs EV Savings' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`h-10 px-4 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-[#E11D2E] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'emi' && <EmiCalculator initialPrice={49500} />}

        {tab === 'compare' && (
          <div className="glass-panel rounded-xl p-6 sm:p-8 space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="cmp-price">Vehicle Price (USD)</Label>
                <Input
                  id="cmp-price"
                  type="number"
                  min={5000}
                  max={250000}
                  step={500}
                  value={cmpPrice}
                  onChange={(e) => setCmpPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="tabular-nums"
                />
              </div>
              <div>
                <Label htmlFor="cmp-down">Down Payment (USD)</Label>
                <Input
                  id="cmp-down"
                  type="number"
                  min={0}
                  max={cmpPrice}
                  step={500}
                  value={cmpDown}
                  onChange={(e) => setCmpDown(Math.max(0, Number(e.target.value) || 0))}
                  className="tabular-nums"
                />
              </div>
              <div>
                <Label htmlFor="cmp-apr">APR (%)</Label>
                <Input
                  id="cmp-apr"
                  type="number"
                  min={0}
                  max={24}
                  step={0.1}
                  value={cmpApr}
                  onChange={(e) => setCmpApr(Math.max(0, Number(e.target.value) || 0))}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                    <th className="py-3 pr-4 font-medium">Term</th>
                    <th className="py-3 px-4 font-medium">Monthly Payment</th>
                    <th className="py-3 px-4 font-medium">Loan Principal</th>
                    <th className="py-3 px-4 font-medium">Total Interest</th>
                    <th className="py-3 pl-4 font-medium text-right">Total Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] tabular-nums">
                  {termComparisons.map((row) => (
                    <tr
                      key={row.months}
                      className={row.months === 60 ? 'bg-[#E11D2E]/[0.06]' : 'hover:bg-white/[0.02]'}
                    >
                      <td className="py-4 pr-4 font-medium text-white">
                        {row.months} months
                      </td>
                      <td className="py-4 px-4 font-display text-lg font-semibold text-white">
                        {formatCurrency(row.monthlyPayment)}/mo
                      </td>
                      <td className="py-4 px-4 text-zinc-300">{formatCurrency(row.loanAmount)}</td>
                      <td className="py-4 px-4 text-zinc-300">{formatCurrency(row.totalInterest)}</td>
                      <td className="py-4 pl-4 text-right font-medium text-white">
                        {formatCurrency(row.totalPayable)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'fuel' && (
          <div className="glass-panel rounded-xl p-6 sm:p-8 space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <div className="flex justify-between text-xs mb-2">
                  <label htmlFor="fuel-miles" className="font-medium text-zinc-300">
                    Weekly Driving Distance
                  </label>
                  <span className="text-white tabular-nums">{weeklyMiles} mi/wk</span>
                </div>
                <input
                  id="fuel-miles"
                  type="range"
                  min={50}
                  max={800}
                  step={25}
                  value={weeklyMiles}
                  onChange={(e) => setWeeklyMiles(Number(e.target.value))}
                  className="av-slider"
                />
                <p className="text-[11px] text-zinc-500 mt-1.5 tabular-nums">
                  {annualMiles.toLocaleString('en-US')} miles / year
                </p>
              </div>
              <div>
                <Label htmlFor="gas-price">Fuel Price ($ / gallon)</Label>
                <Input
                  id="gas-price"
                  type="number"
                  step={0.1}
                  min={1}
                  max={10}
                  value={gasPrice}
                  onChange={(e) => setGasPrice(Math.max(0.5, Number(e.target.value) || 0))}
                  className="tabular-nums"
                />
              </div>
              <div>
                <Label htmlFor="kwh-rate">Electricity Rate ($ / kWh)</Label>
                <Input
                  id="kwh-rate"
                  type="number"
                  step={0.02}
                  min={0.05}
                  max={1}
                  value={kwhRate}
                  onChange={(e) => setKwhRate(Math.max(0.01, Number(e.target.value) || 0))}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-4 border-t border-white/[0.08]">
              <div className="p-4 rounded-xl bg-[#0E0E14] border border-white/[0.06]">
                <p className="text-xs text-zinc-400">Petrol / Diesel (26 MPG)</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
                  {formatCurrency(fuelCosts.petrol)}
                  <span className="text-xs font-normal text-zinc-400">/yr</span>
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#0E0E14] border border-white/[0.06]">
                <p className="text-xs text-zinc-400">Hybrid (44 MPG)</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
                  {formatCurrency(fuelCosts.hybrid)}
                  <span className="text-xs font-normal text-zinc-400">/yr</span>
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#0E0E14] border border-white/[0.06]">
                <p className="text-xs text-zinc-400">Electric (3.8 mi/kWh)</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
                  {formatCurrency(fuelCosts.electric)}
                  <span className="text-xs font-normal text-zinc-400">/yr</span>
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#E11D2E]/10 border border-[#E11D2E]/40">
                <p className="text-xs text-[#ff8792]">Annual EV Savings</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
                  {formatCurrency(fuelCosts.evSavingsVsPetrol)}
                  <span className="text-xs font-normal text-zinc-300">/yr</span>
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Documents Checklist */}
      <section id="documents" className="pt-14 border-t border-white/[0.06]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-sm font-medium text-[#E11D2E]">Be Ready on Arrival</p>
            <h2 className="mt-1 font-display text-3xl font-bold text-white">
              Documents Checklist
            </h2>
          </div>
          <p className="text-sm text-zinc-400 tabular-nums">
            {checkedIds.length} of {FINANCE_DOCUMENTS.length} ready
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {FINANCE_DOCUMENTS.map((doc) => {
            const done = checkedIds.includes(doc.id);
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => toggleDoc(doc.id)}
                className={`text-left glass-panel rounded-xl p-5 flex items-start gap-4 transition-all cursor-pointer ${
                  done ? 'border-[#E11D2E]/50 bg-[#E11D2E]/[0.06]' : 'hover:border-white/25'
                }`}
              >
                <span
                  className={`mt-0.5 h-5 w-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                    done
                      ? 'bg-[#E11D2E] border-[#E11D2E] text-white'
                      : 'border-white/25 bg-transparent'
                  }`}
                >
                  {done && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                </span>
                <div>
                  <h3 className="font-display text-base font-semibold text-white">{doc.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">{doc.detail}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-4">
          <Link
            href="/contact"
            className="inline-flex items-center justify-center h-11 px-6 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-sm font-medium text-white transition-colors"
          >
            Request Pre-Approval
          </Link>
          <Link
            href="/cars"
            className="inline-flex items-center justify-center h-11 px-6 rounded-lg border border-white/15 hover:border-white/35 text-sm font-medium text-white transition-colors"
          >
            Browse Eligible Cars
          </Link>
        </div>
      </section>

      {/* Finance FAQs */}
      <section className="max-w-4xl pt-14 border-t border-white/[0.06]">
        <h2 className="font-display text-3xl font-bold text-white mb-8">Financing FAQs</h2>
        <Accordion items={FINANCE_FAQS} />
      </section>
    </div>
  );
}
