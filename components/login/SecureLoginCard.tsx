import React from 'react';
import { Lock } from 'lucide-react';
import LoginForm from './LoginForm';
import SecurityNotice from './SecurityNotice';
import { LOGIN_COPY } from './loginContent';

type FormProps = React.ComponentProps<typeof LoginForm>;

const SecureLoginCard: React.FC<FormProps> = (formProps) => (
  <main className="wl-right">
    <section className="wl-access" aria-labelledby="wl-login-heading">
      <div className="wl-lock"><Lock size={28} strokeWidth={1.8} aria-hidden="true" /></div>
      <h2 id="wl-login-heading">{LOGIN_COPY.heading}</h2>
      <p className="wl-access-sub">{LOGIN_COPY.subtitle}</p>
      <div className="wl-card"><LoginForm {...formProps} /></div>
      <SecurityNotice />
    </section>
  </main>
);

export default SecureLoginCard;
