import React from 'react';
import { Activity, Building2, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import { getStats, type StatIcon } from './loginContent';

const ICONS: Record<StatIcon, LucideIcon> = { users: Users, hospital: Building2, uptime: Activity, security: ShieldCheck };

const HealthcareStats: React.FC = () => (
  <ul className="wl-stats" aria-label="Platform highlights">
    {getStats().map((s) => {
      const Icon = ICONS[s.icon];
      return (
        <li key={s.label} className="wl-stat">
          <span className="wl-stat-icon"><Icon size={20} strokeWidth={1.8} aria-hidden="true" /></span>
          <div>
            <p className="wl-stat-value">{s.value}</p>
            <p className="wl-stat-label">{s.label}</p>
          </div>
        </li>
      );
    })}
  </ul>
);

export default HealthcareStats;
