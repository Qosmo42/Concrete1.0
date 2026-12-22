import { useMemo, useState } from 'react';
import { Link } from '../lib/router.tsx';
import { calculateEmi, formatCurrency } from '../lib/utils.ts';
import { Input, Label } from './ui/primitives.tsx';

interface EmiCalculatorProps {
  initialPrice?: number;
  compact?: boolean;
  showCta?: boolean;
}

const TENURE_OPTIONS = [12, 24, 36, 48, 60, 72, 84];

export function EmiCalculator({
  initialPrice = 58900,
  compact = false,
  showCta = true,
}: EmiCalculatorProps) {
  const [price, setPrice] = useState(initialPrice);
  const [downPercent, setDownPercent] = useState(20);
  const [tenure, setTenure] = useState(60);
  const [rate, setRate] = useState(6.49);

  const downPayment = useMemo(() => Math.round((price * downPercent) / 100), [price, downPercent]);
  const result = useMemo(
    () => calculateEmi(price, downPayment, rate, tenure),
    [price, downPayment, rate, tenure],
  );

  const principalShare =
    result.totalPayable > 0 ? Math.round((result.loanAmount / result.totalPayable) * 100) : 0;

  return (
    <div className={`glass-panel rounded-xl ${compact ? 'p-5' : 'p-6 sm:p-8'}`}>
      <div className={`grid gap-8 ${compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12 items-center'}`}>
        <div className={`${compact ? '' : 'lg:col-span-7'} space-y-6`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor={`emi-price-${compact ? 'c' : 'f'}`}>Vehicle Price (USD)</Label>
              <Input
                id={`emi-price-${compact ? 'c' : 'f'}`}
                type="number"
                min={5000}
                max={300000}
                step={500}
                value={price}
                onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))}
                className="tabular-nums"
              />
            </div>
            <div>
              <Label htmlFor={`emi-rate-${compact ? 'c' : 'f'}`}>Interest Rate (APR %)</Label>
              <Input
                id={`emi-rate-${compact ? 'c' : 'f'}`}
                type="number"
                min={0}
                max={24}
                step={0.1}
                value={rate}
                onChange={(e) => setRate(Math.min(24, Math.max(0, Number(e.target.value) || 0)))}
                className="tabular-nums"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <label htmlFor={`emi-down-${compact ? 'c' : 'f'}`} className="font-medium text-zinc-300">
                Down Payment ({downPercent}%)
              </label>
              <span className="font-medium text-white tabular-nums">
                {formatCurrency(downPayment)}
              </span>
            </div>
            <input
              id={`emi-down-${compact ? 'c' : 'f'}`}
              type="range"
              min={0}
              max={60}
              step={5}
              value={downPercent}
              onChange={(e) => setDownPercent(Number(e.target.value))}
              className="av-slider"
            />
            <div className="flex justify-between text-[11px] text-zinc-500 mt-1.5 tabular-nums">
              <span>0%</span>
              <span>30%</span>
              <span>60%</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-2.5">
              <span className="font-medium text-zinc-300">Loan Tenure</span>
              <span className="font-medium text-white tabular-nums">{tenure} months</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {TENURE_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTenure(m)}
                  className={`h-9 px-3 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    tenure === m
                      ? 'bg-[#E11D2E] text-white'
                      : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
                  }`}
                >
                  {m} mo
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`${compact ? 'pt-5 border-t border-white/[0.08]' : 'lg:col-span-5 lg:border-l lg:border-white/[0.08] lg:pl-8'}`}>
          <p className="text-xs font-medium text-zinc-400">Estimated Monthly Installment</p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-display text-4xl sm:text-5xl font-bold text-white tabular-nums tracking-tight">
              {formatCurrency(result.monthlyPayment)}
            </span>
            <span className="text-sm text-zinc-400">/mo</span>
          </div>

          <div className="mt-5 h-2 w-full rounded-full bg-white/[0.08] overflow-hidden flex">
            <div
              className="h-full bg-[#E11D2E] transition-all duration-300"
              style={{ width: `${principalShare}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
            <span>Principal ({principalShare}%)</span>
            <span>Interest ({Math.max(0, 100 - principalShare)}%)</span>
          </div>

          <dl className="mt-6 space-y-2.5 text-sm border-t border-white/[0.08] pt-5">
            <div className="flex items-center justify-between">
              <dt className="text-zinc-400">Loan Amount</dt>
              <dd className="text-white font-medium tabular-nums">
                {formatCurrency(result.loanAmount)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-zinc-400">Total Interest</dt>
              <dd className="text-white font-medium tabular-nums">
                {formatCurrency(result.totalInterest)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-zinc-400">Total Payable</dt>
              <dd className="text-white font-semibold tabular-nums">
                {formatCurrency(result.totalPayable)}
              </dd>
            </div>
          </dl>

          {showCta && (
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/test-drive"
                className="inline-flex items-center justify-center flex-1 h-11 px-5 rounded-lg bg-[#E11D2E] hover:bg-[#C81726] text-sm font-medium text-white whitespace-nowrap transition-colors"
              >
                Book Test Drive
              </Link>
              {!compact && (
                <Link
                  href="/finance"
                  className="inline-flex items-center justify-center h-11 px-5 rounded-lg border border-white/15 hover:border-white/30 text-sm font-medium text-white whitespace-nowrap transition-colors"
                >
                  Full Guide
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
