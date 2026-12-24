import React from 'react';
import { BRAND, HERO } from './loginContent';

// Badge + headline + supporting copy. The visual lives in HeroVisual.
const HealthcareHero: React.FC = () => (
  <div className="wl-hero-text">
    <span className="wl-badge">
      <span className="wl-dot" aria-hidden="true" />
      {BRAND.badge}
    </span>
    <h1 className="wl-title">
      <span>{HERO.lineOne}</span>
      <span className="grad">{HERO.lineTwo}</span>
    </h1>
    <p className="wl-lead">{HERO.description}</p>
  </div>
);

export default HealthcareHero;
