import React from 'react';
import BackgroundDecor from './BackgroundDecor';
import BrandHeader from './BrandHeader';
import HealthcareHero from './HealthcareHero';
import HeroVisual from './HeroVisual';
import HealthcareStats from './HealthcareStats';
import TrustIndicators from './TrustIndicators';
import LoginFooter from './LoginFooter';
import { Lock } from 'lucide-react';
import './login.css';

interface AuthShellProps {
  heading: string;
  subtitle: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

/** Same two-panel frame as the login page, for the other authentication screens. */
const AuthShell: React.FC<AuthShellProps> = ({ heading, subtitle, icon, children }) => (
  <div className="wl-root">
    <div className="wl-left">
      <BackgroundDecor />
      <HeroVisual />
      <BrandHeader />
      <div className="wl-left-body">
        <HealthcareHero />
        <HealthcareStats />
        <TrustIndicators />
      </div>
    </div>
    <main className="wl-right">
      <section className="wl-access" aria-labelledby="wl-auth-heading">
        <div className="wl-lock">{icon ?? <Lock size={28} strokeWidth={1.8} aria-hidden="true" />}</div>
        <h2 id="wl-auth-heading">{heading}</h2>
        <p className="wl-access-sub">{subtitle}</p>
        {children}
      </section>
    </main>
    <LoginFooter />
  </div>
);

export default AuthShell;
