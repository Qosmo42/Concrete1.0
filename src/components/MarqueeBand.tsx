export function MarqueeBand() {
  const items = [
    'Hand-Set VVS1 Diamonds',
    '18K Champagne Gold',
    'Place Vendôme Atelier',
    'Colombian Emeralds',
    'Nocturnal Craftsmanship',
    'South Sea Pearls',
    'Edition MMXXVI',
    'Bespoke Commissions',
  ];

  const renderGroup = (prefix: string) =>
    items.map((text, idx) => (
      <div key={`${prefix}-${idx}`} className="flex items-center gap-8 pr-8">
        <span className="font-serif-editorial text-xl font-light tracking-[0.06em] whitespace-nowrap text-[var(--accent-bright)] italic sm:text-2xl">
          {text}
        </span>
        <span className="text-xs text-[var(--rose-gold)]" aria-hidden="true">
          ✦
        </span>
      </div>
    ));

  return (
    <div
      className="marquee-wrapper relative overflow-hidden border-y border-[var(--border-gold)] bg-[var(--bg-page)] py-4 transition-colors duration-700"
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 65% 120% at 50% 50%, rgba(66,22,43,0.28) 0%, transparent 75%)',
        }}
      />
      <div className="marquee-track relative z-10 flex items-center">
        <div className="flex items-center">{renderGroup('a')}</div>
        <div className="flex items-center" aria-hidden="true">
          {renderGroup('b')}
        </div>
      </div>
    </div>
  );
}
