import React from 'react';
import { BRAND } from './loginContent';

// The shield mark is a pixel-exact crop of public/logo.png (public/logo-mark.png), shown on
// its own light tile because the original logo is opaque. The wordmark is live text.
const BrandHeader: React.FC = () => (
  <header className="wl-brand">
    <span className="wl-brand-mark">
      <img src="/logo-mark.png" alt="" width={52} height={52} />
    </span>
    <div>
      <p className="wl-brand-name">{BRAND.name}</p>
      <p className="wl-brand-sub">{BRAND.product.toUpperCase()}</p>
    </div>
  </header>
);

export default BrandHeader;
