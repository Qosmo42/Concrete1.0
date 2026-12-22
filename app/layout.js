import './globals.css';
import { siteInfo } from '../data/site';

export const metadata = {
  metadataBase: undefined,
  title: 'Hindustan Enterprises | All Product Advertiser – Mr. Anil Pandey, Gorakhpur',
  description:
    'Hindustan Enterprises – Electronics, Home Appliances, Kitchen Appliances, Mobile & Accessories और अन्य Products का आधुनिक Online Showcase. Seller: Mr. Anil Pandey, Geeda, Sector No. 13, E Sahjanwa, Gorakhpur.',
  keywords: [
    'Hindustan Enterprises',
    'Anil Pandey',
    'All Product Advertiser',
    'Gorakhpur',
    'E Sahjanwa',
    'Electronics',
    'Home Appliances',
    'Kitchen Appliances',
    'Mobile Accessories',
    'Product Showcase',
  ],
  openGraph: {
    title: 'Hindustan Enterprises – Product Showcase',
    description:
      'Electronics, Home Appliances, Kitchen Appliances, Mobile & Accessories का बेहतरीन Collection. Seller: Mr. Anil Pandey, Gorakhpur.',
    type: 'website',
    locale: 'en_IN',
    siteName: 'Hindustan Enterprises',
  },
  robots: { index: true, follow: true },
};

export const viewport = {
  themeColor: '#c62828',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <a href="#products" className="skip-link" style={{ position: 'absolute', left: '-9999px' }}>
          Skip to products
        </a>
        {children}
      </body>
    </html>
  );
}
