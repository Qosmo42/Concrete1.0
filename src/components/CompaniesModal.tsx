import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Building2, Radio, Search, X } from 'lucide-react';
import type { CompanyCategory, CompanyDirectoryItem } from '../types';
import { getClientFallbackCompanies, isStaticHostResponse } from '../utils/clientBrowserEngine';
import { CompanyAbstractMark } from './AbstractLogo';

interface CompaniesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORY_LABELS: Record<'all' | CompanyCategory, string> = {
  all: 'All',
  product: 'Product-Based',
  service: 'Service-Based',
  startup: 'Startups',
};

export function CompaniesModal({ isOpen, onClose }: CompaniesModalProps) {
  const [companies, setCompanies] = useState<CompanyDirectoryItem[]>([]);
  const [cat, setCat] = useState<'all' | CompanyCategory>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!isOpen || companies.length > 0) return;
    fetch('/api/companies')
      .then((r) => (r.ok && !isStaticHostResponse(r) ? r.json() : null))
      .then((data: { companies?: CompanyDirectoryItem[] } | null) => {
        setCompanies(data?.companies || getClientFallbackCompanies());
      })
      .catch(() => {
        setCompanies(getClientFallbackCompanies());
      });
  }, [isOpen, companies.length]);

  const counts = useMemo(() => {
    let product = 0;
    let service = 0;
    let startup = 0;
    for (const c of companies) {
      if (c.category === 'product') product += 1;
      else if (c.category === 'service') service += 1;
      else startup += 1;
    }
    return { product, service, startup, live: companies.filter((c) => c.liveFeedSupported).length };
  }, [companies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies
      .filter((c) => {
        if (cat !== 'all' && c.category !== cat) return false;
        if (q && !c.name.toLowerCase().includes(q) && !c.domain.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice(0, 120); // Render top 120 matches smoothly while search covers all 790+ companies
  }, [companies, cat, search]);

  if (!isOpen) return null;

  return (
    <div className="backdrop-overlay" onClick={onClose}>
      <div
        className="glass-3d-strong modal-card"
        style={{ width: 'min(740px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Product-Based, Service-Based, and Growth Startup career pages"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
              <Building2 size={17} color="#38bdf8" /> {companies.length} Company Career Pages
            </h2>
            <p style={{ margin: '3px 0 0', fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
              {counts.product} Product-Based · {counts.service} Service-Based · {counts.startup} Startups ({counts.live} open ATS feeds crawled every 4h)
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close directory">
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <div className="chip-group">
            {(['all', 'product', 'service', 'startup'] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={`filter-chip ${cat === key ? 'selected' : ''}`}
                onClick={() => setCat(key)}
              >
                {CATEGORY_LABELS[key]}
              </button>
            ))}
          </div>

          <label className="field-box" style={{ height: 34, minWidth: 210 }}>
            <Search size={13} color="#94a3b8" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search 790+ companies..."
              style={{ fontSize: '0.8rem' }}
            />
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
          {filtered.map((c) => (
            <div
              key={`${c.category}:${c.name}`}
              className="glass-3d"
              style={{
                borderRadius: 12,
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                <CompanyAbstractMark company={c.name} domain={c.domain} size={34} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.83rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {c.name}
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span>{CATEGORY_LABELS[c.category]}</span>
                    <span>·</span>
                    {c.liveFeedSupported ? (
                      <span style={{ color: 'var(--emerald)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Radio size={10} /> 4h Auto-Crawl
                      </span>
                    ) : (
                      <span>Career Portal</span>
                    )}
                  </div>
                </div>
              </div>

              <a
                href={c.careerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost"
                style={{ padding: '5px 9px', fontSize: '0.73rem', textDecoration: 'none', flexShrink: 0 }}
              >
                Careers <ArrowUpRight size={12} />
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
