import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { getTrustBadges } from './loginContent';

const TrustIndicators: React.FC = () => (
  <ul className="wl-trust" aria-label="Security and privacy">
    {getTrustBadges().map((label) => (
      <li key={label}><ShieldCheck size={13} aria-hidden="true" />{label}</li>
    ))}
  </ul>
);

export default TrustIndicators;
