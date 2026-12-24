import React from 'react';
import { Shield } from 'lucide-react';
import { LOGIN_COPY } from './loginContent';

const SecurityNotice: React.FC = () => (
  <p className="wl-notice">
    <Shield size={14} aria-hidden="true" />
    <span>{LOGIN_COPY.notice}</span>
  </p>
);

export default SecurityNotice;
