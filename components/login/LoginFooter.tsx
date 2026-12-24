import React from 'react';
import { BRAND } from './loginContent';

const LoginFooter: React.FC = () => (
  <footer className="wl-footer">© {new Date().getFullYear()} {BRAND.footer}</footer>
);

export default LoginFooter;
